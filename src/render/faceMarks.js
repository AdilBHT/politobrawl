// Rides et sourcils des têtes de carnaval.
//
// Comme sur un vrai char : une ride = un trait de pinceau effilé posé sur la peau,
// et pour les plis profonds, un petit rouleau de papier mâché à côté (le relief).
// Un sourcil = un boudin de papier qui suit la courbe du front, avec sa propre forme.
//
// Toutes les positions sont en « coordonnées de visage » (x, y) : x = 0 au milieu,
// y = 0 à hauteur des yeux environ. La fonction `frame(x, y)` (fournie par head.js)
// donne le point de la peau { p } et la direction qui en sort { n }.
//
// Réglages par perso : src/fighters/facemarks.js

import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Accumule plusieurs traits dans une seule forme (une seule forme à dessiner = plus
// rapide, important sur téléphone).
function createStrokes() {
  const positions = [];
  const indices = [];
  return {
    // Trait en relief, effilé, qui suit la peau.
    //   path(t) → [x, y] en coordonnées de visage, t de 0 à 1
    //   width / height : demi-largeur et hauteur (m) ; profile(t) : épaisseur relative
    add(frame, path, { width, height, profile = (t) => Math.sin(Math.PI * t) ** 0.6, steps = 14, sides = 6, lift = 0 }) {
      const start = positions.length / 3;
      const pts = [];
      for (let i = 0; i <= steps; i++) pts.push(frame(...path(i / steps)));
      const tangent = new THREE.Vector3();
      const across = new THREE.Vector3();
      const v = new THREE.Vector3();
      for (let i = 0; i <= steps; i++) {
        const { p, n } = pts[i];
        tangent.subVectors(pts[Math.min(steps, i + 1)].p, pts[Math.max(0, i - 1)].p).normalize();
        across.crossVectors(tangent, n).normalize();
        const k = Math.max(0.02, profile(i / steps));
        for (let j = 0; j < sides; j++) {
          const a = (j / sides) * Math.PI * 2;
          v.copy(p)
            .addScaledVector(n, lift + Math.sin(a) * height * k)
            .addScaledVector(across, Math.cos(a) * width * k);
          positions.push(v.x, v.y, v.z);
        }
      }
      for (let i = 0; i < steps; i++) {
        for (let j = 0; j < sides; j++) {
          const a = start + i * sides + j;
          const b = start + i * sides + ((j + 1) % sides);
          indices.push(a, a + sides, b, b, a + sides, b + sides);
        }
      }
    },
    get empty() {
      return positions.length === 0;
    },
    build() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    },
  };
}

// Courbe souple qui passe par trois points ou plus : renvoie path(t) → [x, y]
function curve(...points) {
  const c = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const v = new THREE.Vector3();
  return (t) => {
    c.getPoint(t, v);
    return [v.x, v.y];
  };
}

// --- Rides -------------------------------------------------------------------

// Force des rides : 0 = aucune, 1 = bien marquée.
export const NO_LINES = {
  forehead: 0, // rides du front (horizontales)
  frown: 0, // rides du lion (entre les sourcils)
  crow: 0, // pattes d'oie (coin extérieur des yeux)
  bags: 0, // poches sous les yeux
  folds: 0, // plis du nez à la bouche
  marionette: 0, // plis sous les coins de la bouche
  dimples: 0, // fossettes
};

// En dessous de cette force, la ride n'est pas dessinée au repos.
const VISIBLE = 0.12;

