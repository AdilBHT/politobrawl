// Affichage des objets et dangers de l'arène : caisses, bonus, cercles d'alerte
// et objets qui tombent (dossiers, projecteur, cageot de tomates).

import * as THREE from 'three';
import { toonMaterial, addOutline } from './toon.js';
import { CHARGE, chargeProgress, FLASH, TRAIN } from '../game/props.js';
import { buildBull } from './arenas/salon.js';
import { buildPhotographer, flashTexture, PHOTOGRAPHER_FLASH } from './arenas/elysee.js';
import { buildTrain, STATION } from './arenas/metro.js';
import { bake, seeded } from './arenas/kit.js';
import { ARENA_HALF_SIZE } from '../game/arena.js';

const outlined = (geo, mat, t = 0.025) => addOutline(new THREE.Mesh(geo, mat), t);

function buildCrate() {
  const g = new THREE.Group();
  const wood = toonMaterial(0xb07a45);
  const dark = toonMaterial(0x7a4f28);
  const box = outlined(new THREE.BoxGeometry(0.85, 0.85, 0.85), wood, 0.03);
  box.position.y = 0.425;
  box.castShadow = true;
  g.add(box);
  // Planches en croix sur les faces
  for (const rotY of [0, Math.PI / 2]) {
    for (const side of [-1, 1]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.02), dark);
      plank.rotation.set(0, rotY, 0.78);
      plank.position.set(rotY ? side * 0.44 : 0, 0.425, rotY ? 0 : side * 0.44);
      g.add(plank);
    }
  }
  return g;
}

function buildPickup(kind) {
  const g = new THREE.Group();
  if (kind === 'croissant') {
    const c = outlined(new THREE.TorusGeometry(0.2, 0.09, 8, 16, Math.PI * 1.3), toonMaterial(0xe0a040), 0.015);
    c.rotation.z = Math.PI * 0.85;
    g.add(c);
  } else if (kind === 'cafe') {
    const cup = outlined(new THREE.CylinderGeometry(0.15, 0.12, 0.25, 12), toonMaterial(0xffffff), 0.015);
    g.add(cup);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), toonMaterial(0x5a3418));
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.y = 0.126;
    g.add(coffee);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 10), toonMaterial(0xffffff));
    handle.position.x = 0.17;
    g.add(handle);
  } else {
    const cone = outlined(new THREE.ConeGeometry(0.17, 0.4, 12, 1, true), toonMaterial(0xd23a3a, { side: THREE.DoubleSide }), 0.015);
    cone.rotation.z = -Math.PI / 2;
    g.add(cone);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), toonMaterial(0x222222));
    grip.position.set(-0.12, -0.12, 0);
    g.add(grip);
  }
  // Halo doré au sol pour qu'on les remarque
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 20),
    new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.userData.glow = true;
  const root = new THREE.Group();
  root.add(g, glow);
  root.userData.item = g;
  return root;
}

// L'objet qui tombe, selon l'arène
function buildFalling(arena) {
  const g = new THREE.Group();
  if (arena === 'plateau') {
    const body = outlined(new THREE.CylinderGeometry(0.35, 0.5, 0.7, 12), toonMaterial(0x2a2d38), 0.03);
    g.add(body);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), new THREE.MeshBasicMaterial({ color: 0xfff6c0 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.y = -0.36;
    g.add(lens);
  } else if (arena === 'marche') {
    const crate = outlined(new THREE.BoxGeometry(0.9, 0.45, 0.6), toonMaterial(0xc89a5a), 0.025);
    g.add(crate);
    for (let i = 0; i < 6; i++) {
      const tomato = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), toonMaterial(0xe0302a));
      tomato.position.set(-0.3 + (i % 3) * 0.3, 0.25, -0.12 + Math.floor(i / 3) * 0.24);
      g.add(tomato);
    }
  } else {
    // Pile de dossiers
    const colors = [0xe8d7a0, 0xd9534f, 0x5b8dd9, 0xe8d7a0, 0x6bbf6b];
    colors.forEach((c, i) => {
      const folder = outlined(new THREE.BoxGeometry(0.75, 0.12, 0.55), toonMaterial(c), 0.015);
      folder.position.y = i * 0.13;
      folder.rotation.y = (i % 2 ? 0.2 : -0.15) * i;
      g.add(folder);
    });
  }
  return g;
}

