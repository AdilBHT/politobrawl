// Objets et dangers des arènes (logique seulement, l'affichage est dans render/propsView.js) :
//   - caisses : on les casse à coups (2 coups). Elles laissent parfois un bonus.
//   - bonus   : croissant (+15 PV), café (spécial rechargé), mégaphone (super +35).
//   - dangers : un cercle rouge apparaît au sol, puis un objet tombe dessus 1,5 s après
//               (dossiers, projecteur, cageot de tomates selon l'arène). Il faut s'écarter !
//               Au Salon de l'Agriculture : une bande rouge traverse l'arène, et 1,5 s après,
//               un taureau échappé la parcourt au galop (kind 'charge').
//               Au perron de l'Élysée : la meute de photographes se masse au bord, vise le cercle
//               et mitraille au flash (kind 'flash') : ébloui (étourdi), sauf si on est en garde
//               (les poings devant les yeux).
//               Sur le quai du métro : le bord du quai s'allume en rouge, puis une rame passe sans
//               s'arrêter ; son souffle renverse ceux qui sont trop près du bord (kind 'train').

import { getHitbox, applyEnvironmentHit } from './combat.js';
import { FIGHTER_RADIUS, clampToArena, MAX_HEALTH } from '../fighters/fighter.js';
import { METERS } from '../fighters/moves.js';

const CRATE_RADIUS = 0.45;
const CRATE_HP = 2;
const MAX_CRATES = 2;
const CRATE_RESPAWN = 12 * 60; // frames
const PICKUP_LIFE = 10 * 60;
const PICKUP_CHANCE = 0.75;
const HAZARD_WARNING = 90; // 1,5 s d'avertissement
const HAZARD_RADIUS = 1.3;
const HAZARD_DELAY = [7 * 60, 11 * 60]; // temps entre deux dangers

export const PICKUPS = {
  croissant: { label: '+15 PV' },
  cafe: { label: 'SPÉCIAL PRÊT' },
  megaphone: { label: '+SUPER' },
};

// Le danger qui tombe dans chaque arène
export const HAZARDS = {
  hemicycle: { name: 'Pile de dossiers' },
  plateau: { name: 'Projecteur' },
  marche: { name: 'Cageot de tomates' },
  salon: { name: 'Taureau échappé', charge: true },
  elysee: { name: 'Meute de photographes', flash: true },
  metro: { name: 'Métro sans arrêt', train: true },
};

// Les photographes : ils se placent pendant l'alerte, mitraillent, puis restent un peu.
export const FLASH = {
  radius: 1.5,
  after: 40, // frames où ils restent après la salve (pour l'affichage)
};
const FLASH_HIT = { damage: 3, knockback: 1, hitstun: 55, dizzy: 55, hitstop: 4, height: 1.6, knockdown: false, unblockable: true };

// Le taureau : il attend derrière la barrière, puis traverse l'arène en ligne droite.
export const CHARGE = {
  from: -12, // départ et arrivée, en mètres le long de sa course (le centre de l'arène = 0)
  to: 12,
  frames: 48, // 0,8 s pour traverser (30 m/s)
  reach: 1.05, // demi-largeur de la bande dangereuse
};

// Ce que fait le danger à celui qu'il touche
const HAZARD_HIT = { damage: 9, knockback: 7, launch: 5, hitstun: 24, hitstop: 8, height: 1.0, knockdown: true, unblockable: true };
const CHARGE_HIT = { ...HAZARD_HIT, damage: 10, knockback: 9, launch: 6 };

// La rame du métro : elle sort d'un tunnel et file jusqu'à l'autre, le long du bord du
// quai (au fond de l'arène). Son souffle balaie une bande le long du bord.
export const TRAIN = {
  from: -46, // (les tunnels sont à 44 m du centre)
  to: 82, // l'avant de la rame : la dernière voiture rentre dans l'autre tunnel
  frames: 138, // ~56 m/s : elle traverse l'arène en 0,4 s
  reach: 1.25, // demi-largeur de la bande balayée
  laneZ: -8.8, // milieu de la bande (le bord du quai est à z = -10,9)
};
const TRAIN_HIT = { ...HAZARD_HIT, damage: 10, knockback: 8, launch: 5 };
const LANES = { charge: CHARGE, train: TRAIN };
const isLane = (h) => h.kind === 'charge' || h.kind === 'train';

