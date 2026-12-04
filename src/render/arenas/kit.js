// Boîte à outils des décors « carnaval » : tout est en papier mâché et en carton peint,
// comme un char de carnaval ou un décor de théâtre.
//
// On construit le décor avec des formes simples, rangées dans des groupes (comme
// d'habitude avec Three.js), puis `bake` les fusionne : des centaines de formes
// deviennent quelques objets seulement. C'est ce qui permet beaucoup de détails sans
// ralentir le téléphone (chaque objet séparé coûte cher à la carte graphique).
// Au passage, `bake` déforme un peu les formes (« fait main ») et ajoute les contours.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { papierMaterial, papierOutlineMaterial } from '../papier.js';

// --- Petits outils -----------------------------------------------------------

// Hasard qui donne toujours la même suite (le décor est le même à chaque partie).
export function seeded(seed = 1) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.int = (a, b) => Math.floor(a + (b - a + 1) * next());
  return next;
}

// Couleur un peu plus claire (amount > 0) ou plus foncée (amount < 0).
export function shade(hex, amount, hueShift = 0) {
  const c = new THREE.Color(hex);
  c.offsetHSL(hueShift, 0, amount);
  return c.getHex();
}

// Place un objet (position, rotation autour de la verticale, puis inclinaisons).
export function at(obj, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  obj.position.set(x, y, z);
  obj.rotation.set(rx, ry, rz, 'YXZ');
  return obj;
}

// --- Peinture : matières « en attente » ---------------------------------------
// Une forme reçoit une peinture (couleur + type de matière + épaisseur du contour).
// Ce n'est pas encore la vraie matière : `bake` la remplacera.
//   kind : decor (papier mâché peint), cardboard (carton), drape (tissu),
//          glossy (verni), glow (lumineux, sans ombre), flat (sans relief ni ombre)
const markers = new Map();
export function paint(color, { kind = 'decor', outline = 0.02, map = null, shadow = true } = {}) {
  const key = `${color}|${kind}|${outline}|${map?.uuid ?? ''}|${shadow}`;
  let m = markers.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    m.userData.bake = { kind, outline, map, shadow };
    markers.set(key, m);
  }
  return m;
}

// Une forme peinte. `opts` : comme paint.
export function part(geo, color, opts) {
  return new THREE.Mesh(geo, paint(color, opts));
}

