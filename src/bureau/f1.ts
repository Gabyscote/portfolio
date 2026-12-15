// Grand Prix : un petit jeu de F1 vu du dessus, dans une fenêtre du bureau.
// La piste est une courbe fermée (Catmull-Rom) dans un repère de 1000 × 600,
// mise à l'échelle de la fenêtre. Le meilleur tour est gardé avec son « fantôme ».

type Pt = { x: number; y: number };
type Echantillon = [number, number, number];
type Record_ = { temps: number; secteurs: number[]; fantome: Echantillon[] };

const L = 1000;
const H = 600;
const DEMI = 27; // demi-largeur de la piste
const CLE = 'gp-record-v1';

// Le tracé : ligne droite des stands en bas, épingle en haut à droite, chicane à gauche
const CONTROLE: [number, number][] = [
  [150, 515], [430, 528], [700, 520], [858, 482], [905, 400], [850, 332], [712, 330],
  [622, 282], [648, 200], [770, 168], [872, 138], [884, 80], [790, 58], [560, 72],
  [345, 84], [222, 124], [258, 202], [176, 258], [96, 322], [82, 430],
];

function echantillonner(points: [number, number][], parSegment = 32): Pt[] {
  const n = points.length;
  const sortie: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let k = 0; k < parSegment; k++) {
      const t = k / parSegment, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      sortie.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  return sortie;
}