// Où est le taureau (ou l'avant de la rame), en mètres le long de sa course ? null s'il n'est
// pas encore parti.
export function chargeProgress(h) {
  const L = LANES[h.kind] ?? CHARGE;
  if (h.timer > L.frames) return null;
  return L.from + (L.to - L.from) * (1 - h.timer / L.frames);
}

// Ce danger menace-t-il le point (x, z) ? Renvoie la direction pour s'en écarter, ou null.
export function hazardEscape(h, x, z, margin = 0.7) {
  if (isLane(h)) {
    const dx = Math.sin(h.angle);
    const dz = Math.cos(h.angle);
    const px = x - h.x;
    const pz = z - h.z;
    const side = px * dz - pz * dx; // distance à la ligne de course (avec son signe)
    if (Math.abs(side) > h.radius + margin) return null;
    const s = chargeProgress(h);
    if (s !== null && s > px * dx + pz * dz + 1.5) return null; // il est déjà passé
    if (h.kind === 'train') return { x: 0, z: 1 }; // toujours s'éloigner du bord du quai
    const k = side >= 0 ? 1 : -1;
    return { x: dz * k, z: -dx * k };
  }
  const ax = x - h.x;
  const az = z - h.z;
  const len = Math.hypot(ax, az);
  if (len > h.radius + margin) return null;
  if (len < 0.01) return { x: 1, z: 0 }; // pile au centre : n'importe quel côté
  return { x: ax / len, z: az / len };
}

const randRange = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(randRange(min, max + 1));

