// Liste des personnages jouables.
//
// PROVISOIRE : ce sont des persos de remplacement (juste une couleur).
// À l'étape 7, on les remplacera par les vraies personnalités politiques,
// chacune avec ses propres stats, coup spécial, super et capacité passive.

export const ROSTER = [
  { id: 'bleu', name: 'Bleu', tagline: 'Perso provisoire', color: 0x3b6fd8 },
  { id: 'rouge', name: 'Rouge', tagline: 'Perso provisoire', color: 0xd8573b },
  { id: 'vert', name: 'Vert', tagline: 'Perso provisoire', color: 0x3fae5a },
  { id: 'jaune', name: 'Jaune', tagline: 'Perso provisoire', color: 0xe0b52c },
];

export function getCharacter(id) {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}

// Un perso au hasard, différent de ceux à exclure.
export function randomCharacter(excludeIds = []) {
  const pool = ROSTER.filter((c) => !excludeIds.includes(c.id));
  return pool[Math.floor(Math.random() * pool.length)];
}
