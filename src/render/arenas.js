// Les arènes : le ring (zone de combat, toujours 20 m x 20 m) + le décor autour.
// Tout est construit avec des formes simples et des textures dessinées par le
// code (pas d'images externes). Le style définitif viendra à l'étape 10.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../game/arena.js';

const H = ARENA_HALF_SIZE;
const GROUND_Y = -0.9; // le ring est une estrade, le sol autour est plus bas

// --- Outils ---------------------------------------------------------------

function canvasTexture(size, draw, repeat = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  return tex;
}

// Petites variations de couleur pour un rendu moins « plat ».
function shade(hex, amount) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
}

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

// Le ring : sol texturé, socle, bordures sur les 4 côtés et poteaux aux coins.
function buildRing(group, { floor, border, post, base }) {
  const size = H * 2;
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, 0.4, size),
    new THREE.MeshStandardMaterial({ map: floor, roughness: 0.85 }),
  );
  floorMesh.position.y = -0.2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(size + 1, 1, size + 1), std(base));
  baseMesh.position.y = -0.4 - 0.5 + 0.0001;
  group.add(baseMesh);

  // Bordure : 3 morceaux de couleur par côté
  const third = size / 3;
  const mats = border.map((c) => std(c, { roughness: 0.6 }));
  for (let side = 0; side < 4; side++) {
    const angle = (side * Math.PI) / 2;
    for (let k = 0; k < 3; k++) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(third, 0.3, 0.3), mats[k % mats.length]);
      const along = -H + third * (k + 0.5);
      const z = H + 0.15;
      piece.position.set(along * Math.cos(angle) + z * Math.sin(angle), 0.15, -along * Math.sin(angle) + z * Math.cos(angle));
      piece.rotation.y = angle;
      piece.castShadow = true;
      group.add(piece);
    }
  }

  const postMat = std(post, { metalness: 0.3, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 16), postMat);
      p.position.set(sx * (H + 0.15), 0.8, sz * (H + 0.15));
      p.castShadow = true;
      group.add(p);
    }
  }
}

function buildGround(group, material) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  group.add(ground);
}

// Drapeau tricolore sur un mât.
function buildFlag(group, x, z) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 8), std(0xcccccc, { metalness: 0.6 }));
  pole.position.set(x, GROUND_Y + 3, z);
  group.add(pole);
  const tex = canvasTexture(96, (ctx, s) => {
    ['#2a4fa8', '#f2f2f2', '#d23a3a'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((i * s) / 3, 0, s / 3 + 1, s);
    });
  });
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 1.2),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  flag.position.set(x + 0.95, GROUND_Y + 5.3, z);
  group.add(flag);
}

// --- Arène 1 : l'Hémicycle ------------------------------------------------

function buildHemicycle(group) {
  const parquet = canvasTexture(512, (ctx, s) => {
    const rows = 16;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -40;
      while (x < s) {
        const w = 90 + ((r * 37 + x) % 50);
        ctx.fillStyle = shade(0xb07a45, ((r * 13 + x) % 7) / 60 - 0.05);
        ctx.fillRect(x, r * h, w - 2, h - 2);
        x += w;
      }
    }
  });
  buildRing(group, { floor: parquet, border: [0x2a4fa8, 0xf2f2f2, 0xd23a3a], post: 0xe8c547, base: 0x5a2a1e });
  buildGround(group, std(0x7a1f24, { roughness: 1 })); // moquette rouge

  // Gradins en demi-cercle : sièges rouges sur des marches en bois.
  const tiers = 5;
  const seatsPerMeter = 1 / 1.25;
  let count = 0;
  const rows = [];
  for (let t = 0; t < tiers; t++) {
    const r = 16 + t * 1.6;
    const arc = (Math.PI * 200) / 180; // 200° d'arc, face au ring
    const n = Math.floor(r * arc * seatsPerMeter);
    rows.push({ r, n, arc, height: 0.5 + t * 0.7 });
    count += n;
  }
  const stepMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1, 1.5), std(0x6b4226), count);
  const seatMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.5, 0.7), std(0xb3262e, { roughness: 0.7 }), count);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (const { r, n, arc, height } of rows) {
    for (let k = 0; k < n; k++) {
      const a = -arc / 2 + (arc * (k + 0.5)) / n;
      const x = r * Math.sin(a);
      const z = -r * Math.cos(a);
      dummy.position.set(x, GROUND_Y + height / 2, z);
      dummy.lookAt(0, GROUND_Y + height / 2, 0);
      dummy.scale.set(1, height, 1);
      dummy.updateMatrix();
      stepMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.y = GROUND_Y + height + 0.25;
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatMesh.setMatrixAt(i, dummy.matrix);
      i++;
    }
  }
  group.add(stepMesh, seatMesh);

  buildFlag(group, -13, -13);
  buildFlag(group, 12, -13);

  return {
    background: 0xd9c7a5,
    fog: [35, 80],
    hemi: [0xfff2dd, 0x5a3b2a, 1.2],
    sun: [0xfff0d8, 2.2],
  };
}

