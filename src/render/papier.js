// Rendu « papier mâché de carnaval » :
//   - la surface est faite de bandes de papier collées les unes sur les autres
//     (petits reliefs aux bords des bandes, fibres, bosses « faites main »),
//   - elle est peinte à la gouache : 3 tons comme le dessin animé, mais la limite
//     entre l'ombre et la lumière est irrégulière, comme un coup de pinceau,
//   - un vernis brillant donne un petit reflet (les têtes de carnaval sont vernies).
//
// Tout est calculé par la carte graphique à partir de la position du point sur
// l'objet : pas d'image, et ça marche sur n'importe quelle forme (même une tête
// sculptée à partir de mesures, plus tard).

import * as THREE from 'three';

// Réglages par défaut d'une matière.
//   strips : relief des bandes de papier (0 = lisse)
//   weave  : trame de tissu (pour les costumes)
//   scale  : taille du motif (plus grand = bandes plus petites)
//   gloss  : force du reflet du vernis
//   brush  : irrégularité de la limite ombre / lumière
const PRESETS = {
  paper: { strips: 1, weave: 0, scale: 9, gloss: 0.5, brush: 1 },
  cloth: { strips: 0.25, weave: 0.5, scale: 9, gloss: 0, brush: 0.7 },
  hair: { strips: 0.8, weave: 0, scale: 12, gloss: 0.2, brush: 1.2 },
  glossy: { strips: 0.3, weave: 0, scale: 12, gloss: 1, brush: 0.5 },
  // Décors (arènes) : les objets sont grands, donc les bandes de papier aussi.
  decor: { strips: 0.75, weave: 0, scale: 3.2, gloss: 0.12, brush: 1.1 },
  // Panneaux de carton peint (toiles de fond, comme au théâtre)
  cardboard: { strips: 0.3, weave: 0, scale: 1.6, gloss: 0, brush: 1.3 },
  // Tissu des décors (rideaux, tentures, auvents)
  drape: { strips: 0.2, weave: 0.35, scale: 3.5, gloss: 0, brush: 0.9 },
};

