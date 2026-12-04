// Les sons du jeu, fabriqués par le code avec la « Web Audio API » du navigateur
// (pas de fichiers audio : aucun problème de droits, et le jeu reste léger).
//
// Chaque son est construit à partir de briques simples :
//   - un « oscillateur » (une note pure qu'on peut faire glisser vers l'aigu ou le grave)
//   - du « bruit » (un souffle, comme une radio mal réglée) qu'on filtre
//   - une « enveloppe » : le volume monte d'un coup puis redescend (attaque / chute)

const STORAGE_KEY = 'politobrawl.sound';

function loadEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function createSound() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let enabled = loadEnabled();
  let volume = 1; // 0 à 1 (réglé dans les options)
  const gainValue = () => (enabled ? 0.55 * volume : 0);

  // Le navigateur n'autorise le son qu'après un premier clic / appui de touche.
  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor(); // évite que ça sature
      master = ctx.createGain();
      master.gain.value = gainValue();
      master.connect(compressor);
      compressor.connect(ctx.destination);
      // 1 seconde de bruit blanc, réutilisée par tous les sons
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  const ready = () => ctx && enabled && ctx.state === 'running';
  const vary = (v, amount = 0.08) => v * (1 + (Math.random() * 2 - 1) * amount); // évite la répétition

  // Une note qui glisse d'une fréquence à une autre.
  function tone({ type = 'sine', from, to = from, duration, volume = 0.3, delay = 0, attack = 0.005 }) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    return osc;
  }

  // Un souffle filtré (impact, poussière, frottement d'air).
  function noise({ filter = 'bandpass', from, to = from, q = 1, duration, volume = 0.3, delay = 0, attack = 0.004 }) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.loop = duration > 0.45; // (le bruit enregistré dure 1 s)
    src.connect(f);
    f.connect(gain);
    gain.connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + duration + 0.02);
  }

  const SOUNDS = {
    // Coup qui touche : claquement + « boum » grave
    hit() {
      noise({ from: vary(1800), to: 600, q: 0.8, duration: 0.09, volume: 0.5 });
      tone({ from: vary(190), to: 60, duration: 0.12, volume: 0.45 });
    },
    // Coup lourd (coup final, spécial, mise au sol)
    heavy() {
      noise({ from: vary(1200), to: 200, q: 0.7, duration: 0.2, volume: 0.6 });
      tone({ type: 'triangle', from: vary(150), to: 40, duration: 0.25, volume: 0.6 });
      noise({ filter: 'lowpass', from: 400, to: 80, duration: 0.3, volume: 0.4 });
    },
    // Coup bloqué : petit « tac » métallique
    block() {
      tone({ type: 'square', from: vary(900), to: 700, duration: 0.05, volume: 0.12 });
      noise({ filter: 'highpass', from: 3000, duration: 0.05, volume: 0.25 });
    },
    // Parade parfaite : carillon brillant
    parry() {
      tone({ from: 1320, duration: 0.45, volume: 0.25 });
      tone({ from: 1980, duration: 0.35, volume: 0.18, delay: 0.02 });
      tone({ from: 2640, duration: 0.25, volume: 0.1, delay: 0.04 });
      noise({ filter: 'highpass', from: 5000, duration: 0.12, volume: 0.2 });
    },
    // Garde cassée : fracas
    guardbreak() {
      noise({ from: 2500, to: 400, q: 0.5, duration: 0.3, volume: 0.6 });
      tone({ type: 'sawtooth', from: 600, to: 120, duration: 0.25, volume: 0.2 });
    },
    // Coup encaissé sans broncher : « clang » sourd
    armor() {
      tone({ type: 'triangle', from: 320, to: 260, duration: 0.18, volume: 0.35 });
      noise({ filter: 'lowpass', from: 900, duration: 0.1, volume: 0.3 });
    },
    // Coup dans le vide : « fouit »
    whoosh() {
      noise({ from: vary(500), to: 2200, q: 1.5, duration: 0.11, volume: 0.13 });
    },
    whooshHeavy() {
      noise({ from: vary(300), to: 1400, q: 1.2, duration: 0.18, volume: 0.18 });
    },
    // Coup fort qui s'arme : petite montée (un avertissement)
    windup() {
      tone({ type: 'triangle', from: vary(170), to: 520, duration: 0.36, volume: 0.16, attack: 0.05 });
      noise({ from: 300, to: 1500, q: 2, duration: 0.36, volume: 0.06 });
    },
    // « Maintenant ! » : il arme un coup fort, c'est le moment d'esquiver
    now() {
      tone({ type: 'triangle', from: 988, duration: 0.09, volume: 0.22 });
      tone({ type: 'triangle', from: 1480, duration: 0.14, volume: 0.2, delay: 0.05 });
    },
    // À bout de souffle : il halète
    pant() {
      noise({ from: vary(700), to: 1100, q: 0.8, duration: 0.2, volume: 0.1 });
      noise({ from: vary(900), to: 450, q: 0.8, duration: 0.28, volume: 0.12, delay: 0.24 });
    },
    // Feinte : le coup est retenu
    feint() {
      noise({ from: vary(1500), to: 500, q: 1.2, duration: 0.12, volume: 0.16 });
      tone({ type: 'triangle', from: 420, to: 260, duration: 0.1, volume: 0.08 });
    },
    // Esquive : froissement de costume
    dodge() {
      noise({ from: vary(900), to: 350, q: 0.9, duration: 0.13, volume: 0.14 });
    },
    // Coup évité de peu : l'air siffle à l'oreille
    dodged() {
      noise({ filter: 'highpass', from: 1500, to: 5500, duration: 0.2, volume: 0.22 });
      tone({ from: 700, to: 1050, duration: 0.12, volume: 0.1 });
    },
    perfectDodge() {
      noise({ filter: 'highpass', from: 1200, to: 6000, duration: 0.45, volume: 0.22 });
      [880, 1320, 1760].forEach((f, i) => tone({ from: f, duration: 0.4, volume: 0.13, delay: i * 0.06 }));
    },
    jump() {
      tone({ from: vary(280), to: 560, duration: 0.1, volume: 0.08 });
    },
    land() {
      noise({ filter: 'lowpass', from: 500, to: 120, duration: 0.08, volume: 0.25 });
    },
    // Chute au sol lourde
    fall() {
      noise({ filter: 'lowpass', from: 700, to: 60, duration: 0.25, volume: 0.5 });
      tone({ from: 90, to: 40, duration: 0.2, volume: 0.4 });
    },
    // K.O. : grosse détonation grave
    ko() {
      tone({ from: 140, to: 35, duration: 0.9, volume: 0.7 });
      noise({ filter: 'lowpass', from: 1500, to: 60, duration: 0.8, volume: 0.6 });
      tone({ type: 'triangle', from: 660, to: 640, duration: 0.6, volume: 0.12, delay: 0.05 });
    },
    // Lancement d'un super : montée + accord
    super() {
      tone({ type: 'sawtooth', from: 180, to: 900, duration: 0.45, volume: 0.12 });
      [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, duration: 0.6, volume: 0.12, delay: 0.25 + i * 0.03 }));
      noise({ filter: 'highpass', from: 2000, to: 8000, duration: 0.5, volume: 0.12 });
    },
    // Coup de gueule : grondement qui vibre
    shout() {
      const osc = tone({ type: 'sawtooth', from: vary(170), to: 120, duration: 0.35, volume: 0.18 });
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 22;
      depth.gain.value = 25;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start();
      lfo.stop(ctx.currentTime + 0.4);
      noise({ from: 700, q: 2, duration: 0.3, volume: 0.15 });
    },
    // Selfie : déclic d'appareil photo
    shutter() {
      noise({ filter: 'highpass', from: 4000, duration: 0.03, volume: 0.4 });
      noise({ filter: 'highpass', from: 3000, duration: 0.04, volume: 0.3, delay: 0.06 });
    },
    // Onde de choc au sol
    slam() {
      tone({ from: 100, to: 30, duration: 0.6, volume: 0.7 });
      noise({ filter: 'lowpass', from: 1200, to: 50, duration: 0.6, volume: 0.6 });
    },
    // Annonces de manche
    round() {
      tone({ type: 'triangle', from: 440, duration: 0.18, volume: 0.2 });
      tone({ type: 'triangle', from: 660, duration: 0.3, volume: 0.2, delay: 0.16 });
    },
    fight() {
      tone({ type: 'sawtooth', from: 220, to: 440, duration: 0.25, volume: 0.15 });
      tone({ type: 'triangle', from: 880, duration: 0.5, volume: 0.2, delay: 0.2 });
      noise({ filter: 'highpass', from: 3000, duration: 0.3, volume: 0.15, delay: 0.2 });
    },
    timeUp() {
      tone({ type: 'square', from: 300, to: 150, duration: 0.6, volume: 0.15 });
    },
    // Tic des 5 dernières secondes
    // Le taureau du Salon de l'Agriculture part au galop : meuglement grave + sabots
    moo() {
      tone({ type: 'sawtooth', from: 105, to: 150, duration: 0.35, volume: 0.1, attack: 0.06 });
      tone({ type: 'sawtooth', from: 150, to: 90, duration: 0.7, volume: 0.1, delay: 0.3, attack: 0.04 });
      tone({ type: 'triangle', from: 210, to: 180, duration: 0.9, volume: 0.06, attack: 0.08 });
      for (let i = 0; i < 6; i++) noise({ filter: 'lowpass', from: 300, to: 90, duration: 0.09, volume: 0.35, delay: 0.15 + i * 0.12 });
    },
    // Les photographes de l'Élysée mitraillent : une rafale de déclics et de flashs qui sifflent
    paparazzi() {
      for (let i = 0; i < 9; i++) {
        const d = i * 0.07 + Math.random() * 0.04;
        noise({ filter: 'highpass', from: vary(3500, 0.2), duration: 0.03, volume: 0.32, delay: d });
        noise({ filter: 'highpass', from: 2600, duration: 0.03, volume: 0.2, delay: d + 0.045 });
        if (i % 3 === 0) tone({ type: 'sine', from: 2400, to: 5200, duration: 0.12, volume: 0.03, delay: d });
      }
    },
    // La rame du métro qui passe sans s'arrêter : grondement qui monte, deux notes de klaxon,
    // crissement des roues, puis le grondement qui s'éloigne
    metro() {
      noise({ filter: 'lowpass', from: 120, to: 420, duration: 0.7, volume: 0.45, attack: 0.5 });
      noise({ filter: 'lowpass', from: 420, to: 80, duration: 1.2, volume: 0.4, delay: 0.7 });
      tone({ type: 'square', from: 466, duration: 0.18, volume: 0.07, delay: 0.15 });
      tone({ type: 'square', from: 370, duration: 0.3, volume: 0.07, delay: 0.34 });
      tone({ type: 'sawtooth', from: 2600, to: 3100, duration: 0.5, volume: 0.025, delay: 0.55, attack: 0.08 });
      for (let i = 0; i < 8; i++) noise({ filter: 'bandpass', from: 900, duration: 0.05, volume: 0.18, delay: 0.55 + i * 0.09 });
    },
    tick() {
      tone({ type: 'square', from: 1200, duration: 0.04, volume: 0.06 });
    },
    victory() {
      [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', from: f, duration: 0.35, volume: 0.18, delay: i * 0.12 }));
    },
    defeat() {
      [392, 349, 311, 262].forEach((f, i) => tone({ type: 'triangle', from: f, duration: 0.4, volume: 0.15, delay: i * 0.18 }));
    },
    // Menus
    uiMove() {
      tone({ from: 900, duration: 0.03, volume: 0.05 });
    },
    uiSelect() {
      tone({ from: 700, to: 1100, duration: 0.08, volume: 0.1 });
    },
    uiBack() {
      tone({ from: 700, to: 450, duration: 0.08, volume: 0.08 });
    },
  };

  return {
    unlock,
    play(name) {
      if (!ready()) return;
      try {
        SOUNDS[name]?.();
      } catch {
        // Un son raté ne doit jamais bloquer le jeu.
      }
    },
    // Pour les tests : joue tous les sons et renvoie ceux qui ont planté.
    selfTest() {
      if (!ctx) return ['audio non débloqué (cliquer dans la page)'];
      const failed = [];
      for (const [name, fn] of Object.entries(SOUNDS)) {
        try {
          fn();
        } catch (e) {
          failed.push(`${name}: ${e.message}`);
        }
      }
      return failed;
    },
    get state() {
      return ctx ? ctx.state : 'pas encore créé';
    },
    get enabled() {
      return enabled;
    },
    setVolume(v) {
      volume = v;
      if (master) master.gain.value = gainValue();
    },
    setEnabled(on) {
      enabled = on;
      if (master) master.gain.value = gainValue();
      try {
        localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
      } catch {
        // Stockage indisponible (navigation privée) : tant pis, le réglage n'est pas mémorisé.
      }
    },
  };
}