// g : repères du visage { eyeX, eyeY, browY, tipY, noseHalf, mouthY, mouthHalf }
// Renvoie { group, setMood } ; setMood fait apparaître les rides d'expression.
export function buildWrinkles(linesIn, exaggeration, frame, g, { lineMat, skinMat }) {
  const lines = { ...NO_LINES };
  // Même règle de caricature pour tout le monde (avec un plafond : ça reste lisible)
  for (const k of Object.keys(lines)) lines[k] = Math.min(1.5, (linesIn?.[k] ?? 0) * exaggeration);

  const group = new THREE.Group();
  const paint = createStrokes(); // traits toujours visibles
  const rolls = createStrokes(); // rouleaux de papier (relief, couleur peau)
  const w = (v) => 0.0022 + 0.0032 * v; // demi-largeur d'un trait selon sa force
  const line = (target, v, path, opts = {}) => target.add(frame, path, { width: w(v), height: 0.0035, ...opts });
  const addMesh = (strokes, mat) => {
    if (strokes.empty) return null;
    const m = new THREE.Mesh(strokes.build(), mat);
    group.add(m);
    return m;
  };

  for (const side of [-1, 1]) {
    const ex = g.eyeX;
    if (lines.crow >= VISIBLE) {
      const v = lines.crow;
      for (const [k, angle] of [-0.45, 0, 0.45].entries()) {
        const len = (0.07 + 0.05 * v) * (k === 1 ? 1 : 0.8);
        const x0 = ex + 0.27;
        const y0 = g.eyeY + angle * 0.1;
        line(paint, v * 0.8, curve(
          [side * x0, y0],
          [side * (x0 + len * 0.5), y0 + angle * len * 0.35],
          [side * (x0 + len), y0 + angle * len],
        ), { steps: 8 });
      }
    }
    if (lines.bags >= VISIBLE) {
      const v = lines.bags;
      const bag = (dy) => curve(
        [side * (ex - 0.17), g.eyeY - 0.16 - dy * 0.3],
        [side * (ex + 0.02), g.eyeY - 0.2 - dy],
        [side * (ex + 0.21), g.eyeY - 0.15 - dy * 0.3],
      );
      line(paint, v * 0.7, bag(0.02 + 0.03 * v));
      rolls.add(frame, bag(0.005), { width: 0.005 + 0.006 * v, height: 0.004 + 0.006 * v });
    }
    if (lines.folds >= VISIBLE) {
      const v = lines.folds;
      const midY = (g.tipY + g.mouthY) / 2;
      const fold = (dx) => curve(
        [side * (g.noseHalf + 0.03 + dx), g.tipY + 0.03],
        [side * (g.noseHalf + 0.12 + dx), midY + 0.03],
        [side * (g.mouthHalf + 0.09 + dx), g.mouthY - 0.02],
      );
      line(paint, v * 1.2, fold(0));
      rolls.add(frame, fold(0.035), { width: 0.006 + 0.009 * v, height: 0.004 + 0.008 * v });
    }
    if (lines.marionette >= VISIBLE) {
      const v = lines.marionette;
      line(paint, v, curve(
        [side * (g.mouthHalf + 0.035), g.mouthY - 0.04],
        [side * (g.mouthHalf + 0.06), g.mouthY - 0.1],
        [side * (g.mouthHalf + 0.05), g.mouthY - 0.12 - 0.07 * v],
      ), { steps: 8 });
    }
    if (lines.dimples >= VISIBLE) {
      const v = lines.dimples;
      line(paint, v, curve(
        [side * (g.mouthHalf + 0.1), g.mouthY + 0.08],
        [side * (g.mouthHalf + 0.14), g.mouthY + 0.01],
        [side * (g.mouthHalf + 0.11), g.mouthY - 0.06],
      ), { steps: 8 });
    }
  }
  addMesh(paint, lineMat);
  addMesh(rolls, skinMat);

  // Rides d'expression : celles du front et du lion existent chez tout le monde,
  // mais chez les visages lisses elles n'apparaissent qu'avec l'expression.
  const build = (v, draw) => {
    const strokes = createStrokes();
    draw(strokes, v >= VISIBLE ? v : 0.5);
    return { mesh: addMesh(strokes, lineMat), always: v >= VISIBLE };
  };
  const forehead = build(lines.forehead, (s, v) => {
    const count = v > 0.6 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const y0 = g.browY + 0.12 + i * 0.065;
      const half = 0.3 - i * 0.03;
      s.add(frame, (t) => {
        const x = lerp(-half, half, t);
        return [x, y0 - 0.02 * (x / half) ** 2 + 0.007 * Math.sin(x * 16 + i * 2)];
      }, { width: w(v * 0.8), height: 0.0035, steps: 22 });
    }
  });
  const frown = build(lines.frown, (s, v) => {
    for (const side of [-1, 1]) {
      s.add(frame, curve(
        [side * 0.035, g.browY - 0.07],
        [side * 0.045, g.browY],
        [side * 0.06, g.browY + 0.04 + 0.04 * v],
      ), { width: w(v), height: 0.0035, steps: 8 });
    }
  });

  const setMood = (mood) => {
    forehead.mesh.visible = forehead.always || mood === 'hurt' || mood === 'dizzy';
    frown.mesh.visible = frown.always || mood === 'angry' || mood === 'shout' || mood === 'focus';
  };
  setMood('neutral');
  return { group, setMood };
}

// --- Sourcils ----------------------------------------------------------------