// Bloc de 32 × 32 × 32 valeurs au hasard (toujours les mêmes), qui se répète.
const NOISE_SIZE = 32;
let noiseTexture = null;
function noiseBlock() {
  if (noiseTexture) return noiseTexture;
  const data = new Uint8Array(NOISE_SIZE ** 3);
  let seed = 12345;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  noiseTexture = new THREE.Data3DTexture(data, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  noiseTexture.format = THREE.RedFormat;
  noiseTexture.minFilter = THREE.LinearFilter;
  noiseTexture.magFilter = THREE.LinearFilter;
  noiseTexture.wrapS = THREE.RepeatWrapping;
  noiseTexture.wrapT = THREE.RepeatWrapping;
  noiseTexture.wrapR = THREE.RepeatWrapping;
  noiseTexture.unpackAlignment = 1;
  noiseTexture.needsUpdate = true;
  return noiseTexture;
}

// Détail du papier (bandes, fibres, relief), commun à toutes les matières.
// Coupé en qualité graphique « basse » : il reste les couleurs et les 3 tons.
const paperDetail = { value: 1 };
export function setPaperDetail(on) {
  paperDetail.value = on ? 1 : 0;
}

const NOISE_GLSL = /* glsl */ `
#define NOISE_SIZE ${NOISE_SIZE}.0
uniform highp sampler3D uNoise;
uniform float uDetail;
varying vec3 vPaperPos;
uniform vec4 uPaper;   // strips, weave, scale, gloss
uniform float uBrush;
float paperBand = 0.0;

float pHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
// Bruit doux, lu dans un bloc de valeurs au hasard préparé une seule fois (voir
// noiseBlock). Le recalculer pour chaque pixel était trop lourd pour un téléphone.
float pNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / NOISE_SIZE).r;
}

// Une couche de bandes de papier : les bandes suivent la direction a et sont
// empilées dans la direction b. Renvoie (relief du bord, teinte de la bande).
vec2 stripLayer(vec3 p, vec3 a, vec3 b, float seed) {
  float across = dot(p, b) + (pNoise(p * 1.3 + seed) - 0.5) * 0.5; // bords déchirés
  float id = floor(across);
  float f = fract(across);
  float along = dot(p, a) * 0.35 + pHash(vec3(id, seed, 1.7)) * 9.0 + (pNoise(p * 1.1 + seed * 2.0) - 0.5) * 0.4;
  float aid = floor(along);
  float af = fract(along);
  // Le bord d'une bande recouvre la précédente : petite marche de relief.
  float w = fwidth(across) * 1.5 + 0.14;
  float edge = smoothstep(0.0, w, f) * (1.0 - 0.35 * f);
  float edgeAlong = smoothstep(0.0, w * 1.3, af);
  float tint = pHash(vec3(id, aid, seed));
  return vec2(edge * edgeAlong, tint);
}

// Relief total + teinte (x = relief, y = teinte -0.5..0.5, z = fibres)
vec3 paperField(vec3 p) {
  vec3 q = p * uPaper.z;
  vec2 l1 = stripLayer(q, normalize(vec3(1.0, 0.35, 0.2)), normalize(vec3(-0.3, 1.0, 0.15)), 1.0);
  vec2 l2 = stripLayer(q * 1.13 + 5.0, normalize(vec3(0.2, 1.0, -0.4)), normalize(vec3(1.0, -0.1, 0.45)), 2.0);
  vec2 l3 = stripLayer(q * 0.91 - 3.0, normalize(vec3(0.5, -0.4, 1.0)), normalize(vec3(0.6, 0.8, -0.1)), 3.0);
  float h = (l1.x + l2.x * 0.8 + l3.x * 0.6) * uPaper.x;
  float tint = ((l1.y + l2.y + l3.y) / 3.0 - 0.5) * uPaper.x;
  // Bosses « faites main » (grandes) et fibres du papier (fines)
  float lumps = pNoise(p * 2.5) * 1.5;
  float fibre = pNoise(q * vec3(9.0, 2.2, 2.2) + 11.0);
  // Trame de tissu, qui s'efface au loin pour ne pas scintiller
  float k = uPaper.z * 9.0;
  vec2 wv = vec2(dot(p, vec3(1.0, 0.0, 0.3)), p.y) * k;
  float fade = 1.0 - smoothstep(0.25, 0.7, length(fwidth(wv)));
  float weave = (sin(wv.x) * sin(wv.y)) * fade * uPaper.y;
  // (hauteurs en mètres : une bande de papier fait ~2 mm d'épaisseur)
  return vec3(h * 0.0025 + lumps * 0.012 + weave * 0.0015, tint, fibre);
}
`;

let uid = 0;

// Crée une matière papier mâché peint. `type` : paper | cloth | hair | glossy.
export function papierMaterial(color, type = 'paper', extra = {}) {
  const preset = PRESETS[type] ?? PRESETS.paper;
  const mat = new THREE.MeshToonMaterial({ color, ...extra });
  const uniforms = {
    uPaper: { value: new THREE.Vector4(preset.strips, preset.weave, preset.scale, preset.gloss) },
    uBrush: { value: preset.brush },
    uNoise: { value: noiseBlock() },
    uDetail: paperDetail,
  };
  mat.userData.paper = uniforms;
  mat.customProgramCacheKey = () => 'papier-v2';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaperPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaperPos = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      // Éclairage en 3 tons, à bord irrégulier (coup de pinceau)
      .replace(
        '#include <gradientmap_pars_fragment>',
        /* glsl */ `
vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
  float d = dot(normal, lightDirection) * 0.5 + 0.5 + paperBand;
  float fw = fwidth(d) + 0.045;
  float t1 = smoothstep(0.40 - fw, 0.40 + fw, d);
  float t2 = smoothstep(0.70 - fw, 0.70 + fw, d);
  return vec3(mix(mix(0.38, 0.7, t1), 1.0, t2));
}
`,
      )
      // Relief des bandes + variations de peinture
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
if (uDetail > 0.5) {
  vec3 pf = paperField(vPaperPos);
  // Relief : on penche la normale selon la pente du relief à l'écran
  vec3 dpdx = dFdx(-vViewPosition);
  vec3 dpdy = dFdy(-vViewPosition);
  float hx = dFdx(pf.x);
  float hy = dFdy(pf.x);
  vec3 r1 = cross(dpdy, normal);
  vec3 r2 = cross(normal, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (hx * r1 + hy * r2);
  normal = normalize(abs(det) * normal - grad);
  // Peinture : chaque bande a une teinte un peu différente, coups de pinceau
  float stroke = pNoise(vPaperPos * uPaper.z * vec3(1.2, 7.0, 1.2) + 4.0) - 0.5;
  diffuseColor.rgb *= 1.0 + pf.y * 0.14 + stroke * 0.06 - pf.z * 0.04;
  // Bord ombre / lumière irrégulier
  paperBand = (pNoise(vPaperPos * uPaper.z * 1.7 + 7.0) - 0.5) * 0.16 * uBrush + pf.y * 0.05;
}`,
      )
      // Vernis : petit reflet net (peint, pas réaliste)
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  vec3 V = normalize(vViewPosition);
  vec3 H = normalize(directionalLights[0].direction + V);
  float s = dot(normal, H) + paperBand * 0.25;
  outgoingLight += vec3(1.0, 0.97, 0.9) * smoothstep(0.962, 0.975, s) * uPaper.w * 0.25;
}
#endif
#include <opaque_fragment>`,
      );
  };
  mat.name = `papier-${type}-${uid++}`;
  return mat;
}

// Contour brun foncé (plus doux que le noir du dessin animé).
export const papierOutlineMaterial = new THREE.MeshBasicMaterial({ color: 0x2a1a14, side: THREE.BackSide });

// Contour d'une forme sculptée : copie gonflée le long des normales (suit les creux,
// contrairement au simple agrandissement). `thickness` : une épaisseur (m), ou une
// liste avec une épaisseur par point.
export function addNormalOutline(mesh, thickness = 0.012, material = papierOutlineMaterial) {
  const geo = mesh.geometry.clone();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const t = typeof thickness === 'number' ? thickness : thickness[i];
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * t, pos.getY(i) + nor.getY(i) * t, pos.getZ(i) + nor.getZ(i) * t);
  }
  geo.deleteAttribute('color');
  const outline = new THREE.Mesh(geo, material);
  outline.userData.isOutline = true;
  mesh.add(outline);
  return mesh;
}
