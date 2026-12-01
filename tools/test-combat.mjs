// Tests des règles du combat (sans affichage) : coups forts, esquives, contres, garde, en ligne.
// Utilisation, depuis le dossier du projet : node tools/test-combat.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
const server = await createServer({ root, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const F = await server.ssrLoadModule('/src/fighters/fighter.js');
const C = await server.ssrLoadModule('/src/game/combat.js');
const M = await server.ssrLoadModule('/src/fighters/moves.js');
const { getCharacter, CHARACTERS } = await server.ssrLoadModule('/src/fighters/characters.js');
const S = await server.ssrLoadModule('/src/net/sync.js');
const { DIFFICULTIES } = await server.ssrLoadModule('/src/ai/bot.js');
const { createTrainer, dodgeArrow, TRAINING_LEVELS } = await server.ssrLoadModule('/src/ui/coach.js');

// Frames en plus pour armer un coup fort : Président, Député, Stagiaire
const DELAYS = ['hard', 'medium', 'easy'].map((level) => DIFFICULTIES[level].heavyDelay);
const dt = 1 / 60;
const NONE = { moveX: 0, moveZ: 0 };
let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log('  ok  ', name);
  } catch (e) {
    console.log('ECHEC ', name, '\n      ', e.message.split('\n').slice(0, 6).join('\n       '));
    process.exitCode = 1;
  }
};

// Perso neutre : les tests ne dépendent pas des réglages d'équilibre
const NEUTRAL = { ...getCharacter('macron'), stats: { speed: 1, power: 1, defense: 1, knockbackTaken: 1 } };
const pick = (id) => (id ? getCharacter(id) : NEUTRAL);

// a à gauche (regarde vers +x), b à droite. Gauche de b (face à -x) = +z ; droite de b = -z.
function arena({ gap = 1.5, ca = null, cb = null } = {}) {
  const a = F.createFighter({ x: 0, facing: Math.PI / 2 }, pick(ca));
  const b = F.createFighter({ x: gap, facing: -Math.PI / 2 }, pick(cb));
  const events = [];
  const projectiles = [];
  const step = (ia = NONE, ib = NONE) => {
    F.bufferInput(a, ia, dt);
    F.bufferInput(b, ib, dt);
    F.updateFighter(a, ia, dt, b);
    F.updateFighter(b, ib, dt, a);
    C.separateFighters(a, b);
    for (const f of [a, b]) {
      if (f.pendingProjectile) {
        projectiles.push(...C.spawnProjectile(f, f.pendingProjectile, projectiles));
        f.pendingProjectile = null;
      }
    }
    C.resolveExchange(a, b).forEach((e, i) => e && events.push({ ...e, by: i }));
    C.updateProjectiles(projectiles, [a, b], dt).forEach(({ event }) => events.push({ ...event, proj: true }));
  };
  return { a, b, events, step, projectiles };
}
const press = (key, i) => ({ ...NONE, [`${key}Pressed`]: i === 0, [`${key}Held`]: true });

// a lance un coup fort ; b appuie sur Esquive `lead` frames avant l'impact en tenant
// (mx, mz). steerAt : la direction n'arrive que X frames après l'appui.
function heavyVsDodge(key, mx, mz, lead = 5, arm = -1, { gap = 1.5, delay = 0, steerAt = 0 } = {}) {
  const w = arena({ gap });
  w.a.heavyDelay = delay;
  let pressedAt = null;
  let i = 0;
  for (; i < 170 && !w.events.some((e) => e.by === 0); i++) {
    const ia = i < 16 ? press(key, i) : NONE;
    const heavy = w.a.state === 'attack' && w.a.attack.move.isHeavy;
    if (heavy && key === 'punch') w.a.attack.arm = arm;
    let ib = NONE;
    if (heavy && pressedAt === null && w.a.attack.move.startup - w.a.stateFrame <= lead) pressedAt = i;
    if (pressedAt !== null) {
      const steer = i >= pressedAt + steerAt;
      ib = { moveX: steer ? mx : 0, moveZ: steer ? mz : 0, dodgePressed: i === pressedAt };
    }
    w.step(ia, ib);
  }
  return { ...w, frames: i, hit: w.events.find((e) => e.by === 0) };
}

