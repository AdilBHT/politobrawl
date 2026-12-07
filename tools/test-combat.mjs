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
const P = await server.ssrLoadModule('/src/render/fightPoses.js');
const V = await server.ssrLoadModule('/src/render/fighterView.js');
const THREE = await server.ssrLoadModule('three');
const Cam = await server.ssrLoadModule('/src/render/cameraMath.js');
const { DIFFICULTIES, createBot } = await server.ssrLoadModule('/src/ai/bot.js');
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
    w.step(i < 16 ? press('punch', i) : NONE, { moveX: 0, moveZ: frame >= 8 ? 1 : 0, dodgePressed: frame === 16 });
  }
  assert.deepEqual([w.events[0].type, w.events[0].counter], ['dodge', true]);
});
test('esquiver avant même qu’il commence = touché, et puni (+25 %)', () => {
  const w = arena();
  for (let i = 0; i < 90 && !w.events.length; i++) w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, dodgePressed: i === 0 });
  assert.equal(w.events[0].type, 'hit');
  assert.equal(100 - w.b.health, Math.round(M.MOVES.heavyPunch.damage * M.DODGE.punish));
});
test('réagir au PREMIER mouvement n’est jamais trop tôt (dès 0,2 s, personne ne réagit plus vite)', () => {
  // Le compte commence quand l'attaquant appuie sur son bouton, avant même de bouger.
  const earliest = {};
  for (const key of ['punch', 'kick']) {
    for (const delay of DELAYS) {
      let first = null;
      let last = null;
      for (let at = 0; at < 70; at++) {
        const w = arena();
        w.a.heavyDelay = delay;
        for (let i = 0; i < 120 && !w.events.length; i++) w.step(i < 16 ? press(key, i) : NONE, { ...NONE, dodgePressed: i === at });
        if (w.events[0]?.type === 'dodge') {
          first ??= at;
          // une fois que ça marche, ça marche sans interruption jusqu'à l'impact
          if (last !== null) assert.equal(at, last + 1, `${key} ${delay} : trou à ${at}`);
          last = at;
        }
      }
      earliest[`${key}+${delay}`] = `${first} à ${last}`;
      assert.ok(first <= 12, `${key}, délai ${delay} : il faut attendre ${first} frames`);
    }
  }
  console.log('         esquive réussie si on appuie entre les frames :', JSON.stringify(earliest));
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
test('pas de temps mort : on peut esquiver dès qu’il arme son coup, à tous les niveaux', () => {
  for (const name of ['heavyPunch', 'heavyKick']) {
    for (const delay of DELAYS) {
      const move = { ...M.MOVES[name], startup: M.MOVES[name].startup + delay, slow: delay };
      assert.ok(M.dodgeOpensAt(move) <= 2, `${name}, délai ${delay} : ${M.dodgeOpensAt(move)}`);
    }
  }
  for (const key of ['punch', 'kick']) {
    const w = arena();
    let first = null;
    for (let i = 0; i < 60 && first === null; i++) {
      if (C.dodgeCue(w.b, w.a)?.open) first = w.a.stateFrame;
      else w.step(i < 16 ? press(key, i) : NONE);
    }
    assert.equal(first, M.dodgeOpensAt(w.a.attack.move), key);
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
          for (let at = 1; at < 60; at++) {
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
  // appui pendant que le coup arrive = à temps ; appui avant même qu'il commence = trop tôt
  for (const [at, want, type] of [[20, 'good', 'dodge'], [2, 'bad', 'hit']]) {
    const w = arena();
    let result = null;
    for (let i = 0; i < 110 && !w.events.length; i++) {
      w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, dodgePressed: i === at });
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
test('charge courte : entre 0,4 et 0,7 s selon le niveau, et plus longue si c’est facile', () => {
  for (const name of ['heavyPunch', 'heavyKick']) {
    const times = DELAYS.map((delay) => (M.MOVES[name].startup + delay) / 60);
    assert.ok(times[0] >= 0.4 && times.at(-1) <= 0.7, `${name} : ${times.map((x) => x.toFixed(2))}`);
    assert.ok(times[0] < times[1] && times[1] < times[2]);
  }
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
  for (let i = 0; i < 90; i++) w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, punchPressed: i === 20 });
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
    if (w.a.attack?.name === 'heavyPunch' && w.a.stateFrame >= M.MOVES.heavyPunch.startup - 3) g = true;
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
    if (w.a.attack?.name === 'heavyPunch' && w.a.stateFrame >= M.MOVES.heavyPunch.startup - 6) late = true;
    w.step(i < 16 ? press('punch', i) : NONE, late ? { moveX: 0, moveZ: 1 } : NONE);
  }
  assert.equal(late, true); // (le pas de côté a bien eu lieu)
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

console.log('Endurance');
const ST = M.STAMINA;
test('chaque action coûte le bon prix', () => {
  const quick = arena({ gap: 4 });
  quick.step({ ...NONE, punchPressed: true });
  assert.equal(quick.a.stamina, 100 - ST.quick);
  const heavy = arena({ gap: 4 });
  for (let i = 0; i < 14; i++) heavy.step(press('punch', i));
  assert.equal(heavy.a.attack.name, 'heavyPunch');
  assert.equal(heavy.a.stamina, 100 - ST.heavy); // (et pas le prix du coup rapide en plus)
  const dodge = arena({ gap: 4 });
  dodge.step({ ...NONE, dodgePressed: true });
  assert.equal(dodge.a.stamina, 100 - ST.dodge);
});
test('une esquive réussie ne coûte rien, une parfaite redonne du souffle', () => {
  const plain = heavyVsDodge('punch', 0, 0);
  assert.equal(plain.hit.type, 'dodge');
  assert.equal(plain.b.stamina, 100);
  // même chose en partant de peu d'endurance
  for (const [z, gain] of [[0, 0], [1, ST.perfectGain]]) {
    const w = arena();
    let pressed = false;
    w.b.staminaDelay = 9999;
    w.b.stamina = 40;
    for (let i = 0; i < 90 && !w.events.length; i++) {
      w.b.staminaDelay = 9999; // (pas de remontée pendant le test)
      if (w.a.attack?.move.isHeavy) w.a.attack.arm = -1;
      const go = !pressed && w.a.attack?.move.isHeavy && w.a.attack.move.startup - w.a.stateFrame <= 5;
      if (go) pressed = true;
      w.step(i < 16 ? press('punch', i) : NONE, { moveX: 0, moveZ: pressed ? z : 0, dodgePressed: !!go });
    }
    assert.equal(w.events[0].type, 'dodge');
    assert.equal(Math.round(w.b.stamina), 40 + gain);
  }
});
test('une esquive réussie avec ses derniers points ne laisse pas à bout de souffle', () => {
  const w = arena();
  let pressed = false;
  for (let i = 0; i < 90 && !w.events.length; i++) {
    if (!pressed) Object.assign(w.b, { stamina: 5, staminaDelay: 9 });
    const go = !pressed && w.a.attack?.move.isHeavy && w.a.attack.move.startup - w.a.stateFrame <= 15;
    if (go) pressed = true;
    w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, dodgePressed: !!go });
    if (go) assert.equal(w.b.exhausted, true);
  }
  assert.equal(w.events[0].type, 'dodge');
  assert.deepEqual([w.b.exhausted, w.b.stamina], [false, 5]);
});
test('même à bout de souffle, esquiver au bon moment marche et donne un contre', () => {
  for (const key of ['punch', 'kick']) {
    for (const lead of [4, 12, 22]) {
      const w = arena();
      let pressed = false;
      for (let i = 0; i < 90 && !w.events.length; i++) {
        Object.assign(w.b, { stamina: 0, exhausted: true, staminaDelay: 9 });
        if (w.a.attack?.move.isHeavy && key === 'punch') w.a.attack.arm = -1;
        const go = !pressed && w.a.attack?.move.isHeavy && w.a.attack.move.startup - w.a.stateFrame <= lead;
        if (go) {
          pressed = true;
          assert.equal(C.dodgeCue(w.b, w.a).open, true);
        }
        const dir = key === 'punch' ? { moveX: 0, moveZ: 1 } : { moveX: -1, moveZ: 0 };
        w.step(i < 16 ? press(key, i) : NONE, { ...(pressed ? dir : NONE), dodgePressed: !!go });
      }
      assert.deepEqual([w.events[0].type, w.events[0].counter], ['dodge', true], `${key} ${lead}`);
    }
  }
});
test('à bout de souffle : plus lent, coups plus faibles, pas de coup fort', () => {
  const w = arena({ gap: 5 });
  let frames = 0;
  while (!w.a.exhausted && frames < 1200) w.step({ ...NONE, punchPressed: frames++ % 6 === 0 });
  assert.ok(w.a.exhausted, 'jamais épuisé');
  // pas de coup fort
  for (let i = 0; i < 30; i++) w.step(NONE);
  w.a.exhausted = true;
  for (let i = 0; i < 20; i++) {
    w.step(press('punch', i));
    assert.notEqual(w.a.attack?.name, 'heavyPunch');
    w.a.exhausted = true;
  }
  // dégâts réduits
  const hit = arena({ gap: 1.2 });
  Object.assign(hit.a, { stamina: 0, exhausted: true, staminaDelay: 60 });
  hit.step({ ...NONE, punchPressed: true });
  for (let i = 0; i < 15; i++) hit.step();
  assert.equal(100 - hit.b.health, Math.round(M.MOVES.punch.damage * ST.damage));
  // vitesse réduite (loin de l'adversaire)
  const run = arena({ gap: 8 });
  for (let i = 0; i < 20; i++) {
    Object.assign(run.a, { stamina: 0, exhausted: true, staminaDelay: 60 });
    run.step({ moveX: 0, moveZ: 1 });
  }
  assert.ok(Math.abs(run.a.vel.z - 7 * ST.speed) < 0.1);
});
// Suit un rythme : `hits` coups rapides d'affilée, puis `pause` frames sans frapper.
// Renvoie le temps (s) avant d'être à bout de souffle (au plus 30 s).
function rhythm(hits, pause, touching = true) {
  const w = arena({ gap: touching ? 1.2 : 5 });
  let n = 0;
  let rest = 0;
  for (let i = 0; i < 1800; i++) {
    Object.assign(w.b, { health: 100, stamina: 100, exhausted: false });
    // (l'adversaire reste en place et debout, pour mesurer seulement le rythme)
    if (touching && w.b.state !== 'free') F.setState(w.b, 'free');
    if (touching) Object.assign(w.b.pos, { x: w.a.pos.x + 1.2, y: 0, z: w.a.pos.z });
    if (touching) Object.assign(w.b, { onGround: true, vel: { x: 0, y: 0, z: 0 } });
    let go = false;
    if (rest > 0) rest--;
    else if (i % 4 === 0) go = true;
    const before = w.a.attack;
    w.step({ ...NONE, punchPressed: go });
    if (w.a.attack && w.a.attack !== before && ++n === hits) {
      n = 0;
      rest = 19 + pause; // (la fin du dernier coup, puis la pause)
    }
    if (w.a.exhausted) return i / 60;
  }
  return 30;
}
test('un bon rythme (combo de 3, courte pause) peut durer longtemps', () => {
  for (const touching of [true, false]) {
    const time = rhythm(3, 45, touching); // 0,75 s de pause
    assert.ok(time >= 12, `touching ${touching} : épuisé après ${time.toFixed(1)} s`);
  }
});
test('taper dans le vide sans aucune pause épuise vite, mais pas tout de suite (2 à 5 s)', () => {
  // (dans le vide : en vrai, un combo de 3 coups met l'adversaire au sol et oblige à faire une pause)
  const time = rhythm(999, 0, false);
  assert.ok(time >= 2 && time <= 5, `épuisé après ${time.toFixed(1)} s`);
});
test('les 3 coups d’un combo sont au prix normal, puis le prix monte, puis une pause le remet', () => {
  const w = arena({ gap: 5 });
  const costs = [];
  let last = null;
  for (let i = 0; i < 200 && costs.length < 6; i++) {
    w.step({ ...NONE, punchPressed: i % 4 === 0 });
    if (w.a.attack && w.a.attack !== last) costs.push((last = w.a.attack).cost);
  }
  const q = ST.quick;
  assert.deepEqual(costs, [q, q, q, q + ST.flurryStep, q + 2 * ST.flurryStep, q + 3 * ST.flurryStep]);
  for (let i = 0; i < 80; i++) w.step();
  w.step({ ...NONE, punchPressed: true });
  assert.equal(w.a.attack.cost, q);
});
test('souffler redonne de l’endurance : fini d’être épuisé en environ 2 s', () => {
  const w = arena({ gap: 5 });
  F.spendStamina(w.a, 999);
  assert.ok(w.a.exhausted);
  let frames = 0;
  while (w.a.exhausted && frames < 600) {
    w.step();
    frames++;
  }
  assert.ok(frames > 60 && frames < 150, `${(frames / 60).toFixed(1)} s`);
});
test('en garde, l’endurance ne remonte pas ; mains baissées, oui', () => {
  const gain = (guardHeld) => {
    const w = arena({ gap: 5 });
    w.a.stamina = 20;
    for (let i = 0; i < 60; i++) w.step({ ...NONE, guardHeld });
    return w.a.stamina - 20;
  };
  assert.ok(gain(true) < 1, String(gain(true)));
  assert.ok(gain(false) > 15, String(gain(false)));
});

console.log('Usure de la garde');
test('bloquer coûte de l’endurance, et bien plus contre un coup fort', () => {
  const quick = arena();
  for (let i = 0; i < 30 && !quick.events.length; i++) quick.step({ ...NONE, punchPressed: i === 12 }, { ...NONE, guardHeld: true });
  assert.equal(quick.events[0].type, 'block');
  assert.equal(quick.b.stamina, 100 - ST.blockQuick);
  const heavy = arena();
  for (let i = 0; i < 100 && !heavy.events.length; i++) heavy.step(i < 16 ? press('punch', i) : NONE, { ...NONE, guardHeld: true });
  assert.equal(heavy.events[0].type, 'block');
  assert.equal(heavy.b.stamina, 100 - ST.blockHeavy);
});
test('sans endurance, la garde cède (et jamais tant qu’il en reste assez)', () => {
  for (const [stamina, want] of [[ST.blockHeavy - 1, 'guardbreak'], [ST.blockHeavy + 20, 'block']]) {
    const w = arena();
    for (let i = 0; i < 100 && !w.events.length; i++) {
      Object.assign(w.b, { stamina, staminaDelay: 60 });
      w.step(i < 16 ? press('punch', i) : NONE, { ...NONE, guardHeld: true });
    }
    assert.equal(w.events[0].type, want, `endurance ${stamina}`);
    assert.equal(w.b.exhausted, want === 'guardbreak');
  }
});
test('rester en garde ne suffit plus : 4 coups forts la cassent, même très espacés', () => {
  for (const every of [120, 300]) {
  const w = arena();
  let broken = 0;
  for (let i = 0; i < 2400 && !broken; i++) {
    w.b.health = 100;
    Object.assign(w.a, { stamina: 100, exhausted: false });
    const n = i % every;
    w.step(n < 16 ? press('punch', n) : { moveX: w.b.pos.x - w.a.pos.x > 1.6 ? 1 : 0, moveZ: 0 }, { ...NONE, guardHeld: true });
    if (w.events.some((e) => e.type === 'guardbreak')) broken = w.events.length;
  }
  assert.equal(broken, 4, `un coup toutes les ${every / 60} s : cassée au ${broken}e coup`);
  }
});

console.log('Feintes (désactivées dans le jeu)');
test('par défaut : appuyer sur Garde pendant un coup fort ne l’annule pas', () => {
  assert.equal(M.FEINT.enabled, false);
  for (const key of ['punch', 'kick']) {
    const w = arena();
    for (let i = 0; i < 90 && !w.events.length; i++) {
      w.step(i < 16 ? press(key, i) : { ...NONE, guardHeld: true });
    }
    assert.equal(w.a.feints, 0);
    assert.equal(w.events[0]?.type, 'hit');
  }
});
// a arme un coup fort et le feinte à la frame `at` ; b appuie sur Esquive à la frame `dodgeAt`
function feint(key, at, dodgeAt = null, delay = 0) {
  M.FEINT.enabled = true;
  const w = arena();
  w.a.heavyDelay = delay;
  let guard = 0;
  let pressed = false;
  for (let i = 0; i < 120; i++) {
    const frame = w.a.attack?.move.isHeavy ? w.a.stateFrame : -1;
    if (frame >= at && !guard) guard = 5;
    const go = !pressed && dodgeAt !== null && frame >= dodgeAt;
    if (go) pressed = true;
    w.step(guard > 1 ? { ...NONE, guardHeld: true } : i < 14 ? press(key, i) : NONE, { ...NONE, dodgePressed: go });
    if (guard > 1) guard--;
    if (guard === 1 && w.a.feints) break;
  }
  M.FEINT.enabled = false;
  return w;
}
test('(si on les réactive) Garde pendant qu’on arme = coup annulé, rien ne touche', () => {
  for (const key of ['punch', 'kick']) {
    for (const delay of DELAYS) {
      const { startup } = M.MOVES[key === 'punch' ? 'heavyPunch' : 'heavyKick'];
      for (const at of [8, startup + delay - M.FEINT.last - 1]) {
        const w = feint(key, at, null, delay);
        assert.equal(w.a.feints, 1, `${key} ${delay} ${at}`);
        for (let i = 0; i < 60; i++) w.step();
        assert.deepEqual(w.events, []);
        assert.equal(w.b.health, 100);
      }
    }
  }
});
test('(si on les réactive) trop tard pour feinter : le coup part quand même', () => {
  const w = feint('punch', M.MOVES.heavyPunch.startup - M.FEINT.last + 1);
  assert.equal(w.a.feints, 0);
  assert.equal(w.events[0]?.type, 'hit');
});
test('(si on les réactive) une feinte coûte plus cher que le coup fort seul', () => {
  const w = feint('punch', 12);
  assert.ok(w.a.stamina <= 100 - ST.heavy - ST.feint + 1, String(w.a.stamina));
});
test('l’ordi ne feinte jamais, à aucun niveau, et ses coups forts partent bien', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    let heavies = 0;
    let finished = 0;
    for (let round = 0; round < 8; round++) {
      const w = arena({ gap: 3 });
      const bot = createBot(level);
      w.a.heavyDelay = bot.heavyDelay;
      let last = null;
      for (let i = 0; i < 60 * 40; i++) {
        Object.assign(w.b, { health: 100, stamina: 100, exhausted: false });
        const attack = w.a.attack?.move.isHeavy ? w.a.attack : null;
        if (attack && attack !== last) {
          last = attack;
          heavies++;
        }
        if (attack && w.a.stateFrame === attack.move.startup + 1) finished++;
        w.step(bot.think(w.a, w.b, w.projectiles), NONE);
      }
      assert.equal(w.a.feints, 0, level);
    }
    assert.ok(heavies > 60, `${level} : ${heavies} coups forts`);
    assert.ok(finished > heavies * 0.95, `${level} : ${finished} sur ${heavies} vont au bout`);
  }
});

console.log('Fluidité des coups forts');
// Suit le pied (ou le poing) image par image avec le vrai affichage, sans le déplacement du perso.
function limbSpeeds(key, delay, backing, style = null, leg = 1) {
  const realNow = performance.now;
  let clock = 1000;
  performance.now = () => clock;
  try {
    const scene = new THREE.Scene();
    const w = arena({ gap: 2.2 });
    w.a.heavyDelay = delay;
    const view = V.createFighterView(scene);
    view.setCharacter(w.a.char);
    const speeds = [];
    const advance = [];
    let last = null;
    for (let i = 0; i < 100; i++) {
      w.step(i < 14 ? press(key, i) : NONE, backing ? { moveX: 0.45, moveZ: 0 } : NONE);
      if (style && w.a.attack?.move.isHeavy) Object.assign(w.a.attack, { style, leg });
      clock += 1000 / 60;
      view.update(w.a, 1);
      scene.updateMatrixWorld(true);
      if (!w.a.attack?.move.isHeavy) continue;
      const g = view.figure;
      const limb = key === 'kick' ? g.legs.find((l) => l.side === w.a.attack.leg).foot : g.arms.find((m) => m.side === w.a.attack.arm).hand;
      const pos = limb.getWorldPosition(new THREE.Vector3());
      pos.x -= w.a.pos.x;
      if (last) {
        speeds.push({ frame: w.a.stateFrame, v: pos.distanceTo(last.pos), windup: w.a.stateFrame <= w.a.attack.move.startup });
        advance.push(w.a.pos.x - last.x);
      }
      last = { pos, x: w.a.pos.x };
    }
    return { speeds, advance };
  } finally {
    performance.now = realNow;
  }
}
test('coups forts : le membre ne se fige jamais, ne saute pas, et le perso n’avance pas par à-coups', () => {
  const cases = [['punch', null, 1], ...M.KICK_STYLES.heavyKick.flatMap((s) => [['kick', s, 1], ['kick', s, -1]])];
  for (const [key, style, leg] of cases) {
    for (const delay of DELAYS) {
      for (const backing of [false, true]) {
        const name = `${key} ${style ?? ''} ${leg}, délai ${delay}, adversaire ${backing ? 'qui recule' : 'immobile'}`;
        const { speeds, advance } = limbSpeeds(key, delay, backing, style, leg);
        let run = 0;
        for (const s of speeds.filter((x) => x.windup && x.frame > 2)) {
          run = s.v < 0.008 ? run + 1 : 0;
          assert.ok(run <= 3, `${name} : figé à l'image ${s.frame}`);
        }
        const top = Math.max(...speeds.map((s) => s.v));
        assert.ok(top < 0.4, `${name} : saut de ${top.toFixed(2)} m en une image`);
        // à-coup = il avançait, s'arrête net, puis repart
        for (let i = 2; i < advance.length; i++) {
          const stutter = advance[i - 2] > 0.03 && advance[i - 1] < 0.005 && advance[i] > 0.03;
          assert.ok(!stutter, `${name} : à-coup à l'image ${i}`);
        }
      }
    }
  }
});
test('les courbes passent par les poses clés, sans jamais les dépasser ni sauter', () => {
  const keys = [[0, { a: 0 }], [10, { a: 1 }], [16, { a: -2 }], [20, { a: -2 }], [40, { a: 0 }]];
  for (const [frame, v] of keys) assert.ok(Math.abs(P.followKeys(keys, frame).a - v.a) < 1e-9);
  let prev = null;
  for (let x = -2; x <= 45; x += 0.05) {
    const { a } = P.followKeys(keys, x);
    assert.ok(a <= 1 + 1e-9 && a >= -2 - 1e-9, `${x} : ${a}`);
    if (prev !== null) assert.ok(Math.abs(a - prev) < 0.06, `saut à ${x.toFixed(2)}`);
    prev = a;
  }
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
      const go = !pressed && pressAt(cue, hitAgo, i);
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
  assert.match(play((cue, ago, i) => i === 1), /^Trop tôt/);
  assert.match(play((cue, ago) => ago === 10), /^Trop tard/);
  assert.match(play(() => false), /dès qu’il arme/);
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

console.log('Caméras');
const KEYS8 = { '→': [1, 0], '↘': [1, 1], '↓': [0, 1], '↙': [-1, 1], '←': [-1, 0], '↖': [-1, -1], '↑': [0, -1], '↗': [1, -1] };
test('caméra télé : les directions ne changent pas ; écran -> arène -> écran revient au même', () => {
  for (const [x, z] of Object.values(KEYS8)) {
    const tv = Cam.screenToWorld(x, z, Cam.TV_YAW);
    assert.ok(Math.hypot(tv.x - x, tv.z - z) < 1e-9);
    for (let yaw = -4; yaw < 7; yaw += 0.37) {
      const w = Cam.screenToWorld(x, z, yaw);
      const back = Cam.worldToScreen(w.x, w.z, yaw);
      assert.ok(Math.hypot(back.x - x, back.z - z) < 1e-9);
      assert.ok(Math.abs(Math.hypot(w.x, w.z) - Math.hypot(x, z)) < 1e-9);
    }
  }
});
test('caméra épaule : haut = vers l’adversaire, droite = à droite du perso', () => {
  for (let k = 0; k < 16; k++) {
    const yaw = (k / 16) * Math.PI * 2;
    const up = Cam.screenToWorld(0, -1, yaw);
    assert.ok(Math.hypot(up.x - Math.sin(yaw), up.z - Math.cos(yaw)) < 1e-9);
    // la gauche d'un perso qui regarde vers yaw est (cos yaw, -sin yaw)
    const right = Cam.screenToWorld(1, 0, yaw);
    assert.ok(Math.hypot(right.x + Math.cos(yaw), right.z - Math.sin(yaw)) < 1e-9);
  }
});
test('caméra épaule : tenir « droite » tourne autour de l’adversaire sans s’en éloigner', () => {
  const w = arena({ gap: 2 });
  let yaw = Math.PI / 2;
  let turned = 0;
  let last = yaw;
  let far = 0;
  for (let i = 0; i < 180; i++) {
    const { x, z } = Cam.screenToWorld(1, 0, Cam.controlYaw(yaw, w.a.pos, w.b.pos));
    w.step({ moveX: x, moveZ: z });
    const wanted = Cam.bearingTo(w.a.pos, w.b.pos);
    yaw = Cam.turnYaw(yaw, wanted, 1 / 60);
    turned += Math.abs(F.angleDiff(last, yaw));
    last = yaw;
    far = Math.max(far, Math.hypot(w.a.pos.x - w.b.pos.x, w.a.pos.z - w.b.pos.z));
  }
  assert.ok(turned > Math.PI, `tourné de ${((turned * 180) / Math.PI).toFixed(0)}°`);
  assert.ok(far < 2.6, `éloigné jusqu'à ${far.toFixed(1)} m`);
});
test('caméra épaule : la flèche du coach, tenue dès le début, donne un contre (16 positions)', () => {
  const failed = [];
  let total = 0;
  for (let k = 0; k < 16; k++) {
    for (const [key, arm] of [['punch', 1], ['punch', -1], ['kick', 0]]) {
      for (const delay of DELAYS) {
        const ang = (k / 16) * Math.PI * 2;
        const w = arena();
        w.a.heavyDelay = delay;
        Object.assign(w.a.pos, { x: Math.sin(ang) * 1.6, z: Math.cos(ang) * 1.6 });
        Object.assign(w.b.pos, { x: 0, z: 0 });
        w.a.facing = ang + Math.PI;
        w.b.facing = ang;
        let yaw = ang;
        let dir = null;
        let seen = 0;
        for (let i = 0; i < 120 && !w.events.length; i++) {
          const heavy = w.a.attack?.move.isHeavy;
          if (heavy && key === 'punch') w.a.attack.arm = arm;
          if (heavy) seen++;
          const up = Cam.controlYaw(yaw, w.b.pos, w.a.pos);
          if (seen === 4) dir = KEYS8[dodgeArrow(w.b, w.a, { evade: w.a.attack.move.evade, arm: w.a.attack.arm }, up)];
          const move = dir ? Cam.screenToWorld(dir[0], dir[1], up) : { x: 0, z: 0 };
          w.step(i < 16 ? press(key, i) : NONE, { moveX: move.x, moveZ: move.z, dodgePressed: seen === 20 });
          yaw = Cam.turnYaw(yaw, Cam.bearingTo(w.b.pos, w.a.pos), 1 / 60);
        }
        total++;
        const e = w.events[0];
        if (e?.type !== 'dodge' || !e.counter) failed.push(`${key} ${arm} délai ${delay} position ${k} : ${e?.type} ${e?.counter}`);
      }
    }
  }
  assert.equal(failed.length, 0, `${failed.length} ratés sur ${total} : ${failed.slice(0, 4).join(' | ')}`);
});
test('caméra épaule : si l’adversaire passe derrière nous, les commandes ne s’inversent pas d’un coup', () => {
  const me = { x: 0, z: 0 };
  let last = null;
  for (let a = -Math.PI; a <= Math.PI; a += 0.02) {
    const opp = { x: Math.sin(a) * 2, z: Math.cos(a) * 2 };
    const up = Cam.controlYaw(0, me, opp);
    if (Math.abs(a) < 0.6) assert.ok(Math.abs(up - a) < 1e-6); // devant : on vise l'adversaire
    if (Math.abs(a) > 1.25) assert.ok(Math.abs(up) < 1e-6); // derrière : on suit la caméra
    if (last !== null) assert.ok(Math.abs(up - last) < 0.12, `saut à ${a.toFixed(2)}`);
    last = up;
  }
});
test('caméra épaule : elle tourne sans à-coups et prend le chemin le plus court', () => {
  let yaw = 3;
  for (let i = 0; i < 120; i++) {
    const next = Cam.turnYaw(yaw, -3, 1 / 60);
    assert.ok(next >= yaw && next - yaw <= 4 / 60 + 1e-9);
    yaw = next;
  }
  assert.ok(Math.abs(F.angleDiff(yaw, -3)) < 0.02);
});
test('caméra épaule : on voit toujours les deux combattants, et notre tête ne cache pas l’adversaire', () => {
  const problems = [];
  let checked = 0;
  // Vraies têtes de carnaval, cheveux compris (mesurées dans le jeu) : y = milieu,
  // r = demi-largeur, top = sommet. Cas difficiles : grosse tête devant petit perso,
  // grand devant petit, petit devant grand.
  const SIZES = {
    lepen: { y: 1.61, r: 0.55, top: 2.15 },
    bardella: { y: 1.9, r: 0.32, top: 2.38 },
    macron: { y: 1.73, r: 0.45, top: 2.27 },
    attal: { y: 1.54, r: 0.37, top: 2.11 },
  };
  const duels = [['lepen', 'attal'], ['bardella', 'attal'], ['macron', 'macron'], ['attal', 'bardella'], ['lepen', 'lepen']];
  for (const [mine_, his_] of duels) for (const aspect of [16 / 9, 812 / 375]) {
    const sizes = [SIZES[mine_], SIZES[his_]];
    const cam = new THREE.PerspectiveCamera(58, aspect, 0.1, 200);
    for (const [mx, mz] of [[0, 0], [9.5, 0], [0, -9.5], [9.5, 9.5], [-9.5, 9.5], [-9.5, -9.5]]) {
      for (const dist of [1, 1.4, 2, 3.5, 6, 10]) {
        for (let k = 0; k < 12; k++) {
          const yaw = (k / 12) * Math.PI * 2;
          const me = { x: mx, z: mz };
          const opp = { x: mx + Math.sin(yaw) * dist, z: mz + Math.cos(yaw) * dist };
          if (Math.abs(opp.x) > 9.5 || Math.abs(opp.z) > 9.5) continue;
          checked++;
          const pose = Cam.shoulderPose(me, opp, yaw);
          cam.position.set(pose.position.x, pose.position.y, pose.position.z);
          cam.lookAt(pose.target.x, pose.target.y, pose.target.z);
          cam.updateMatrixWorld(true);
          const name = `${mine_} contre ${his_}, (${mx}, ${mz}) distance ${dist}, angle ${k * 30}°, écran ${aspect.toFixed(1)}`;
          for (const [who, p, size] of [['moi', me, sizes[0]], ['adversaire', opp, sizes[1]]]) {
            for (const h of [0.1, size.top]) {
              const v = new THREE.Vector3(p.x, h, p.z).project(cam);
              // (nos pieds peuvent dépasser un peu en bas)
              const low = who === 'moi' && h < 1 ? -1.25 : -0.98;
              if (Math.abs(v.x) > 0.98 || v.y > 0.98 || v.y < low || v.z > 1) problems.push(`${name} : ${who} hors champ (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
            }
          }
          // Les deux têtes ne doivent presque pas se superposer
          const heads = [me, opp].map((p, i) => {
            const center = new THREE.Vector3(p.x, sizes[i].y, p.z);
            return { dir: center.clone().sub(cam.position).normalize(), size: Math.asin(sizes[i].r / center.distanceTo(cam.position)) };
          });
          const gap = heads[0].dir.angleTo(heads[1].dir);
          const overlap = heads[0].size + heads[1].size - gap;
          if (overlap > heads[1].size * 0.7) problems.push(`${name} : sa tête est cachée à ${Math.round((100 * overlap) / (2 * heads[1].size))} %`);
          // Son corps et ses bras non plus ne doivent pas disparaître derrière nous.
          // (Dans un coin, la caméra est bloquée : on ne vérifie que le milieu de l'arène.)
          if (mx || mz) continue;
          const balls = (p, size) => [[size.y, size.r], [1, 0.3], [0.75, 0.28], [0.4, 0.2]].map(([y, r]) => ({ c: new THREE.Vector3(p.x, y, p.z), r }));
          const mine = balls(me, sizes[0]);
          const isHidden = (point) => {
            const line = new THREE.Line3(cam.position.clone(), point);
            return mine.some(({ c, r }) => line.closestPointToPoint(c, true, new THREE.Vector3()).distanceTo(c) < r);
          };
          const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw)); // droite de l'écran
          const up = new THREE.Vector3(0, 1, 0);
          const points = balls(opp, sizes[1]).flatMap(({ c, r }) => Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return c.clone().addScaledVector(right, Math.cos(a) * r * 0.8).addScaledVector(up, Math.sin(a) * r * 0.8);
          }));
          const part = points.filter(isHidden).length / points.length;
          if (part > 0.2) problems.push(`${name} : adversaire caché à ${Math.round(part * 100)} %`);
          for (const s of [-1, 1]) {
            // le poing armé sur le côté : épaule, coude, main
            const arm = [[0.3, 1.1], [0.45, 1.15], [0.6, 1.2]].map(([d, y]) => new THREE.Vector3(opp.x, y, opp.z).addScaledVector(right, s * d));
            if (arm.every(isHidden)) problems.push(`${name} : son bras ${s < 0 ? 'gauche' : 'droit'} (à l'écran) est caché`);
          }
        }
      }
    }
  }
  console.log(`         ${checked} situations vérifiées`);
  const kinds = {};
  for (const p of problems) {
    const kind = p.replace(/^.*? : /, '').replace(/[-0-9.,()% ]+/g, ' ').trim();
    kinds[kind] = (kinds[kind] ?? 0) + 1;
  }
  assert.equal(problems.length, 0, `${problems.length} problèmes ${JSON.stringify(kinds)} : ${problems.slice(0, 6).join(' | ')}`);
});

test('caméra télé : têtes toujours dans l’image, et l’un cache l’autre moins souvent qu’avec l’ancienne caméra', () => {
  // Mêmes têtes que ci-dessus. L'ancienne caméra (fixe, inclinée de 26°) cachait une tête à plus
  // de 50 % dans 270 situations de près ; la nouvelle descend plus bas, mais monte quand il le faut.
  const SIZES = {
    lepen: { y: 1.61, r: 0.55, top: 2.15 },
    bardella: { y: 1.9, r: 0.32, top: 2.38 },
    macron: { y: 1.73, r: 0.45, top: 2.27 },
    attal: { y: 1.54, r: 0.37, top: 2.11 },
  };
  const duels = [['lepen', 'attal'], ['bardella', 'attal'], ['macron', 'macron'], ['attal', 'bardella'], ['lepen', 'lepen']];
  const zoomOf = (d) => Math.max(0.66, Math.min(1.25, 0.66 + (d - 1.5) * 0.09)); // comme dans main.js
  let hidden = 0;
  let checked = 0;
  const problems = [];
  for (const aspect of [16 / 9, 812 / 375]) {
    const cam = new THREE.PerspectiveCamera(50, aspect, 0.1, 200);
    const base = aspect > 2 ? 0.8 : 1; // téléphone à l'horizontale : plus près (scene.js)
    for (const [a_, b_] of duels) for (const [mx, mz] of [[0, 0], [6, 0], [0, -8], [0, 8], [-7, 7]]) for (const dist of [1, 1.4, 2, 3, 5, 8]) {
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        const a = { x: mx - (Math.sin(ang) * dist) / 2, z: mz - (Math.cos(ang) * dist) / 2 };
        const b = { x: mx + (Math.sin(ang) * dist) / 2, z: mz + (Math.cos(ang) * dist) / 2 };
        if ([a, b].some((p) => Math.abs(p.x) > 9.5 || Math.abs(p.z) > 9.5)) continue;
        checked++;
        const pose = Cam.tvPose({ x: mx, z: mz }, zoomOf(dist) * base, Cam.tvRaise(a, b));
        cam.position.set(pose.position.x, pose.position.y, pose.position.z);
        cam.lookAt(pose.target.x, pose.target.y, pose.target.z);
        cam.updateMatrixWorld(true);
        const sizes = [SIZES[a_], SIZES[b_]];
        const name = `${a_} contre ${b_}, (${mx}, ${mz}) distance ${dist}, angle ${k * 15}°, écran ${aspect.toFixed(1)}`;
        [a, b].forEach((p, i) => {
          const v = new THREE.Vector3(p.x, sizes[i].top, p.z).project(cam);
          if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) problems.push(`${name} : tête hors de l'image`);
        });
        if (dist > 3) continue;
        const heads = [a, b].map((p, i) => {
          const c = new THREE.Vector3(p.x, sizes[i].y, p.z);
          const d = c.distanceTo(cam.position);
          return { dir: c.clone().sub(cam.position).normalize(), size: Math.asin(sizes[i].r / d), d };
        });
        const back = heads[0].d > heads[1].d ? heads[0] : heads[1];
        const overlap = heads[0].size + heads[1].size - heads[0].dir.angleTo(heads[1].dir);
        if (overlap > back.size) hidden++; // plus de la moitié de la tête de derrière
      }
    }
  }
  console.log(`         ${checked} situations vérifiées, tête cachée à plus de 50 % : ${hidden} (ancienne caméra : 270)`);
  assert.equal(problems.length, 0, `${problems.length} problèmes : ${problems.slice(0, 6).join(' | ')}`);
  assert.ok(hidden <= 160, `tête cachée dans ${hidden} situations`);
});

console.log('Réactions aux coups');
test('la tête part dans le sens du coup', () => {
  // un poing du bras droit (-1) pousse la tête vers la droite de la cible (-1), et l'inverse
  for (const arm of [1, -1]) {
    const w = arena();
    for (let i = 0; i < 90 && !w.events.length; i++) {
      if (w.a.attack?.move.isHeavy) w.a.attack.arm = arm;
      w.step(i < 16 ? press('punch', i) : NONE);
    }
    assert.deepEqual([w.b.react.level, w.b.react.side], ['head', arm]);
    assert.equal(w.b.react.power, 1);
  }
});
test('coup de pied rapide = les jambes ; petit coup = petite réaction', () => {
  const kick = arena({ gap: 1.2 });
  for (let i = 0; i < 30 && !kick.events.length; i++) kick.step({ ...NONE, kickPressed: i === 0 });
  assert.equal(kick.b.react.level, 'legs');
  const jab = arena({ gap: 1.2 });
  for (let i = 0; i < 30 && !jab.events.length; i++) jab.step({ ...NONE, punchPressed: i === 0 });
  assert.equal(jab.b.react.level, 'head');
  assert.ok(jab.b.react.power < 0.4);
});
test('un coup bloqué ou esquivé ne déclenche pas de réaction', () => {
  const block = arena();
  for (let i = 0; i < 90 && !block.events.length; i++) block.step(i < 16 ? press('punch', i) : NONE, { ...NONE, guardHeld: true });
  assert.equal(block.events[0].type, 'block');
  assert.equal(block.b.react, null);
  assert.equal(heavyVsDodge('punch', 0, 0).b.react, null);
});
test('la réaction est visible (tête, buste, jambes), douce, et finit par disparaître', () => {
  const realNow = performance.now;
  let clock = 1000;
  performance.now = () => clock;
  try {
    for (const react of [
      { level: 'head', side: 1, power: 1 },
      { level: 'head', side: -1, power: 1 },
      { level: 'head', side: 0, power: 1 },
      { level: 'body', side: 0, power: 1 },
      { level: 'legs', side: 0, power: 1 },
    ]) {
      const name = `${react.level} ${react.side}`;
      const measure = (withReact) => {
        const scene = new THREE.Scene();
        const f = F.createFighter({}, NEUTRAL);
        const view = V.createFighterView(scene);
        view.setCharacter(NEUTRAL);
        for (let i = 0; i < 20; i++) {
          clock += 1000 / 60;
          view.update(f, 1);
        }
        F.setState(f, 'hitstun');
        f.hitstunFrames = 60;
        f.react = withReact ? react : null;
        f.reactFrame = 0;
        const heads = [];
        for (let i = 0; i < 58; i++) {
          F.bufferInput(f, NONE, dt);
          F.updateFighter(f, NONE, dt);
          clock += 1000 / 60;
          view.update(f, 1);
          scene.updateMatrixWorld(true);
          heads.push(view.figure.head.getWorldPosition(new THREE.Vector3()));
        }
        return { heads, turn: view.figure.neck.rotation.y };
      };
      const a = measure(true).heads;
      const b = measure(false).heads;
      const diff = a.map((p, i) => p.distanceTo(b[i]));
      assert.ok(Math.max(...diff) > 0.08, `${name} : réaction trop petite (${Math.max(...diff).toFixed(3)} m)`);
      assert.ok(diff.at(-1) < 0.02, `${name} : ne revient pas (${diff.at(-1).toFixed(3)} m)`);
      for (let i = 1; i < a.length; i++) assert.ok(a[i].distanceTo(a[i - 1]) < 0.25, `${name} : saut à l'image ${i}`);
    }
  } finally {
    performance.now = realNow;
  }
});

console.log('Coups de pied variés');
test('jamais deux fois de suite le même geste, tous sortent, avec les deux jambes', () => {
  for (const [name, heavy] of [['kick', false], ['heavyKick', true]]) {
    const w = arena({ gap: 6 });
    const seen = new Set();
    const legs = new Set();
    let last = null;
    for (let n = 0; n < 60; n++) {
      w.a.stamina = M.STAMINA.max;
      w.a.exhausted = false;
      let attack = null;
      for (let i = 0; i < 100; i++) {
        w.step(heavy ? (i < 14 ? press('kick', i) : NONE) : { ...NONE, kickPressed: i === 0 });
        if (w.a.attack?.name === name) attack = w.a.attack;
      }
      assert.ok(attack, `${name} : pas de coup`);
      assert.notEqual(attack.style, last);
      last = attack.style;
      seen.add(attack.style);
      legs.add(attack.leg);
    }
    assert.deepEqual([...seen].sort(), [...M.KICK_STYLES[name]].sort());
    assert.equal(legs.size, 2);
  }
});
test('le 3ᵉ coup d’un combo au pied est un retourné, et jamais le 2ᵉ', () => {
  let finishers = 0;
  for (let n = 0; n < 20; n++) {
    const w = arena({ gap: 1.1 });
    const styles = {};
    for (let i = 0; i < 90; i++) {
      w.step({ ...NONE, kickPressed: i % 6 === 0 });
      if (w.a.attack?.name === 'kick') styles[w.a.attack.comboStep] = w.a.attack.style;
      if (w.a.attack?.comboStep === 3) break;
    }
    if (!styles[3]) continue;
    finishers++;
    assert.equal(styles[3], 'spin');
    assert.notEqual(styles[2], 'spin');
    assert.notEqual(styles[1], styles[2]);
  }
  assert.ok(finishers >= 15, `seulement ${finishers} combos complets`);
});
test('le geste ne change pas les règles : mêmes dégâts, même image d’impact', () => {
  for (const [name, heavy] of [['kick', false], ['heavyKick', true]]) {
    const results = M.KICK_STYLES[name].flatMap((style) => [1, -1].map((leg) => {
      const w = arena({ gap: 1.3 });
      let hitAt = null;
      for (let i = 0; i < 100 && !w.events.length; i++) {
        w.step(heavy ? (i < 14 ? press('kick', i) : NONE) : { ...NONE, kickPressed: i === 0 });
        if (w.a.attack?.name === name) Object.assign(w.a.attack, { style, leg });
        hitAt = i;
      }
      assert.ok(w.events.length, `${name} ${style} ne touche pas`);
      return `${hitAt} ${w.b.health} ${w.events[0].type} ${w.b.state}`;
    }));
    assert.equal(new Set(results).size, 1, results.join(' | '));
  }
});
// Joue un coup de pied dans le vide avec le vrai affichage, dans le style demandé.
function filmKick(name, style, leg, char, onFrame) {
  const realNow = performance.now;
  let clock = 1000;
  performance.now = () => clock;
  try {
    const scene = new THREE.Scene();
    const w = arena({ gap: 6 });
    w.a.char = char;
    const view = V.createFighterView(scene);
    view.setCharacter(char);
    const heavy = name === 'heavyKick';
    for (let i = 0; i < 70; i++) {
      w.step(heavy ? (i < 14 ? press('kick', i) : NONE) : { ...NONE, kickPressed: i === 0 });
      if (w.a.attack?.name === name) Object.assign(w.a.attack, { style, leg });
      clock += 1000 / 60;
      view.update(w.a, 1);
      scene.updateMatrixWorld(true);
      if (w.a.attack?.name === name) onFrame(w, view.figure, w.a.stateFrame, w.a.attack.move);
    }
  } finally {
    performance.now = realNow;
  }
}
test('à l’impact, le pied est devant, à la bonne hauteur, et aussi loin pour tous les gestes', () => {
  const problems = [];
  let reference = 0;
  const { char } = arena().a;
  for (const name of ['kick', 'heavyKick']) {
    const reach = {};
    for (const style of M.KICK_STYLES[name]) {
      for (const leg of [1, -1]) {
        let best = -9;
        let height = 0;
        filmKick(name, style, leg, char, (w, fig, frame, move) => {
          if (frame <= move.startup || frame > move.startup + move.active) return;
          const p = fig.legs.find((l) => l.side === leg).foot.getWorldPosition(new THREE.Vector3());
          const ahead = (p.x - w.a.pos.x) * Math.sin(w.a.facing) + (p.z - w.a.pos.z) * Math.cos(w.a.facing);
          if (ahead > best) [best, height] = [ahead, p.y];
        });
        reach[`${style} ${leg}`] = `${best.toFixed(2)} m (haut. ${height.toFixed(2)})`;
        // Pied fort : au moins aussi haut que le circulaire (le geste d'origine, validé)
        if (style === 'round' && leg === 1) reference = height;
        const [low, high] = name === 'kick' ? [0.25, 1.1] : [reference - 0.02, 1.8];
        if (height < low || height > high || best < 0.45) problems.push(`${name} ${style} ${leg} : devant ${best.toFixed(2)}, haut ${height.toFixed(2)}`);
        reach[`_${style}${leg}`] = best;
      }
    }
    const far = Object.entries(reach).filter(([k]) => k.startsWith('_')).map(([, v]) => v);
    const shown = Object.entries(reach).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k} : ${v}`).join(', ');
    console.log(`         ${name} → ${shown}`);
    if (Math.max(...far) - Math.min(...far) > 0.25) problems.push(`${name} : portées trop différentes`);
  }
  assert.equal(problems.length, 0, problems.join(' | '));
});
test('retourné interrompu : le corps ne saute pas d’un coup', () => {
  const realNow = performance.now;
  let clock = 1000;
  performance.now = () => clock;
  try {
    for (const leg of [1, -1]) {
      for (const stopAt of [6, 9, 11, 13, 20, 99]) {
        const scene = new THREE.Scene();
        const w = arena({ gap: 6 });
        const view = V.createFighterView(scene);
        view.setCharacter(w.a.char);
        let last = 0;
        for (let i = 0; i < 70; i++) {
          w.step({ ...NONE, kickPressed: i === 0 });
          if (w.a.attack) Object.assign(w.a.attack, { style: 'spin', leg });
          if (w.a.attack && w.a.stateFrame === stopAt) Object.assign(w.a, { state: 'free', attack: null, stateFrame: 0, prevFrame: 0 });
          clock += 1000 / 60;
          view.update(w.a, 1);
          const turn = view.figure.root.parent.rotation.y;
          const step = Math.abs(F.angleDiff(last, turn));
          assert.ok(step < 1.1, `saut de ${step.toFixed(2)} rad (jambe ${leg}, arrêt à ${stopAt}, image ${i})`);
          last = turn;
        }
        assert.ok(Math.abs(F.angleDiff(last, 0)) < 0.05, `reste tourné de ${last.toFixed(2)}`);
      }
    }
  } finally {
    performance.now = realNow;
  }
});
test('en ligne : le geste et la jambe voyagent, et une photo incomplète ne casse rien', () => {
  for (const style of [...M.KICK_STYLES.kick, undefined, 'nimporte', 'round']) {
    const w = arena({ gap: 6 });
    w.step({ ...NONE, kickPressed: true });
    Object.assign(w.a.attack, { style, leg: -1 });
    const copy = F.createFighter({}, w.a.char);
    const photo = JSON.parse(JSON.stringify(S.serializeFighter(w.a)));
    S.applyFighter(copy, photo);
    if (M.KICK_STYLES.kick.includes(style)) assert.deepEqual([copy.attack.style, copy.attack.leg], [style, -1]);
    else assert.ok(M.KICK_STYLES.kick.includes(copy.attack.style));
    photo.a = photo.a.slice(0, 6); // ancienne photo, sans geste ni jambe
    S.applyFighter(copy, photo);
    assert.ok(M.KICK_STYLES.kick.includes(copy.attack.style) && Math.abs(copy.attack.leg) === 1);
  }
});
console.log('Styles de défense');
const PLAIN = { ...getCharacter('macron').defense, parryCounter: false };
// Même perso, avec le style de défense demandé (et rien d'autre de différent)
const withDefense = (extra) => ({ ...getCharacter('macron'), defense: { ...PLAIN, ...extra } });
// L'adversaire (a) donne un coup fort, la cible (b) esquive, bloque, ou ne fait rien.
function heavyAgainst(char, defend, setup = () => {}) {
  const w = arena();
  w.b.char = char;
  setup(w);
  for (let i = 0; i < 120 && !w.events.length; i++) {
    const frame = w.a.attack?.move.isHeavy ? w.a.stateFrame : 0;
    w.step(i < 16 ? press('punch', i) : NONE, defend(frame, w, i));
  }
  return w;
}
const dodging = (frame, w) => {
  if (w.a.attack?.move.isHeavy) w.a.attack.arm = 1;
  return { moveX: 0, moveZ: 0, dodgePressed: frame === 14 };
};
const guarding = () => ({ ...NONE, guardHeld: true });

test('chaque perso a son style, expliqué, différent, et jamais moins bon que la normale', () => {
  const seen = new Set();
  for (const c of CHARACTERS) {
    const d = c.defense;
    assert.ok(d.name && d.desc.length > 10, `${c.id} : pas d'explication`);
    seen.add(d.name);
    assert.ok(d.blockCost <= 1 && d.heavyChip <= 1 && d.dodgeCost <= 1 && d.dodgeLock <= 5, c.id);
    assert.ok(d.dodgeStamina >= 0 && d.dodgeSpecial >= 0 && d.counterFrames >= 0 && d.counterDamage >= 1, c.id);
    const bonus =
      d.parryCounter || d.blockCost < 1 || d.heavyChip < 1 || d.dodgeCost < 1 || d.dodgeLock < 5 ||
      d.dodgeStamina > 0 || d.dodgeSpecial > 0 || d.counterFrames > 0;
    assert.ok(bonus, `${c.id} : aucun bonus`);
  }
  assert.equal(seen.size, CHARACTERS.length);
});
test('règle d’or : le temps pour esquiver est exactement le même pour les 8 persos', () => {
  for (const key of ['punch', 'kick']) {
    const windows = CHARACTERS.map((char) => {
      const good = [];
      for (let at = 1; at <= 40; at++) {
        const w = arena();
        w.b.char = char;
        for (let i = 0; i < 120 && !w.events.length; i++) {
          w.step(i < 16 ? press(key, i) : NONE, { moveX: 0, moveZ: 0, dodgePressed: i === at });
        }
        if (w.events[0]?.type === 'dodge') good.push(at);
      }
      return good.join(',');
    });
    assert.ok(windows[0].length > 20);
    assert.equal(new Set(windows).size, 1, `${key} : ${CHARACTERS.map((c, i) => `${c.id} ${windows[i]}`).join(' | ')}`);
  }
});
test('Contre-pied (Macron) : une parade parfaite donne un contre, pour lui seulement', () => {
  for (const [extra, expected] of [[{ parryCounter: true }, true], [{}, false]]) {
    const w = arena({ gap: 1.1 });
    w.b.char = withDefense(extra);
    for (let i = 0; i < 30 && !w.events.length; i++) {
      const guard = w.a.state === 'attack' && w.a.stateFrame >= 4;
      w.step({ ...NONE, punchPressed: i === 0 }, { ...NONE, guardHeld: guard });
    }
    assert.equal(w.events[0]?.type, 'parry');
    assert.equal(w.b.counterTimer > 0, expected);
    assert.equal(!!w.events[0].counter, expected);
  }
});
test('Le mur (Le Pen) : bloquer coûte moins ; Garde de fer (Retailleau) : pas de vie perdue', () => {
  const cost = (extra) => M.STAMINA.max - heavyAgainst(withDefense(extra), guarding).b.stamina;
  assert.ok(Math.abs(cost({}) - M.STAMINA.blockHeavy) < 1e-6);
  assert.ok(Math.abs(cost({ blockCost: 0.75 }) - M.STAMINA.blockHeavy * 0.75) < 1e-6);
  assert.ok(heavyAgainst(withDefense({}), guarding).b.health < 100);
  assert.equal(heavyAgainst(withDefense({ heavyChip: 0 }), guarding).b.health, 100);
});
test('Répartie (Mélenchon) et Second souffle (Glucksmann) : esquiver recharge le spécial ou l’endurance', () => {
  const start = (w) => {
    w.b.stamina = 50;
    w.b.staminaDelay = 999;
    w.b.special = 0;
  };
  const plain = heavyAgainst(withDefense({}), dodging, start).b;
  const special = heavyAgainst(withDefense({ dodgeSpecial: 0.2 }), dodging, start).b;
  const breath = heavyAgainst(withDefense({ dodgeStamina: 12 }), dodging, start).b;
  assert.equal(plain.dodge?.success ?? true, true);
  assert.ok(Math.abs(special.special - plain.special - 0.2) < 1e-6, `${special.special} ${plain.special}`);
  assert.ok(Math.abs(breath.stamina - plain.stamina - 12) < 1e-6, `${breath.stamina} ${plain.stamina}`);
});
test('Économe (Tondelier) : une esquive ratée coûte moitié moins ; réussie, elle reste gratuite', () => {
  const missed = (extra) => {
    const w = arena({ gap: 6 });
    w.b.char = withDefense(extra);
    w.step(NONE, { ...NONE, dodgePressed: true });
    w.step();
    return M.STAMINA.max - w.b.stamina;
  };
  assert.ok(Math.abs(missed({}) - M.STAMINA.dodge) < 1e-6);
  assert.ok(Math.abs(missed({ dodgeCost: 0.5 }) - M.STAMINA.dodge / 2) < 1e-6);
  const w = heavyAgainst(withDefense({ dodgeCost: 0.5 }), dodging, (x) => {
    x.b.stamina = 60;
    x.b.staminaDelay = 999;
  });
  assert.equal(w.events[0].type, 'dodge');
  assert.ok(Math.abs(w.b.stamina - 60) < 1e-6, `${w.b.stamina}`);
});
test('Rebond (Bardella) : il peut agir plus vite après une esquive réussie', () => {
  const lock = (extra) => {
    const w = heavyAgainst(withDefense(extra), dodging);
    assert.equal(w.events[0].type, 'dodge');
    let n = 0;
    while (w.b.state === 'dodge' && n < 60) {
      w.step();
      n++;
    }
    return n;
  };
  assert.equal(lock({}) - lock({ dodgeLock: 2 }), 3);
});
test('Bien préparé (Attal) : plus de temps pour contrer, et des contres plus forts', () => {
  const counterAfter = (extra) => {
    const w = heavyAgainst(withDefense(extra), (frame, x) => {
      if (x.a.attack?.move.isHeavy) x.a.attack.arm = 1;
      // à droite de l'adversaire vu de la cible : côté extérieur du bras gauche (1)
      const left = { x: Math.cos(x.b.facing), z: -Math.sin(x.b.facing) };
      return { moveX: -left.x, moveZ: -left.z, dodgePressed: frame === 14 };
    });
    assert.ok(w.events[0].counter, JSON.stringify(w.events[0]));
    const time = w.b.counterTimer;
    const before = w.a.health;
    for (let i = 0; i < 40 && w.a.health === before; i++) w.step(NONE, { ...NONE, punchPressed: i === 0 });
    return { time, damage: before - w.a.health };
  };
  const plain = counterAfter({});
  const ready = counterAfter({ counterFrames: 20, counterDamage: 1.15 });
  assert.equal(ready.time - plain.time, 20);
  assert.ok(ready.damage > plain.damage && plain.damage > 0, `${ready.damage} ${plain.damage}`);
});
test('la garde de chaque perso est différente, et les poings restent devant le visage', () => {
  const spots = CHARACTERS.map((char) => {
    const scene = new THREE.Scene();
    const w = arena({ gap: 6 });
    w.a.char = char;
    const view = V.createFighterView(scene);
    view.setCharacter(char);
    const realNow = performance.now;
    let clock = 1000;
    performance.now = () => clock;
    try {
      for (let i = 0; i < 40; i++) {
        w.step({ ...NONE, guardHeld: true });
        clock += 1000 / 60;
        view.update(w.a, 1);
      }
    } finally {
      performance.now = realNow;
    }
    scene.updateMatrixWorld(true);
    const fig = view.figure;
    const head = fig.head.getWorldPosition(new THREE.Vector3());
    const hands = fig.arms.map((a) => a.hand.getWorldPosition(new THREE.Vector3()));
    const fx = Math.sin(w.a.facing);
    const fz = Math.cos(w.a.facing);
    for (const h of hands) {
      const ahead = (h.x - head.x) * fx + (h.z - head.z) * fz;
      assert.ok(ahead > 0.2, `${char.id} : poing à ${ahead.toFixed(2)} m devant la tête`);
      assert.ok(Math.abs(h.y - head.y) < 0.45, `${char.id} : poing à ${(h.y - head.y).toFixed(2)} m de la tête en hauteur`);
    }
    return hands.map((h) => `${h.x.toFixed(2)} ${h.y.toFixed(2)} ${h.z.toFixed(2)}`).join(' / ');
  });
  assert.equal(new Set(spots).size, CHARACTERS.length);
});

console.log('Ordi plus malin');
test('il ne « tient bon » et n’apprend que chez le Député (un peu) et le Président (plus)', () => {
  const { easy, medium, hard } = DIFFICULTIES;
  assert.deepEqual([easy.stand, easy.learn], [0, 0]);
  for (const key of ['stand', 'learn']) assert.ok(medium[key] > 0 && medium[key] < hard[key] && hard[key] < 0.5, key);
});
test('il pare plus souvent quelqu’un qui commence toujours par des coups rapides', () => {
  // Part des premiers coups rapides parés ou bloqués, au début puis après 12 premiers coups identiques.
  const saved = { ...DIFFICULTIES.hard };
  Object.assign(DIFFICULTIES.hard, { parry: 0, learn: 1, guard: 0, aggression: 0, slip: 0, stand: 0, sloppy: 0, useSpecial: 0, useSuper: 0 });
  try {
    let early = 0;
    let late = 0;
    const N = 60;
    for (let k = 0; k < N; k++) {
      const bot = createBot('hard');
      const w = arena({ gap: 1.1 });
      for (let n = 0; n < 16; n++) {
        Object.assign(w.a, { stamina: M.STAMINA.max, exhausted: false, flurry: 0, health: 100, state: 'free', attack: null, stateFrame: 0 });
        Object.assign(w.b, { stamina: M.STAMINA.max, health: 100, state: 'free', attack: null, stateFrame: 0, invuln: 0, hitstunFrames: 0, dizzy: false, blockstun: 0 });
        Object.assign(w.a.pos, { x: -0.55, y: 0, z: 0 });
        Object.assign(w.b.pos, { x: 0.55, y: 0, z: 0 });
        w.events.length = 0;
        for (let i = 0; i < 40; i++) {
          const before = w.events.length;
          w.step({ ...NONE, punchPressed: i === 0 }, bot.think(w.b, w.a));
          if (w.events.length > before) {
            const guarded = ['parry', 'block'].includes(w.events[before].type);
            if (guarded && n < 3) early++;
            if (guarded && n >= 13) late++;
          }
        }
      }
    }
    assert.ok(late > early * 1.5 && late > N * 0.5, `au début ${early}, ensuite ${late}`);
  } finally {
    Object.assign(DIFFICULTIES.hard, saved);
  }
});
console.log('Fissures du papier mâché');
const K = await server.ssrLoadModule('/src/render/cracks.js');
const GF = await server.ssrLoadModule('/src/render/gameFigure.js');
const FIG = await server.ssrLoadModule('/src/render/figure.js');
test('les fissures suivent la vie perdue : rien au début, de plus en plus, au plus vers la fin', () => {
  assert.equal(K.crackAmount(100), 0);
  assert.equal(K.crackAmount(90), 0); // une petite égratignure ne fissure rien
  assert.equal(K.crackAmount(0), 1);
  assert.equal(K.crackAmount(-20), 1);
  let last = -1;
  for (let h = 100; h >= 0; h -= 5) {
    const a = K.crackAmount(h);
    assert.ok(a >= last && a >= 0 && a <= 1);
    last = a;
  }
  assert.ok(K.crackAmount(60) > 0.2 && K.crackAmount(60) < 0.5);
});
test('elles apparaissent vite quand on est touché, et s’effacent en douceur (nouvelle manche)', () => {
  let shown = 0;
  shown = K.followCracks(shown, 1, 0.2);
  assert.ok(shown > 0.9, `${shown}`); // en 0,2 s, presque tout le coup se voit
  let back = 1;
  const steps = [];
  for (let i = 0; i < 120; i++) {
    back = K.followCracks(back, 0, 1 / 60);
    steps.push(back);
  }
  assert.ok(steps[5] > 0.75, 'pas de saut d’un coup'); // après 0,1 s : encore là
  assert.ok(back < 0.1, `${back}`); // après 2 s : presque réparé
});
test('chaque perso a ses propres fissures, et l’ancien style n’en a pas', () => {
  const char = getCharacter('macron');
  const a = GF.buildGameFigure(char, { still: true });
  const b = GF.buildGameFigure(char, { still: true });
  if (GF.GAME_STYLE === 'carnaval') {
    assert.ok(a.cracks && b.cracks && a.cracks !== b.cracks);
    a.cracks.value = 0.8;
    assert.equal(b.cracks.value, 0);
  }
  const toon = FIG.buildFigure(char.look, { still: true });
  assert.equal(toon.cracks, null);
});
test('en combat, la tête se fissure avec la vie, puis se répare à la manche suivante', () => {
  if (GF.GAME_STYLE !== 'carnaval') return;
  const realNow = performance.now;
  let clock = 1000;
  performance.now = () => clock;
  try {
    const scene = new THREE.Scene();
    const w = arena({ gap: 6 });
    const view = V.createFighterView(scene);
    view.setCharacter(w.a.char);
    const run = (frames) => {
      for (let i = 0; i < frames; i++) {
        w.step();
        clock += 1000 / 60;
        view.update(w.a, 1);
      }
      return view.figure.cracks.value;
    };
    assert.equal(run(10), 0);
    w.a.health = 20;
    const hurt = run(30);
    assert.ok(Math.abs(hurt - K.crackAmount(20)) < 0.02, `${hurt}`);
    F.resetFighter(w.a, { x: -1 }); // nouvelle manche
    assert.ok(run(6) > 0.5, 'il ne se répare pas d’un coup');
    assert.ok(run(180) < 0.05);
  } finally {
    performance.now = realNow;
  }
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
  assert.equal(g.stamina, w.a.stamina);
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

test('la photo transporte l’endurance et les feintes (et résiste aux données absentes)', () => {
  const w = arena();
  Object.assign(w.a, { stamina: 12.5, exhausted: true, feints: 3, react: { level: 'body', side: -1, power: 0.5 }, reactFrame: 4 });
  const g = F.createFighter({}, getCharacter('macron'));
  S.applyFighter(g, JSON.parse(JSON.stringify(S.serializeFighter(w.a))));
  assert.deepEqual([g.stamina, g.exhausted, g.feints], [12.5, true, 3]);
  assert.deepEqual([g.react, g.reactFrame], [{ level: 'body', side: -1, power: 0.5 }, 4]);
  S.applyFighter(g, { p: [0, 0, 0], re: ['nimporte', 5, 'quoi'] });
  assert.equal(g.react, null);
  S.applyFighter(g, { p: [0, 0, 0] });
  assert.deepEqual([g.stamina, g.exhausted, g.feints], [100, false, 0]);
});

console.log("Salon de l'Agriculture : le taureau");
const Props = await server.ssrLoadModule('/src/game/props.js');
// Lance un taureau dans le salon, avec a et b (immobiles, ou pilotés par `move`), et dit qui a été touché.
// center : on force la bande à passer par le centre (là où est a).
function bullRun(ax, az, bx, bz, { move = () => [NONE, NONE], center = false } = {}) {
  const a = F.createFighter({ x: ax, z: az, facing: 0 }, NEUTRAL);
  const b = F.createFighter({ x: bx, z: bz, facing: 0 }, NEUTRAL);
  const props = Props.createProps();
  props.reset('salon', true, [a, b]);
  props.state.crates = [];
  props.state.hazardTimer = 1;
  const hits = new Set();
  let hazard = null;
  for (let i = 0; i < 200; i++) {
    const h = props.state.hazards[0];
    if (h && center) h.x = h.z = 0;
    const [ia, ib] = move(h, a, b);
    F.updateFighter(a, ia, dt, b);
    F.updateFighter(b, ib, dt, a);
    for (const e of props.update([a, b], [], true)) if (e.type === 'hazardHit') hits.add(e.fighter === a ? 'a' : 'b');
    hazard ??= props.state.hazards[0] && { ...props.state.hazards[0] };
    if (i > 5 && !props.state.hazards.length) break;
    props.state.hazardTimer = 9999; // un seul taureau
  }
  return { hits, hazard, a, b };
}
test('le taureau traverse sur une bande qui passe près d’un combattant, après 1,5 s d’alerte', () => {
  for (let k = 0; k < 30; k++) {
    const { hazard } = bullRun(-3, 2, 4, -5);
    assert.equal(hazard.kind, 'charge');
    assert.equal(hazard.timer, 90 + Props.CHARGE.frames - 1); // (déjà un pas de jeu)
    const dx = Math.sin(hazard.angle);
    const dz = Math.cos(hazard.angle);
    // (positions de départ : le taureau a pu les pousser ensuite)
    const near = [[-3, 2], [4, -5]].some(([x, z]) => Math.abs((x - hazard.x) * dz - (z - hazard.z) * dx) < 1.8);
    assert.ok(near, 'la bande passe loin des deux');
  }
});
test('il renverse celui qui reste sur sa bande, pas celui qui est loin', () => {
  for (let k = 0; k < 30; k++) {
    const { hits } = bullRun(0, 0, 8.5, 8.5, { center: true });
    assert.ok(hits.has('a'), 'a pas touché alors qu’il est sur la bande');
    assert.ok(!hits.has('b'), 'b touché alors qu’il est loin');
  }
});
test('s’écarter sur le côté pendant l’alerte suffit (ce que fait aussi l’ordi)', () => {
  for (let k = 0; k < 30; k++) {
    const { hits } = bullRun(0, 0, 8.5, 8.5, {
      center: true,
      // réagit 0,5 s après le début de l'alerte, en suivant hazardEscape
      move: (h, a) => {
        const away = h && h.timer < 90 + Props.CHARGE.frames - 30 ? Props.hazardEscape(h, a.pos.x, a.pos.z) : null;
        return [away ? { moveX: away.x, moveZ: away.z } : NONE, NONE];
      },
    });
    assert.ok(!hits.has('a'), 'touché alors qu’il s’est écarté à temps');
  }
});
test('en ligne : la bande, sa direction et le taureau voyagent dans la photo', () => {
  const props = Props.createProps();
  props.state.hazards = [{ id: 3, kind: 'charge', angle: Math.PI / 2, x: 0, z: 2.5, timer: 70, radius: Props.CHARGE.reach, hit: [] }];
  const copy = Props.createProps();
  S.applyProps(copy.state, JSON.parse(JSON.stringify(S.serializeProps(props.state))));
  const h = copy.state.hazards[0];
  assert.deepEqual([h.kind, h.x, h.z, h.timer], ['charge', 0, 2.5, 70]);
  assert.ok(Math.abs(h.angle - Math.PI / 2) < 0.01);
  S.applyProps(copy.state, { h: [[4, 1, 2, 30, 1.3]] }); // ancien format : un objet qui tombe
  assert.equal(copy.state.hazards[0].kind, undefined);
});

console.log("Perron de l'Élysée : la meute de photographes");
// Fait venir les photographes à l'Élysée, avec a (au centre du cercle) et b, et dit ce qui arrive.
function flashRun(ax, az, bx, bz, { move = () => [NONE, NONE] } = {}) {
  const a = F.createFighter({ x: ax, z: az, facing: 0 }, NEUTRAL);
  const b = F.createFighter({ x: bx, z: bz, facing: 0 }, NEUTRAL);
  const props = Props.createProps();
  props.reset('elysee', true, [a, b]);
  props.state.crates = [];
  props.state.hazardTimer = 1;
  const out = { hits: new Set(), blocked: new Set(), flashAt: null, hazard: null, dizzyA: false, a, b };
  for (let i = 0; i < 220; i++) {
    const h = props.state.hazards[0];
    if (h) [h.x, h.z] = [ax, az]; // le cercle tombe sur a
    const [ia, ib] = move(h, a, b, i);
    F.updateFighter(a, ia, dt, b);
    F.updateFighter(b, ib, dt, a);
    for (const e of props.update([a, b], [], true)) {
      const who = e.fighter === a ? 'a' : 'b';
      if (e.type === 'hazardHit') out.hits.add(who);
      if (e.type === 'flashBlocked') out.blocked.add(who);
      if (e.type === 'hazardFlash') {
        out.flashAt = i;
        out.dizzyA = null;
      }
    }
    if (out.dizzyA === null) out.dizzyA = a.dizzy && a.state === 'hitstun';
    out.hazard ??= props.state.hazards[0] && { ...props.state.hazards[0] };
    if (i > 5 && !props.state.hazards.length) break;
    props.state.hazardTimer = 9999; // une seule salve
  }
  return out;
}
test('les flashs partent 1,5 s après l’alerte et éblouissent celui qui est dans le cercle', () => {
  const r = flashRun(0, 0, 8, 8);
  assert.equal(r.hazard.kind, 'flash');
  assert.equal(r.flashAt, 89); // comme les objets qui tombent : 1,5 s d'alerte (le 1er pas compte déjà)
  assert.ok(r.hits.has('a') && !r.hits.has('b'));
  assert.ok(r.dizzyA, 'a doit être étourdi (ébloui)');
  assert.ok(r.a.health > 90, 'ça fait peu de dégâts');
  assert.equal(r.a.state === 'knockdown', false);
});
test('en garde, les poings devant les yeux : pas ébloui', () => {
  const r = flashRun(0, 0, 8, 8, { move: (h, a, b, i) => [i > 60 ? { ...NONE, guardHeld: true } : NONE, NONE] });
  assert.ok(!r.hits.has('a'));
  assert.ok(r.blocked.has('a'));
  assert.ok(r.a.health === F.MAX_HEALTH);
});
test('sortir du cercle pendant l’alerte suffit (ce que fait aussi l’ordi)', () => {
  const r = flashRun(0, 0, 8, 8, {
    move: (h, a) => {
      const away = h && h.timer < 90 + Props.FLASH.after - 30 ? Props.hazardEscape(h, a.pos.x, a.pos.z) : null;
      return [away ? { moveX: away.x, moveZ: away.z } : NONE, NONE];
    },
  });
  assert.ok(!r.hits.has('a'), 'ébloui alors qu’il est sorti du cercle');
});
test('en ligne : le cercle des photographes voyage dans la photo', () => {
  const props = Props.createProps();
  props.state.hazards = [{ id: 5, kind: 'flash', x: -3, z: 1.5, timer: 80, radius: Props.FLASH.radius }];
  const copy = Props.createProps();
  S.applyProps(copy.state, JSON.parse(JSON.stringify(S.serializeProps(props.state))));
  const h = copy.state.hazards[0];
  assert.deepEqual([h.kind, h.x, h.z, h.timer, h.radius], ['flash', -3, 1.5, 80, Props.FLASH.radius]);
});

console.log('Quai du métro : la rame sans arrêt');
function trainRun(ax, az, bx, bz, { move = () => [NONE, NONE] } = {}) {
  const a = F.createFighter({ x: ax, z: az, facing: 0 }, NEUTRAL);
  const b = F.createFighter({ x: bx, z: bz, facing: 0 }, NEUTRAL);
  const props = Props.createProps();
  props.reset('metro', true, [a, b]);
  props.state.crates = [];
  props.state.hazardTimer = 1;
  const out = { hits: new Set(), hazard: null, a, b, pushA: null };
  for (let i = 0; i < 260; i++) {
    const h = props.state.hazards[0];
    const [ia, ib] = move(h, a, b);
    F.updateFighter(a, ia, dt, b);
    F.updateFighter(b, ib, dt, a);
    for (const e of props.update([a, b], [], true)) {
      if (e.type !== 'hazardHit') continue;
      out.hits.add(e.fighter === a ? 'a' : 'b');
      if (e.fighter === a) out.pushA = { ...a.vel };
    }
    out.hazard ??= props.state.hazards[0] && { ...props.state.hazards[0] };
    if (i > 5 && !props.state.hazards.length) break;
    props.state.hazardTimer = 9999; // une seule rame
  }
  return out;
}
test('la rame passe toujours le long du bord du quai, après 1,5 s d’alerte', () => {
  for (let k = 0; k < 20; k++) {
    const { hazard } = trainRun(-3, 2, 4, -5);
    assert.equal(hazard.kind, 'train');
    assert.equal(hazard.z, Props.TRAIN.laneZ);
    assert.ok(Math.abs(Math.abs(hazard.angle) - Math.PI / 2) < 1e-9);
    assert.equal(hazard.timer, 90 + Props.TRAIN.frames - 1);
  }
});
test('son souffle renverse celui qui est près du bord (vers le quai, loin des voies), pas les autres', () => {
  for (let k = 0; k < 20; k++) {
    const r = trainRun(1, -9.2, 2, 0);
    assert.ok(r.hits.has('a') && !r.hits.has('b'));
    assert.ok(r.pushA.z > 0, 'il doit être poussé loin des voies');
    assert.ok(['knockdown', 'free'].includes(r.a.state));
  }
});
test('s’éloigner du bord pendant l’alerte suffit (ce que fait aussi l’ordi)', () => {
  for (let k = 0; k < 20; k++) {
    const r = trainRun(1, -9.4, 2, 0, {
      move: (h, a) => {
        const away = h && h.timer < 90 + Props.TRAIN.frames - 30 ? Props.hazardEscape(h, a.pos.x, a.pos.z) : null;
        return [away ? { moveX: away.x, moveZ: away.z } : NONE, NONE];
      },
    });
    assert.ok(!r.hits.has('a'), 'renversé alors qu’il s’est éloigné du bord');
  }
});
test('en ligne : la rame et son sens voyagent dans la photo', () => {
  const props = Props.createProps();
  props.state.hazards = [{ id: 9, kind: 'train', angle: -Math.PI / 2, x: 0, z: Props.TRAIN.laneZ, timer: 100, radius: Props.TRAIN.reach, hit: [] }];
  const copy = Props.createProps();
  S.applyProps(copy.state, JSON.parse(JSON.stringify(S.serializeProps(props.state))));
  const h = copy.state.hazards[0];
  assert.deepEqual([h.kind, h.z, h.timer], ['train', Props.TRAIN.laneZ, 100]);
  assert.ok(Math.abs(h.angle + Math.PI / 2) < 0.01);
});

console.log(`\n${passed} tests réussis`);
await server.close();
process.exit(process.exitCode ?? 0);
