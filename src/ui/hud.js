// Affichage par-dessus le jeu (HTML) : barres de vie, chrono, manches,
// messages au centre et annonces de chaque côté (combo, parade...).

export function createHud() {
  const makeBar = (id) => ({
    special: document.querySelector(`#${id} .meter.special`),
    superEl: document.querySelector(`#${id} .meter.super`),
    stamina: document.querySelector(`#${id} .stamina`),
    lastStamina: '',
    lastSpecial: -1,
    lastSuper: -1,
    fill: document.querySelector(`#${id} .fill`),
    trail: document.querySelector(`#${id} .trail`),
    rounds: document.querySelector(`#${id} .rounds`),
    callout: document.querySelector(`#${id} .callout`),
    calloutTimeout: null,
    last: -1,
  });
  const bars = [makeBar('bar-left'), makeBar('bar-right')];
  const timer = document.getElementById('timer');
  const message = document.getElementById('message');
  let messageTimeout = null;
  let lastTimer = null;

  function setBar(bar, ratio) {
    if (ratio === bar.last) return; // on ne touche au HTML que si ça change
    bar.last = ratio;
    const pct = `${Math.round(ratio * 1000) / 10}%`;
    bar.fill.style.width = pct;
    // La partie blanche « traîne » derrière et descend avec un léger retard :
    // on voit bien combien de vie on vient de perdre.
    bar.trail.style.width = pct;
    bar.fill.classList.toggle('low', ratio <= 0.3);
  }

  function pop(el) {
    el.classList.remove('show');
    void el.offsetWidth; // relance l'animation
    el.classList.add('show');
  }

  return {
    setHealth(leftRatio, rightRatio) {
      setBar(bars[0], leftRatio);
      setBar(bars[1], rightRatio);
    },
    // Jauges sous les barres de vie (side : 0 = gauche, 1 = droite ; valeurs de 0 à 1).
    setMeters(side, specialRatio, superRatio) {
      const bar = bars[side];
      const sp = Math.round(specialRatio * 100);
      const su = Math.round(superRatio * 100);
      if (sp !== bar.lastSpecial) {
        bar.lastSpecial = sp;
        bar.special.firstElementChild.style.width = `${sp}%`;
        bar.special.classList.toggle('ready', sp >= 100);
      }
      if (su !== bar.lastSuper) {
        bar.lastSuper = su;
        bar.superEl.firstElementChild.style.width = `${su}%`;
        bar.superEl.classList.toggle('ready', su >= 100);
      }
    },
    // Endurance, sous la barre de vie (ratio de 0 à 1 ; rouge = à bout de souffle).
    setStamina(side, ratio, exhausted) {
      const bar = bars[side];
      const pct = Math.round(ratio * 100);
      const key = `${pct}${exhausted}`;
      if (key === bar.lastStamina) return;
      bar.lastStamina = key;
      bar.stamina.firstElementChild.style.width = `${pct}%`;
      bar.stamina.classList.toggle('exhausted', exhausted);
    },
    setTimer(seconds) {
      if (seconds === lastTimer) return;
      lastTimer = seconds;
      timer.textContent = seconds;
      timer.classList.toggle('urgent', seconds <= 10);
    },
    // Petits ronds sous les barres : manches gagnées.
    setRounds(wins, toWin) {
      bars.forEach((bar, i) => {
        bar.rounds.innerHTML = '';
        for (let r = 0; r < toWin; r++) {
          const dot = document.createElement('span');
          if (r < wins[i]) dot.className = 'won';
          bar.rounds.appendChild(dot);
        }
      });
    },
    showMessage(text, durationMs = 1200) {
      message.textContent = text;
      message.style.setProperty('--duration', `${durationMs}ms`);
      pop(message);
      clearTimeout(messageTimeout);
      messageTimeout = setTimeout(() => message.classList.remove('show'), durationMs);
    },
    // Annonce d'un côté de l'écran (side : 0 = gauche, 1 = droite).
    callout(side, text) {
      const bar = bars[side];
      bar.callout.textContent = text;
      pop(bar.callout);
      clearTimeout(bar.calloutTimeout);
      bar.calloutTimeout = setTimeout(() => bar.callout.classList.remove('show'), 900);
    },
    // Noms au-dessus des barres. tags : ['J1', 'J2'] en mode 2 joueurs.
    setNames(left, right, tags = null) {
      [
        ['#bar-left .name', left, tags?.[0], 'before'],
        ['#bar-right .name', right, tags?.[1], 'after'],
      ].forEach(([sel, text, tag, where]) => {
        const el = document.querySelector(sel);
        el.textContent = text;
        if (tag) {
          const span = document.createElement('span');
          span.className = 'tag';
          span.textContent = tag;
          if (where === 'before') el.prepend(span);
          else el.append(span);
        }
      });
    },
    // Efface les messages en cours (en quittant un match).
    clearMessages() {
      message.classList.remove('show');
      bars.forEach((bar) => bar.callout.classList.remove('show'));
    },
  };
}