console.log('Appui court / long');
test('appui court = poing rapide', () => {
  const w = arena();
  w.step(press('punch', 0));
  w.step(press('punch', 1));
  for (let i = 0; i < 12; i++) w.step();
  assert.equal(w.events[0]?.type, 'hit');
  assert.equal(w.b.health, 95);
});
test('appui de 9 frames (0,15 s) = encore rapide', () => {
  const w = arena();
  for (let i = 0; i < 9; i++) w.step(press('punch', i));
  for (let i = 0; i < 12; i++) w.step();
  assert.equal(w.b.health, 95);
});
test('appui long = poing fort', () => {
  const w = arena();
  for (let i = 0; i < 90; i++) w.step(press('punch', i));
  assert.equal(100 - w.b.health, M.MOVES.heavyPunch.damage);
  assert.equal(w.events.length, 1);
});
test('appui long = pied fort, qui met au sol', () => {
  const w = arena();
  for (let i = 0; i < 90 && !w.events.length; i++) w.step(press('kick', i));
  assert.equal(100 - w.b.health, M.MOVES.heavyKick.damage);
  assert.equal(w.b.state, 'knockdown');
});
test('combo rapide de 3 coups : toujours enchaîné', () => {
  for (const seq of [['punch', 'punch', 'punch'], ['punch', 'punch', 'kick'], ['kick', 'punch', 'kick'], ['punch', 'kick', 'kick']]) {
    const w = arena({ gap: 1.2 });
    let n = 0;
    let last = null;
    for (let i = 0; i < 90; i++) {
      let inp = NONE;
      const can = n === 0 || (w.a.state === 'attack' && w.a.attack.hasHit && w.a.attack !== last);
      if (n < 3 && can) {
        last = w.a.attack;
        inp = { ...NONE, [`${seq[n]}Pressed`]: true };
        n++;
      }
      w.step(inp);
    }
    assert.deepEqual(w.events.map((e) => e.combo), [1, 2, 3], seq.join('+'));
  }
});