// Flèches peintes de la bande du taureau (blanches sur fond transparent, pointent vers le bas
// de l'image = dans le sens de la course)
let arrowTexture = null;
function getArrowTexture() {
  if (arrowTexture) return arrowTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const y of [60, 188]) {
    ctx.beginPath();
    ctx.moveTo(22, y - 34);
    ctx.lineTo(64, y + 14);
    ctx.lineTo(106, y - 34);
    ctx.stroke();
  }
  arrowTexture = new THREE.CanvasTexture(c);
  arrowTexture.wrapS = arrowTexture.wrapT = THREE.RepeatWrapping;
  return arrowTexture;
}

// Le danger du Salon : bande rouge fléchée + taureau (+ nuages de poussière)
function buildCharge(h) {
  const g = new THREE.Group();
  const lane = new THREE.Group();
  lane.rotation.y = h.angle;
  g.add(lane);
  const width = 2 * (h.radius + 0.25);
  const length = CHARGE.to - CHARGE.from - 1.5;
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.03;
  const tex = getArrowTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(1, length / (width * 2));
  const arrows = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.8, length),
    new THREE.MeshBasicMaterial({ color: 0xff3030, map: tex, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  arrows.rotation.x = -Math.PI / 2;
  arrows.position.y = 0.04;
  const bull = new THREE.Group();
  bull.add(buildBull());
  const dust = [];
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xe8d8b0, transparent: true, opacity: 0.6, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), dustMat.clone());
    lane.add(d);
    dust.push(d);
  }
  lane.add(fill, arrows, bull);
  g.userData = { charge: true, fill, arrows, bull, dust, tex };
  return g;
}

function updateCharge(g, h, t) {
  const { fill, arrows, bull, dust, tex } = g.userData;
  g.position.set(h.x, 0, h.z);
  const s = chargeProgress(h);
  const waiting = s === null;
  const warn = waiting ? 1 - (h.timer - CHARGE.frames) / 90 : 1; // 0 -> 1 pendant l'alerte
  fill.material.opacity = 0.16 + 0.12 * warn + 0.06 * Math.sin(t * 16);
  arrows.material.opacity = 0.55 + 0.35 * Math.sin(t * 18);
  tex.offset.y = t * (1 + warn * 3); // les flèches défilent de plus en plus vite
  if (waiting) {
    // il attend derrière la barrière en grattant le sol
    const paw = Math.max(0, Math.sin(t * 9));
    bull.position.set(0, 0, CHARGE.from - 0.25 * paw);
    bull.rotation.x = 0.06 * paw;
    bull.scale.setScalar(Math.min(1, (90 - (h.timer - CHARGE.frames)) / 12) || 0.01); // il « apparaît »
  } else {
    const a = Math.abs(s);
    const hop = a > 10.1 && a < 11.9 ? Math.sin(((a - 10.1) / 1.8) * Math.PI) * 0.9 : 0; // saute la barrière
    bull.position.set(0, Math.abs(Math.sin(t * 22)) * 0.22 + hop, s);
    bull.rotation.x = Math.sin(t * 22) * 0.08 - hop * 0.15;
    bull.scale.setScalar(s > 11.5 ? Math.max(0.01, (CHARGE.to - s) / 0.5) : 1); // il disparaît derrière la barrière
  }
  dust.forEach((d, i) => {
    const age = ((t * 3 + i / dust.length) % 1);
    d.visible = !waiting;
    if (waiting) return;
    d.position.set((i % 2 ? 0.4 : -0.4) * (1 + age), 0.2 + age * 0.6, s - 1.2 - age * 2.2);
    d.scale.setScalar(0.5 + age * 1.6);
    d.material.opacity = 0.55 * (1 - age);
  });
}