// Géométries courantes (gardées en mémoire : la même boîte sert des centaines de fois)
const geoCache = new Map();
function cached(key, make) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
export const G = {
  box: (w, h, d) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)),
  cyl: (rt, rb, h, seg = 12) => cached(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
  sphere: (r, w = 12, h = 8) => cached(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h)),
  cone: (r, h, seg = 12) => cached(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  torus: (r, t, rs = 6, ts = 16, arc = Math.PI * 2) => cached(`t${r},${t},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc)),
  plane: (w, h) => cached(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h)),
};

// Raccourci : une boîte peinte, posée (x, y = bas de la boîte, z).
export function box(group, w, h, d, color, x, y, z, ry = 0, opts) {
  const m = at(part(G.box(w, h, d), color, opts), x, y + h / 2, z, ry);
  group.add(m);
  return m;
}
export function cyl(group, r, h, color, x, y, z, opts, seg = 12, rTop = r) {
  const m = at(part(G.cyl(rTop, r, h, seg), color, opts), x, y + h / 2, z);
  group.add(m);
  return m;
}

// --- Bruit doux (pour déformer les formes « à la main ») -----------------------
function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const fx = s(x - xi);
  const fy = s(y - yi);
  const fz = s(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}
function wobblePositions(geo, amount, freq) {
  if (!amount) return;
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * freq;
    const y = p.getY(i) * freq;
    const z = p.getZ(i) * freq;
    p.setXYZ(
      i,
      p.getX(i) + (noise3(x, y, z) - 0.5) * amount,
      p.getY(i) + (noise3(x + 31.1, y, z) - 0.5) * amount * 0.6,
      p.getZ(i) + (noise3(x, y + 17.3, z) - 0.5) * amount,
    );
  }
}

// --- Vraies matières ------------------------------------------------------------
function realMaterial(kind, map) {
  const extra = { vertexColors: true };
  if (map) extra.map = map;
  if (kind === 'glow') return new THREE.MeshBasicMaterial({ ...extra });
  if (kind === 'flat') return new THREE.MeshBasicMaterial({ ...extra, toneMapped: true });
  const type = { decor: 'decor', cardboard: 'cardboard', drape: 'drape', glossy: 'glossy' }[kind] ?? 'decor';
  if (kind === 'drape' || map) extra.side = THREE.DoubleSide;
  return papierMaterial(0xffffff, type, extra);
}

// --- Fusion -----------------------------------------------------------------------
// Remplace toutes les formes peintes de `root` par quelques objets fusionnés.
//   wobble     : force de la déformation « faite main » (m)
//   castShadow : les formes projettent une ombre (seulement près du ring)
//   receiveShadow : elles reçoivent les ombres (sols)
export function bake(root, { wobble = 0.03, wobbleFreq = 0.8, castShadow = false, receiveShadow = false } = {}) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const outlines = [];
  const found = [];
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  const box3 = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  root.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && o.material?.userData?.bake) found.push(o);
  });

  for (const o of found) {
    const { kind, outline, map, shadow } = o.material.userData.bake;
    m.multiplyMatrices(toRoot, o.matrixWorld);
    const flip = m.determinant() < 0;
    let g = o.geometry.index ? o.geometry.clone() : o.geometry.clone().setIndex([...Array(o.geometry.attributes.position.count).keys()]);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && !(name === 'uv' && map)) g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.morphAttributes = {};
    g.clearGroups();
    if (flip) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    }
    color.copy(o.material.color);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(cols, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));

    // Contour : une copie un peu plus grosse, retournée (on n'en voit que le bord)
    if (outline > 0) {
      const og = new THREE.BufferGeometry();
      og.setAttribute('position', g.attributes.position.clone());
      og.setIndex(g.index.clone());
      box3.setFromBufferAttribute(og.attributes.position);
      box3.getCenter(center);
      box3.getSize(size);
      // l'épaisseur est donnée dans le repère du monde : on tient compte de l'échelle de la forme
      const sx = new THREE.Vector3().setFromMatrixColumn(m, 0).length() || 1;
      const sy = new THREE.Vector3().setFromMatrixColumn(m, 1).length() || 1;
      const sz = new THREE.Vector3().setFromMatrixColumn(m, 2).length() || 1;
      const kx = 1 + (2 * outline) / Math.max(size.x * sx, 0.01);
      const ky = 1 + (2 * outline) / Math.max(size.y * sy, 0.01);
      const kz = 1 + (2 * outline) / Math.max(size.z * sz, 0.01);
      const p = og.attributes.position;
      for (let i = 0; i < p.count; i++) {
        p.setXYZ(i, center.x + (p.getX(i) - center.x) * kx, center.y + (p.getY(i) - center.y) * ky, center.z + (p.getZ(i) - center.z) * kz);
      }
      og.applyMatrix4(m);
      outlines.push(og);
    }

    g.applyMatrix4(m);
    const key = `${kind}|${map?.uuid ?? ''}|${shadow}`;
    if (!buckets.has(key)) buckets.set(key, { kind, map, shadow, geos: [] });
    buckets.get(key).geos.push(g);
  }

  // On retire les formes d'origine
  for (const o of found) o.parent.remove(o);
  // (et les groupes devenus vides)
  const empty = [];
  root.traverse((o) => {
    if (o !== root && o.type === 'Group' && o.children.length === 0) empty.push(o);
  });
  for (const o of empty) o.parent?.remove(o);

  const meshes = [];
  for (const { kind, map, shadow, geos } of buckets.values()) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    wobblePositions(merged, wobble, wobbleFreq);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, realMaterial(kind, map));
    mesh.castShadow = castShadow && shadow && kind !== 'glow' && kind !== 'flat';
    mesh.receiveShadow = receiveShadow && kind !== 'glow' && kind !== 'flat';
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    meshes.push(mesh);
  }
  if (outlines.length) {
    const merged = mergeGeometries(outlines, false);
    outlines.forEach((g) => g.dispose());
    wobblePositions(merged, wobble, wobbleFreq);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, papierOutlineMaterial);
    mesh.userData.isOutline = true;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

// --- Panneaux et écriteaux peints ------------------------------------------------
// Tous les écriteaux d'une arène sont dessinés sur une seule grande image (un « atlas »),
// pour ne faire qu'un seul objet à la fin.
export function createAtlas(size = 2048) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  let x = 0;
  let y = 0;
  let rowH = 0;
  const pad = 4;

  return {
    texture,
    // Un panneau de wM × hM mètres. draw(ctx, w, h) dessine dans un cadre de w × h pixels.
    // Renvoie une forme plate (face vers +z) à placer devant une planche.
    sign(wM, hM, draw, ppm = 96, opts = {}) {
      let w = Math.max(8, Math.round(wM * ppm));
      let h = Math.max(8, Math.round(hM * ppm));
      if (w > size - 2 * pad) {
        h = Math.round((h * (size - 2 * pad)) / w);
        w = size - 2 * pad;
      }
      if (x + w + pad > size) {
        x = 0;
        y += rowH + pad;
        rowH = 0;
      }
      if (y + h > size) console.warn('atlas plein');
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.translate(x, y);
      draw(ctx, w, h);
      ctx.restore();
      const geo = new THREE.PlaneGeometry(wM, hM);
      const uv = geo.attributes.uv;
      const u0 = (x + 0.5) / size;
      const u1 = (x + w - 0.5) / size;
      const v0 = 1 - (y + h - 0.5) / size;
      const v1 = 1 - (y + 0.5) / size;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
      x += w + pad;
      rowH = Math.max(rowH, h);
      return new THREE.Mesh(geo, paint(0xffffff, { kind: opts.kind ?? 'decor', outline: 0, map: texture }));
    },
    finish() {
      texture.needsUpdate = true;
    },
  };
}

// Écriture « peinte à la main » : chaque lettre penche et bouge un peu.
export const FONTS = {
  paint: '"Arial Black", "Segoe UI Black", Impact, "Roboto Black", sans-serif',
  chalk: '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Coming Soon", cursive',
  serif: 'Georgia, "Times New Roman", serif',
};
export function paintText(ctx, text, cx, cy, size, color, { font = FONTS.paint, weight = '900', jitter = 1, maxWidth = Infinity, seed = 7, outline = null, outlineWidth = 0 } = {}) {
  const rnd = seeded(seed + text.length * 13);
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  let total = ctx.measureText(text).width;
  let s = size;
  if (total > maxWidth) {
    s = (size * maxWidth) / total;
    ctx.font = `${weight} ${s}px ${font}`;
    total = maxWidth;
  }
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let x = cx - total / 2;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    ctx.save();
    ctx.translate(x + w / 2, cy + (rnd() - 0.5) * s * 0.08 * jitter);
    ctx.rotate((rnd() - 0.5) * 0.12 * jitter);
    const k = 1 + (rnd() - 0.5) * 0.1 * jitter;
    ctx.scale(k, k);
    if (outline) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = outlineWidth || s * 0.12;
      ctx.strokeStyle = outline;
      ctx.strokeText(ch, -w / 2, 0);
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, -w / 2, 0);
    ctx.restore();
    x += w;
  }
  ctx.restore();
}

// Fond « peint à la gouache » : couleur de base + traces de pinceau.
export function paintBackground(ctx, w, h, color, { strokes = 40, amount = 0.06, seed = 3 } = {}) {
  const rnd = seeded(seed);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const c = new THREE.Color(color);
  for (let i = 0; i < strokes; i++) {
    const t = c.clone().offsetHSL(0, 0, (rnd() - 0.5) * amount * 2);
    ctx.strokeStyle = `#${t.getHexString()}`;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = Math.max(2, h * rnd.range(0.05, 0.15));
    ctx.lineCap = 'round';
    const y = rnd() * h;
    ctx.beginPath();
    ctx.moveTo(rnd() * w * 0.3 - 10, y);
    ctx.quadraticCurveTo(w * 0.5, y + (rnd() - 0.5) * h * 0.2, w * rnd.range(0.7, 1.1), y + (rnd() - 0.5) * h * 0.1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// Bord peint irrégulier (cadre) autour d'un panneau.
export function paintBorder(ctx, w, h, color, width = 0.06) {
  const t = Math.min(w, h) * width;
  ctx.strokeStyle = color;
  ctx.lineWidth = t;
  ctx.lineJoin = 'round';
  ctx.strokeRect(t / 2 + 1, t / 2 + 1, w - t - 2, h - t - 2);
}

// --- Ciel et toiles de fond -------------------------------------------------------
// Grande sphère peinte en dégradé (vue de l'intérieur), sans brouillard.
export function buildSky(group, stops, radius = 160) {
  const geo = new THREE.SphereGeometry(radius, 24, 16);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / radius); // 0 = horizon, 1 = zénith
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k];
    const [t1, c1] = stops[k + 1];
    c.set(c0).lerp(new THREE.Color(c1), Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
    c.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
  group.add(sky);
  return sky;
}

// Forme plate découpée (silhouette de carton), épaisse de `depth`, face vers +z.
export function cutout(points, depth = 0.08) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

// Nuage de carton (contour bosselé)
export function cloudShape(w, h, bumps = 5, rnd = Math.random) {
  const pts = [];
  // dessous presque plat
  pts.push([-w / 2, 0], [w / 2, 0]);
  for (let i = 0; i <= bumps * 6; i++) {
    const t = i / (bumps * 6);
    const a = Math.PI * t;
    const bump = Math.abs(Math.sin(t * Math.PI * bumps)) * 0.35 + 0.65;
    const r = bump * (0.85 + rnd() * 0.05);
    pts.push([(w / 2) * Math.cos(a) * (0.9 + 0.1 * r), h * Math.sin(a) * r]);
  }
  return pts;
}

// Collines découpées dans le carton (bord supérieur ondulé)
export function hillShape(w, h, waves = 3, rnd = Math.random) {
  const pts = [[-w / 2, -2]];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = h * (0.55 + 0.45 * Math.sin(t * Math.PI * waves + rnd() * 0.3) * Math.sin(t * Math.PI));
    pts.push([-w / 2 + w * t, Math.max(0.2, y)]);
  }
  pts.push([w / 2, -2]);
  return pts;
}

// --- Guirlandes de fanions --------------------------------------------------------
// Un fil tendu entre a et b (qui pend un peu), avec des fanions colorés. Renvoie un
// groupe qui se balance doucement (voir swayBunting).
export function buildBunting(a, b, colors, { sag = 0.8, size = 0.35, gap = 0.5 } = {}) {
  const group = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const n = Math.max(2, Math.floor(len / gap));
  const geos = [];
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-size / 2, 0, 0, size / 2, 0, 0, 0, -size * 1.2, 0], 3));
  tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  tri.setIndex([0, 1, 2]);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(dir.x, 0, dir.z).normalize());
  const c = new THREE.Color();
  // Le groupe tourne autour du fil (droite a-b) : on travaille dans le repère du fil
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const g = tri.clone();
    const yDrop = -sag * 4 * t * (1 - t) + (b.y - a.y) * t;
    g.applyQuaternion(q);
    g.translate(dir.x * t, yDrop, dir.z * t);
    c.set(colors[i % colors.length]);
    const cols = new Float32Array(9);
    for (let k = 0; k < 3; k++) c.toArray(cols, k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geos.push(g);
  }
  // le fil
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector3(dir.x * t, -sag * 4 * t * (1 - t) + (b.y - a.y) * t, dir.z * t));
  }
  const flags = new THREE.Mesh(mergeGeometries(geos), papierMaterial(0xffffff, 'drape', { vertexColors: true, side: THREE.DoubleSide }));
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.015, 4), new THREE.MeshBasicMaterial({ color: 0x3a2a20 }));
  group.add(flags, rope);
  group.position.copy(a);
  group.userData.axis = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  group.userData.phase = Math.random() * 6;
  return group;
}
export function swayBunting(lines, time, strength = 1) {
  for (const g of lines) {
    const angle = Math.sin(time * 1.3 + g.userData.phase) * 0.12 * strength + Math.sin(time * 2.9 + g.userData.phase) * 0.04 * strength;
    g.quaternion.setFromAxisAngle(g.userData.axis, angle);
  }
}