console.log('Esquives : le bon moment évite, la bonne direction contre');
test('bon moment, sans direction = évité, sans contre (poing et pied)', () => {
  for (const key of ['punch', 'kick']) {
    const { hit, b } = heavyVsDodge(key, 0, 0);
    assert.equal(hit.type, 'dodge', key);
    assert.equal(hit.counter, false);
    assert.equal(hit.perfect, false);
    assert.equal(b.health, 100);
    assert.equal(b.counterTimer, 0);
  }
});
test('bon moment, n’importe quelle direction = toujours évité', () => {
  for (const key of ['punch', 'kick']) {
    for (let k = 0; k < 8; k++) {
      const { hit, b } = heavyVsDodge(key, Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4));
      assert.equal(hit.type, 'dodge', `${key} ${k}`);
      assert.equal(b.health, 100);
    }
  }
});
test('poing fort + côté extérieur du bras = contre (et parfait au dernier moment)', () => {
  // bras droit de a (arm -1) : b doit partir à SA gauche (+z) ; bras gauche : l'inverse
  for (const [arm, z] of [[-1, 1], [1, -1]]) {
    const good = heavyVsDodge('punch', 0, z, 5, arm);
    assert.deepEqual([good.hit.counter, good.hit.perfect], [true, true]);
    assert.equal(good.a.attack.lag, M.COUNTER.perfectLag);
    const bad = heavyVsDodge('punch', 0, -z, 5, arm);
    assert.deepEqual([bad.hit.type, bad.hit.counter, bad.hit.perfect], ['dodge', false, false]);
  }
});
test('poing fort + se baisser ou reculer = évité, sans contre', () => {
  for (const mx of [-1, 1]) assert.deepEqual([heavyVsDodge('punch', mx, 0).hit.type, heavyVsDodge('punch', mx, 0).hit.counter], ['dodge', false]);
});
test('pied fort + se baisser = contre ; sur le côté = juste évité', () => {
  assert.deepEqual([heavyVsDodge('kick', -1, 0).hit.counter, heavyVsDodge('kick', -1, 0).hit.perfect], [true, true]);
  assert.deepEqual([heavyVsDodge('kick', 0, 1).hit.type, heavyVsDodge('kick', 0, 1).hit.counter], ['dodge', false]);
});
test('esquive en avance = contre, mais pas parfaite', () => {
  const { hit } = heavyVsDodge('punch', 0, 1, 20, -1);
  assert.deepEqual([hit.type, hit.counter, hit.perfect], ['dodge', true, false]);
});
test('la direction peut arriver juste après l’appui (5 frames), mais pas trop tard', () => {
  assert.equal(heavyVsDodge('punch', 0, 1, 12, -1, { steerAt: 5 }).hit.counter, true);
  assert.equal(heavyVsDodge('punch', 0, 1, 20, -1, { steerAt: 10 }).hit.counter, false);
});
test('direction déjà tenue en bougeant : elle compte, sans la relâcher', () => {
  const w = arena({ gap: 1.5 });
  for (let i = 0; i < 110 && !w.events.length; i++) {
    if (w.a.attack?.move.isHeavy) w.a.attack.arm = -1;
    const frame = w.a.attack?.move.isHeavy ? w.a.stateFrame : 0;
    // b se déplace un court instant, puis esquive sans lâcher la direction
    w.step(i < 16 ? press('punch', i) : NONE, { moveX: 0, moveZ: frame >= 26 ? 1 : 0, dodgePressed: frame === 34 });
  }
  assert.deepEqual([w.events[0].type, w.events[0].counter], ['dodge', true]);
});
test('beaucoup trop tôt = touché, et puni (+25 %)', () => {
  const { hit, b } = heavyVsDodge('punch', 0, 1, 33, -1);
  assert.equal(hit.type, 'hit');
  assert.equal(100 - b.health, Math.round(M.MOVES.heavyPunch.damage * M.DODGE.punish));
});
test('l’esquive marche aussi quand on est en garde', () => {
  const w = arena({ gap: 3 });
  for (let i = 0; i < 6; i++) w.step({ ...NONE, guardHeld: true });
  w.step({ ...NONE, guardHeld: true, dodgePressed: true });
  assert.equal(w.a.state, 'dodge');
});
test('garde + direction seule ne lance plus d’esquive', () => {
  const w = arena({ gap: 3 });
  for (let i = 0; i < 6; i++) w.step({ ...NONE, guardHeld: true });
  for (let i = 0; i < 20; i++) {
    w.step({ moveX: 0, moveZ: i % 6 < 3 ? 1 : 0, guardHeld: true });
    assert.equal(w.a.state, 'block');
  }
});
test('un appui = une seule esquive, et spammer protège moins', () => {
  const w = arena({ gap: 3 });
  const seen = [];
  let last = null;
  for (let i = 0; i < 60; i++) {
    w.step({ ...NONE, dodgePressed: i === 0 });
    if (w.a.dodge && w.a.dodge !== last) seen.push((last = w.a.dodge));
  }
  assert.equal(seen.length, 1);
  const s = arena({ gap: 3 });
  const tired = [];
  for (let i = 0; i < 120; i++) {
    s.step({ ...NONE, dodgePressed: i % 5 === 0 });
    if (s.a.dodge && s.a.dodge !== last) tired.push((last = s.a.dodge).tired);
  }
  assert.deepEqual(tired.slice(0, 2), [false, true]);
});
test('coup rapide : l’esquive ne protège que très peu de temps (il faut le deviner)', () => {
  for (const [lead, want] of [[8, 'dodge'], [18, 'hit']]) {
    const w = arena({ gap: 1.2 });
    for (let i = 0; i < 50 && !w.events.length; i++) {
      w.step({ ...NONE, punchPressed: i === 20 }, { ...NONE, dodgePressed: i === 28 - lead });
    }
    assert.equal(w.events[0]?.type, want, `appui ${lead} frames avant`);
  }
});
test('pied rapide : on peut sauter par-dessus', () => {
  const w = arena({ gap: 1.2 });
  for (let i = 0; i < 30; i++) w.step(i === 3 ? { ...NONE, kickPressed: true } : NONE, { ...NONE, jumpPressed: i === 2, jumpHeld: true });
  assert.equal(w.b.health, 100);
});