// Le danger du métro : bande rouge fléchée le long du bord du quai, lueur des phares au fond du
// tunnel pendant l'alerte, puis la rame qui file sur la voie (et des papiers qui s'envolent).
let trainTemplate = null;
function buildTrainHazard(h) {
  const g = new THREE.Group();
  const lane = new THREE.Group();
  lane.position.set(h.x, 0, h.z);
  lane.rotation.y = h.angle;
  g.add(lane);
  const width = 2 * (h.radius + 0.1);
  const length = 2 * (ARENA_HALF_SIZE + 0.9);
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.04;
  const tex = getArrowTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(1, length / (width * 2));
  const arrows = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.8, length),
    new THREE.MeshBasicMaterial({ color: 0xff3030, map: tex, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  arrows.rotation.x = -Math.PI / 2;
  arrows.position.y = 0.05;
  lane.add(fill, arrows);
  if (!trainTemplate) {
    trainTemplate = buildTrain();
    bake(trainTemplate, { wobble: 0.01, wobbleFreq: 2, castShadow: true });
    trainTemplate.traverse((o) => (o.userData.shared = true));
  }
  const train = trainTemplate.clone();
  train.rotation.y = h.angle - Math.PI / 2; // le modèle regarde vers +x
  train.visible = false;
  g.add(train);
  flashMaterial ??= new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const glow = new THREE.Sprite(flashMaterial);
  glow.userData.shared = true;
  const dir = Math.sin(h.angle);
  glow.position.set(-dir * (STATION.half + 0.5), 0.6, STATION.trackNear);
  g.add(glow);
  const papers = [];
  const paperMat = new THREE.MeshBasicMaterial({ color: 0xf4f1e6, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), paperMat);
    p.visible = false;
    g.add(p);
    papers.push({ p, off: 1 + i * 1.6 + Math.random(), side: Math.random(), spin: 3 + Math.random() * 6 });
  }
  g.userData = { train: true, fill, arrows, tex, trainObj: train, glow, papers, dir };
  return g;
}

function updateTrainHazard(g, h, t) {
  const { fill, arrows, tex, trainObj, glow, papers, dir } = g.userData;
  const s = chargeProgress(h);
  const waiting = s === null;
  const warn = waiting ? 1 - (h.timer - TRAIN.frames) / 90 : 1;
  const sweeping = s !== null && s < ARENA_HALF_SIZE + 3; // l'avant n'a pas encore passé l'arène
  fill.visible = arrows.visible = waiting || sweeping;
  fill.material.opacity = 0.16 + 0.12 * warn + 0.06 * Math.sin(t * 16);
  arrows.material.opacity = 0.55 + 0.35 * Math.sin(t * 18);
  tex.offset.y = t * (1 + warn * 3);
  // les phares grandissent au fond du tunnel
  glow.visible = waiting || s < -STATION.half + 4;
  glow.scale.setScalar(0.6 + warn * 3.2 + Math.sin(t * 30) * 0.1);
  trainObj.visible = !waiting;
  if (!waiting) trainObj.position.set(dir * s, Math.sin(t * 40) * 0.015, STATION.trackNear);
  // papiers soulevés par le souffle, derrière l'avant de la rame
  for (const p of papers) {
    const x = waiting ? 0 : s - p.off * 1.4;
    p.p.visible = !waiting && Math.abs(x) < ARENA_HALF_SIZE + 2 && p.off * 1.4 < s + 20;
    if (!p.p.visible) continue;
    const age = (s - x) / 14;
    p.p.position.set(dir * x, 0.3 + Math.abs(Math.sin(age * 4 + p.side * 6)) * 1.6, h.z + (p.side - 0.5) * 2.2 + age * 0.8);
    p.p.rotation.set(t * p.spin, t * p.spin * 0.7, p.side * 3);
  }
}