// --- Modèle répété -----------------------------------------------------------------
// Un modèle (groupe de formes peintes, centré sur son pivot) répété `count` fois. Chaque
// copie se place et bouge à part (set), mais le tout ne fait que 2 ou 3 objets à dessiner.
// Sert aux têtes des animaux qui suivent le combat, aux poules qui picorent…
export function instanced(template, count, { wobble = 0.01, castShadow = false } = {}) {
  const root = new THREE.Group();
  root.add(template);
  const meshes = bake(root, { wobble, wobbleFreq: 2 }).map((m) => {
    const im = new THREE.InstancedMesh(m.geometry, m.material, count);
    im.frustumCulled = false;
    im.castShadow = castShadow && !m.userData.isOutline;
    im.userData.isOutline = m.userData.isOutline;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return im;
  });
  const group = new THREE.Group();
  meshes.forEach((m) => group.add(m));
  return {
    group,
    set(i, matrix) {
      for (const m of meshes) m.setMatrixAt(i, matrix);
    },
    done() {
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    },
  };
}

// Drapeau tricolore (mât + tissu qui flotte : animé à part)
export function flag(flagsList, g, x, y, z, angle, len = 1.6, eu = false) {
  const pole = at(part(G.cyl(0.035, 0.035, 2.4, 6), 0xd8c070, { outline: 0.008 }), x, y, z, 0, 0, angle);
  g.add(pole);
  const tipX = x - Math.sin(angle) * 1.15;
  const tipY = y + Math.cos(angle) * 1.15;
  const geo = new THREE.PlaneGeometry(len, len * 0.66, 12, 1);
  geo.translate(len / 2, -len * 0.33, 0);
  const cols = new Float32Array(geo.attributes.position.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const t = geo.attributes.position.getX(i) / len;
    c.set(eu ? 0x24409a : t < 0.333 ? 0x2a4fa8 : t < 0.666 ? 0xf3efe4 : 0xd23a3a);
    c.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const cloth = new THREE.Mesh(geo, papierMaterial(0xffffff, 'drape', { vertexColors: true, side: THREE.DoubleSide }));
  cloth.position.set(tipX, tipY, z);
  cloth.rotation.y = Math.PI / 2 + 0.3;
  cloth.userData.base = geo.attributes.position.array.slice();
  cloth.userData.phase = Math.random() * 6;
  g.add(cloth);
  flagsList.push(cloth);
}
export function waveFlags(list, time) {
  for (const f of list) {
    const pos = f.geometry.attributes.position;
    const base = f.userData.base;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      pos.setZ(i, Math.sin(x * 3 - time * 4 + f.userData.phase) * 0.12 * x);
    }
    pos.needsUpdate = true;
  }
}