console.log('Le bon moment pour esquiver');
test('le perso s’élance exactement quand l’esquive devient possible', () => {
  for (const key of ['punch', 'kick']) {
    for (const delay of DELAYS) {
      const w = arena();
      w.a.heavyDelay = delay;
      let first = null;
      for (let i = 0; i < 110 && first === null; i++) {
        if (C.dodgeCue(w.b, w.a)?.open) first = w.a.stateFrame;
        else w.step(i < 16 ? press(key, i) : NONE);
      }
      assert.equal(first, M.dodgeOpensAt(w.a.attack.move), `${key}, délai ${delay}`);
      // il reste assez de temps pour le voir se pencher en arrière avant (0,25 s au moins)
      assert.ok(first >= 15, `${key}, délai ${delay} : ${first}`);
    }
  }
});
test('au bon moment, appuyer marche TOUJOURS (poing / pied, normal / ralenti, toutes distances et directions)', () => {
  let checked = 0;
  const spans = {};
  for (const key of ['punch', 'kick']) {
    for (const delay of DELAYS) {
      for (const gap of [1.0, 1.5, 2.0, 2.5, 3.0]) {
        for (const [mx, mz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let greens = 0;
          for (let at = 8; at < 75; at++) {
            const w = arena({ gap });
            w.a.heavyDelay = delay;
            let green = false;
            let done = false;
            for (let i = 0; i < 170 && !w.events.length; i++) {
              const heavy = w.a.attack?.move.isHeavy;
              let ib = NONE;
              if (heavy && !done && w.a.stateFrame === at) {
                done = true;
                green = !!C.dodgeCue(w.b, w.a)?.open;
                if (!green) break;
                ib = { moveX: mx, moveZ: mz, dodgePressed: true };
              } else if (done) ib = { moveX: mx, moveZ: mz };
              w.step(i < 16 ? press(key, i) : NONE, ib);
            }
            if (!green) continue;
            greens++;
            checked++;
            assert.equal(w.events[0]?.type, 'dodge', `${key} délai ${delay} distance ${gap} direction ${mx},${mz} image ${at}`);
            assert.equal(w.b.health, 100);
          }
          spans[`${key}+${delay}`] = Math.min(spans[`${key}+${delay}`] ?? 99, greens);
        }
      }
    }
  }
  console.log(`         ${checked} appuis vérifiés ; durée du bon moment (frames, au minimum) :`, JSON.stringify(spans));
  assert.ok(Math.min(...Object.values(spans)) >= 22, 'le bon moment doit durer environ 0,4 s');
});
test('le signal dit aussi si l’esquive lancée est à temps ou trop tôt', () => {
  for (const [lead, want, type] of [[10, 'good', 'dodge'], [33, 'bad', 'hit']]) {
    const w = arena();
    let result = null;
    let pressed = false;
    for (let i = 0; i < 110 && !w.events.length; i++) {
      const go = !pressed && w.a.attack?.move.isHeavy && w.a.attack.move.startup - w.a.stateFrame <= lead;
      if (go) pressed = true;
      w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, dodgePressed: !!go });
      if (w.b.dodge) result ??= C.dodgeCue(w.b, w.a)?.result;
    }
    assert.equal(result, want);
    assert.equal(w.events[0].type, type);
  }
});
test('pas de signal : trop loin, coup rapide, adversaire tranquille', () => {
  const far = arena({ gap: 6 });
  for (let i = 0; i < 40; i++) far.step(i < 16 ? press('punch', i) : NONE);
  assert.equal(far.a.attack.name, 'heavyPunch');
  assert.equal(C.dodgeCue(far.b, far.a), null);
  const quick = arena();
  quick.step({ ...NONE, punchPressed: true });
  for (let i = 0; i < 4; i++) quick.step();
  assert.equal(C.dodgeCue(quick.b, quick.a), null);
  assert.equal(C.dodgeCue(quick.a, quick.b), null);
});
test('0,7 s pour voir venir un coup fort, 1 s s’il est ralenti', () => {
  assert.ok(M.MOVES.heavyPunch.startup >= 42 && M.MOVES.heavyKick.startup >= 42);
  const w = arena();
  w.a.heavyDelay = 18;
  for (let i = 0; i < 30; i++) w.step(i < 16 ? press('punch', i) : NONE);
  assert.equal(w.a.attack.move.startup, 60);
});

