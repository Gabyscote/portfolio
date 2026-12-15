// Les à-côtés du bureau : plein écran, clic droit, fond d'écran, easter eggs, Grand Prix.
import { installerF1 } from './f1';
import { fonds } from './fonds';
import { toutEnlever, installerExperiences } from './experiences';
import { installerCachettes } from './cachettes';

type Api = {
  ouvrir: (id: string, point?: { x: number; y: number } | null) => boolean;
  fermer: (f: HTMLElement) => void;
  devant: (f: HTMLElement) => void;
  mobile: MediaQueryList;
};

// ---------- Easter eggs : la liste, et ce qu'on a déjà trouvé ----------
export const OEUFS: { id: string; nom: string; indice: string }[] = [
  { id: 'gravite', nom: 'Gravité', indice: 'L’heure file. Tapotez-la, vite, en haut à droite' },
  { id: 'retro', nom: 'Macintosh 1984', indice: 'Le numéro de version de ce Mac cache un voyage dans le temps' },
  { id: 'mission', nom: 'Mission Control', indice: 'F3, ou le coin en bas à gauche de l’écran' },
  { id: 'inspecter', nom: 'Inspecteur de design', indice: 'Clic droit sur le bureau, ou ⌥⌘I' },
  { id: 'veille', nom: 'Économiseur d’écran', indice: 'Le coin en bas à droite, ou deux minutes sans bouger' },
  { id: 'coin', nom: 'Le coin parfait', indice: 'Attendez que le logo touche pile un coin' },
  { id: 'redemarrage', nom: 'Redémarrage', indice: 'Le menu du logo, comme sur un vrai Mac' },
  { id: 'lampe', nom: 'Lampe torche', indice: 'Dans la nuit étoilée, un double clic éteint la lumière' },
  { id: 'neige', nom: 'Neige', indice: 'Dans la corbeille, un fichier est glacé' },
  { id: 'panique', nom: 'Panique du noyau', indice: 'Videz la corbeille. Plusieurs fois' },
  { id: 'paint', nom: 'GabPaint', indice: 'Un logiciel de dessin se cache dans la recherche (⌘K)' },
  { id: 'f1', nom: 'Grand Prix', indice: 'Une commande de deux caractères, dans le Terminal' },
  { id: 'tour', nom: 'Un tour bouclé', indice: 'Sans sortir de la piste' },
  { id: 'konami', nom: 'Le code Konami', indice: '↑ ↑ ↓ ↓ ← → ← → B A' },
  { id: 'curseur', nom: 'Le curseur géant', indice: 'Secouez la souris' },
];
const CLE_OEUFS = 'oeufs-trouves';
const lireOeufs = (): string[] => {
  try { return JSON.parse(localStorage.getItem(CLE_OEUFS) ?? '[]'); } catch { return []; }
};

let minuterieBanniere = 0;
export function banniere(titre: string, texte: string, compte = '') {
  const b = document.querySelector<HTMLElement>('.trouvaille');
  if (!b) return;
  b.querySelector('strong')!.textContent = titre;
  b.querySelector('[data-trouvaille-texte]')!.textContent = texte;
  b.querySelector('[data-trouvaille-compte]')!.textContent = compte;
  b.hidden = false;
  b.classList.remove('est-sortie');
  clearTimeout(minuterieBanniere);
  minuterieBanniere = window.setTimeout(() => {
    b.classList.add('est-sortie');
    setTimeout(() => (b.hidden = true), 300);
  }, 4200);
}

export function trouver(id: string) {
  const deja = lireOeufs();
  if (deja.includes(id) || !OEUFS.some((o) => o.id === id)) return;
  deja.push(id);
  try { localStorage.setItem(CLE_OEUFS, JSON.stringify(deja)); } catch { /* rien */ }
  const oeuf = OEUFS.find((o) => o.id === id);
  const n = deja.filter((d) => OEUFS.some((o) => o.id === d)).length;
  if (oeuf) banniere('Easter egg trouvé', oeuf.nom, `${n}/${OEUFS.length}`);
}

// ---------- Fond d'écran ----------
const CLE_FOND = 'fond-ecran';
function appliquerFond(id: string) {
  const f = document.querySelector<HTMLElement>('.fond');
  if (!f) return;
  if (id === 'mac') delete f.dataset.fond;
  else f.dataset.fond = id;
  f.classList.add('peint');
  document.querySelectorAll<HTMLElement>('[data-fond-choix]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.fondChoix === id)),
  );
}
const damierDebloque = () => localStorage.getItem('fond-damier') === '1';
function majVerrous() {
  document.querySelectorAll<HTMLElement>('[data-fond-choix][data-verrou="true"]').forEach((b) => {
    b.classList.toggle('est-verrouille', !damierDebloque());
  });
}

