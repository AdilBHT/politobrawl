// Affichage par-dessus le jeu (HTML) : barres de vie et messages.

export function createHud({ leftName, rightName }) {
  document.querySelector('#bar-left .name').textContent = leftName;
  document.querySelector('#bar-right .name').textContent = rightName;

  const bars = {
    left: {
      fill: document.querySelector('#bar-left .fill'),
      trail: document.querySelector('#bar-left .trail'),
      last: -1,
    },
    right: {
      fill: document.querySelector('#bar-right .fill'),
      trail: document.querySelector('#bar-right .trail'),
      last: -1,
    },
  };
  const message = document.getElementById('message');
  let messageTimeout = null;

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

  return {
    setHealth(leftRatio, rightRatio) {
      setBar(bars.left, leftRatio);
      setBar(bars.right, rightRatio);
    },
    showMessage(text, durationMs = 1200) {
      message.textContent = text;
      message.classList.remove('show');
      void message.offsetWidth; // relance l'animation
      message.classList.add('show');
      clearTimeout(messageTimeout);
      messageTimeout = setTimeout(() => message.classList.remove('show'), durationMs);
    },
  };
}