// --- Arène 2 : le Plateau télé --------------------------------------------

function buildTvStudio(group) {
  const floor = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#141a33';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(80, 220, 255, 0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      const p = (i * s) / 8;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 80, 200, 0.6)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  });
  buildRing(group, { floor, border: [0x29d3ff, 0xff4fcf, 0x29d3ff], post: 0xdddddd, base: 0x0d1022 });
  buildGround(group, std(0x07080f, { roughness: 0.4, metalness: 0.2 }));

  // Écran géant derrière le ring (émission fictive).
  const screenTex = canvasTexture(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#1f3fbf');
    g.addColorStop(1, '#c4237a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('LE GRAND', s / 2, s / 2 - 20);
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.fillText('DÉBAT', s / 2, s / 2 + 90);
    ctx.fillStyle = '#ff3b3b';
    ctx.beginPath();
    ctx.arc(60, 60, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('DIRECT', 90, 72);
  });
  // (atténué pour ne pas gêner la lecture du chrono et des barres de vie)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ map: screenTex, color: 0x9a9a9a }),
  );
  screen.position.set(0, GROUND_Y + 4.6, -18);
  group.add(screen);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(19, 9, 0.5), std(0x222631, { metalness: 0.5 }));
  frame.position.set(0, GROUND_Y + 4.6, -18.3);
  group.add(frame);

  // Colonnes lumineuses sur les côtés
  const neon = [0x29d3ff, 0xff4fcf];
  for (let k = 0; k < 6; k++) {
    const side = k % 2 ? 1 : -1;
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 7, 0.5),
      new THREE.MeshBasicMaterial({ color: neon[Math.floor(k / 2) % 2] }),
    );
    col.position.set(side * 15, GROUND_Y + 3.5, -12 + Math.floor(k / 2) * 7);
    group.add(col);
  }

  // Faisceaux de projecteurs (cônes transparents)
  const beamMat = (c) =>
    new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
  [
    [-8, -9, 0x29d3ff],
    [8, -9, 0xff4fcf],
    [-9, 6, 0xff4fcf],
    [9, 6, 0x29d3ff],
  ].forEach(([x, z, c]) => {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 14, 24, 1, true), beamMat(c));
    beam.position.set(x, 7, z);
    group.add(beam);
  });

  return {
    background: 0x0b0f1e,
    fog: [30, 70],
    hemi: [0x8fa6ff, 0x1a0f2a, 1.0],
    sun: [0xffffff, 2.0],
  };
}

// --- Arène 3 : le Marché --------------------------------------------------

