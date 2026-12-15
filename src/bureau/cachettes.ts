// Les easter eggs cachés dans l'interface : on les trouve en touchant ce qu'on ne pense pas à toucher.
import { ACTIONS } from './experiences';

type Rappels = {
  trouver: (id: string) => void;
  banniere: (titre: string, texte: string, compte?: string) => void;
};

// Compte des clics rapprochés sur un même élément
function compteur(delai: number) {
  let n = 0, dernier = 0;
  return () => {
    const t = performance.now();
    n = t - dernier < delai ? n + 1 : 1;
    dernier = t;
    return n;
  };
}

export function installerCachettes({ banniere }: Rappels) {
  const horloge = compteur(900);
  const version = compteur(1600);
  const vider = compteur(6000);

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;

    // L'heure en haut à droite, ou la photo du profil : cinq clics et tout tombe
    if (t.closest('[data-horloge], [data-heure], .widget__photo')) {
      if (horloge() >= 5) setTimeout(() => ACTIONS.gravite(), 150);
      return;
    }

    // Le numéro de version dans « À propos de ce Mac », comme sur Android : retour en 1984
    if (t.closest('[data-secret="version"]')) {
      const n = version();
      if (n === 3) banniere('Version du système', 'Continuez : plus que deux pas…');
      if (n === 4) banniere('Version du système', 'Plus qu’un seul.');
      if (n >= 5) setTimeout(() => ACTIONS.retro(), 150);
      return;
    }

    // La corbeille : un fichier glacé, et un bouton « Vider » qu'il vaut mieux ne pas insister
    if (t.closest('[data-secret="neige"]')) setTimeout(() => ACTIONS.neige(), 500);
    if (t.closest('[data-vider]')) {
      const n = vider();
      if (n === 2) banniere('Corbeille', 'Encore un clic et le système risque de ne pas aimer.');
      if (n >= 3) setTimeout(() => ACTIONS.panique(), 400);
    }
  });

  // Le fond « Nuit étoilée » : un double clic éteint la lumière
  document.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('[data-fond-choix="nuit"]')) setTimeout(() => ACTIONS.lampe(), 150);
  });
}
