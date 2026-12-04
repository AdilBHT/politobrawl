// Synchronisation en ligne : l'hôte fait tourner le combat et envoie, à chaque
// frame, une « photo » (snapshot) de tout ce qu'il faut afficher. L'invité
// applique cette photo chez lui.
//
// On arrondit les nombres pour que les messages soient petits.

import { getCharacter } from '../fighters/characters.js';
import { setCharacter, getMove, MAX_HEALTH } from '../fighters/fighter.js';
import { KICK_STYLES, METERS, STAMINA } from '../fighters/moves.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v, min, max) => Math.max(min, Math.min(max, num(v, min)));
const HAZARD_KIND_CODE = { charge: 1, flash: 2, train: 3 }; // type de danger dans la photo (0 = objet qui tombe)

// ---------- Combattants ----------

export function serializeFighter(f) {
  return {
    c: f.char.id,
    p: [r3(f.pos.x), r3(f.pos.y), r3(f.pos.z)],
    v: [r3(f.vel.x), r3(f.vel.y), r3(f.vel.z)],
    fa: r3(f.facing),
    st: f.state,
    sf: f.stateFrame,
    a: f.attack
      ? [f.attack.name, f.attack.comboStep, f.attack.hasHit ? 1 : 0, f.attack.arm, f.attack.charging ? 1 : 0, f.attack.counter, f.attack.style, f.attack.leg]
      : null,
    d: f.dodge ? [f.dodge.kind, f.dodge.side, f.dodge.success ? 1 : 0] : null,
    ct: f.counterTimer,
    lk: f.locked ? 1 : 0,
    hs: f.hitstunFrames,
    dz: f.dizzy ? 1 : 0,
    bs: f.blockstun,
    dt: f.downTimer,
    iv: f.invuln,
    hf: f.hitFlash,
    re: f.react ? [f.react.level, f.react.side, r3(f.react.power), f.reactFrame] : null,
    gf: f.guardFlash,
    pf: f.parryFlash ? 1 : 0,
    h: r3(f.health),
    en: r3(f.stamina),
    ex: f.exhausted ? 1 : 0,
    fe: f.feints,
    sp: r3(f.special),
    su: r3(f.superMeter),
    og: f.onGround ? 1 : 0,
    lt: r3(f.landedTimer),
    sk: f.shake,
  };
}

const STATES = new Set(['free', 'attack', 'block', 'dodge', 'hitstun', 'knockdown', 'ko']);
const ATTACKS = new Set(['punch', 'kick', 'heavyPunch', 'heavyKick', 'special', 'super']);
const DODGES = new Set(['side', 'duck', 'back']);
const LEVELS = new Set(['head', 'body', 'legs']);
const sign = (v) => Math.sign(num(v));

export function applyFighter(f, s) {
  if (!s || !Array.isArray(s.p)) return;
  if (s.c !== f.char.id) setCharacter(f, getCharacter(s.c));
  // Position précédente = position actuelle (pour que l'affichage glisse entre les deux)
  f.prevPos.x = f.pos.x;
  f.prevPos.y = f.pos.y;
  f.prevPos.z = f.pos.z;
  f.prevFacing = f.facing;
  f.pos.x = num(s.p[0]);
  f.pos.y = num(s.p[1]);
  f.pos.z = num(s.p[2]);
  if (Array.isArray(s.v)) {
    f.vel.x = num(s.v[0]);
    f.vel.y = num(s.v[1]);
    f.vel.z = num(s.v[2]);
  }
  f.facing = num(s.fa);

  const prevState = f.state;
  const prevFrame = f.stateFrame;
  f.state = STATES.has(s.st) ? s.st : 'free';
  f.stateFrame = num(s.sf);
  f.prevFrame = f.state === prevState && f.stateFrame >= prevFrame ? prevFrame : 0;
  // Le coup en cours : on recrée l'objet seulement quand un NOUVEAU coup commence
  // (l'affichage s'en sert pour savoir quand jouer le son « fouit »).
  if (f.state === 'attack' && Array.isArray(s.a) && ATTACKS.has(s.a[0])) {
    const [name, comboStep, hasHit, arm, charging, counter, style, leg] = s.a;
    const isNew = prevState !== 'attack' || !f.attack || f.attack.name !== name || f.stateFrame < prevFrame;
    if (isNew) f.attack = { name, move: getMove(f, name), hasHit: false, hitCount: 0, lastHitFrame: -99, comboStep: num(comboStep) };
    f.attack.hasHit = !!hasHit;
    f.attack.arm = sign(arm);
    f.attack.charging = !!charging;
    f.attack.counter = num(counter);
    const styles = KICK_STYLES[name];
    f.attack.style = styles ? (styles.includes(style) ? style : styles[0]) : null;
    f.attack.leg = styles ? sign(leg) || 1 : 0;
  } else {
    f.attack = null;
  }
  // L'esquive en cours (une photo incomplète ne doit pas faire planter l'affichage)
  f.dodge = null;
  if (f.state === 'dodge') {
    const [kind, side, success] = Array.isArray(s.d) ? s.d : [];
    f.dodge = { kind: DODGES.has(kind) ? kind : 'side', side: sign(side), success: !!success };
  }
  f.counterTimer = num(s.ct);
  f.locked = !!s.lk;
  f.hitstunFrames = num(s.hs, 1);
  f.dizzy = !!s.dz;
  f.blockstun = num(s.bs);
  f.downTimer = num(s.dt);
  f.invuln = num(s.iv);
  f.hitFlash = num(s.hf);
  f.react = null;
  f.reactFrame = 99;
  if (Array.isArray(s.re) && LEVELS.has(s.re[0])) {
    f.react = { level: s.re[0], side: sign(s.re[1]), power: clamp(s.re[2], 0, 1) };
    f.reactFrame = num(s.re[3], 99);
  }
  f.guardFlash = num(s.gf);
  f.parryFlash = !!s.pf;
  f.health = clamp(s.h, 0, MAX_HEALTH);
  f.stamina = clamp(num(s.en, STAMINA.max), 0, STAMINA.max);
  f.exhausted = !!s.ex;
  f.feints = num(s.fe);
  f.special = clamp(s.sp, 0, 1);
  f.superMeter = clamp(s.su, 0, METERS.superMax);
  f.onGround = !!s.og;
  f.landedTimer = num(s.lt, 1);
  f.shake = num(s.sk);
}