function buildMarket(group) {
  const cobbles = (base, repeat = 1) =>
    canvasTexture(512, (ctx, s) => {
      ctx.fillStyle = shade(base, -0.15);
      ctx.fillRect(0, 0, s, s);
      const n = 12;
      const c = s / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = shade(base, (((i * 7 + j * 13) % 9) - 4) / 60);
          const off = (j % 2) * (c / 2);
          ctx.beginPath();
          ctx.roundRect(i * c + off + 3, j * c + 3, c - 6, c - 6, 10);
          ctx.fill();
        }
      }
    }, repeat);
  buildRing(group, { floor: cobbles(0xb9ad9a), border: [0x8a5a2b, 0x6e4520, 0x8a5a2b], post: 0x6e4520, base: 0x6b625a });
  buildGround(group, new THREE.MeshStandardMaterial({ map: cobbles(0x8d8579, 10), roughness: 1 }));

  // Étals avec auvents rayés et fruits / légumes
  const awningColors = ['#d23a3a', '#2f8f4e', '#2a4fa8', '#e08a1e'];
  const produce = [0xe74c3c, 0xf39c12, 0x27ae60, 0xf1c40f, 0x8e44ad];
  const stalls = [
    [-9, -14, 0],
    [-3, -14, 0],
    [3, -14, 0],
    [9, -14, 0],
    [-14, -5, Math.PI / 2],
    [-14, 3, Math.PI / 2],
    [14, -5, -Math.PI / 2],
    [14, 3, -Math.PI / 2],
  ];
  const fruitGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const fruitMats = produce.map((c) => std(c, { roughness: 0.5 }));
  stalls.forEach(([x, z, rot], idx) => {
    const stall = new THREE.Group();
    const table = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 1.6), std(0x8a5a2b));
    table.position.y = 0.5;
    stall.add(table);
    for (const px of [-1.9, 1.9]) {
      for (const pz of [-0.7, 0.7]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), std(0x555555));
        pole.position.set(px, 1.3, pz);
        stall.add(pole);
      }
    }
    const color = awningColors[idx % awningColors.length];
    const stripes = canvasTexture(64, (ctx, s) => {
      for (let k = 0; k < 8; k++) {
        ctx.fillStyle = k % 2 ? '#f5f0e6' : color;
        ctx.fillRect((k * s) / 8, 0, s / 8 + 1, s);
      }
    });
    const awning = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 2),
      new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.9 }),
    );
    awning.position.set(0, 2.7, 0);
    awning.rotation.x = -Math.PI / 2 + 0.25;
    stall.add(awning);
    // Fruits en tas sur la table
    for (let f = 0; f < 18; f++) {
      const fruit = new THREE.Mesh(fruitGeo, fruitMats[(idx + Math.floor(f / 6)) % fruitMats.length]);
      fruit.position.set(-1.5 + (f % 6) * 0.55 + (Math.floor(f / 6) % 2) * 0.2, 1.15, -0.4 + Math.floor(f / 6) * 0.4);
      stall.add(fruit);
    }
    stall.position.set(x, GROUND_Y, z);
    stall.rotation.y = rot;
    group.add(stall);
  });

  // Caisses empilées
  const crateMat = std(0xa87443);
  [
    [-12.5, -11],
    [12.5, -11],
    [-12.5, 8],
    [12.7, 8.5],
  ].forEach(([x, z]) => {
    for (let k = 0; k < 3; k++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), crateMat);
      crate.position.set(x + (k === 2 ? 0.2 : k * 1), GROUND_Y + 0.35 + (k === 2 ? 0.7 : 0), z);
      crate.rotation.y = k * 0.3;
      group.add(crate);
    }
  });

  // Lampadaires
  for (const [x, z] of [[-12, -16], [12, -16]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5, 8), std(0x2d3a34, { metalness: 0.5 }));
    pole.position.set(x, GROUND_Y + 2.5, z);
    group.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1b8 }));
    lamp.position.set(x, GROUND_Y + 5.1, z);
    group.add(lamp);
  }

  return {
    background: 0x9cc7ef,
    fog: [35, 85],
    hemi: [0xdfefff, 0x6b5a45, 1.3],
    sun: [0xfff6e0, 2.4],
  };
}

// --- Liste des arènes -----------------------------------------------------

export const ARENAS = [
  { id: 'hemicycle', name: "L'Hémicycle", desc: 'Débat houleux sous les dorures', swatch: '#b3262e', build: buildHemicycle },
  { id: 'plateau', name: 'Le Plateau Télé', desc: 'En direct, sous les projecteurs', swatch: '#29d3ff', build: buildTvStudio },
  { id: 'marche', name: 'Le Marché', desc: 'La campagne, au plus près des gens', swatch: '#2f8f4e', build: buildMarket },
];

export function getArena(id) {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

export function randomArena() {
  return ARENAS[Math.floor(Math.random() * ARENAS.length)];
}