// Le danger de l'Élysée : cercle rouge + meute de photographes qui se masse au bord le plus
// proche, vise et mitraille au flash. Tout se déduit de (x, z, timer, id) : rien à envoyer de
// plus en ligne.
const CREW = 7;
const FLASH_TOTAL = 90 + FLASH.after; // durée de vie du danger (alerte + après la salve)
let photographers = null; // modèles fusionnés une fois, puis copiés (géométries partagées)
function photographerTemplates() {
  if (photographers) return photographers;
  photographers = [0, 1, 2, 3].map((v) => {
    const root = buildPhotographer(v);
    bake(root, { wobble: 0.01, wobbleFreq: 2, castShadow: true });
    root.traverse((o) => (o.userData.shared = true));
    return root;
  });
  return photographers;
}
let flashMaterial = null;

function buildFlash(h) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(h.x, 0.04, h.z);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.25, depthWrite: false }));
  fill.rotation.x = -Math.PI / 2;
  fill.position.set(h.x, 0.03, h.z);
  g.add(ring, fill);
  // le bord le plus proche du cercle (gauche, droite ou fond ; jamais devant la caméra télé)
  const edge = ARENA_HALF_SIZE + 1.5;
  const sides = [
    { d: h.x + edge, out: { x: -1, z: 0 } },
    { d: edge - h.x, out: { x: 1, z: 0 } },
    { d: h.z + edge, out: { x: 0, z: -1 } },
  ].sort((a, b) => a.d - b.d);
  const out = sides[0].out;
  const along = { x: -out.z, z: out.x };
  const rnd = seeded(h.id * 7 + 3);
  const templates = photographerTemplates();
  flashMaterial ??= new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const proj = along.x ? h.x : h.z; // place du cercle le long du bord
  const crew = [];
  for (let i = 0; i < CREW; i++) {
    const obj = templates[(i + h.id) % templates.length].clone();
    const sprite = new THREE.Sprite(flashMaterial);
    sprite.userData.shared = true;
    sprite.visible = false;
    obj.add(sprite);
    sprite.position.copy(PHOTOGRAPHER_FLASH);
    g.add(obj);
    const offset = Math.max(-9, Math.min(9, proj + (i - (CREW - 1) / 2) * 0.85 + rnd.range(-0.15, 0.15)));
    const depth = (i % 2) * 0.45 + rnd.range(-0.08, 0.08); // deux rangs serrés
    // la salve tombe pour tous à l'impact, puis chacun refait 2 ou 3 flashs
    const pops = [90];
    for (let k = 0; k < 3; k++) pops.push(90 + rnd.int(5, FLASH.after - 12));
    crew.push({ obj, sprite, offset, depth, pops, phase: rnd() * 6, s: rnd.range(0.92, 1.05) });
  }
  g.userData = { flash: true, ring, fill, crew, out, along, edge };
  return g;
}

function updateFlash(g, h, t) {
  const { ring, fill, crew, out, along, edge } = g.userData;
  const elapsed = FLASH_TOTAL - h.timer; // 0 -> 130 ; la salve à 90
  const warning = elapsed < 90;
  const progress = Math.min(1, elapsed / 90);
  ring.visible = fill.visible = warning || elapsed < 96;
  ring.scale.setScalar(h.radius);
  fill.scale.setScalar(h.radius * progress);
  ring.material.opacity = 0.5 + 0.4 * Math.sin(t * 18);
  const enter = Math.min(1, elapsed / 28); // ils accourent
  const leave = Math.max(0, (elapsed - 108) / 22); // puis s'en vont
  for (const c of crew) {
    const back = (1 - enter) * 2.2 + leave * 2.2;
    const px = along.x * c.offset + out.x * (edge + c.depth + back);
    const pz = along.z * c.offset + out.z * (edge + c.depth + back);
    const running = enter < 1 || leave > 0;
    const jostle = running ? Math.abs(Math.sin(t * 14 + c.phase)) * 0.12 : Math.abs(Math.sin(t * 5 + c.phase)) * 0.03;
    c.obj.position.set(px + along.x * Math.sin(t * 3 + c.phase) * 0.06, jostle, pz + along.z * Math.sin(t * 3 + c.phase) * 0.06);
    c.obj.rotation.y = Math.atan2(h.x - px, h.z - pz);
    const aim = elapsed > 62 && elapsed < 100 ? 0.92 : 1; // ils s'accroupissent pour viser
    c.obj.scale.set(c.s, c.s * aim, c.s);
    if (leave >= 1) c.obj.scale.setScalar(0.001);
    const pop = c.pops.some((p) => elapsed >= p && elapsed < p + 3);
    c.sprite.visible = pop;
    if (pop) c.sprite.scale.setScalar(elapsed < 93 ? 2.6 : 1.6);
  }
}

