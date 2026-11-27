// Tout l'affichage 3D (Three.js) : moteur de rendu, lumières, arène, caméra.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../game/arena.js';

const CAMERA_OFFSET = new THREE.Vector3(0, 8.5, 13); // caméra en hauteur, derrière
const CAMERA_FOLLOW = 6; // plus c'est grand, plus la caméra suit vite

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87a8d8);
  scene.fog = new THREE.Fog(0x87a8d8, 30, 70);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  const cameraTarget = new THREE.Vector3(0, 1, 0);
  camera.position.copy(cameraTarget).add(CAMERA_OFFSET);
  camera.lookAt(cameraTarget);

  // --- Lumières ---
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x4a3b2a, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(8, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = ARENA_HALF_SIZE + 3;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 50 });
  scene.add(sun);

  buildArena(scene);

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Sur un écran étroit (téléphone en portrait), on recule pour tout voir.
    camera.fov = camera.aspect < 1 ? 70 : 50;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    scene,
    // Fait suivre la caméra en douceur vers un point (le perso).
    followCamera(point, dtSeconds) {
      const t = 1 - Math.exp(-CAMERA_FOLLOW * dtSeconds);
      cameraTarget.lerp(new THREE.Vector3(point.x, 1, point.z * 0.6), t);
      camera.position.copy(cameraTarget).add(CAMERA_OFFSET);
      camera.lookAt(cameraTarget);
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}

function buildArena(scene) {
  const size = ARENA_HALF_SIZE * 2;

  // Sol en damier (texture dessinée par le code, pas d'image externe).
  const tiles = 10;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const cell = canvas.width / tiles;
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < tiles; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#d9cdb4' : '#c8b999';
      ctx.fillRect(i * cell, j * cell, cell, cell);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(size, 0.4, size),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }),
  );
  floor.position.y = -0.2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Socle sous l'arène
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(size + 1, 1.5, size + 1),
    new THREE.MeshStandardMaterial({ color: 0x2c3e66, roughness: 0.8 }),
  );
  base.position.y = -1.15;
  base.receiveShadow = true;
  scene.add(base);

  // Bordure tricolore sur les 4 côtés (ordre choisi pour lire bleu-blanc-rouge
  // sur le bord du fond, celui qu'on voit face à la caméra)
  const colors = [0xd23a3a, 0xf2f2f2, 0x2a4fa8];
  const borderMat = colors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
  const third = size / 3;
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < 3; k++) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(third, 0.3, 0.3), borderMat[k]);
      const along = -ARENA_HALF_SIZE + third * (k + 0.5);
      const angle = (side * Math.PI) / 2;
      // On place la pièce au bord, puis on la tourne autour du centre.
      const x = along;
      const z = ARENA_HALF_SIZE + 0.15;
      piece.position.set(
        x * Math.cos(angle) + z * Math.sin(angle),
        0.15,
        -x * Math.sin(angle) + z * Math.cos(angle),
      );
      piece.rotation.y = angle;
      piece.castShadow = true;
      piece.receiveShadow = true;
      scene.add(piece);
    }
  }

  // Poteaux aux 4 coins
  const postMat = new THREE.MeshStandardMaterial({ color: 0xe8c547, metalness: 0.3, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 16), postMat);
      post.position.set(sx * (ARENA_HALF_SIZE + 0.15), 0.8, sz * (ARENA_HALF_SIZE + 0.15));
      post.castShadow = true;
      scene.add(post);
    }
  }
}