export const DEFAULT_BROWS = {
  thick: 1, // épaisseur
  length: 1, // longueur
  arch: 0.5, // hauteur de la courbe (0 = droit, 1 = très arqué)
  peak: 0.65, // où est le sommet (0 = côté nez, 1 = côté tempe)
  tilt: 0, // + = extérieur plus haut, - = extérieur tombant
  taper: 0.75, // pointe extérieure fine (0 = même épaisseur partout)
  bushy: 0, // poils en bataille (0 à 1)
  y: 0, // plus haut (+) ou plus bas (-)
};

// Forme d'un sourcil, dans l'espace de la tête. side : -1 / 1 ; g : repères du visage.
// angle (radians, + = fâché : côté nez plus bas) et dy (m, + = levé) : l'expression.
// Le nombre de points est toujours le même : on peut remplacer une pose par une autre.
export function buildBrowGeometry(browsIn, side, frame, g, { angle = 0, dy = 0 } = {}) {
  const b = { ...DEFAULT_BROWS, ...browsIn };
  // Du coin intérieur de l'œil à un peu après le coin extérieur. Le début ne dépasse
  // jamais le milieu du front : les deux sourcils ne peuvent pas se rejoindre.
  const inner = Math.max(0.075, g.eyeX - 0.18 * b.length);
  const outer = g.eyeX + 0.25 * b.length;
  const at = (u) => {
    const bump = u < b.peak ? Math.sin((Math.PI / 2) * (u / b.peak)) : Math.cos((Math.PI / 2) * ((u - b.peak) / (1 - b.peak)));
    const x = lerp(inner, outer, u);
    const y = g.browY + b.arch * 0.09 * (bump - 0.5) + b.tilt * (u - 0.5) * 0.12;
    // (0,34 et 0,85 : passage des mètres aux coordonnées de visage)
    return [side * x, y + dy / 0.34 + (x - g.eyeX) * Math.tan(angle) * 0.85];
  };
  const strokes = createStrokes();
  strokes.add(frame, at, {
    width: 0.0155 * b.thick,
    height: 0.011 + 0.003 * b.thick,
    profile: (u) => (0.35 + 0.65 * smooth(0, 0.18, u)) * (1 - b.taper * smooth(0.45, 1, u)) * (1 - smooth(0.96, 1, u) * 0.7),
    steps: 18,
    sides: 8,
    lift: 0.004,
  });
  // Mèches qui dépassent (sourcils broussailleux)
  const tufts = Math.round(b.bushy * 9);
  for (let i = 0; i < tufts; i++) {
    const u = 0.05 + (0.65 * i) / Math.max(1, tufts - 1);
    const [x, y] = at(u);
    // Couchées vers la tempe (droites, elles feraient « dents de peigne »)
    const up = (0.045 + 0.012 * ((i * 7) % 3)) * (0.6 + 0.5 * b.bushy);
    strokes.add(frame, (t) => [x + side * 0.095 * t, y + up * (1 - (1 - t) ** 2)], {
      width: 0.0085 * b.thick,
      height: 0.009,
      profile: (t) => 1 - 0.85 * t,
      steps: 4,
      sides: 5,
      lift: 0.005,
    });
  }
  return strokes.build();
}

// Sourcil animé : { mesh, setPose(angle, dy) }. À chaque nouvelle expression, la forme
// est recalculée pour épouser la peau (une barre rigide s'enfoncerait dans le front).
export function createBrow(browsIn, side, frame, g, mat, outlineMat, outline = 0.004) {
  const geo = buildBrowGeometry(browsIn, side, frame, g);
  const outlineGeo = geo.clone();
  const mesh = new THREE.Mesh(geo, mat);
  const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
  outlineMesh.userData.isOutline = true;
  mesh.add(outlineMesh);
  let current = null;
  const setPose = (angle, dy) => {
    const key = `${angle}:${dy}`;
    if (key === current) return; // appelé à chaque image : on ne recalcule que si ça change
    current = key;
    const next = buildBrowGeometry(browsIn, side, frame, g, { angle, dy });
    const p = next.attributes.position.array;
    const n = next.attributes.normal.array;
    geo.attributes.position.array.set(p);
    geo.attributes.normal.array.set(n);
    const o = outlineGeo.attributes.position.array;
    for (let i = 0; i < o.length; i++) o[i] = p[i] + n[i] * outline;
    for (const shape of [geo, outlineGeo]) {
      shape.attributes.position.needsUpdate = true;
      shape.computeBoundingSphere();
    }
    geo.attributes.normal.needsUpdate = true;
  };
  setPose(0, 0);
  return { mesh, setPose };
}
