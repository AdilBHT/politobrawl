// Manettes (Xbox, PlayStation, Switch Pro... branchées en USB ou Bluetooth).
// Le navigateur les présente avec une disposition « standard » :
//   boutons : 0 = A / Croix, 1 = B / Rond, 2 = X / Carré, 3 = Y / Triangle,
//             4 = LB / L1, 5 = RB / R1, 6 = LT / L2, 7 = RT / R2,
//             8 = Select, 9 = Start, 12-15 = croix directionnelle (haut, bas, gauche, droite)
//   axes    : 0 = stick gauche horizontal, 1 = stick gauche vertical

const DEAD_ZONE = 0.25;

// Correspondance boutons -> actions du jeu
const MAP = {
  dodge: [0], // A
  jump: [4], // LB
  punch: [2], // X
  kick: [3], // Y
  special: [1], // B
  super: [5], // RB
  guard: [6, 7], // LT, RT (les gâchettes)
};

export function createGamepads() {
  // Boutons appuyés à la lecture précédente (pour détecter les nouveaux appuis).
  const previous = new Map();

  function list() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
    return pads.filter((p) => p && p.connected);
  }

  return {
    // Liste des manettes branchées (nom simplifié)
    names() {
      return list().map((p) => p.id.replace(/\(.*?\)/g, '').trim() || 'Manette');
    },
    // Lit toutes les manettes. Renvoie, pour chacune : les commandes de jeu + les appuis bruts.
    read() {
      return list().map((pad) => {
        const before = previous.get(pad.index) ?? [];
        const now = pad.buttons.map((b) => b.pressed || b.value > 0.5);
        previous.set(pad.index, now);
        const isHeld = (a) => MAP[a].some((i) => now[i]);
        const wasPressed = (a) => MAP[a].some((i) => now[i] && !before[i]);
        const justPressed = (i) => now[i] && !before[i];

        // Stick gauche (avec zone morte) ou croix directionnelle
        let x = pad.axes[0] ?? 0;
        let y = pad.axes[1] ?? 0;
        if (Math.hypot(x, y) < DEAD_ZONE) x = y = 0;
        if (now[14]) x = -1;
        if (now[15]) x = 1;
        if (now[12]) y = -1;
        if (now[13]) y = 1;

        return {
          input: {
            moveX: x,
            moveZ: y, // haut du stick = vers le fond de l'arène
            jumpHeld: isHeld('jump'),
            jumpPressed: wasPressed('jump'),
            dodgePressed: wasPressed('dodge'),
            punchPressed: wasPressed('punch'),
            punchHeld: isHeld('punch'), // (appui long = coup fort)
            kickPressed: wasPressed('kick'),
            kickHeld: isHeld('kick'),
            specialPressed: wasPressed('special'),
            superPressed: wasPressed('super'),
            guardHeld: isHeld('guard'),
          },
          // Pour naviguer dans les menus
          menu: {
            up: justPressed(12),
            down: justPressed(13),
            left: justPressed(14),
            right: justPressed(15),
            confirm: justPressed(0),
            back: justPressed(1),
            start: justPressed(9),
            stickY: y,
            stickX: x,
          },
        };
      });
    },
  };
}
