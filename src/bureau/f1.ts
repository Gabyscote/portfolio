// Grand Prix : un petit jeu de F1 en 3D (Three.js), caméra derrière la voiture.
// La logique de course (piste, tours, secteurs, fantôme) est en 2D dans un repère
// de 1000 × 600 ; la 3D ne fait que l'afficher. Three.js n'est chargé qu'à la première ouverture.

type Pt = { x: number; y: number };
type Echantillon = [number, number, number];
type Record_ = { temps: number; secteurs: number[]; fantome: Echantillon[] };
type Three = typeof import('three');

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
const COURBE = PISTE.map((_, i) => {
  const a = PISTE[(i - 3 + N) % N], b = PISTE[i], c = PISTE[(i + 3) % N];
  let d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
});
// Normale (vers la gauche du sens de course) de chaque point
const NORMALE = PISTE.map((_, i) => {
  const a = PISTE[(i - 1 + N) % N], c = PISTE[(i + 1) % N];
  const tx = c.x - a.x, ty = c.y - a.y, l = Math.hypot(tx, ty) || 1;
  return { x: ty / l, y: -tx / l };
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

// =========================================================
// Le décor 3D
// =========================================================
function texture(T: Three, w: number, h: number, peindre: (g: CanvasRenderingContext2D) => void, repeter = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  peindre(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  if (repeter) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Un ruban qui suit la piste, entre deux distances du centre (négatif = à droite)
function ruban(T: Three, de: number, a: number, hauteur: number, materiau: import('three').Material, filtre?: (i: number) => boolean, echelleV = 40) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let longueur = 0;
  let segment: number[] = [];
  const fermer = () => {
    for (let k = 0; k + 1 < segment.length; k++) {
      const s = segment[k], t = segment[k + 1];
      idx.push(s, s + 1, t, t, s + 1, t + 1);
    }
    segment = [];
  };
  for (let k = 0; k <= N; k++) {
    const i = k % N;
    if (k > 0) longueur += Math.hypot(PISTE[i].x - PISTE[(k - 1) % N].x, PISTE[i].y - PISTE[(k - 1) % N].y);
    if (filtre && !filtre(i)) {
      fermer();
      continue;
    }
    const p = PISTE[i], n = NORMALE[i];
    const base = pos.length / 3;
    pos.push(p.x + n.x * de, hauteur, p.y + n.y * de, p.x + n.x * a, hauteur, p.y + n.y * a);
    uv.push(0, longueur / echelleV, 1, longueur / echelleV);
    segment.push(base);
  }
  fermer();
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new T.Mesh(g, materiau);
  m.receiveShadow = true;
  return m;
}

function construireVoiture(T: Three, couleur: string, fantome = false) {
  const groupe = new T.Group();
  const mat = (c: string, rough = 0.35, metal = 0.2) =>
    new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, transparent: fantome, opacity: fantome ? 0.35 : 1, depthWrite: !fantome });
  const corps = mat(couleur, 0.3, 0.35);
  const noir = mat('#15131a', 0.8, 0);
  const carbone = mat('#24212c', 0.5, 0.3);
  const boite = (w: number, h: number, d: number, m: import('three').Material, x: number, y: number, z: number) => {
    const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = !fantome;
    groupe.add(b);
    return b;
  };
  // Le repère de la voiture : +x vers l'avant
  boite(16, 2.6, 4.2, corps, 0, 2.6, 0); // coque
  const nez = new T.Mesh(new T.CylinderGeometry(0.6, 2.1, 8, 10), corps);
  nez.rotation.z = -Math.PI / 2;
  nez.position.set(11.5, 2.2, 0);
  nez.castShadow = !fantome;
  groupe.add(nez);
  boite(7, 2.2, 8.6, corps, -1.5, 2.4, 0); // pontons
  boite(4, 3, 2.6, corps, -3.5, 4.6, 0); // capot moteur
  boite(2.4, 0.5, 13, carbone, 15, 0.9, 0); // aileron avant
  boite(2.4, 1.4, 0.4, corps, 15, 1.4, 6.4);
  boite(2.4, 1.4, 0.4, corps, 15, 1.4, -6.4);
  boite(2.6, 0.6, 9.5, corps, -10.5, 5.6, 0); // aileron arrière
  boite(2.6, 3.6, 0.4, carbone, -10.5, 4, 4.6);
  boite(2.6, 3.6, 0.4, carbone, -10.5, 4, -4.6);
  // Halo et casque
  const casque = new T.Mesh(new T.SphereGeometry(1.25, 14, 10), mat('#ffd23f', 0.3, 0.1));
  casque.position.set(1.2, 4.6, 0);
  groupe.add(casque);
  const halo = new T.Mesh(new T.TorusGeometry(2, 0.28, 6, 16, Math.PI), carbone);
  halo.rotation.y = Math.PI / 2;
  halo.rotation.z = 0;
  halo.position.set(1.4, 4.3, 0);
  groupe.add(halo);
  // Roues
  const roues: import('three').Mesh[] = [];
  const pneu = new T.CylinderGeometry(2.1, 2.1, 2.2, 18);
  for (const [x, z, r] of [[8.5, 5.6, 2], [8.5, -5.6, 2], [-8, 5.8, 2.3], [-8, -5.8, 2.3]] as const) {
    const w = new T.Mesh(pneu, noir);
    w.rotation.x = Math.PI / 2;
    w.scale.set(r / 2.1, r === 2.3 ? 1.25 : 1, r / 2.1);
    w.position.set(x, r, z);
    w.castShadow = !fantome;
    groupe.add(w);
    roues.push(w);
  }
  return { groupe, roues };
}

async function construireScene(T: Three, toile: HTMLCanvasElement) {
  const rendu = new T.WebGLRenderer({ canvas: toile, antialias: true, powerPreference: 'high-performance' });
  rendu.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = T.PCFSoftShadowMap;
  rendu.toneMapping = T.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  // Ciel de fin d'après-midi, aux couleurs du site
  scene.background = texture(T, 2, 256, (g) => {
    const d = g.createLinearGradient(0, 0, 0, 256);
    d.addColorStop(0, '#3b1d8f');
    d.addColorStop(0.45, '#8f63e8');
    d.addColorStop(0.75, '#f0a6c8');
    d.addColorStop(1, '#ffd9b0');
    g.fillStyle = d;
    g.fillRect(0, 0, 2, 256);
  }, false);
  scene.fog = new T.Fog('#d9b6dc', 420, 1500);

  const camera = new T.PerspectiveCamera(55, 1, 1, 4000);

  scene.add(new T.HemisphereLight('#efe6ff', '#3c6b3a', 1.1));
  const soleil = new T.DirectionalLight('#fff1dc', 2.2);
  soleil.position.set(-300, 420, 260);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  const ombre = soleil.shadow.camera as import('three').OrthographicCamera;
  ombre.left = -120; ombre.right = 120; ombre.top = 120; ombre.bottom = -120; ombre.near = 10; ombre.far = 1400;
  soleil.shadow.bias = -0.0005;
  scene.add(soleil, soleil.target);

  // Sol : une pelouse tondue en bandes
  const herbe = texture(T, 256, 256, (g) => {
    g.fillStyle = '#3f8a43';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#459349';
    g.fillRect(0, 0, 128, 256);
    for (let k = 0; k < 1800; k++) {
      g.fillStyle = `rgba(${20 + Math.random() * 40},${70 + Math.random() * 60},${20 + Math.random() * 30},0.25)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
  });
  herbe.repeat.set(30, 30);
  const sol = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.MeshStandardMaterial({ map: herbe, roughness: 1 }));
  sol.rotation.x = -Math.PI / 2;
  sol.position.set(L / 2, 0, H / 2);
  sol.receiveShadow = true;
  scene.add(sol);

  // Dégagement, asphalte, lignes blanches, vibreurs
  scene.add(ruban(T, DEMI + 14, -DEMI - 14, 0.15, new T.MeshStandardMaterial({ color: '#b9a77c', roughness: 1 })));
  const asphalte = texture(T, 256, 256, (g) => {
    g.fillStyle = '#3d3c44';
    g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 9000; k++) {
      const v = 50 + Math.random() * 30;
      g.fillStyle = `rgba(${v},${v},${v + 6},0.35)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
    }
    // Trajectoire plus sombre au centre, gomme des pneus
    const d = g.createLinearGradient(0, 0, 256, 0);
    d.addColorStop(0, 'rgba(0,0,0,0)');
    d.addColorStop(0.5, 'rgba(10,8,14,0.22)');
    d.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = d;
    g.fillRect(0, 0, 256, 256);
  });
  scene.add(ruban(T, DEMI, -DEMI, 0.3, new T.MeshStandardMaterial({ map: asphalte, roughness: 0.85 }), undefined, 60));
  const blanc = new T.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.6 });
  scene.add(ruban(T, DEMI, DEMI - 1.6, 0.4, blanc), ruban(T, -DEMI + 1.6, -DEMI, 0.4, blanc));
  const rayures = texture(T, 4, 64, (g) => {
    g.fillStyle = '#e8283b';
    g.fillRect(0, 0, 4, 32);
    g.fillStyle = '#f7f4ee';
    g.fillRect(0, 32, 4, 32);
  });
  const vibreur = new T.MeshStandardMaterial({ map: rayures, roughness: 0.6 });
  const virage = (i: number) => Math.abs(COURBE[i]) >= 0.07;
  scene.add(ruban(T, DEMI + 6, DEMI, 0.55, vibreur, virage, 12), ruban(T, -DEMI, -DEMI - 6, 0.55, vibreur, virage, 12));

  // Ligne d'arrivée en damier
  const damier = texture(T, 64, 16, (g) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 4, y * 4, 4, 4);
    }
  }, false);
  damier.magFilter = T.NearestFilter;
  const ligne = new T.Mesh(new T.PlaneGeometry(DEMI * 2, 6), new T.MeshStandardMaterial({ map: damier }));
  const p0 = PISTE[0], n0 = NORMALE[0];
  ligne.rotation.x = -Math.PI / 2;
  ligne.rotation.z = Math.atan2(n0.y, n0.x) - Math.PI / 2 + Math.PI / 2;
  ligne.position.set(p0.x, 0.6, p0.y);
  ligne.rotation.set(-Math.PI / 2, 0, -Math.atan2(n0.y, n0.x));
  scene.add(ligne);

  // Portique de départ, avec le nom du circuit
  const portique = new T.Group();
  const pilier = new T.MeshStandardMaterial({ color: '#2a2633', roughness: 0.6, metalness: 0.4 });
  for (const s of [-1, 1]) {
    const p = new T.Mesh(new T.BoxGeometry(2.5, 34, 2.5), pilier);
    p.position.set(0, 17, s * (DEMI + 8));
    p.castShadow = true;
    portique.add(p);
  }
  const panneau = texture(T, 1024, 128, (g) => {
    g.fillStyle = '#6b3bff';
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#fff';
    g.font = '800 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('GRAND PRIX DE ROUEN', 512, 68);
  }, false);
  const poutre = new T.Mesh(new T.BoxGeometry(4, 8, DEMI * 2 + 19), [new T.MeshStandardMaterial({ map: panneau, emissive: '#ffffff', emissiveMap: panneau, emissiveIntensity: 0.35 }), new T.MeshStandardMaterial({ map: panneau, emissive: '#ffffff', emissiveMap: panneau, emissiveIntensity: 0.35 }), pilier, pilier, pilier, pilier]);
  poutre.position.y = 34;
  poutre.castShadow = true;
  portique.add(poutre);
  // Les cinq feux, qui s'allument vraiment
  const feux: import('three').MeshStandardMaterial[] = [];
  for (let k = 0; k < 5; k++) {
    const m = new T.MeshStandardMaterial({ color: '#2a0d10', emissive: '#ff1a2a', emissiveIntensity: 0 });
    feux.push(m);
    for (const s of [-1, 1]) {
      const f = new T.Mesh(new T.CircleGeometry(1.2, 16), m);
      f.position.set(s * 2.05, 34, (k - 2) * 3.2);
      f.rotation.y = s * Math.PI / 2;
      portique.add(f);
    }
  }
  portique.position.set(p0.x, 0, p0.y);
  portique.rotation.y = -Math.atan2(PISTE[1].y - p0.y, PISTE[1].x - p0.x);
  scene.add(portique);

  // Tribune le long de la ligne droite des stands
  const foule = texture(T, 512, 128, (g) => {
    g.fillStyle = '#2b2735';
    g.fillRect(0, 0, 512, 128);
    const couleurs = ['#6b3bff', '#ff6fae', '#ffd23f', '#3fd0ff', '#ffffff', '#e8283b', '#c56cff'];
    for (let k = 0; k < 2200; k++) {
      g.fillStyle = couleurs[k % couleurs.length];
      g.fillRect(Math.random() * 512, Math.random() * 128, 3, 4);
    }
  });
  foule.repeat.set(4, 1);
  const tribune = new T.Group();
  for (let r = 0; r < 6; r++) {
    const marche = new T.Mesh(new T.BoxGeometry(380, 4, 6), [pilier, pilier, new T.MeshStandardMaterial({ map: foule, roughness: 1 }), pilier, new T.MeshStandardMaterial({ map: foule, roughness: 1 }), pilier]);
    marche.position.set(0, 2 + r * 4, -r * 6);
    marche.castShadow = marche.receiveShadow = true;
    tribune.add(marche);
  }
  const toit = new T.Mesh(new T.BoxGeometry(390, 1.5, 44), new T.MeshStandardMaterial({ color: '#f2eefa', roughness: 0.5 }));
  toit.position.set(0, 34, -15);
  toit.castShadow = true;
  tribune.add(toit);
  tribune.position.set(430, 0, 590);
  tribune.rotation.y = Math.PI;
  scene.add(tribune);

  // Des arbres, en dehors de la piste
  const nbArbres = 240;
  const feuillage = new T.InstancedMesh(new T.ConeGeometry(9, 26, 7), new T.MeshStandardMaterial({ color: '#2f6b35', roughness: 0.9 }), nbArbres);
  const tronc = new T.InstancedMesh(new T.CylinderGeometry(1.2, 1.6, 8, 6), new T.MeshStandardMaterial({ color: '#5b4030', roughness: 1 }), nbArbres);
  feuillage.castShadow = true;
  const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), e = new T.Vector3();
  let poses = 0, essais = 0;
  while (poses < nbArbres && essais++ < 6000) {
    const x = -250 + Math.random() * 1500, z = -250 + Math.random() * 1100;
    if (plusProche(x, z).d < DEMI + 32) continue;
    if (x > 220 && x < 660 && z > 560 && z < 660) continue; // la tribune
    const k = 0.7 + Math.random() * 0.8;
    m4.compose(v.set(x, 8 + 13 * k, z), q, e.set(k, k, k));
    feuillage.setMatrixAt(poses, m4);
    m4.compose(v.set(x, 4, z), q, e.set(k, 1, k));
    tronc.setMatrixAt(poses, m4);
    poses++;
  }
  feuillage.count = tronc.count = poses;
  scene.add(feuillage, tronc);

  // Pneus empilés à l'extérieur des virages
  const pile = new T.InstancedMesh(new T.TorusGeometry(2.2, 1, 6, 12), new T.MeshStandardMaterial({ color: '#1b1a20', roughness: 0.9 }), 400);
  let np = 0;
  for (let i = 0; i < N && np < 400; i += 3) {
    if (Math.abs(COURBE[i]) < 0.09) continue;
    const s = COURBE[i] > 0 ? 1 : -1; // l'extérieur du virage
    const p = PISTE[i], n = NORMALE[i];
    for (let h = 0; h < 2 && np < 400; h++) {
      m4.compose(v.set(p.x + n.x * s * (DEMI + 18), 1 + h * 2, p.y + n.y * s * (DEMI + 18)), q.setFromEuler(new T.Euler(Math.PI / 2, 0, 0)), e.set(1, 1, 1));
      pile.setMatrixAt(np++, m4);
    }
  }
  pile.count = np;
  scene.add(pile);

  return { rendu, scene, camera, soleil, feux };
}

