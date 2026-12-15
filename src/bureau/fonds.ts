// Les fonds d'écran au choix. Leur rendu est dans extras.css (.peint[data-fond=…]).
export const fonds = [
  { id: 'mac', nom: 'Mon fond', verrou: false },
  { id: 'violet', nom: 'Violet', verrou: false },
  { id: 'nuit', nom: 'Nuit étoilée', verrou: false },
  { id: 'aurore', nom: 'Aurore', verrou: false },
  { id: 'coucher', nom: 'Coucher de soleil', verrou: false },
  { id: 'graphite', nom: 'Graphite', verrou: false },
  { id: 'damier', nom: 'Drapeau à damier', verrou: true },
] as const;

export type IdFond = (typeof fonds)[number]['id'];
