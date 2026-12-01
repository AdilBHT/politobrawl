// Réglages du joueur (mémorisés dans le navigateur) : volume, qualité graphique et caméra.

import { CAMERAS } from '../render/cameraMath.js';

const KEYS = { volume: 'politobrawl.volume', quality: 'politobrawl.quality', camera: 'politobrawl.camera' };
export const QUALITIES = ['auto', 'haute', 'moyenne', 'basse'];

function load(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // stockage indisponible (navigation privée) : le réglage ne sera pas mémorisé
  }
}

export function createSettings({ onVolume, onQuality }) {
  const settings = {
    volume: Math.max(0, Math.min(1, Number(load(KEYS.volume, '1')) || 0)),
    quality: QUALITIES.includes(load(KEYS.quality, 'auto')) ? load(KEYS.quality, 'auto') : 'auto',

    camera: CAMERAS.includes(load(KEYS.camera, CAMERAS[0])) ? load(KEYS.camera, CAMERAS[0]) : CAMERAS[0],

    // Qualité réellement utilisée (« auto » : moyenne sur téléphone, haute sur ordinateur)
    get effectiveQuality() {
      if (this.quality !== 'auto') return this.quality;
      return window.matchMedia('(hover: none) and (pointer: coarse)').matches ? 'moyenne' : 'haute';
    },
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      save(KEYS.volume, this.volume);
      onVolume(this.volume);
    },
    get cameraLabel() {
      return this.camera === 'epaule' ? 'épaule' : 'télé';
    },
    cycleCamera() {
      this.camera = CAMERAS[(CAMERAS.indexOf(this.camera) + 1) % CAMERAS.length];
      save(KEYS.camera, this.camera);
    },
    cycleQuality() {
      this.quality = QUALITIES[(QUALITIES.indexOf(this.quality) + 1) % QUALITIES.length];
      save(KEYS.quality, this.quality);
      onQuality(this.effectiveQuality);
    },
  };
  return settings;
}