// =========================================================
// Le jeu
// =========================================================
export function installerF1(fen: HTMLElement, rappels: { tour?: () => void; lancement?: () => void } = {}) {
  const zone = fen.querySelector<HTMLElement>('[data-gp]')!;
  const toile = zone.querySelector<HTMLCanvasElement>('canvas.gp__toile')!;
  const carte = zone.querySelector<HTMLCanvasElement>('canvas.gp__carte')!;
  const el = (s: string) => zone.querySelector<HTMLElement>(s)!;
  const hud = {
    tour: el('[data-gp-tour]'), temps: el('[data-gp-temps]'), meilleur: el('[data-gp-meilleur]'),
    dernier: el('[data-gp-dernier]'), secteurs: [...zone.querySelectorAll<HTMLElement>('[data-gp-secteur]')],
    message: el('[data-gp-message]'), feux: el('[data-gp-feux]'), vitesse: el('[data-gp-vitesse]'),
    chargement: el('[data-gp-chargement]'),
  };

  const touches = new Set<string>();
  let record = lireRecord();
  const depart = PISTE[4];
  const angleDepart = Math.atan2(PISTE[5].y - PISTE[3].y, PISTE[5].x - PISTE[3].x);
  let voiture = { x: depart.x, y: depart.y, a: angleDepart, v: 0, braquage: 0 };
  let etat: 'attente' | 'feux' | 'course' = 'attente';
  let tFeux = 0, extinction = 4.6, tTour = 0, numeroTour = 1, secteur = 0;
  let secteurs: number[] = [];
  let horsPiste = false, dernierIndex = 4;
  let enregistrement: Echantillon[] = [];
  let tEchantillon = 0;
  let vue: 'poursuite' | 'haut' | 'cockpit' = 'poursuite';

  // ---------- HUD ----------
  function afficherSecteurs(actuels: number[], ref: number[] | undefined) {
    hud.secteurs.forEach((s, k) => {
      const t = actuels[k];
      s.textContent = t == null ? `S${k + 1}` : (t / 1000).toFixed(3);
      s.dataset.etat = t == null ? '' : !ref || t <= ref[k] ? 'violet' : 'jaune';
    });
  }
  let minuterieMessage = 0;
  function message(texte: string, garder = false) {
    hud.message.textContent = texte;
    hud.message.hidden = !texte;
    clearTimeout(minuterieMessage);
    if (!garder && texte) minuterieMessage = window.setTimeout(() => (hud.message.hidden = true), 2400);
  }
  const tactile = () => matchMedia('(pointer: coarse)').matches;

  function reinitialiser() {
    voiture = { x: depart.x, y: depart.y, a: angleDepart, v: 0, braquage: 0 };
    etat = 'attente';
    numeroTour = 1;
    secteur = 0;
    secteurs = [];
    horsPiste = false;
    dernierIndex = 4;
    enregistrement = [];
    tTour = 0;
    hud.tour.textContent = '1';
    hud.temps.textContent = formater(0);
    hud.dernier.textContent = formater(null);
    hud.dernier.dataset.etat = '';
    hud.feux.querySelectorAll('i').forEach((i) => i.classList.remove('est-allume'));
    hud.feux.hidden = true;
    allumerFeux(0);
    afficherSecteurs([], record?.secteurs);
    message(tactile() ? 'Appuyez sur Gaz pour lancer les feux' : 'Appuyez sur Espace pour lancer les feux', true);
    hud.meilleur.textContent = formater(record?.temps ?? null);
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
    hud.dernier.textContent = formater(temps);
    if (!horsPiste) {
      const ancien = record?.temps ?? Infinity;
      if (temps < ancien) {
        record = { temps, secteurs: [...secteurs], fantome: enregistrement };
        ecrireRecord(record);
        hud.dernier.dataset.etat = 'violet';
        message(ancien === Infinity ? 'Premier tour bouclé !' : 'Meilleur tour !');
      } else {
        hud.dernier.dataset.etat = 'jaune';
        message(`+${((temps - ancien) / 1000).toFixed(3)} sur votre meilleur tour`);
      }
      rappels.tour?.();
    } else {
      hud.dernier.dataset.etat = 'rouge';
      message('Temps supprimé : limites de piste dépassées');
    }
    hud.meilleur.textContent = formater(record?.temps ?? null);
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

  // ---------- Physique (en 2D, repère 1000 × 600) ----------
  function mettreAJour(dt: number) {
    if (etat === 'feux') {
      tFeux += dt;
      const allumes = Math.min(5, Math.floor(tFeux / 0.8));
      hud.feux.querySelectorAll('i').forEach((i, k) => i.classList.toggle('est-allume', k < allumes));
      allumerFeux(allumes);
      if (tFeux > extinction) {
        hud.feux.querySelectorAll('i').forEach((i) => i.classList.remove('est-allume'));
        allumerFeux(0);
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
    const surPiste = d <= DEMI + 2;
    if (d > DEMI + 5) horsPiste = true;

    let v = voiture.v;
    if (gaz) v += (v < 0 ? 520 : 230) * dt;
    if (frein) v -= (v > 0 ? 520 : 120) * dt;
    if (!gaz && !frein) v -= Math.sign(v) * Math.min(Math.abs(v), 70 * dt);
    v -= v * (surPiste ? 0.22 : 0.9) * dt;
    v = Math.max(-70, Math.min(340, v));
    if (!surPiste && v > 105) v -= 380 * dt;

    const direction = (droite ? 1 : 0) - (gauche ? 1 : 0);
    voiture.braquage += (direction - voiture.braquage) * Math.min(1, dt * 10);
    const prise = Math.max(-1, Math.min(1, v / 80)) * (1 - 0.4 * Math.min(1, Math.abs(v) / 340));
    voiture.a += voiture.braquage * 2.7 * prise * dt;
    voiture.v = v;
    voiture.x = Math.max(-200, Math.min(L + 200, voiture.x + Math.cos(voiture.a) * v * dt));
    voiture.y = Math.max(-200, Math.min(H + 200, voiture.y + Math.sin(voiture.a) * v * dt));

    tTour += dt * 1000;
    tEchantillon += dt;
    if (tEchantillon >= 1 / 30) {
      tEchantillon = 0;
      enregistrement.push([Math.round(voiture.x * 10) / 10, Math.round(voiture.y * 10) / 10, Math.round(voiture.a * 100) / 100]);
    }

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

  // ---------- Mini-carte ----------
  const cg = carte.getContext('2d')!;
  function dessinerCarte() {
    const w = carte.clientWidth, h = carte.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (carte.width !== w * dpr) {
      carte.width = w * dpr;
      carte.height = h * dpr;
    }
    const k = Math.min(w / L, h / H) * 0.9 * dpr;
    const ox = (carte.width - L * k) / 2, oy = (carte.height - H * k) / 2;
    cg.clearRect(0, 0, carte.width, carte.height);
    cg.setTransform(k, 0, 0, k, ox, oy);
    cg.beginPath();
    PISTE.forEach((p, i) => (i ? cg.lineTo(p.x, p.y) : cg.moveTo(p.x, p.y)));
    cg.closePath();
    cg.strokeStyle = 'rgb(255 255 255 / 0.75)';
    cg.lineWidth = 3 / k * dpr * 1.6;
    cg.lineJoin = 'round';
    cg.stroke();
    const point = (x: number, y: number, c: string) => {
      cg.fillStyle = c;
      cg.beginPath();
      cg.arc(x, y, (5 / k) * dpr, 0, Math.PI * 2);
      cg.fill();
    };
    if (fantome.visible) point(fantome.position.x, fantome.position.z, 'rgb(201 180 255 / 0.8)');
    point(voiture.x, voiture.y, '#ffd23f');
    cg.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------- 3D ----------
  let T: Three | null = null;
  let monde: Awaited<ReturnType<typeof construireScene>> | null = null;
  let auto: ReturnType<typeof construireVoiture>;
  let fantome: import('three').Group = { visible: false, position: { x: 0, z: 0 } } as unknown as import('three').Group;
  let allumerFeux = (_n: number) => {};
  const camPos = { x: 0, y: 0, z: 0, init: false };
  let orbite = 0;

  async function preparer() {
    if (T) return;
    hud.chargement.hidden = false;
    T = await import('three');
    monde = await construireScene(T, toile);
    auto = construireVoiture(T, '#6b3bff');
    monde.scene.add(auto.groupe);
    const f = construireVoiture(T, '#c9b4ff', true);
    fantome = f.groupe;
    fantome.visible = false;
    monde.scene.add(fantome);
    allumerFeux = (n) => monde!.feux.forEach((m, k) => (m.emissiveIntensity = k < n ? 3 : 0));
    hud.chargement.hidden = true;
    dimensionner();
  }

  function dimensionner() {
    if (!monde) return;
    const w = zone.clientWidth, h = zone.clientHeight;
    if (!w || !h) return;
    monde.rendu.setSize(w, h, false);
    monde.camera.aspect = w / h;
    monde.camera.updateProjectionMatrix();
  }

  function dessiner(dt: number) {
    if (!monde || !T) return;
    const { rendu, scene, camera, soleil } = monde;
    // Voiture
    auto.groupe.position.set(voiture.x, 0, voiture.y);
    auto.groupe.rotation.y = -voiture.a;
    const tourne = (voiture.v * dt) / 2.1;
    auto.roues.forEach((r, k) => {
      r.rotation.y -= tourne;
      if (k < 2) r.rotation.z = 0;
    });
    // Le fantôme du meilleur tour
    if (record?.fantome?.length && etat === 'course') {
      const k = Math.min(record.fantome.length - 1, Math.floor((tTour / 1000) * 30));
      const [gx, gy, ga] = record.fantome[k];
      fantome.visible = true;
      fantome.position.set(gx, 0, gy);
      fantome.rotation.y = -ga;
    } else fantome.visible = false;

    // Caméra
    const cx = Math.cos(voiture.a), cz = Math.sin(voiture.a);
    let cible: [number, number, number];
    let regard: [number, number, number];
    if (etat === 'attente') {
      // En attendant le départ, la caméra tourne lentement autour de la voiture
      orbite += dt * 0.25;
      cible = [voiture.x + Math.cos(orbite) * 70, 30, voiture.y + Math.sin(orbite) * 70];
      regard = [voiture.x, 4, voiture.y];
    } else if (vue === 'haut') {
      cible = [voiture.x - cx * 90, 190, voiture.y - cz * 90];
      regard = [voiture.x + cx * 40, 0, voiture.y + cz * 40];
    } else if (vue === 'cockpit') {
      cible = [voiture.x - cx * 3, 9, voiture.y - cz * 3];
      regard = [voiture.x + cx * 70, 4, voiture.y + cz * 70];
    } else {
      const recul = 52 + Math.abs(voiture.v) * 0.04;
      cible = [voiture.x - cx * recul, 24, voiture.y - cz * recul];
      regard = [voiture.x + cx * 30, 6, voiture.y + cz * 30];
    }
    const lissage = vue === 'cockpit' && etat !== 'attente' ? 1 : 1 - Math.exp(-dt * (etat === 'attente' ? 2 : 6));
    if (!camPos.init) {
      Object.assign(camPos, { x: cible[0], y: cible[1], z: cible[2], init: true });
    }
    camPos.x += (cible[0] - camPos.x) * lissage;
    camPos.y += (cible[1] - camPos.y) * lissage;
    camPos.z += (cible[2] - camPos.z) * lissage;
    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(regard[0], regard[1], regard[2]);
    // Un peu plus grand angle quand on va vite : la sensation de vitesse
    const fov = 55 + Math.min(1, Math.abs(voiture.v) / 340) * 14;
    if (Math.abs(camera.fov - fov) > 0.1) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }
    // L'ombre suit la voiture
    soleil.position.set(voiture.x - 300, 420, voiture.y + 260);
    soleil.target.position.set(voiture.x, 0, voiture.y);
    rendu.render(scene, camera);
    dessinerCarte();
  }

  // ---------- Boucle ----------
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
    dessiner(dt);
    requestAnimationFrame(image);
  }
  async function demarrer() {
    if (actif || fen.hidden) return;
    actif = true;
    await preparer();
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

  // ---------- Commandes ----------
  const aMoi = () => !fen.hidden && fen.classList.contains('est-devant');
  const jeu = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyQ', 'KeyR', 'KeyC'];
  const changerVue = () => {
    vue = vue === 'poursuite' ? 'haut' : vue === 'haut' ? 'cockpit' : 'poursuite';
    message(vue === 'poursuite' ? 'Caméra : poursuite' : vue === 'haut' ? 'Caméra : vue d’hélicoptère' : 'Caméra : embarquée');
  };
  addEventListener('keydown', (e) => {
    if (!aMoi() || !jeu.includes(e.code) || (e.target as HTMLElement).closest('input, textarea')) return;
    e.preventDefault();
    if (e.code === 'Space') {
      if (etat === 'attente') lancerFeux();
      return;
    }
    if (e.code === 'KeyR') return reinitialiser();
    if (e.code === 'KeyC') return changerVue();
    touches.add(e.code);
    if (etat === 'attente' && ['ArrowUp', 'KeyW', 'KeyZ'].includes(e.code)) lancerFeux();
  });
  addEventListener('keyup', (e) => touches.delete(e.code));
  addEventListener('blur', () => touches.clear());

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
  zone.querySelector('[data-gp-vue]')?.addEventListener('click', changerVue);

  reinitialiser();
  return { reinitialiser };
}
