// Tout l'affichage 3D (Three.js) : moteur de rendu, lumières, arène, caméra.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../game/arena.js';
import { getArena } from './arenas.js';
import { setPaperDetail } from './papier.js';
import { TV_YAW, bearingTo, shoulderPose, turnYaw, tvPose, tvRaise } from './cameraMath.js';

const FOV = { tele: 50, epaule: 58 };
const SWITCH_SPEED = 2.2; // passage d'une caméra à l'autre (en ~0,45 s)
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
  const startPose = tvPose({ x: 0, z: 0 });
  camera.position.set(startPose.position.x, startPose.position.y, startPose.position.z);
  camera.lookAt(cameraTarget);
  const followed = { x: 0, z: 0 }; // ce que suit la caméra télé (lissé)
  let raise = 0; // de combien la caméra télé monte (lissé, voir tvRaise)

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
  let decor = null; // réglages de l'arène (dont son animation)
  let excitement = 0; // agitation de la foule (0 à 1), monte avec les gros coups
  let decorTime = 0;
  const focus = { x: 0, z: 0 }; // ce que regarde la foule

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
    decor = settings;
    excitement = 0;
    scene.add(arenaGroup);
    scene.background.set(settings.background);
    scene.fog.color.set(settings.background);
    [scene.fog.near, scene.fog.far] = settings.fog;
    hemi.color.set(settings.hemi[0]);
    hemi.groundColor.set(settings.hemi[1]);
    hemi.intensity = settings.hemi[2];
    sun.color.set(settings.sun[0]);
    sun.intensity = settings.sun[1];
    sun.position.set(...(settings.sunPosition ?? [8, 16, 6]));
  }

  // Caméra épaule : mix = 0 (télé) à 1 (épaule), yaw = direction où elle regarde,
  // kick = petit basculement quand le joueur prend un coup
  const shoulder = { mix: 0, yaw: TV_YAW, active: false, kick: 0, position: new THREE.Vector3(), target: new THREE.Vector3() };
  const ease = (t) => t * t * (3 - 2 * t);

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Sur un écran étroit (téléphone en portrait), on recule pour tout voir.
    applyFov();
    // Petit écran (téléphone à l'horizontale) : la caméra se rapproche pour mieux voir les persos.
    baseZoom = h < 500 ? 0.8 : 1;
  }
  function applyFov() {
    const wide = camera.aspect < 1 ? 20 : 0;
    camera.fov = FOV.tele + (FOV.epaule - FOV.tele) * ease(shoulder.mix) + wide;
    camera.updateProjectionMatrix();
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
    setPaperDetail(level !== 'basse'); // papier mâché simplifié en qualité basse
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
  const tmpTarget = new THREE.Vector3();
  const lookAt = new THREE.Vector3();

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
      // la foule réagit aux gros coups
      excitement = Math.min(1, excitement + strength * 1.6);
    },
    // Anime le décor (foule, fanions…). À appeler à chaque image.
    updateDecor(dtSeconds) {
      decorTime += dtSeconds;
      excitement = Math.max(0, excitement - dtSeconds * 0.45);
      focus.x = cameraTarget.x;
      focus.z = followed.z;
      decor?.update?.(dtSeconds, decorTime, focus, excitement);
    },
    // Direction où regarde la caméra (les commandes du joueur en dépendent)
    get yaw() {
      return shoulder.active ? shoulder.yaw : TV_YAW;
    },
    // Petit basculement de la caméra épaule quand le joueur prend un coup (amount < 0 : à gauche).
    kick(amount) {
      shoulder.kick = Math.max(-0.12, Math.min(0.12, shoulder.kick + amount));
    },
    // Fait suivre la caméra en douceur vers un point (le milieu des combattants).
    // targetZoom < 1 rapproche la caméra (supers), > 1 l'éloigne (combattants loin l'un de l'autre).
    // over : { me, opponent, close } pour la caméra épaule, ou null pour la caméra télé.
    // pair : [a, b], les deux combattants : la caméra télé monte si l'un cache l'autre.
    followCamera(point, dtSeconds, targetZoom = 1, over = null, pair = null) {
      const t = 1 - Math.exp(-CAMERA_FOLLOW * dtSeconds);
      followed.x += (point.x - followed.x) * t;
      followed.z += (point.z - followed.z) * t;
      zoom += (targetZoom * baseZoom - zoom) * (1 - Math.exp(-5 * dtSeconds));
      // Elle monte et redescend en douceur (en ~0,5 s), pour ne pas donner le mal de mer
      raise += ((pair ? tvRaise(pair[0], pair[1]) : 0) - raise) * (1 - Math.exp(-4 * dtSeconds));
      const tv = tvPose(followed, zoom, raise);
      cameraTarget.set(tv.target.x, tv.target.y, tv.target.z);
      camera.position.set(tv.position.x, tv.position.y, tv.position.z);
      lookAt.copy(cameraTarget);

      // --- Caméra épaule, mélangée en douceur avec la caméra télé ---
      if (over) {
        const wanted = bearingTo(over.me, over.opponent);
        const starting = shoulder.mix === 0;
        shoulder.yaw = starting ? wanted : turnYaw(shoulder.yaw, wanted, dtSeconds);
        const pose = shoulderPose(over.me, over.opponent, shoulder.yaw, over.close);
        const k = starting ? 1 : 1 - Math.exp(-11 * dtSeconds);
        shoulder.position.lerp(tmpTarget.copy(pose.position), k);
        shoulder.target.lerp(tmpTarget.copy(pose.target), k);
      }
      shoulder.active = !!over;
      const before = shoulder.mix;
      const change = SWITCH_SPEED * dtSeconds;
      shoulder.mix = Math.max(0, Math.min(1, shoulder.mix + (over ? change : -change)));
      if (shoulder.mix !== before) applyFov();
      if (shoulder.mix > 0) {
        const m = ease(shoulder.mix);
        camera.position.lerp(shoulder.position, m);
        lookAt.lerp(shoulder.target, m);
      }
      camera.lookAt(lookAt);
      shoulder.kick *= Math.exp(-9 * dtSeconds);
      if (shoulder.mix > 0) camera.rotateZ(shoulder.kick * shoulder.mix);
      camera.position.add(shakeOffset(dtSeconds));
    },
    // Début de manche : on repart de la vue télé, puis la caméra glisse derrière le joueur.
    resetShoulder() {
      if (shoulder.mix < 1) return;
      shoulder.mix = 0;
      applyFov();
    },
    // Dans les menus : la caméra tourne lentement autour de l'arène.
    orbitCamera(dtSeconds) {
      if (shoulder.mix > 0) {
        shoulder.mix = 0;
        applyFov();
      }
      shoulder.active = false;
      orbitAngle += dtSeconds * 0.12;
      cameraTarget.set(0, 1, 0);
      followed.x = followed.z = 0;
      camera.position.set(Math.sin(orbitAngle) * 14, 7, Math.cos(orbitAngle) * 14);
      camera.lookAt(cameraTarget);
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}