console.log('Coup fort armé');
test('au tout début, un coup rapide l’interrompt encore', () => {
  const w = arena({ gap: 1.2 });
  for (let i = 0; i < 40; i++) w.step(i < 12 ? press('punch', i) : NONE, { ...NONE, punchPressed: i === 4 });
  assert.equal(w.b.health, 100);
  assert.equal(w.events[0].type, 'hit');
});
test('une fois armé, il encaisse (moins de dégâts) et touche quand même', () => {
  const w = arena({ gap: 1.2 });
  for (let i = 0; i < 90; i++) w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, punchPressed: i === 30 });
  const mine = w.events.filter((e) => e.by === 1);
  assert.equal(mine[0].type, 'armor');
  assert.equal(100 - w.a.health, Math.round(M.MOVES.punch.damage * M.TOUGH.damage));
  assert.equal(w.events.at(-1).type, 'hit');
  assert.ok(w.b.health < 100);
});
test('il avance en armant, mais on peut toujours s’enfuir en reculant dès le début', () => {
  const still = arena({ gap: 3.4 });
  for (let i = 0; i < 90 && !still.events.length; i++) still.step(i < 16 ? press('punch', i) : NONE);
  assert.equal(still.events[0]?.type, 'hit');
  const run = arena({ gap: 2.2 });
  for (let i = 0; i < 90; i++) run.step(i < 16 ? press('punch', i) : NONE, { moveX: 1, moveZ: 0 });
  assert.equal(run.b.health, 100);
});

test('un coup fort esquivé ne pousse presque pas le joueur', () => {
  for (const key of ['punch', 'kick']) {
    for (const gap of [1.2, 1.6, 2.2]) {
      const w = heavyVsDodge(key, 0, 0, 8, -1, { gap });
      for (let i = 0; i < 40; i++) w.step();
      const moved = Math.hypot(w.b.pos.x - gap, w.b.pos.z);
      assert.ok(moved < 0.35, `${key}, distance ${gap} : poussé de ${moved.toFixed(2)} m`);
    }
  }
});

console.log('Contre');
test('le contre touche à coup sûr, plus vite et plus fort, garde encore tenue', () => {
  for (const [lead, mult] of [[5, M.COUNTER.perfectDamage], [20, M.COUNTER.damage]]) {
    const w = heavyVsDodge('punch', 0, 1, lead, -1);
    w.events.length = 0;
    for (let i = 0; i < 40 && !w.events.length; i++) {
      w.step(NONE, { moveX: 0, moveZ: 1, guardHeld: true, punchPressed: i === 8, punchHeld: i >= 8 && i < 12 });
    }
    assert.equal(w.events[0]?.type, 'hit', `lead ${lead}`);
    assert.equal(w.events[0].counterHit, true);
    assert.equal(100 - w.a.health, Math.round(5 * mult));
  }
});
test('le contre expire', () => {
  const w = heavyVsDodge('punch', 0, 1, 5, -1);
  for (let i = 0; i < 60; i++) w.step();
  assert.equal(w.b.counterTimer, 0);
});
test('un coup fort esquivé ne retouche pas ensuite', () => {
  const w = heavyVsDodge('kick', -1, 0);
  for (let i = 0; i < 30; i++) w.step();
  assert.equal(w.events.length, 1);
  assert.equal(w.b.health, 100);
});

console.log('Garde');
test('un coup fort ne se pare pas, et fait quelques dégâts à travers la garde', () => {
  const w = arena();
  let g = false;
  for (let i = 0; i < 100 && !w.events.length; i++) {
    if (w.a.attack?.name === 'heavyPunch' && w.a.stateFrame >= 39) g = true;
    w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, guardHeld: g });
  }
  assert.equal(w.events[0].type, 'block');
  assert.equal(100 - w.b.health, Math.round(M.MOVES.heavyPunch.damage * M.GUARD.heavyChip));
});
test('à travers la garde, jamais de K.O.', () => {
  const w = arena();
  w.b.health = 2;
  for (let i = 0; i < 100 && !w.events.length; i++) w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, guardHeld: true });
  assert.equal(w.events[0].type, 'block');
  assert.equal(w.b.health, 1);
});
test('un coup rapide se pare toujours', () => {
  const w = arena();
  for (let i = 0; i < 20 && !w.events.length; i++) w.step({ ...NONE, punchPressed: i === 0 }, { ...NONE, guardHeld: i >= 5 });
  assert.equal(w.events[0].type, 'parry');
});

