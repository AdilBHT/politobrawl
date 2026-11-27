// Affichage par-dessus le jeu (HTML) : barres de vie, chrono, manches,
// messages au centre, annonces de chaque côté (combo, parade...) et écran de fin.

export function createHud({ leftName, rightName }) {
  document.querySelector('#bar-left .name').textContent = leftName;
  document.querySelector('#bar-right .name').textContent = rightName;

  const makeBar = (id) => ({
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
  const result = document.getElementById('result');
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
    setNames(left, right) {
      document.querySelector('#bar-left .name').textContent = left;
      document.querySelector('#bar-right .name').textContent = right;
    },
    showResult(title, { onRematch, onChange }) {
      result.querySelector('h1').textContent = title;
      result.classList.add('show');
      result.querySelector('.rematch').onclick = onRematch;
      result.querySelector('.change').onclick = onChange;
    },
    hideResult() {
      result.classList.remove('show');
    },
    get resultVisible() {
      return result.classList.contains('show');
    },
  };
}
