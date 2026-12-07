// Le plateau de l'écran titre : le Plateau Télé, avec UN perso au milieu (le perso « du moment »,
// par exemple l'élu de la semaine qui fête sa victoire sous les confettis). La caméra le cadre
// sur la gauche de l'image : les panneaux du menu prennent la droite.
// Seul le dessin est concerné : rien ici ne touche aux règles du jeu.
//
// main.js : stage.enter() / stage.leave() selon l'écran affiché, stage.update(dt) à chaque image.
// menus.js (par main.js) : stage.setStar({ id, celebrate }) ou stage.setStar({ rotate: true }).

import * as THREE from 'three';
import { CHARACTERS, getCharacter } from '../fighters/characters.js';
import { buildGameFigure } from './gameFigure.js';
import { poseFigure } from './figure.js';
import { disposeTree } from './fighterView.js';

export const STAGE_ARENA = 'plateau';
const ROTATE_EVERY = 3.5; // s (quand personne n'est à l'honneur, les 8 passent à tour de rôle)
const CONFETTI = 260;

const standing = {
  state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 10,
  attack: { comboStep: 1, arm: -1 }, guardFlash: 0, parryFlash: false, dodge: null, stamina: 100,
};
const still = { attacking: false, ext: 1, activeProgress: 0, move: { startup: -1, teleport: { frame: 0 } }, runPhase: 0 };

export function createMenuStage(view) {
  const group = new THREE.Group();
  const built = {}; // figurines déjà construites (gardées tant que le plateau est affiché)
  let fig = null;
  let star = { id: null, celebrate: false, rotate: true };
  let turn = Math.floor(Math.random() * CHARACTERS.length);
  let turnTime = 0;
  let active = false;
  let time = 0;
  let offsetSize = '';

  // --- Confettis (bleu, blanc, rouge, or) : une petite pluie, une averse au dévoilement ---
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.06, 0.09),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    CONFETTI,
  );
  const palette = [0x2f5bb5, 0xffffff, 0xd23a3a, 0xf2c440];
  const bits = [];
  for (let i = 0; i < CONFETTI; i++) {
    bits.push({ x: 0, y: -10, z: 0, vy: 0, spin: Math.random() * 6, phase: Math.random() * 7, axis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize() });
    confetti.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  confetti.frustumCulled = false;
  group.add(confetti);
  const dummy = new THREE.Object3D();
  let rain = 0; // part des confettis qui retombent (0 = aucun)
  let burstLeft = 0;
  function drop(b, high) {
    b.x = (Math.random() - 0.5) * 5;
    b.z = (Math.random() - 0.5) * 3.2;
    b.y = high ? 4.5 + Math.random() * 2 : 2.5 + Math.random() * 3;
    b.vy = 0.5 + Math.random() * 0.6;
  }
  function hideConfetti() {
    bits.forEach((b, i) => {
      b.y = -10;
      dummy.position.set(0, -10, 0);
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }
  hideConfetti();

  function showFigure(id) {
    if (fig) group.remove(fig.root);
    fig = built[id] ??= buildGameFigure(getCharacter(id));
    fig.root.position.set(0, 0, 0);
    fig.root.rotation.set(0, 0, 0);
    group.add(fig.root);
  }

  function frame() {
    const w = innerWidth;
    const h = innerHeight;
    const key = `${w}x${h}`;
    if (key === offsetSize) return;
    offsetSize = key;
    // l'image est décalée : le perso passe au quart gauche (au cinquième sur téléphone)
    if (w / h > 1.25) view.camera.setViewOffset(w, h, w * (h < 500 ? 0.2 : 0.24), 0, w, h);
    else view.camera.clearViewOffset();
    view.camera.updateProjectionMatrix();
  }

  return {
    get active() {
      return active;
    },
    enter() {
      if (active) return;
      active = true;
      view.setArena(STAGE_ARENA);
      view.scene.add(group);
      offsetSize = '';
      if (star.rotate) showFigure(CHARACTERS[turn].id);
      else if (star.id) showFigure(star.id);
    },
    leave() {
      if (!active) return;
      active = false;
      view.scene.remove(group);
      if (fig) group.remove(fig.root);
      fig = null;
      // on libère les figurines (la mémoire compte sur téléphone)
      Object.values(built).forEach((f) => disposeTree(f.root));
      for (const id in built) delete built[id];
      view.camera.clearViewOffset();
      view.camera.updateProjectionMatrix();
      rain = 0;
      hideConfetti();
    },
    // Qui est sur le plateau : un perso précis (celebrate = pose de victoire et confettis),
    // ou les 8 à tour de rôle (rotate), quand personne n'est à l'honneur.
    setStar({ id = null, celebrate = false, rotate = false }) {
      const same = star.id === id && star.rotate === rotate && star.celebrate === celebrate;
      star = { id, celebrate, rotate: rotate || !id };
      if (!celebrate) {
        rain = 0;
        hideConfetti();
      } else if (!rain) {
        rain = 0.25;
        bits.forEach((b) => drop(b, true));
      }
      if (same || !active) return;
      if (star.rotate) showFigure(CHARACTERS[turn].id);
      else showFigure(id);
    },
    // Averse de confettis (dévoilement des résultats) et foule qui s'agite
    burst() {
      if (!star.celebrate) return;
      rain = 1;
      burstLeft = 6;
      bits.forEach((b) => drop(b, false));
      view.shake(0.8);
    },
    update(dt) {
      if (!active) return;
      time += dt;
      if (star.rotate) {
        turnTime += dt;
        if (turnTime > ROTATE_EVERY) {
          turnTime = 0;
          turn = (turn + 1) % CHARACTERS.length;
          showFigure(CHARACTERS[turn].id);
        }
      }
      if (!fig) return;
      const char = star.rotate ? CHARACTERS[turn] : getCharacter(star.id);
      poseFigure(fig, { ...standing, char }, { ...still, t: time, celebrate: star.celebrate });

      // Caméra un peu basse (on regarde le perso « d'en bas »), qui flotte doucement.
      view.orbitCamera(0); // (remet la caméra en mode menu : ni épaule, ni suivi)
      frame();
      const H = fig.height;
      const close = innerHeight < 500 ? 0.86 : 1;
      view.camera.position.set(0.5 + Math.sin(time * 0.21) * 0.5, H * 0.42, (2.7 + Math.sin(time * 0.13) * 0.2) * close + H * 0.45);
      view.camera.lookAt(0, H * 0.6, 0);

      if (rain > 0) {
        if (burstLeft > 0 && (burstLeft -= dt) <= 0) rain = 0.25; // après l'averse, une petite pluie
        bits.forEach((b, i) => {
          if (b.y > -5) {
            b.y -= b.vy * dt;
            b.x += Math.sin(time * 1.7 + b.phase) * dt * 0.25;
          }
          // en petite pluie, seule une partie des confettis repart d'en haut
          if (b.y < 0.02 && b.y > -5) {
            if (i / CONFETTI < rain) drop(b, true);
            else b.y = -10;
          }
          dummy.position.set(b.x, b.y, b.z);
          dummy.quaternion.setFromAxisAngle(b.axis, time * b.spin + b.phase);
          dummy.updateMatrix();
          confetti.setMatrixAt(i, dummy.matrix);
        });
        confetti.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