export function createPropsView(scene) {
  const crates = new Map();
  const pickups = new Map();
  const hazards = new Map();

  function sync(map, list, build) {
    for (const item of list) if (!map.has(item.id)) map.set(item.id, build(item));
    for (const [id, obj] of map) {
      if (!list.some((i) => i.id === id)) {
        scene.remove(obj);
        obj.traverse((o) => {
          if (o.userData.shared) return; // modèle partagé (photographes)
          o.geometry?.dispose();
          if (!o.userData.isOutline) o.material?.dispose();
        });
        map.delete(id);
      }
    }
  }

  return {
    update(state, t) {
      sync(crates, state.crates, () => {
        const g = buildCrate();
        scene.add(g);
        return g;
      });
      sync(pickups, state.pickups, (p) => {
        const g = buildPickup(p.kind);
        scene.add(g);
        return g;
      });
      sync(hazards, state.hazards, (h) => {
        if (h.kind === 'charge' || h.kind === 'flash' || h.kind === 'train') {
          const g = h.kind === 'charge' ? buildCharge(h) : h.kind === 'train' ? buildTrainHazard(h) : buildFlash(h);
          scene.add(g);
          return g;
        }
        const g = new THREE.Group();
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        const fillMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.25, depthWrite: false });
        const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40), fillMat);
        fill.rotation.x = -Math.PI / 2;
        fill.position.y = 0.03;
        const falling = buildFalling(state.arena);
        g.add(ring, fill, falling);
        g.userData = { ring, fill, falling };
        scene.add(g);
        return g;
      });

      for (const c of state.crates) {
        const g = crates.get(c.id);
        g.position.set(c.x + (c.shake > 0 ? (Math.random() - 0.5) * 0.1 : 0), 0, c.z);
        g.rotation.z = c.hp < 2 ? 0.06 : 0; // un peu de travers quand elle est abîmée
      }
      for (const p of state.pickups) {
        const g = pickups.get(p.id);
        g.position.set(p.x, 0, p.z);
        const item = g.userData.item;
        item.position.y = 0.45 + Math.sin(t * 4 + p.id) * 0.08;
        item.rotation.y = t * 2;
        g.visible = p.life > 120 || Math.floor(p.life / 6) % 2 === 0; // clignote avant de disparaître
      }
      for (const h of state.hazards) {
        const g = hazards.get(h.id);
        if (g.userData.charge) {
          updateCharge(g, h, t);
          continue;
        }
        if (g.userData.flash) {
          updateFlash(g, h, t);
          continue;
        }
        if (g.userData.train) {
          updateTrainHazard(g, h, t);
          continue;
        }
        const { ring, fill, falling } = g.userData;
        g.position.set(h.x, 0, h.z);
        const progress = 1 - h.timer / 90; // 0 -> 1
        ring.scale.setScalar(h.radius);
        fill.scale.setScalar(h.radius * progress); // le disque se remplit jusqu'à l'impact
        ring.material.opacity = 0.5 + 0.4 * Math.sin(t * 18);
        // L'objet tombe pendant la dernière demi-seconde
        const fall = Math.max(0, (progress - 0.67) / 0.33);
        falling.visible = fall > 0;
        falling.position.y = 9 * (1 - fall * fall) + 0.3;
      }
    },
  };
}
