// Fissures du papier mâché : plus un perso a perdu de vie, plus sa tête se fissure,
// et la peinture finit par s'écailler (on voit le papier journal dessous).
// C'est la matière elle-même qui s'abîme : aucun effet n'est posé par-dessus le perso.
// Affichage seulement : les règles du combat n'en savent rien.

import { MAX_HEALTH } from '../fighters/fighter.js';

// Vie perdue avant la première fissure, et à partir de laquelle tout est fissuré
const FIRST_CRACK = 0.12;
const FULLY_CRACKED = 0.9;

// Combien la tête est abîmée (0 = neuve, 1 = au plus abîmé) pour cette vie.
export function crackAmount(health) {
  const lost = 1 - Math.max(0, Math.min(MAX_HEALTH, health)) / MAX_HEALTH;
  return Math.max(0, Math.min(1, (lost - FIRST_CRACK) / (FULLY_CRACKED - FIRST_CRACK)));
}

// Va doucement vers la valeur voulue : vite quand ça s'abîme (on voit le coup),
// plus lentement quand ça se répare (nouvelle manche, vie qui remonte).
export function followCracks(shown, wanted, dt) {
  const speed = wanted > shown ? 14 : 2.5;
  return shown + (wanted - shown) * (1 - Math.exp(-speed * dt));
}

const CRACK_GLSL = /* glsl */ `
uniform float uCrack;
vec3 crackHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// x = distance jusqu'au bord de la cellule (là où passe une fissure),
// y = hasard propre à ce bord (ordre d'apparition), z = hasard propre à la cellule
vec3 crackCells(vec3 p) {
  vec3 ip = floor(p);
  vec3 fp = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  vec3 c1 = vec3(0.0);
  vec3 c2 = vec3(0.0);
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + crackHash(ip + g) * 0.85 - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; c2 = c1; d1 = d; c1 = ip + g; }
    else if (d < d2) { d2 = d; c2 = ip + g; }
  }
  return vec3(sqrt(d2) - sqrt(d1), crackHash(c1 + c2 + 0.5).x, crackHash(c1 * 1.7).y);
}
`;

const CRACK_FRAGMENT = /* glsl */ `
if (uCrack > 0.001) {
  // Fissures un peu tordues, comme un vrai papier qui casse
  vec3 cp = vPaperPos * 8.5;
  cp += vec3(pNoise(cp * 0.35), pNoise(cp * 0.35 + 9.0), pNoise(cp * 0.35 + 21.0)) * 0.9 - 0.45;
  vec3 cell = crackCells(cp);
  float aa = fwidth(cell.x) * 1.2 + 0.001;
  // Chaque bord apparaît à son tour quand la tête s'abîme : peu au début, plus à la fin
  // (au plus, 2 sur 3 : on doit toujours reconnaître le perso)
  float reveal = uCrack * uCrack * 0.66;
  float shown = 1.0 - smoothstep(reveal - 0.04, reveal, cell.y);
  float crack = (1.0 - smoothstep(0.028, 0.028 + aa, cell.x)) * shown;
  // Écaille : près d'une fissure, la peinture est partie et le papier journal se voit
  float chip = (1.0 - smoothstep(0.1, 0.1 + aa, cell.x)) * step(cell.z, (uCrack - 0.6) * 0.45) * shown;
  float print = 0.93 - 0.07 * step(0.55, fract(vPaperPos.y * 160.0)) * step(0.3, pNoise(vPaperPos * 40.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.78) * print, chip);
  diffuseColor.rgb *= 1.0 - crack * 0.78;
}
`;

// Ajoute les fissures à une matière papier (celle de la tête). Renvoie le réglage à
// faire varier : { value: 0 à 1 }.
export function addCracks(material) {
  const uniform = { value: 0 };
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    shader.uniforms.uCrack = uniform;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${CRACK_GLSL}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `${CRACK_FRAGMENT}\n#include <emissivemap_fragment>`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}+fissures`;
  return uniform;
}
