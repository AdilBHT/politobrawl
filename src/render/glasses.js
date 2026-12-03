// Lunettes des têtes de carnaval : deux verres, un pont sur le nez et deux branches
// jusqu'aux oreilles. La forme est propre à chacun (champ `glasses` dans
// src/fighters/facemarks.js) :
//   shape   'round' (rondes) ou 'rect' (rectangulaires, coins arrondis)
//   width / height   demi-largeur et demi-hauteur d'un verre (m)
//   thick   épaisseur de la monture (m)
//   color   couleur de la monture

import * as THREE from 'three';

const DEFAULTS = { shape: 'round', width: 0.068, height: 0.068, thick: 0.005, color: 0x1c1a1c };

// Contour d'un verre. round = un cercle (ou un ovale) ; plus `power` est grand, plus
// la forme devient rectangulaire.
class RimCurve extends THREE.Curve {
  constructor(center, width, height, power) {
    super();
    Object.assign(this, { center, width, height, power });
  }

  getPoint(t, target = new THREE.Vector3()) {
    const a = t * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 2 / this.power;
    return target.set(
      this.center.x + Math.sign(c) * Math.abs(c) ** e * this.width,
      this.center.y + Math.sign(s) * Math.abs(s) ** e * this.height,
      this.center.z,
    );
  }
}

// face, ears, marks, frame : renvoyés par buildCarnivalHead (tout est dans l'espace de la tête)
export function buildGlasses(options, { face, ears, marks, frame }) {
  const o = { ...DEFAULTS, ...(typeof options === 'object' ? options : {}) };
  const mat = new THREE.MeshBasicMaterial({ color: o.color });
  const group = new THREE.Group();
  const tube = (curve, steps, closed = false) =>
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, steps, o.thick, 5, closed), mat));

  const sockets = face.eyes.map((eye) => eye.parent.position);
  const y = (sockets[0].y + sockets[1].y) / 2;
  const cx = Math.abs(sockets[1].x - sockets[0].x) / 2;
  const eyeR = face.eyes[0].geometry.parameters.radius;
  // Les verres sont devant les yeux, et le pont devant le nez
  const bridgeSkin = frame(0, marks.eyeY).p.z;
  const z = Math.max(sockets[0].z + eyeR * 1.2, bridgeSkin + o.thick) + 0.006;
  // Yeux rapprochés : les verres rétrécissent pour ne pas se chevaucher
  const width = Math.min(o.width, cx - 0.01);
  const height = o.height * (width / o.width);

  for (const [i, side] of [-1, 1].entries()) {
    const center = new THREE.Vector3(side * cx, y, z);
    tube(new RimCurve(center, width, height, o.shape === 'rect' ? 5 : 2), 32, true);
    // Branche : du bord du verre jusqu'au-dessus de l'oreille, sans traverser la tempe
    const ear = ears[i].position;
    const hinge = new THREE.Vector3(side * (cx + width), y + height * 0.3, z);
    const temple = frame(side * 0.8, marks.eyeY + 0.02);
    tube(
      new THREE.CatmullRomCurve3([
        hinge,
        temple.p.clone().addScaledVector(temple.n, o.thick + 0.012),
        new THREE.Vector3(ear.x + side * 0.012, ear.y + 0.05, ear.z),
      ]),
      10,
    );
  }
  // Pont, légèrement arqué
  const inner = cx - width;
  tube(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-inner, y + height * 0.2, z),
      new THREE.Vector3(0, y + height * 0.2 + 0.018, z + 0.004),
      new THREE.Vector3(inner, y + height * 0.2, z),
    ),
    8,
  );
  return group;
}