export function createProps() {
  const state = {
    enabled: true,
    arena: 'hemicycle',
    crates: [], // { id, x, z, hp, hitBy: Set, shake }
    pickups: [], // { id, kind, x, z, life }
    hazards: [], // { id, x, z, timer }
    crateTimers: [], // frames avant la réapparition d'une caisse
    hazardTimer: HAZARD_DELAY[0],
    nextId: 1,
  };

  // Trouve une place libre dans le ring, loin des combattants et des autres caisses.
  function freeSpot(fighters, minDist = 2.2) {
    for (let tries = 0; tries < 30; tries++) {
      const x = randRange(-7, 7);
      const z = randRange(-6, 6);
      const farFromFighters = fighters.every((f) => Math.hypot(f.pos.x - x, f.pos.z - z) > minDist);
      const farFromCrates = state.crates.every((c) => Math.hypot(c.x - x, c.z - z) > 2);
      if (farFromFighters && farFromCrates) return { x, z };
    }
    return null;
  }

  function spawnCrate(fighters) {
    const spot = freeSpot(fighters);
    if (spot) state.crates.push({ id: state.nextId++, ...spot, hp: CRATE_HP, hitBy: new Set(), shake: 0 });
  }

  return {
    state,
    // Début de manche : on remet les objets en place.
    reset(arenaId, enabled, fighters) {
      state.arena = arenaId;
      state.enabled = enabled;
      state.crates = [];
      state.pickups = [];
      state.hazards = [];
      state.crateTimers = [];
      state.hazardTimer = randInt(...HAZARD_DELAY);
      if (enabled) for (let i = 0; i < MAX_CRATES; i++) spawnCrate(fighters);
    },
    clear() {
      state.crates = [];
      state.pickups = [];
      state.hazards = [];
      state.crateTimers = [];
    },
    // Un pas de jeu. active = le combat est en cours (pas d'intro, pas de fin de manche).
    // Renvoie la liste des événements (pour les effets visuels et sonores).
    update(fighters, projectiles, active) {
      const events = [];
      if (!state.enabled) return events;

      // --- Caisses : obstacles, et on peut les casser ---
      for (const crate of state.crates) {
        if (crate.shake > 0) crate.shake--;
        for (const f of fighters) {
          // Les corps ne traversent pas les caisses
          const dx = f.pos.x - crate.x;
          const dz = f.pos.z - crate.z;
          const dist = Math.hypot(dx, dz);
          const min = CRATE_RADIUS + FIGHTER_RADIUS;
          if (dist < min && f.pos.y < 0.9) {
            const nx = dist > 0.001 ? dx / dist : 1;
            const nz = dist > 0.001 ? dz / dist : 0;
            f.pos.x = crate.x + nx * min;
            f.pos.z = crate.z + nz * min;
            clampToArena(f);
          }
          // Coup de poing / pied sur la caisse
          const box = getHitbox(f);
          if (box && !crate.hitBy.has(f.attack)) {
            const d = Math.hypot(box.x - crate.x, box.z - crate.z);
            if (d < box.radius + CRATE_RADIUS && box.y < 1.6) {
              crate.hitBy.add(f.attack);
              crate.hp--;
              crate.shake = 8;
              events.push({ type: 'crateHit', x: crate.x, z: crate.z });
            }
          }
        }
        // Les ondes cassent aussi les caisses
        for (const p of projectiles) {
          if (p.spec.speed === 0 || crate.hitBy.has(p)) continue;
          if (Math.hypot(p.x - crate.x, p.z - crate.z) < p.spec.radius + CRATE_RADIUS) {
            crate.hitBy.add(p);
            crate.hp--;
            crate.shake = 8;
            events.push({ type: 'crateHit', x: crate.x, z: crate.z });
          }
        }
      }
      // Caisses cassées -> bonus éventuel, et une nouvelle caisse plus tard
      for (const crate of state.crates.filter((c) => c.hp <= 0)) {
        events.push({ type: 'crateBreak', x: crate.x, z: crate.z });
        if (Math.random() < PICKUP_CHANCE) {
          const kinds = Object.keys(PICKUPS);
          state.pickups.push({ id: state.nextId++, kind: kinds[randInt(0, kinds.length - 1)], x: crate.x, z: crate.z, life: PICKUP_LIFE });
        }
        state.crateTimers.push(CRATE_RESPAWN);
      }
      state.crates = state.crates.filter((c) => c.hp > 0);
      state.crateTimers = state.crateTimers.map((t) => t - 1);
      while (state.crateTimers.length && state.crateTimers[0] <= 0) {
        state.crateTimers.shift();
        if (state.crates.length < MAX_CRATES) spawnCrate(fighters);
      }

      // --- Bonus : on les ramasse en marchant dessus ---
      for (const p of state.pickups) {
        p.life--;
        for (const f of fighters) {
          if (p.life <= 0 || f.state === 'ko' || !f.onGround) continue;
          if (Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < 0.8) {
            if (p.kind === 'croissant') f.health = Math.min(MAX_HEALTH, f.health + 15);
            if (p.kind === 'cafe') f.special = 1;
            if (p.kind === 'megaphone') f.superMeter = Math.min(METERS.superMax, f.superMeter + 35);
            p.life = 0;
            events.push({ type: 'pickup', kind: p.kind, fighter: f, x: p.x, z: p.z });
          }
        }
      }
      state.pickups = state.pickups.filter((p) => p.life > 0);

      // --- Dangers ---
      if (active) {
        if (--state.hazardTimer <= 0) {
          state.hazardTimer = randInt(...HAZARD_DELAY);
          // Tombe près d'un des combattants (au hasard), pour les obliger à bouger
          const target = fighters[randInt(0, fighters.length - 1)];
          const x = Math.max(-8.5, Math.min(8.5, target.pos.x + randRange(-1.2, 1.2)));
          const z = Math.max(-8.5, Math.min(8.5, target.pos.z + randRange(-1.2, 1.2)));
          if (HAZARDS[state.arena]?.charge) {
            // Le taureau traverse de gauche à droite ou d'avant en arrière, sur une ligne qui
            // passe près d'un combattant. (x, z) = un point de la ligne, angle = sa direction.
            const alongX = Math.random() < 0.5;
            const sign = Math.random() < 0.5 ? 1 : -1;
            const angle = alongX ? (sign * Math.PI) / 2 : sign > 0 ? 0 : Math.PI;
            state.hazards.push({
              id: state.nextId++, kind: 'charge', angle, x: alongX ? 0 : x, z: alongX ? z : 0,
              timer: HAZARD_WARNING + CHARGE.frames, radius: CHARGE.reach, hit: [],
            });
          } else if (HAZARDS[state.arena]?.train) {
            // La rame passe toujours le long du bord du quai, dans un sens ou dans l'autre
            const angle = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
            state.hazards.push({
              id: state.nextId++, kind: 'train', angle, x: 0, z: TRAIN.laneZ,
              timer: HAZARD_WARNING + TRAIN.frames, radius: TRAIN.reach, hit: [],
            });
          } else if (HAZARDS[state.arena]?.flash) {
            state.hazards.push({ id: state.nextId++, kind: 'flash', x, z, timer: HAZARD_WARNING + FLASH.after, radius: FLASH.radius });
          } else {
            state.hazards.push({ id: state.nextId++, x, z, timer: HAZARD_WARNING, radius: HAZARD_RADIUS });
          }
          events.push({ type: 'hazardWarn', x, z });
        }
      }
      for (const h of state.hazards) {
        if (isLane(h)) {
          const L = LANES[h.kind];
          h.timer--;
          if (h.timer === L.frames - 1) events.push({ type: 'hazardCharge', kind: h.kind, x: h.x, z: h.z });
          const s = chargeProgress(h);
          if (s === null) continue;
          const bx = h.x + Math.sin(h.angle) * s;
          const bz = h.z + Math.cos(h.angle) * s;
          for (const f of fighters) {
            if (h.hit.includes(f)) continue;
            if (Math.hypot(f.pos.x - bx, f.pos.z - bz) < h.radius + FIGHTER_RADIUS * 0.5) {
              h.hit.push(f);
              // poussé surtout dans le sens de la course (le souffle du métro : loin du bord)
              const from = h.kind === 'train'
                ? { x: bx - Math.sin(h.angle) * 0.6, z: f.pos.z - 1.5 }
                : { x: bx - Math.sin(h.angle) * 0.8, z: bz - Math.cos(h.angle) * 0.8 };
              const event = applyEnvironmentHit(f, from, h.kind === 'train' ? TRAIN_HIT : CHARGE_HIT);
              if (event) events.push({ type: 'hazardHit', fighter: f, event });
            }
          }
          for (const c of state.crates) {
            if (Math.hypot(c.x - bx, c.z - bz) < h.radius + CRATE_RADIUS) c.hp = 0;
          }
          continue;
        }
        if (h.kind === 'flash') {
          if (--h.timer !== FLASH.after) continue;
          // La salve de flashs : éblouit ceux qui sont dans le cercle, au sol et sans garde
          events.push({ type: 'hazardFlash', x: h.x, z: h.z, radius: h.radius });
          for (const f of fighters) {
            if (Math.hypot(f.pos.x - h.x, f.pos.z - h.z) >= h.radius + FIGHTER_RADIUS * 0.5) continue;
            if (f.state === 'block') {
              events.push({ type: 'flashBlocked', fighter: f });
              continue;
            }
            if (!f.onGround) continue; // en l'air : il regarde ailleurs, ça passe
            const event = applyEnvironmentHit(f, { x: h.x, z: h.z }, FLASH_HIT);
            if (event) events.push({ type: 'hazardHit', fighter: f, event });
          }
          continue;
        }
        if (--h.timer > 0) continue;
        events.push({ type: 'hazardImpact', x: h.x, z: h.z, radius: h.radius });
        for (const f of fighters) {
          if (Math.hypot(f.pos.x - h.x, f.pos.z - h.z) < h.radius + FIGHTER_RADIUS * 0.5) {
            const event = applyEnvironmentHit(f, { x: h.x, z: h.z }, HAZARD_HIT);
            if (event) events.push({ type: 'hazardHit', fighter: f, event });
          }
        }
        // Les caisses dessous sont écrasées
        for (const c of state.crates) {
          if (Math.hypot(c.x - h.x, c.z - h.z) < h.radius + CRATE_RADIUS) c.hp = 0;
        }
      }
      state.hazards = state.hazards.filter((h) => h.timer > 0);
      return events;
    },
  };
}
