// Tout l'affichage 3D (Three.js) : moteur de rendu, lumières, arène, caméra.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../game/arena.js';
import { getArena } from './arenas.js';

const CAMERA_OFFSET = new THREE.Vector3(0, 8.5, 13); // caméra en hauteur, derrière
const CAMERA_FOLLOW = 6; // plus c'est grand, plus la caméra suit vite

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0x000000, 30, 70);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  const cameraTarget = new THREE.Vector3(0, 1, 0);
  camera.position.copy(cameraTarget).add(CAMERA_OFFSET);
  camera.lookAt(cameraTarget);

  // --- Lumières (leurs couleurs changent selon l'arène) ---
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(8, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = ARENA_HALF_SIZE + 3;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 50 });
  scene.add(sun);

  // --- Arène ---
  let arenaGroup = null;
  let arenaId = null;

  function setArena(id) {
    if (id === arenaId) return;
    arenaId = id;
    if (arenaGroup) {
      scene.remove(arenaGroup);
      // Libère la mémoire de l'ancienne arène (important sur mobile).
      arenaGroup.traverse((o) => {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => {
          m.map?.dispose();
          m.dispose();
        });
      });
    }
    arenaGroup = new THREE.Group();
    const settings = getArena(id).build(arenaGroup);
    scene.add(arenaGroup);
    scene.background.set(settings.background);
    scene.fog.color.set(settings.background);
    [scene.fog.near, scene.fog.far] = settings.fog;
    hemi.color.set(settings.hemi[0]);
    hemi.groundColor.set(settings.hemi[1]);
    hemi.intensity = settings.hemi[2];
    sun.color.set(settings.sun[0]);
    sun.intensity = settings.sun[1];
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Sur un écran étroit (téléphone en portrait), on recule pour tout voir.
    camera.fov = camera.aspect < 1 ? 70 : 50;
    camera.updateProjectionMatrix();
    // Petit écran (téléphone à l'horizontale) : la caméra se rapproche pour mieux voir les persos.
    baseZoom = h < 500 ? 0.8 : 1;
  }
  let baseZoom = 1;
  window.addEventListener('resize', resize);
  resize();

  // Qualité graphique : finesse de l'image et ombres (les téléphones modestes préfèrent « basse »)
  function setQuality(level) {
    const dpr = window.devicePixelRatio || 1;
    const ratio = { haute: Math.min(dpr, 2), moyenne: Math.min(dpr, 1.5), basse: 1 }[level] ?? Math.min(dpr, 2);
    renderer.setPixelRatio(ratio);
    sun.castShadow = level !== 'basse';
    const size = level === 'haute' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null; // sera recréée à la bonne taille
    }
    resize();
  }

  let orbitAngle = 0;
  let zoom = 1; // 1 = normal, plus petit = plus près
  let trauma = 0; // intensité du tremblement (0 à 1), redescend toute seule
  let shakeTime = 0;
  const tmp = new THREE.Vector3();

  // Tremblement : petit décalage qui change très vite (sinus de fréquences différentes).
  function shakeOffset(dtSeconds) {
    trauma = Math.max(0, trauma - dtSeconds * 1.8);
    shakeTime += dtSeconds;
    const amount = trauma * trauma * 0.6; // au carré : les petits chocs tremblent peu
    return tmp.set(
      Math.sin(shakeTime * 61) * amount,
      Math.sin(shakeTime * 47 + 1.3) * amount * 0.7,
      Math.sin(shakeTime * 53 + 2.1) * amount * 0.5,
    );
  }

  return {
    scene,
    camera,
    setArena,
    setQuality,
    // Secoue la caméra (strength de 0 à 1).
    shake(strength) {
      trauma = Math.min(1, trauma + strength);
    },
    // Fait suivre la caméra en douceur vers un point (le milieu des combattants).
    // targetZoom < 1 rapproche la caméra (supers), > 1 l'éloigne (combattants loin l'un de l'autre).
    followCamera(point, dtSeconds, targetZoom = 1) {
      const t = 1 - Math.exp(-CAMERA_FOLLOW * dtSeconds);
      cameraTarget.lerp(new THREE.Vector3(point.x, 1, point.z * 0.6), t);
      zoom += (targetZoom * baseZoom - zoom) * (1 - Math.exp(-5 * dtSeconds));
      camera.position.copy(cameraTarget).addScaledVector(CAMERA_OFFSET, zoom);
      camera.lookAt(cameraTarget);
      camera.position.add(shakeOffset(dtSeconds));
    },
    // Dans les menus : la caméra tourne lentement autour de l'arène.
    orbitCamera(dtSeconds) {
      orbitAngle += dtSeconds * 0.12;
      cameraTarget.set(0, 1, 0);
      camera.position.set(Math.sin(orbitAngle) * 14, 7, Math.cos(orbitAngle) * 14);
      camera.lookAt(cameraTarget);
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}
