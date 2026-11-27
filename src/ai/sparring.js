// Partenaire d'entraînement : il ne se déplace pas, mais il riposte quand on
// est à sa portée (coups simples ou combos). Ça permet de tester la garde
// et la parade. Il sera remplacé par une vraie IA à l'étape 5.

const PATTERNS = [
  ['punch'],
  ['kick'],
  ['punch', 'punch', 'kick'],
  ['punch', 'punch', 'punch'],
  ['kick', 'punch', 'kick'],
];

const EMPTY = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  punchPressed: false,
  kickPressed: false,
  guardHeld: false,
  confirmPressed: false,
};

export function createSparring() {
  let cooldown = 90; // frames avant la prochaine attaque
  let queue = []; // coups restants du combo en cours
  let nextPress = 0;

  return {
    think(self, opponent) {
      const input = { ...EMPTY };
      const dist = Math.hypot(opponent.pos.x - self.pos.x, opponent.pos.z - self.pos.z);

      // Touché ou au sol : il abandonne son combo.
      if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'ko') queue = [];

      if (queue.length > 0) {
        // On appuie sur le coup suivant un peu avant la fin du précédent.
        if (--nextPress <= 0) {
          input[`${queue.shift()}Pressed`] = true;
          nextPress = 9;
        }
        return input;
      }

      if (self.state !== 'free') return input;
      if (cooldown > 0) {
        cooldown--;
        return input;
      }
      if (dist < 2) {
        queue = [...PATTERNS[Math.floor(Math.random() * PATTERNS.length)]];
        nextPress = 0;
        cooldown = 70 + Math.floor(Math.random() * 60);
      }
      return input;
    },
  };
}