const PISTE = echantillonner(CONTROLE);
const N = PISTE.length;
// Courbure de chaque point (pour ne poser des vibreurs que dans les virages)
const COURBE = PISTE.map((_, i) => {
  const a = PISTE[(i - 3 + N) % N], b = PISTE[i], c = PISTE[(i + 3) % N];
  const a1 = Math.atan2(b.y - a.y, b.x - a.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = a2 - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
});

function plusProche(x: number, y: number) {
  let meilleur = 0, dmin = Infinity;
  for (let i = 0; i < N; i++) {
    const dx = PISTE[i].x - x, dy = PISTE[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < dmin) { dmin = d; meilleur = i; }
  }
  return { i: meilleur, d: Math.sqrt(dmin) };
}

const formater = (ms: number | null) => {
  if (ms == null || !isFinite(ms)) return '–:––.–––';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), c = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(3, '0')}`;
};

function lireRecord(): Record_ | null {
  try { return JSON.parse(localStorage.getItem(CLE) ?? 'null'); } catch { return null; }
}
function ecrireRecord(r: Record_) {
  try { localStorage.setItem(CLE, JSON.stringify(r)); } catch { /* stockage plein ou bloqué */ }
}

export function installerF1(fen: HTMLElement, rappels: { tour?: () => void; lancement?: () => void } = {}) {
  const zone = fen.querySelector<HTMLElement>('[data-gp]')!;
  const toile = zone.querySelector('canvas')!;
  const ctx = toile.getContext('2d')!;
  const fond = document.createElement('canvas');
  const fctx = fond.getContext('2d')!;
  const el = (s: string) => zone.querySelector<HTMLElement>(s)!;
  const hud = {
    tour: el('[data-gp-tour]'), temps: el('[data-gp-temps]'), meilleur: el('[data-gp-meilleur]'),
    dernier: el('[data-gp-dernier]'), secteurs: [...zone.querySelectorAll<HTMLElement>('[data-gp-secteur]')],
    message: el('[data-gp-message]'), feux: el('[data-gp-feux]'), vitesse: el('[data-gp-vitesse]'),
  };

  let echelle = 1, ox = 0, oy = 0, dpr = 1;
  const touches = new Set<string>();
  let record = lireRecord();

  // État de la course
  const depart = PISTE[4];
  const angleDepart = Math.atan2(PISTE[5].y - PISTE[3].y, PISTE[5].x - PISTE[3].x);
  let voiture = { x: depart.x, y: depart.y, a: angleDepart, v: 0 };
  let etat: 'attente' | 'feux' | 'course' = 'attente';
  let tFeux = 0;
  let extinction = 4.6;
  let tTour = 0;
  let numeroTour = 1;
  let secteur = 0;
  let secteurs: number[] = [];
  let horsPiste = false;
  let dernierIndex = 4;
  let enregistrement: Echantillon[] = [];
  let tEchantillon = 0;
  let tracesPneus: { x: number; y: number; a: number }[] = [];

  function dimensionner() {
    // clientWidth plutôt que getBoundingClientRect : la fenêtre peut être en pleine animation d'ouverture
    const r = { width: zone.clientWidth, height: zone.clientHeight };
    if (!r.width || !r.height) return;
    dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of [toile, fond]) {
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
    }
    toile.style.width = `${r.width}px`;
    toile.style.height = `${r.height}px`;
    echelle = Math.min(r.width / L, r.height / H) * 0.96 * dpr;
    ox = (r.width * dpr - L * echelle) / 2;
    oy = (r.height * dpr - H * echelle) / 2;
    dessinerPiste();
  }

  function chemin(c: CanvasRenderingContext2D, de = 0, a = N) {
    c.beginPath();
    for (let k = de; k <= a; k++) {
      const p = PISTE[k % N];
      if (k === de) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    }
  }

  function dessinerPiste() {
    const c = fctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // Herbe en bandes, comme une pelouse tondue
    c.fillStyle = '#2f6b34';
    c.fillRect(0, 0, fond.width, fond.height);
    const bande = 28 * dpr;
    c.fillStyle = '#346f39';
    for (let x = 0; x < fond.width; x += bande * 2) c.fillRect(x, 0, bande, fond.height);

    c.setTransform(echelle, 0, 0, echelle, ox, oy);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    // Dégagement
    chemin(c);
    c.strokeStyle = '#7d8a5c';
    c.lineWidth = DEMI * 2 + 26;
    c.stroke();
    // Vibreurs rouges et blancs, seulement dans les virages
    c.lineCap = 'butt';
    for (let i = 0; i < N; i++) {
      if (Math.abs(COURBE[i]) < 0.07) continue;
      let j = i;
      while (j < N && Math.abs(COURBE[j]) >= 0.07) j++;
      chemin(c, i, j);
      c.lineWidth = DEMI * 2 + 10;
      c.strokeStyle = '#f4f1ea';
      c.setLineDash([]);
      c.stroke();
      c.strokeStyle = '#d7263d';
      c.setLineDash([7, 7]);
      c.stroke();
      c.setLineDash([]);
      i = j;
    }
    c.lineCap = 'round';
    // Lignes blanches et asphalte
    chemin(c);
    c.strokeStyle = '#f4f1ea';
    c.lineWidth = DEMI * 2 + 2.5;
    c.stroke();
    c.strokeStyle = '#3b3a42';
    c.lineWidth = DEMI * 2;
    c.stroke();
    // Ligne d'arrivée en damier
    const p = PISTE[0], q = PISTE[1];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    c.save();
    c.translate(p.x, p.y);
    c.rotate(ang);
    const cote = 4.5;
    for (let r = 0; r < 2; r++)
      for (let k = -6; k < 6; k++) {
        c.fillStyle = (r + k) % 2 === 0 ? '#fff' : '#111';
        c.fillRect(-cote + r * cote, k * cote, cote, cote);
      }
    c.restore();
    // Grille de départ
    c.fillStyle = 'rgb(255 255 255 / 0.55)';
    for (let k = 1; k <= 3; k++) {
      const g = PISTE[(N - k * 6) % N];
      c.save();
      c.translate(g.x, g.y);
      c.rotate(ang);
      c.fillRect(-1, (k % 2 ? -1 : 1) * 10 - 6, 2, 12);
      c.restore();
    }
    // Nom du circuit
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  function dessinerVoiture(x: number, y: number, a: number, couleur: string, alpha = 1) {
    const c = ctx;
    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y);
    c.rotate(a);
    // Roues
    c.fillStyle = '#111';
    for (const [rx, ry] of [[-7, -6.5], [-7, 6.5], [7, -6], [7, 6]]) c.fillRect(rx - 2.6, ry - 1.7, 5.2, 3.4);
    // Ailerons
    c.fillStyle = couleur;
    c.fillRect(-11.5, -6, 2.6, 12);
    c.fillRect(10, -6.5, 2.2, 13);
    // Coque
    c.beginPath();
    c.moveTo(-10, -2.8);
    c.lineTo(3, -3.6);
    c.lineTo(11.5, -1);
    c.lineTo(11.5, 1);
    c.lineTo(3, 3.6);
    c.lineTo(-10, 2.8);
    c.closePath();
    c.fill();
    // Pontons
    c.fillRect(-5, -4.8, 8, 9.6);
    // Halo et pilote
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(-1.5, 0, 1.9, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1b1726';
    c.lineWidth = 0.9;
    c.beginPath();
    c.arc(-1.5, 0, 2.8, -1.1, 1.1);
    c.stroke();
    c.restore();
  }

  function afficherSecteurs(actuels: number[], ref: number[] | undefined) {
    hud.secteurs.forEach((s, k) => {
      const t = actuels[k];
      s.textContent = t == null ? `S${k + 1}` : (t / 1000).toFixed(3);
      s.dataset.etat = t == null ? '' : !ref || t <= ref[k] ? 'violet' : 'jaune';
    });
  }

  function majMeilleur() {
    hud.meilleur.textContent = formater(record?.temps ?? null);
  }

  function reinitialiser() {
    voiture = { x: depart.x, y: depart.y, a: angleDepart, v: 0 };
    etat = 'attente';
    numeroTour = 1;
    secteur = 0;
    secteurs = [];
    horsPiste = false;
    dernierIndex = 4;
    enregistrement = [];
    tracesPneus = [];
    tTour = 0;
    hud.tour.textContent = '1';
    hud.temps.textContent = formater(0);
    hud.dernier.textContent = formater(null);
    hud.dernier.dataset.etat = '';
    hud.feux.querySelectorAll('i').forEach((i) => i.classList.remove('est-allume'));
    hud.feux.hidden = true;
    afficherSecteurs([], record?.secteurs);
    message(matchMedia('(pointer: coarse)').matches ? 'Appuyez sur Gaz pour lancer les feux' : 'Appuyez sur Espace pour lancer les feux', true);
    majMeilleur();
  }

  let minuterieMessage = 0;
  function message(texte: string, garder = false) {
    hud.message.textContent = texte;
    hud.message.hidden = !texte;
    clearTimeout(minuterieMessage);
    if (!garder && texte) minuterieMessage = window.setTimeout(() => (hud.message.hidden = true), 2400);
  }

  function lancerFeux() {
    if (etat !== 'attente') return;
    etat = 'feux';
    tFeux = 0;
    extinction = 4.2 + Math.random() * 0.9;
    hud.feux.hidden = false;
    message('');
  }

  function finDeTour() {
    const temps = tTour;
    const valide = !horsPiste;
    hud.dernier.textContent = formater(temps);
    if (valide) {
      const ancien = record?.temps ?? Infinity;
      if (temps < ancien) {
        record = { temps, secteurs: [...secteurs], fantome: enregistrement };
        ecrireRecord(record);
        hud.dernier.dataset.etat = 'violet';
        message(ancien === Infinity ? 'Premier tour bouclé !' : 'Meilleur tour ! Secteur violet partout ou presque.');
      } else {
        hud.dernier.dataset.etat = 'jaune';
        message(`+${((temps - ancien) / 1000).toFixed(3)} sur votre meilleur tour`);
      }
      rappels.tour?.();
    } else {
      hud.dernier.dataset.etat = 'rouge';
      message('Temps supprimé : limites de piste dépassées');
    }
    majMeilleur();
    numeroTour += 1;
    hud.tour.textContent = String(numeroTour);
    tTour = 0;
    secteur = 0;
    secteurs = [];
    horsPiste = false;
    enregistrement = [];
    tEchantillon = 0;
    afficherSecteurs([], record?.secteurs);
  }

  function mettreAJour(dt: number) {
    if (etat === 'feux') {
      tFeux += dt;
      const allumes = Math.min(5, Math.floor(tFeux / 0.8));
      hud.feux.querySelectorAll('i').forEach((i, k) => i.classList.toggle('est-allume', k < allumes));
      // Les feux s'éteignent après un court délai, un peu aléatoire comme en vrai
      if (tFeux > extinction) {
        hud.feux.querySelectorAll('i').forEach((i) => i.classList.remove('est-allume'));
        etat = 'course';
        tTour = 0;
        message('Extinction des feux, c’est parti !');
        setTimeout(() => (hud.feux.hidden = true), 700);
      }
      return;
    }
    if (etat !== 'course') return;

    const gaz = touches.has('ArrowUp') || touches.has('KeyW') || touches.has('KeyZ');
    const frein = touches.has('ArrowDown') || touches.has('KeyS');
    const gauche = touches.has('ArrowLeft') || touches.has('KeyA') || touches.has('KeyQ');
    const droite = touches.has('ArrowRight') || touches.has('KeyD');

    const { i, d } = plusProche(voiture.x, voiture.y);
    const surPiste = d <= DEMI;
    if (d > DEMI + 5) horsPiste = true;

    let v = voiture.v;
    if (gaz) v += (v < 0 ? 520 : 230) * dt;
    if (frein) v -= (v > 0 ? 520 : 120) * dt;
    if (!gaz && !frein) v -= Math.sign(v) * Math.min(Math.abs(v), 70 * dt);
    v -= v * (surPiste ? 0.22 : 0.9) * dt;
    v = Math.max(-70, Math.min(340, v));
    if (!surPiste && v > 105) v -= 380 * dt;

    const direction = (droite ? 1 : 0) - (gauche ? 1 : 0);
    const prise = Math.max(-1, Math.min(1, v / 80)) * (1 - 0.4 * Math.min(1, Math.abs(v) / 340));
    voiture.a += direction * 2.9 * prise * dt;
    voiture.v = v;
    voiture.x = Math.max(8, Math.min(L - 8, voiture.x + Math.cos(voiture.a) * v * dt));
    voiture.y = Math.max(8, Math.min(H - 8, voiture.y + Math.sin(voiture.a) * v * dt));

    if (direction && Math.abs(v) > 230) {
      tracesPneus.push({ x: voiture.x, y: voiture.y, a: voiture.a });
      if (tracesPneus.length > 260) tracesPneus.shift();
    }

    tTour += dt * 1000;
    tEchantillon += dt;
    if (tEchantillon >= 1 / 30) {
      tEchantillon = 0;
      enregistrement.push([Math.round(voiture.x * 10) / 10, Math.round(voiture.y * 10) / 10, Math.round(voiture.a * 100) / 100]);
    }

    // Secteurs : au tiers et aux deux tiers du tour, puis la ligne d'arrivée
    const debutSecteur = secteurs.reduce((s, x) => s + x, 0);
    if (secteur < 2 && i > (N * (secteur + 1)) / 3 && i < (N * (secteur + 1)) / 3 + 30) {
      secteurs.push(tTour - debutSecteur);
      secteur += 1;
      afficherSecteurs(secteurs, record?.secteurs);
    }
    if (secteur === 2 && dernierIndex > N * 0.85 && i < N * 0.15) {
      secteurs.push(tTour - debutSecteur);
      afficherSecteurs(secteurs, record?.secteurs);
      finDeTour();
    }
    dernierIndex = i;

    hud.temps.textContent = formater(tTour);
    hud.vitesse.textContent = String(Math.round(Math.abs(v) * 1.05));
  }

  function dessiner() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fond, 0, 0);
    ctx.setTransform(echelle, 0, 0, echelle, ox, oy);
    // Traces de pneus
    ctx.fillStyle = 'rgb(15 12 20 / 0.35)';
    for (const t of tracesPneus) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.a);
      ctx.fillRect(-8, -7.5, 2.4, 2);
      ctx.fillRect(-8, 5.5, 2.4, 2);
      ctx.restore();
    }
    // Le fantôme du meilleur tour
    if (record?.fantome?.length && etat === 'course') {
      const k = Math.min(record.fantome.length - 1, Math.floor((tTour / 1000) * 30));
      const [gx, gy, ga] = record.fantome[k];
      dessinerVoiture(gx, gy, ga, '#c9b4ff', 0.4);
    }
    dessinerVoiture(voiture.x, voiture.y, voiture.a, '#6b3bff');
  }

  // Boucle : tourne seulement quand la fenêtre est visible et devant
  let actif = false;
  let precedent = 0;
  function image(t: number) {
    if (fen.hidden) {
      actif = false;
      return;
    }
    const dt = Math.min(0.05, (t - precedent) / 1000 || 0);
    precedent = t;
    if (fen.classList.contains('est-devant')) mettreAJour(dt);
    dessiner();
    requestAnimationFrame(image);
  }
  function demarrer() {
    if (actif || fen.hidden) return;
    actif = true;
    dimensionner();
    precedent = performance.now();
    requestAnimationFrame(image);
  }
  new MutationObserver(() => {
    if (!fen.hidden) {
      if (!actif) rappels.lancement?.();
      demarrer();
    }
  }).observe(fen, { attributes: true, attributeFilter: ['hidden'] });
  new ResizeObserver(() => dimensionner()).observe(zone);

  // Clavier : seulement quand le jeu est la fenêtre de devant
  const aMoi = () => !fen.hidden && fen.classList.contains('est-devant');
  const jeu = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyQ', 'KeyR'];
  addEventListener('keydown', (e) => {
    if (!aMoi() || !jeu.includes(e.code) || (e.target as HTMLElement).closest('input, textarea')) return;
    e.preventDefault();
    if (e.code === 'Space') {
      if (etat === 'attente') lancerFeux();
      return;
    }
    if (e.code === 'KeyR') return reinitialiser();
    touches.add(e.code);
    if (etat === 'attente' && ['ArrowUp', 'KeyW', 'KeyZ'].includes(e.code)) lancerFeux();
  });
  addEventListener('keyup', (e) => touches.delete(e.code));
  addEventListener('blur', () => touches.clear());

  // Commandes tactiles (téléphone, tablette)
  zone.querySelectorAll<HTMLElement>('[data-gp-touche]').forEach((b) => {
    const code = b.dataset.gpTouche!;
    const appuyer = (e: Event) => {
      e.preventDefault();
      touches.add(code);
      b.classList.add('est-appuye');
      if (etat === 'attente' && code === 'ArrowUp') lancerFeux();
    };
    const relacher = () => {
      touches.delete(code);
      b.classList.remove('est-appuye');
    };
    b.addEventListener('pointerdown', appuyer);
    b.addEventListener('pointerup', relacher);
    b.addEventListener('pointercancel', relacher);
    b.addEventListener('pointerleave', relacher);
  });
  zone.querySelector('[data-gp-recommencer]')?.addEventListener('click', reinitialiser);
  zone.querySelector('[data-gp-lancer]')?.addEventListener('click', lancerFeux);

  reinitialiser();
  return { reinitialiser };
}