console.log('Face à face');
test('en reculant près de l’adversaire, on reste face à lui et on va moins vite', () => {
  const w = arena({ gap: 1.5 });
  for (let i = 0; i < 6; i++) w.step({ moveX: -1, moveZ: 0 });
  assert.ok(Math.abs(F.angleDiff(w.a.facing, Math.PI / 2)) < 0.05);
  assert.ok(w.a.vel.x < -2 && w.a.vel.x > -7 * 0.5, String(w.a.vel.x)); // pas de boxeur
});
test('loin, on court normalement dans sa direction', () => {
  const w = arena({ gap: 8 });
  for (let i = 0; i < 30; i++) w.step({ moveX: 0, moveZ: 1 });
  assert.ok(Math.abs(w.a.facing) < 0.1);
  assert.ok(Math.abs(w.a.vel.z - 7) < 0.1);
});
test('faire un petit pas de côté au dernier moment ne suffit pas contre un poing fort', () => {
  const w = arena();
  let late = false;
  for (let i = 0; i < 100 && !w.events.length; i++) {
    if (w.a.attack?.name === 'heavyPunch' && w.a.stateFrame >= 36) late = true;
    w.step(i < 16 ? press('punch', i) : NONE, late ? { moveX: 0, moveZ: 1 } : NONE);
  }
  assert.equal(w.events[0]?.type, 'hit');
});

console.log('Spéciaux, supers et ondes');
test('chaque spécial / super esquivable s’évite, avec contre dans la bonne direction', () => {
  // direction de b (à droite, regarde -x) pour chaque type d'esquive
  const DIR = { side: [0, 1], duck: [-1, 0], back: [1, 0] };
  const seen = [];
  for (const ch of CHARACTERS) {
    for (const key of ['special', 'super']) {
      const move = ch[key].move;
      const evade = move.projectile ? move.projectile.evade : move.evade;
      if (!evade) continue;
      // On cherche au moins un moment où l'esquive marche (en partant de près)
      // (près : contre possible ; une onde n'en donne jamais)
      let ok = null;
      for (let at = 1; at < 50 && ok === null; at++) {
        const w = arena({ gap: move.projectile ? 4 : 1.3, ca: ch.id });
        w.a.special = 1;
        w.a.superMeter = 100;
        const [mx, mz] = DIR[evade];
        for (let i = 0; i < 70 && !w.events.length; i++) {
          w.step({ ...NONE, [`${key}Pressed`]: i === 0 }, i >= at ? { moveX: mx, moveZ: mz, dodgePressed: i === at } : NONE);
        }
        const e = w.events[0];
        const counters = [e?.counter, e?.proj];
        if (e?.type === 'dodge' && (counters[0] || counters[1] || evade === 'side')) ok = at;
      }
      seen.push(`${ch.id}.${key}:${evade}@${ok}`);
      assert.notEqual(ok, null, `${ch.id} ${key} (${evade})`);
    }
  }
  console.log('        ', seen.join(' '));
});
test('une onde esquivée traverse sans toucher, et ne donne pas de contre', () => {
  const w = arena({ gap: 4, ca: 'melenchon' });
  w.a.special = 1;
  let at = null;
  for (let i = 0; i < 80; i++) {
    const p = w.projectiles[0];
    if (p && at === null && Math.abs(p.x - w.b.pos.x) < 2) at = i;
    w.step({ ...NONE, specialPressed: i === 0 }, at === i ? { moveX: 0, moveZ: 1, dodgePressed: true } : NONE);
  }
  assert.deepEqual(w.events.map((e) => e.type), ['dodge']);
  assert.equal(w.events[0].counter, false);
  assert.equal(w.b.health, 100);
});

console.log('Niveaux');
test('plus le niveau est facile, plus on a de temps et de marge pour esquiver', () => {
  const [hard, medium, easy] = DELAYS.map((delay) => {
    const w = arena();
    w.a.heavyDelay = delay;
    for (let i = 0; i < 30; i++) w.step(i < 16 ? press('punch', i) : NONE);
    const { move } = w.a.attack;
    return { time: move.startup, margin: M.dodgeProtection(move) };
  });
  assert.ok(hard.time < medium.time && medium.time < easy.time, JSON.stringify({ hard, medium, easy }));
  assert.ok(hard.margin < medium.margin && medium.margin < easy.margin, JSON.stringify({ hard, medium, easy }));
  assert.ok(easy.margin < M.DODGE.total);
});
test('l’entraînement passe par la vitesse des trois niveaux, de la plus lente à la plus rapide', () => {
  const real = TRAINING_LEVELS.filter((l) => l.like);
  assert.deepEqual(real.map((l) => l.like), ['Stagiaire', 'Député', 'Président']);
  assert.deepEqual(real.map((l) => l.heavyDelay), [...DELAYS].reverse());
  for (let i = 1; i < TRAINING_LEVELS.length; i++) {
    const [a, b] = [TRAINING_LEVELS[i - 1], TRAINING_LEVELS[i]];
    assert.ok(b.speed > a.speed || b.heavyDelay < a.heavyDelay, `palier ${i + 1}`);
  }
});

