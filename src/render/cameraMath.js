// Calculs de caméra (sans affichage) : où se place la caméra « épaule », et comment
// passer des directions de l'écran à celles de l'arène, et inversement.
//
// yaw = direction où regarde la caméra, vue du dessus (même repère que `facing`) :
//   avant = (sin yaw, cos yaw), droite de l'écran = (-cos yaw, sin yaw).
// La caméra télé regarde toujours vers le fond de l'arène (-z).

import { ARENA_HALF_SIZE } from '../game/arena.js';

export const TV_YAW = Math.PI;
export const CAMERAS = ['tele', 'epaule'];

const SHOULDER = {
  back: 3.2, // distance derrière le joueur (m)
  side: 1.9, // décalage vers la droite : on ne cache pas l'adversaire
  // Tout près, elle glisse plus sur le côté et se rapproche. side : au moins 1,85, sinon les
  // grosses têtes de carnaval cachent la tête ou le bras armé de l'adversaire (voir les tests).
  near: { from: 2.4, to: 1, side: 1.9, back: 0.5 },
  height: 3.3,
  farther: 0.15, // recule un peu quand l'adversaire s'éloigne (m par mètre)
  maxFarther: 1.2,
  lookHeight: 1,
  turn: 7, // vitesse pour se tourner vers l'adversaire...
  maxTurn: 4, // ... sans jamais tourner trop vite (radians / s)
  edge: 1.6, // ne sort pas de l'arène de plus de 1,6 m (sinon elle entre dans le décor)
};

// Caméra télé : assez basse pour voir le décor derrière les combattants. Quand l'un passe
// derrière l'autre (vus de la caméra), elle monte toute seule, sinon il serait caché.
// Mesures (situations où une tête est cachée à plus de 50 %, de près) : 270 avec l'ancienne
// caméra fixe (inclinée de 26°), 143 avec celle-ci, qui montre en plus les persos ~12 % plus gros.
// Test : « caméra télé » dans tools/test-combat.mjs.
export const TV = {
  radius: 11, // distance au point visé (m), avant le zoom
  low: 17, // inclinaison quand ils sont côte à côte (degrés)
  high: 34, // ... et quand l'un est derrière l'autre
  lookHeight: 1.2, // hauteur du point visé (m)
  front: 0.3, // vise plus bas près du bord de devant (sinon les pieds sortent de l'image)
  depth: 0.75, // suit en bonne partie vers l'avant et le fond (avec 0,6, celui de devant sortait de l'image)...
  maxZ: 17, // ... sans jamais reculer dans le public (l'ancienne caméra allait jusqu'à ~19,7 m)
};

const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// De combien la caméra télé doit monter (0 à 1) : l'un derrière l'autre, et pas trop loin.
export function tvRaise(a, b) {
  const dx = Math.abs(b.x - a.x);
  const dz = Math.abs(b.z - a.z);
  const lined = dz / (dx + dz + 1e-6); // 0 = côte à côte, 1 = l'un derrière l'autre
  return smoothstep(0.4, 0.85, lined) * (1 - smoothstep(3, 6, Math.hypot(dx, dz)));
}

// Où placer la caméra télé. point = ce qu'on suit (le milieu des combattants), zoom < 1 = plus près.
export function tvPose(point, zoom = 1, raise = 0) {
  const pitch = ((TV.low + (TV.high - TV.low) * raise) * Math.PI) / 180;
  const z = point.z * TV.depth;
  const y = TV.lookHeight - TV.front * smoothstep(3, 8, point.z);
  return {
    position: { x: point.x, y: y + TV.radius * Math.sin(pitch) * zoom, z: Math.min(TV.maxZ, z + TV.radius * Math.cos(pitch) * zoom) },
    target: { x: point.x, y, z },
  };
}

// Ce que pousse le joueur (x = droite de l'écran, z = bas de l'écran) -> direction dans l'arène.
export function screenToWorld(x, z, yaw) {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return { x: -c * x - s * z, z: s * x - c * z };
}

// Direction dans l'arène -> direction à l'écran (x = droite, z = bas).
export function worldToScreen(x, z, yaw) {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return { x: -c * x + s * z, z: -(s * x + c * z) };
}

export function bearingTo(me, opponent) {
  return Math.atan2(opponent.x - me.x, opponent.z - me.z);
}

// Plus petit angle pour aller de a à b.
function angleBetween(a, b) {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

// Direction « vers le haut » pour les commandes, avec la caméra épaule. La caméra tourne
// avec un peu de retard : si on la suivait, tourner autour de l'adversaire nous en
// éloignerait. On vise donc l'adversaire lui-même, sauf s'il vient de passer derrière
// nous (là, on suit la caméra, pour que les commandes ne s'inversent pas d'un coup).
export function controlYaw(cameraYaw, me, opponent) {
  const diff = angleBetween(cameraYaw, bearingTo(me, opponent));
  const t = Math.max(0, Math.min(1, (1.2 - Math.abs(diff)) / 0.5));
  return cameraYaw + diff * t * t * (3 - 2 * t);
}

// Tourne en douceur vers la direction voulue.
export function turnYaw(yaw, wanted, dt) {
  const diff = angleBetween(yaw, wanted);
  const step = diff * (1 - Math.exp(-SHOULDER.turn * dt));
  const max = SHOULDER.maxTurn * dt;
  return yaw + Math.max(-max, Math.min(max, step));
}

// Où placer la caméra épaule, et quel point regarder. close < 1 la rapproche (supers, ralenti).
export function shoulderPose(me, opponent, yaw, close = 1) {
  const distance = Math.hypot(opponent.x - me.x, opponent.z - me.z);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = -fz;
  const rz = fx;
  const { near } = SHOULDER;
  const n = Math.max(0, Math.min(1, (near.from - distance) / (near.from - near.to)));
  const closeness = n * n * (3 - 2 * n); // 0 = loin, 1 = au contact
  const farther = Math.min(SHOULDER.maxFarther, Math.max(0, distance - 2) * SHOULDER.farther);
  const back = (SHOULDER.back + farther - near.back * closeness) * close;
  const side = (SHOULDER.side + near.side * closeness) * close;
  const limit = ARENA_HALF_SIZE + SHOULDER.edge;
  const wanted = { x: me.x - fx * back + rx * side, z: me.z - fz * back + rz * side };
  const x = Math.max(-limit, Math.min(limit, wanted.x));
  const z = Math.max(-limit, Math.min(limit, wanted.z));
  // Au bord de l'arène, elle est bloquée : elle monte pour continuer à tout voir
  const blocked = Math.hypot(wanted.x - x, wanted.z - z);
  const ahead = Math.min(distance, 5) * 0.55;
  return {
    position: { x, y: SHOULDER.height * (0.6 + 0.4 * close) + blocked * 0.8, z },
    target: { x: me.x + fx * ahead + rx * 0.35, y: SHOULDER.lookHeight, z: me.z + fz * ahead + rz * 0.35 },
  };
}
