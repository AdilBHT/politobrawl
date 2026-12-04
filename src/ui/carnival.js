// Interface « carnaval » (étape 14e) : boutons en carton peint découpé, étiquettes en papier,
// lettres du titre collées une par une, barres de vie en bandes de papier.
// Les règles CSS sont dans carnaval.css ; elles ne s'appliquent qu'avec la classe
// body.carnaval, posée ici quand GAME_STYLE vaut 'carnaval' (sinon : ancienne interface).

import './carnaval.css';
import { GAME_STYLE } from '../render/gameFigure.js';

export function applyCarnivalUi() {
  if (GAME_STYLE !== 'carnaval') return;
  document.body.classList.add('carnaval');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#2a1810');

  // Filtres SVG : bords « peints à la main » (légèrement irréguliers)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <filter id="rough" x="-5%" y="-10%" width="110%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="4" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G" />
    </filter>
    <filter id="rough-strong" x="-5%" y="-10%" width="110%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="9" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
    </filter>`;
  document.body.prepend(svg);

  // Titre : chaque lettre est un morceau de papier collé, un peu de travers
  const logo = document.querySelector('h1.logo');
  if (logo && !logo.dataset.split) {
    logo.dataset.split = '1';
    const split = (text, cls) =>
      [...text].map((ch, i) => `<span class="letter ${cls}" style="--i:${i}">${ch}</span>`).join('');
    const brawl = logo.querySelector('span')?.textContent ?? 'BRAWL';
    const polito = logo.childNodes[0]?.textContent ?? 'POLITO';
    logo.innerHTML = `<span class="word w1">${split(polito, 'a')}</span><span class="word w2">${split(brawl, 'b')}</span>`;
    logo.setAttribute('aria-label', polito + brawl);
  }
}