// ---------- Ondes (projectiles) ----------

export function serializeProjectiles(projectiles, fighters) {
  return projectiles.map((p) => [
    p.id,
    fighters.indexOf(p.owner),
    p.specKey,
    r3(p.x),
    r3(p.y),
    r3(p.z),
    r3(p.vx),
    r3(p.vz),
    r3(p.dirX),
    r3(p.dirZ),
    p.age,
    p.life,
  ]);
}

// Met à jour la liste locale (en gardant les mêmes objets, pour l'affichage).
export function applyProjectiles(list, data, fighters) {
  if (!Array.isArray(data)) return;
  const byId = new Map(list.map((p) => [p.id, p]));
  const next = [];
  for (const row of data) {
    if (!Array.isArray(row)) continue;
    const [id, ownerIdx, specKey, x, y, z, vx, vz, dirX, dirZ, age, life] = row;
    const owner = fighters[ownerIdx];
    if (!owner || (specKey !== 'special' && specKey !== 'super')) continue;
    const spec = owner.char[specKey].move.projectile;
    if (!spec) continue;
    let p = byId.get(id);
    if (!p) p = { id, owner, spec, specKey, x: num(x), z: num(z) };
    p.prevX = p.x;
    p.prevZ = p.z;
    Object.assign(p, { x: num(x), y: num(y), z: num(z), vx: num(vx), vz: num(vz), dirX: num(dirX), dirZ: num(dirZ), age: num(age), life: num(life) });
    next.push(p);
  }
  list.length = 0;
  list.push(...next);
}

// ---------- Objets de l'arène ----------

export function serializeProps(state) {
  return {
    ar: state.arena,
    on: state.enabled ? 1 : 0,
    c: state.crates.map((c) => [c.id, r3(c.x), r3(c.z), c.hp, c.shake]),
    p: state.pickups.map((p) => [p.id, p.kind, r3(p.x), r3(p.z), p.life]),
    h: state.hazards.map((h) => [h.id, r3(h.x), r3(h.z), h.timer, h.radius, HAZARD_KIND_CODE[h.kind] ?? 0, r3(h.angle ?? 0)]),
  };
}

const PICKUP_KINDS = new Set(['croissant', 'cafe', 'megaphone']);

export function applyProps(state, data) {
  if (!data) return;
  state.arena = typeof data.ar === 'string' ? data.ar : state.arena;
  state.enabled = !!data.on;
  state.crates = (data.c || []).map(([id, x, z, hp, shake]) => ({ id, x: num(x), z: num(z), hp: num(hp), shake: num(shake), hitBy: new Set() }));
  state.pickups = (data.p || [])
    .filter((p) => PICKUP_KINDS.has(p[1]))
    .map(([id, kind, x, z, life]) => ({ id, kind, x: num(x), z: num(z), life: num(life) }));
  state.hazards = (data.h || []).map(([id, x, z, timer, radius, code, angle]) => ({
    id, x: num(x), z: num(z), timer: num(timer), radius: num(radius, 1.3),
    ...(code === 1 || code === 3 ? { kind: code === 1 ? 'charge' : 'train', angle: num(angle), hit: [] } : code === 2 ? { kind: 'flash' } : {}),
  }));
}

// ---------- Commandes de l'invité (envoyées à l'hôte) ----------

export function serializeInput(i) {
  return [
    r3(i.moveX),
    r3(i.moveZ),
    (i.jumpHeld ? 1 : 0) |
      (i.jumpPressed ? 2 : 0) |
      (i.punchPressed ? 4 : 0) |
      (i.kickPressed ? 8 : 0) |
      (i.specialPressed ? 16 : 0) |
      (i.superPressed ? 32 : 0) |
      (i.guardHeld ? 64 : 0) |
      (i.punchHeld ? 128 : 0) |
      (i.kickHeld ? 256 : 0) |
      (i.dodgePressed ? 512 : 0),
  ];
}

export function parseInput(data) {
  const [mx, mz, bits] = Array.isArray(data) ? data : [0, 0, 0];
  const b = num(bits);
  return {
    moveX: clamp(mx, -1, 1),
    moveZ: clamp(mz, -1, 1),
    jumpHeld: !!(b & 1),
    jumpPressed: !!(b & 2),
    punchPressed: !!(b & 4),
    kickPressed: !!(b & 8),
    specialPressed: !!(b & 16),
    superPressed: !!(b & 32),
    guardHeld: !!(b & 64),
    punchHeld: !!(b & 128),
    kickHeld: !!(b & 256),
    dodgePressed: !!(b & 512),
  };
}