// ---------- Plein écran ----------
type DocPlein = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
type ElPlein = HTMLElement & { webkitRequestFullscreen?: () => void };
const doc = document as DocPlein;
const pleinEcranPossible = () => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
const enPleinEcran = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
export function basculerPleinEcran() {
  if (enPleinEcran()) (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
  else {
    const r = document.documentElement as ElPlein;
    (r.requestFullscreen?.() ?? r.webkitRequestFullscreen?.())?.catch?.(() => {});
  }
}
function majPleinEcran() {
  const actif = enPleinEcran();
  document.documentElement.classList.toggle('plein-ecran', actif);
  document.querySelectorAll<HTMLElement>('[data-plein-ecran]').forEach((b) => {
    b.setAttribute('aria-pressed', String(actif));
    if (b.classList.contains('menus__plein')) b.setAttribute('aria-label', actif ? 'Quitter le plein écran (⌃⌘F)' : 'Plein écran (⌃⌘F)');
    else b.textContent = actif ? 'Quitter le plein écran' : 'Passer en plein écran';
  });
}

// ---------- Terminal : les commandes cachées ----------
type Ecrire = (texte: string, classe?: string) => void;
export function etendreTerminal(
  commandes: Record<string, (arg: string) => void>,
  ecrire: Ecrire,
  ctx: { sortie: HTMLElement; term: HTMLElement; api: () => Api | null },
) {
  const fenTerm = () => ctx.term.closest<HTMLElement>('.fenetre');
  const ouvrir = (id: string) => ctx.api()?.ouvrir(id);

  commandes.neofetch = () => {
    const logo = ['   ██████  ██████ ', '  ██       ██   ██', '  ██   ███ ██████ ', '  ██    ██ ██   ██', '   ██████  ██   ██'];
    const infos = [
      'gabriel@portfolio',
      '─────────────────',
      'OS : Aliermont 26.0',
      'Formation : Bachelor Designer Numérique',
      'Bagage : BUT Informatique',
      'Outils : Figma, Adobe, Canva, Astro',
      'Couleur : violet, évidemment',
    ];
    for (let k = 0; k < Math.max(logo.length, infos.length); k++) ecrire(`${(logo[k] ?? '').padEnd(20)}${infos[k] ?? ''}`, k < logo.length ? 'violet' : '');
  };
  commandes.sudo = (arg) => {
    const a = arg.toLowerCase();
    if (/embauche|hire|recrute/.test(a)) {
      ecrire('[sudo] mot de passe de gabriel : ••••••••');
      ecrire('Accès accordé. Ouverture de la fenêtre de contact…', 'vert');
      ouvrir('contact');
    } else {
      ecrire('[sudo] mot de passe de gabriel : ••••••••');
      ecrire("gabriel n'est pas dans le fichier sudoers. Cet incident sera signalé.", 'erreur');
      ecrire('(Essayez plutôt « sudo embauche ».)', 'discret');
    }
    trouver('sudo');
  };
  commandes.f1 = () => {
    ecrire('Préparation de la monoplace… Bonne course !');
    ouvrir('f1');
  };
  // Les commandes de base d'un vrai terminal
  const REGLAGES_FOND_PAR_DEFAUT = 'mac';
  commandes.reset = () => {
    const fait = toutEnlever();
    if ((localStorage.getItem(CLE_FOND) ?? 'mac') !== REGLAGES_FOND_PAR_DEFAUT) {
      appliquerFond(REGLAGES_FOND_PAR_DEFAUT);
      try { localStorage.setItem(CLE_FOND, REGLAGES_FOND_PAR_DEFAUT); } catch { /* rien */ }
      fait.push('fond d’écran');
    }
    if (fait.length) ecrire(`Retiré : ${fait.join(', ')}. Tout est remis en place.`, 'vert');
    else ecrire('Rien à enlever : le bureau est déjà comme au premier jour.', 'discret');
  };
  commandes.tout = (arg) => {
    if (/enlever|effacer|reset|annuler|retirer|normal/.test(arg)) return commandes.reset('');
    ecrire('Tapez « tout enlever » pour retirer tous les effets du bureau.', 'discret');
  };
  commandes.date = () => ecrire(new Date().toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }));
  commandes.pwd = () => ecrire('/Users/gabriel/portfolio');
  commandes.cd = () => ecrire('Vous êtes déjà au meilleur endroit.');
  commandes.echo = (arg) => ecrire(arg);
  commandes.uname = () => ecrire('Aliermont 26.0 MacGab Pro arm64');
  commandes.uptime = () => ecrire(`Allumé depuis ${Math.max(1, Math.round(performance.now() / 60000))} min, 1 utilisateur, charge : café.`);
  commandes.rm = () => ecrire('rm : opération refusée, ce bureau est rangé avec soin.', 'erreur');
  commandes.exit = () => {
    const f = fenTerm();
    if (f) ctx.api()?.fermer(f);
  };
  // « ouvrir » sait aussi ouvrir les applications du bureau
  const ouvrirProjet = commandes.ouvrir;
  const APPS: Record<string, string> = { finder: 'finder', bienvenue: 'bienvenue', lisezmoi: 'bienvenue', corbeille: 'corbeille', reglages: 'fond', fond: 'fond', mac: 'mac', contact: 'contact' };
  commandes.ouvrir = (arg) => {
    const cle = arg.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
    if (APPS[cle]) {
      ecrire(`Ouverture de ${arg}…`);
      return ouvrir(APPS[cle]);
    }
    ouvrirProjet?.(arg);
  };
  commandes.open = commandes.ouvrir;
  commandes.secrets = () => {
    const deja = lireOeufs();
    ecrire(`Easter eggs trouvés : ${deja.filter((d) => OEUFS.some((o) => o.id === d)).length}/${OEUFS.length}`);
    OEUFS.forEach((o) => ecrire(deja.includes(o.id) ? `  ✦ ${o.nom}` : `  · ??? (${o.indice})`, deja.includes(o.id) ? 'violet' : 'discret'));
  };
  const lsBase = commandes.ls;
  commandes.ls = (arg) => {
    if (/-\w*a/.test(arg)) {
      ecrire('  .  ..  .secrets  .zshrc  projets/  CV.pdf');
      return;
    }
    lsBase?.(arg);
  };
  commandes.cat = (arg) => {
    if (arg === '.secrets') return commandes.secrets('');
    if (arg === '.zshrc') return ecrire("alias embaucher='sudo embauche'");
    if (/cv/i.test(arg)) return commandes.cv?.('');
    ecrire(`cat : ${arg || '?'} : aucun fichier de ce type`, 'erreur');
  };

  commandes.course = commandes.f1;
  commandes.grandprix = commandes.f1;
  commandes.quit = commandes.exit;
  commandes.quitter = commandes.exit;
  commandes.enlever = commandes.reset;
  commandes.killall = commandes.reset;
  commandes.sortir = commandes.exit;
  commandes.eastereggs = commandes.secrets;
}