console.log('Coach de l’entraînement');
const HEAVY = M.MOVES.heavyPunch;
test('3 esquives = plus vite ; un raté enlève un point ; 2 ratés d’affilée = plus lent', () => {
  const tr = createTrainer();
  const ok = () => tr.onEvent({ type: 'dodge' }, HEAVY);
  const ko = () => tr.onEvent({ type: 'hit' }, HEAVY);
  ok(), ok(), ko(), ok();
  assert.equal(tr.state.level, 0);
  ok();
  assert.equal(tr.state.level, 1);
  ko();
  assert.equal(tr.state.level, 1);
  ko();
  assert.equal(tr.state.level, 0);
  ko(), ko(), ko();
  assert.equal(tr.state.level, 0);
  for (let i = 0; i < 40; i++) ok();
  assert.equal(tr.state.level, TRAINING_LEVELS.length - 1);
  assert.equal(tr.heavyDelay, DIFFICULTIES.hard.heavyDelay);
  assert.equal(tr.heaviesOnly, false);
});
test('le coach dit « trop tôt », « trop tard » ou explique quand appuyer', () => {
  // pressAt(cue, touché depuis X frames) -> appuyer ?
  const play = (pressAt) => {
    const tr = createTrainer();
    const w = arena();
    w.a.heavyDelay = tr.heavyDelay;
    let hitAgo = null;
    let pressed = false;
    for (let i = 0; i < 150; i++) {
      const cue = C.dodgeCue(w.b, w.a);
      const go = !pressed && pressAt(cue, hitAgo);
      if (go) pressed = true;
      tr.step(w.b, w.a, go);
      const move = w.a.attack?.move;
      const before = w.events.length;
      w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, dodgePressed: go });
      if (w.events.length > before) {
        tr.onEvent(w.events.at(-1), move);
        hitAgo = 0;
      } else if (hitAgo !== null) hitAgo++;
    }
    return tr.state.note;
  };
  assert.match(play((cue) => cue && cue.left > 52), /^Trop tôt/);
  assert.match(play((cue, ago) => ago === 10), /^Trop tard/);
  assert.match(play(() => false), /quand il s’élance/);
  assert.match(play((cue) => cue?.open), /^Bien esquivé/);
});
test('le temps ralentit seulement pendant que le coup arrive', () => {
  const tr = createTrainer();
  const w = arena();
  w.a.heavyDelay = tr.heavyDelay;
  const speeds = new Set();
  for (let i = 0; i < 100; i++) {
    const cue = tr.step(w.b, w.a, false);
    assert.equal(tr.state.speed, cue ? 0.5 : 1);
    speeds.add(tr.state.speed);
    w.step(i < 16 ? press('punch', i) : NONE);
  }
  assert.deepEqual([...speeds].sort(), [0.5, 1]);
});
test('la flèche du coach donne toujours un contre parfait (16 positions, poing et pied)', () => {
  const KEYS = { '→': [1, 0], '↘': [1, 1], '↓': [0, 1], '↙': [-1, 1], '←': [-1, 0], '↖': [-1, -1], '↑': [0, -1], '↗': [1, -1] };
  for (let k = 0; k < 16; k++) {
    for (const key of ['punch', 'kick']) {
      for (const arm of [1, -1]) {
        const ang = (k / 16) * Math.PI * 2;
        const w = arena();
        Object.assign(w.a.pos, { x: Math.sin(ang) * 1.6, z: Math.cos(ang) * 1.6 });
        Object.assign(w.b.pos, { x: 0, z: 0 });
        w.a.facing = ang + Math.PI;
        w.b.facing = ang;
        let dir = null;
        for (let i = 0; i < 110 && !w.events.length; i++) {
          const heavy = w.a.attack?.move.isHeavy;
          if (heavy && key === 'punch') w.a.attack.arm = arm;
          const go = heavy && !dir && w.a.attack.move.startup - w.a.stateFrame <= 6;
          if (go) dir = KEYS[dodgeArrow(w.b, w.a, { evade: w.a.attack.move.evade, arm: w.a.attack.arm })];
          w.step(i < 16 ? press(key, i) : NONE, dir ? { moveX: dir[0], moveZ: dir[1], dodgePressed: go } : NONE);
        }
        const e = w.events[0];
        assert.deepEqual([e?.type, e?.counter, e?.perfect], ['dodge', true, true], `${key} bras ${arm} position ${k}`);
      }
    }
  }
});

