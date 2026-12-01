// Commandes tactiles pour téléphone / tablette :
//   - à gauche : un joystick « flottant » (il apparaît là où on pose le pouce)
//   - à droite : les boutons d'action
// Elles produisent exactement les mêmes « actions » que le clavier.

const JOYSTICK_RADIUS = 55; // distance (px) du pouce pour aller à fond
const DEAD_ZONE = 0.18; // en dessous, on considère que le pouce ne bouge pas

// Boutons d'action.
const BUTTONS = [
  { action: 'dodge', label: 'Esquive', className: 'btn-dodge' },
  { action: 'jump', label: 'Saut', className: 'btn-jump' },
  { action: 'punch', label: 'Poing', className: 'btn-punch' },
  { action: 'kick', label: 'Pied', className: 'btn-kick' },
  { action: 'guard', label: 'Garde', className: 'btn-guard' },
  { action: 'special', label: 'Spécial', className: 'btn-special' },
  { action: 'super', label: 'Super', className: 'btn-super' },
];

// « Capture » le doigt : l'élément continue de le suivre même s'il sort du bouton.
function capture(el, pointerId) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Certains navigateurs refusent ; ça marche quand même sans.
  }
}

export function createTouchControls(container) {
  const held = new Set();
  const pressed = new Set();
  const stick = { pointerId: null, originX: 0, originY: 0, x: 0, y: 0 };

  // --- Construction du HTML ---
  const zone = document.createElement('div');
  zone.className = 'stick-zone';
  const base = document.createElement('div');
  base.className = 'stick-base';
  const knob = document.createElement('div');
  knob.className = 'stick-knob';
  base.appendChild(knob);
  zone.appendChild(base);
  container.appendChild(zone);

  const pad = document.createElement('div');
  pad.className = 'action-pad';
  container.appendChild(pad);

  const buttonEls = {};
  for (const b of BUTTONS) {
    const el = document.createElement('div');
    buttonEls[b.action] = el;
    el.className = `action-btn ${b.className}`;
    el.textContent = b.label;
    pad.appendChild(el);

    // Plusieurs doigts en même temps : chaque bouton suit son propre doigt.
    const fingers = new Set();
    const release = (e) => {
      fingers.delete(e.pointerId);
      if (fingers.size === 0) {
        held.delete(b.action);
        el.classList.remove('down');
      }
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(el, e.pointerId);
      fingers.add(e.pointerId);
      held.add(b.action);
      pressed.add(b.action);
      el.classList.add('down');
    });
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  // --- Joystick ---
  function moveStick(e) {
    let dx = e.clientX - stick.originX;
    let dy = e.clientY - stick.originY;
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS) {
      dx = (dx / dist) * JOYSTICK_RADIUS;
      dy = (dy / dist) * JOYSTICK_RADIUS;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    stick.x = dx / JOYSTICK_RADIUS;
    stick.y = dy / JOYSTICK_RADIUS;
  }

  function resetStick() {
    stick.pointerId = null;
    stick.x = stick.y = 0;
    knob.style.transform = '';
    base.style.left = base.style.top = ''; // retour à la position de repos
    base.classList.remove('active');
  }

  function endStick(e) {
    if (e.pointerId === stick.pointerId) resetStick();
  }

  zone.addEventListener('pointerdown', (e) => {
    if (stick.pointerId !== null) return;
    e.preventDefault();
    capture(zone, e.pointerId);
    stick.pointerId = e.pointerId;
    stick.originX = e.clientX;
    stick.originY = e.clientY;
    const rect = zone.getBoundingClientRect();
    base.style.left = `${e.clientX - rect.left}px`;
    base.style.top = `${e.clientY - rect.top}px`;
    base.classList.add('active');
    moveStick(e);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.pointerId) moveStick(e);
  });
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // Si l'appli passe en arrière-plan, on relâche tout.
  window.addEventListener('blur', () => {
    held.clear();
    resetStick();
  });

  return {
    // Allume les boutons Spécial / Super quand ils sont prêts.
    setReady({ special, superReady }) {
      buttonEls.special.classList.toggle('ready', special);
      buttonEls.super.classList.toggle('ready', superReady);
    },
    read() {
      const mag = Math.hypot(stick.x, stick.y);
      // Zone morte, puis on remet l'échelle à 0 -> 1 pour garder de la précision.
      const scale = mag < DEAD_ZONE ? 0 : (mag - DEAD_ZONE) / (1 - DEAD_ZONE) / mag;
      const input = {
        moveX: stick.x * scale,
        moveZ: stick.y * scale, // haut de l'écran = vers le fond de l'arène
        jumpHeld: held.has('jump'),
        jumpPressed: pressed.has('jump'),
        dodgePressed: pressed.has('dodge'),
        punchPressed: pressed.has('punch'),
        punchHeld: held.has('punch'), // (appui long = coup fort)
        kickPressed: pressed.has('kick'),
        kickHeld: held.has('kick'),
        specialPressed: pressed.has('special'),
        superPressed: pressed.has('super'),
        guardHeld: held.has('guard'),
        confirmPressed: false,
      };
      pressed.clear();
      return input;
    },
  };
}