// ---------- Tout le reste ----------
export function installerExtras(api: Api) {
  installerExperiences({ ouvrir: (id) => api.ouvrir(id), devant: api.devant, mobile: api.mobile, trouver, banniere });
  installerCachettes({ trouver, banniere });
  // Fond d'écran choisi
  try { appliquerFond(localStorage.getItem(CLE_FOND) ?? 'mac'); } catch { appliquerFond('mac'); }
  majVerrous();

  // Plein écran
  if (!pleinEcranPossible()) document.documentElement.classList.add('sans-plein-ecran');
  document.addEventListener('fullscreenchange', majPleinEcran);
  document.addEventListener('webkitfullscreenchange', majPleinEcran);
  majPleinEcran();

  // Menu contextuel
  const menu = document.querySelector<HTMLElement>('.menu-contextuel')!;
  const cacherMenu = () => (menu.hidden = true);
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement;
    if (api.mobile.matches) return;
    const surLeBureau = t.matches('.fond, .bureau, .scene, body, html, .icones, .accueil-mobile');
    if (!surLeBureau) return cacherMenu();
    e.preventDefault();
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(e.clientX, innerWidth - r.width - 6)}px`;
    menu.style.top = `${Math.min(e.clientY, innerHeight - r.height - 6)}px`;
    menu.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  });
  addEventListener('blur', cacherMenu);
  addEventListener('resize', cacherMenu);
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        e.stopImmediatePropagation();
        cacherMenu();
      }
    },
    true,
  );

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (!t.closest('.menu-contextuel') || t.closest('button')) setTimeout(cacherMenu);

    if (t.closest('[data-plein-ecran]')) return basculerPleinEcran();
    const ctxItem = t.closest<HTMLElement>('[data-ctx]')?.dataset.ctx;
    if (ctxItem === 'dossier') {
      banniere('Nouveau dossier', 'Pas de « Sans titre 4 » ici : ce bureau est rangé par un designer.');
      setTimeout(() => trouver('dossier'), 1800);
    }
    if (ctxItem === 'infos') banniere('Bureau', 'Un portfolio de designer, 100 % fait main, avec beaucoup de café.');

    const choix = t.closest<HTMLElement>('[data-fond-choix]');
    if (choix) {
      const id = choix.dataset.fondChoix!;
      if (choix.dataset.verrou === 'true' && !damierDebloque()) {
        const note = document.querySelector<HTMLElement>('[data-fond-note]');
        if (note) note.hidden = false;
        return;
      }
      appliquerFond(id);
      try { localStorage.setItem(CLE_FOND, id); } catch { /* rien */ }
    }

    const dechet = t.closest<HTMLElement>('[data-dechet]');
    if (dechet) banniere(dechet.querySelector('span')!.textContent!, dechet.dataset.dechet!);
    if (t.closest('[data-vider]')) banniere('Corbeille', 'Impossible de la vider : ces fichiers ont une valeur sentimentale.');
  });

  // Les fenêtres qui comptent comme easter eggs, dès qu'elles s'ouvrent
  const surveiller = (id: string, oeuf: string | null, quand?: () => void) => {
    const f = document.getElementById(`fen-${id}`);
    if (!f) return;
    new MutationObserver(() => {
      if (!f.hidden) {
        if (oeuf) trouver(oeuf);
        quand?.();
      }
    }).observe(f, { attributes: true, attributeFilter: ['hidden'] });
  };
  surveiller('mac', 'mac');
  surveiller('corbeille', 'corbeille');
  surveiller('fond', null, majVerrous);

  // Grand Prix : il apparaît dans le dock une fois lancé
  const fenF1 = document.getElementById('fen-f1');
  if (fenF1) {
    installerF1(fenF1, {
      lancement: () => {
        trouver('f1');
        document.querySelector<HTMLElement>('.dock__app[data-ouvrir="f1"]')?.removeAttribute('hidden');
      },
      tour: () => {
        trouver('tour');
        if (!damierDebloque()) {
          localStorage.setItem('fond-damier', '1');
          majVerrous();
          setTimeout(() => banniere('Fond d’écran débloqué', 'Drapeau à damier, dans les réglages du fond d’écran.'), 4600);
        }
      },
    });
  }

  // Raccourci ⌃⌘F, comme sur Mac
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.metaKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      basculerPleinEcran();
    }
  });

  // Code Konami : les feux de départ, puis le Grand Prix
  const konami = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
  let pos = 0;
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    pos = e.code === konami[pos] ? pos + 1 : e.code === konami[0] ? 1 : 0;
    if (pos < konami.length) return;
    pos = 0;
    trouver('konami');
    feuxKonami(() => api.ouvrir('f1'));
  });

  // Secouer la souris : le curseur grossit
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const gros = document.querySelector<HTMLElement>('.gros-curseur')!;
    let dernierX = 0, sens = 0, inversions: number[] = [], cache = 0;
    addEventListener('pointermove', (e) => {
      const dx = e.clientX - dernierX;
      dernierX = e.clientX;
      gros.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      if (Math.abs(dx) < 18) return;
      const s = Math.sign(dx);
      if (s !== sens) {
        sens = s;
        const t = performance.now();
        inversions = inversions.filter((x) => t - x < 700);
        inversions.push(t);
        if (inversions.length >= 6) {
          gros.classList.add('est-visible');
          trouver('curseur');
          clearTimeout(cache);
          cache = window.setTimeout(() => gros.classList.remove('est-visible'), 900);
        }
      }
    });
  }
}

function feuxKonami(ensuite: () => void) {
  const f = document.querySelector<HTMLElement>('.feux-konami');
  if (!f) return ensuite();
  const feux = [...f.querySelectorAll('i')];
  f.hidden = false;
  feux.forEach((i, k) => setTimeout(() => i.classList.add('est-allume'), 450 * (k + 1)));
  setTimeout(() => {
    feux.forEach((i) => i.classList.remove('est-allume'));
    setTimeout(() => {
      f.hidden = true;
      ensuite();
    }, 350);
  }, 450 * 6 + 400);
}

export { fonds };