test('tenir la flèche dès le début, puis appuyer 0,35 s après le bon moment = contre (comme un vrai joueur)', () => {
  const KEYS = { '→': [1, 0], '↘': [1, 1], '↓': [0, 1], '↙': [-1, 1], '←': [-1, 0], '↖': [-1, -1], '↑': [0, -1], '↗': [1, -1] };
  const failed = [];
  let total = 0;
  for (let k = 0; k < 16; k++) {
    for (const key of ['punch', 'kick']) {
      for (const arm of key === 'punch' ? [1, -1] : [0]) {
        for (const delay of DELAYS) {
          const ang = (k / 16) * Math.PI * 2;
          const w = arena();
          w.a.heavyDelay = delay;
          Object.assign(w.a.pos, { x: Math.sin(ang) * 1.6, z: Math.cos(ang) * 1.6 });
          Object.assign(w.b.pos, { x: 0, z: 0 });
          w.a.facing = ang + Math.PI;
          w.b.facing = ang;
          let dir = null;
          let seen = 0;
          let green = 0;
          let arrow = null;
          for (let i = 0; i < 140 && !w.events.length; i++) {
            const heavy = w.a.attack?.move.isHeavy;
            if (heavy && key === 'punch') w.a.attack.arm = arm;
            const cue = C.dodgeCue(w.b, w.a);
            if (cue) seen++;
            // il lit la flèche 0,2 s après le début, et ne la lâche plus
            if (seen === 12) dir = KEYS[dodgeArrow(w.b, w.a, { evade: w.a.attack.move.evade, arm: w.a.attack.arm })];
            // la flèche affichée ne doit plus changer pendant qu'il la tient
            if (cue && seen > 13) {
              const now = dodgeArrow(w.b, w.a, { evade: w.a.attack.move.evade, arm: w.a.attack.arm });
              arrow ??= now;
              if (now !== arrow) failed.push(`flèche ${arrow} devenue ${now}`);
            }
            if (cue?.open) green++;
            w.step(i < 16 ? press(key, i) : NONE, { moveX: dir?.[0] ?? 0, moveZ: dir?.[1] ?? 0, dodgePressed: green === 21 });
          }
          total++;
          const e = w.events[0];
          if (e?.type !== 'dodge' || !e.counter) failed.push(`${key} bras ${arm} délai ${delay} position ${k} : ${e?.type ?? 'rien'}`);
        }
      }
    }
  }
  assert.equal(failed.length, 0, `${failed.length} ratés sur ${total} : ${failed.slice(0, 4).join(' | ')}`);
});

console.log('En ligne');
test('les commandes passent toutes', () => {
  const inp = { moveX: 1, moveZ: -0.5, jumpHeld: true, jumpPressed: false, punchPressed: true, kickPressed: false, specialPressed: true, superPressed: false, guardHeld: true, punchHeld: true, kickHeld: false, dodgePressed: true };
  assert.deepEqual(S.parseInput(S.serializeInput(inp)), inp);
});
test('la photo transporte esquive, coup fort, bras et contre', () => {
  const w = arena();
  for (let i = 0; i < 20; i++) w.step(press('punch', i));
  const g = F.createFighter({}, getCharacter('macron'));
  S.applyFighter(g, JSON.parse(JSON.stringify(S.serializeFighter(w.a))));
  assert.equal(g.attack.name, 'heavyPunch');
  assert.equal(g.attack.arm, w.a.attack.arm);
  const d = heavyVsDodge('punch', 0, 1, 5, -1);
  S.applyFighter(g, JSON.parse(JSON.stringify(S.serializeFighter(d.b))));
  assert.equal(g.state, 'dodge');
  assert.deepEqual(g.dodge, { kind: 'side', side: 1, success: true });
  assert.ok(g.counterTimer > 0);
});
test('une photo incomplète ne casse pas l’esquive', () => {
  const g = F.createFighter({}, getCharacter('macron'));
  S.applyFighter(g, { p: [0, 0, 0], st: 'dodge', sf: 3, d: ['nimporte', 'quoi'] });
  assert.deepEqual(g.dodge, { kind: 'side', side: 0, success: false });
});

console.log(`\n${passed} tests réussis`);
await server.close();
process.exit(process.exitCode ?? 0);
