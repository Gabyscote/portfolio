// Grand Prix : un petit jeu de F1 en 3D (Three.js), vu de dessus en diagonale, avec des adversaires.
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

// Longueur cumulée le long du tracé, pour placer les adversaires à la distance voulue
const LONG: number[] = [0];
for (let i = 1; i <= N; i++) LONG.push(LONG[i - 1] + Math.hypot(PISTE[i % N].x - PISTE[i - 1].x, PISTE[i % N].y - PISTE[i - 1].y));
const TOTAL = LONG[N];
function indexA(dist: number) {
  const s = ((dist % TOTAL) + TOTAL) % TOTAL;
  let lo = 0, hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (LONG[m] <= s) lo = m;
    else hi = m;
  }
  return lo + (s - LONG[lo]) / (LONG[lo + 1] - LONG[lo] || 1);
}
function pointA(dist: number, decal = 0) {
  const f = indexA(dist), i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
  const nx = NORMALE[i].x + (NORMALE[j].x - NORMALE[i].x) * t, ny = NORMALE[i].y + (NORMALE[j].y - NORMALE[i].y) * t;
  const c = PISTE[(i + 4) % N], b = PISTE[i];
  return {
    x: b.x + (PISTE[j].x - b.x) * t + nx * decal,
    y: b.y + (PISTE[j].y - b.y) * t + ny * decal,
    a: Math.atan2(c.y - b.y, c.x - b.x),
    i,
  };
}
// Vitesse que peut tenir une voiture pilotée par l'ordinateur : on lève le pied avant les virages
const CIBLE = PISTE.map((_, i) => {
  let c = 0;
  for (let k = 0; k < 16; k++) c = Math.max(c, Math.abs(COURBE[(i + k) % N]));
  return 1 - Math.min(1, c / 0.42) * 0.52;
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

function construireVoiture(T: Three, couleur: string, fantome = false, couleurCasque = '#ffd23f') {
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
  const casque = new T.Mesh(new T.SphereGeometry(1.25, 14, 10), mat(couleurCasque, 0.3, 0.1));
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
  groupe.rotation.order = 'YXZ';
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

  const camera = new T.PerspectiveCamera(38, 1, 1, 4000);

  scene.add(new T.HemisphereLight('#efe6ff', '#3c6b3a', 1.1));
  const soleil = new T.DirectionalLight('#fff1dc', 2.2);
  soleil.position.set(-300, 420, 260);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(3072, 3072);
  const ombre = soleil.shadow.camera as import('three').OrthographicCamera;
  ombre.left = -190; ombre.right = 190; ombre.top = 190; ombre.bottom = -190; ombre.near = 10; ombre.far = 1400;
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
  sol.position.set(L / 2, -0.4, H / 2);
  sol.receiveShadow = true;
  scene.add(sol);

  // Vu d'en haut, le décor se lit comme une carte : un patchwork de champs, une rivière, des chemins
  let graine = 7;
  const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
  const X0 = -400, Z0 = -380, LX = 1800, LZ = 1360, PX = 2048, PZ = Math.round((2048 * LZ) / LX);
  const champs = texture(T, PX, PZ, (g) => {
    const px = (x: number) => ((x - X0) / LX) * PX, pz = (z: number) => ((z - Z0) / LZ) * PZ;
    g.fillStyle = '#4a9148';
    g.fillRect(0, 0, PX, PZ);
    const teintes = ['#4a9148', '#58a14c', '#7aa94a', '#c9b45a', '#d8c86a', '#8a6a46', '#3f8444', '#a3b24f', '#6aa856'];
    for (let k = 0; k < 150; k++) {
      const cx = X0 + hasard() * LX, cz = Z0 + hasard() * LZ;
      const w = 70 + hasard() * 150, h = 50 + hasard() * 110, a = (hasard() - 0.5) * 0.5;
      g.save();
      g.translate(px(cx), pz(cz));
      g.rotate(a);
      g.fillStyle = teintes[Math.floor(hasard() * teintes.length)];
      g.fillRect((-w / 2 / LX) * PX, (-h / 2 / LZ) * PZ, (w / LX) * PX, (h / LZ) * PZ);
      // les sillons d'un champ labouré
      g.strokeStyle = 'rgb(0 0 0 / 0.08)';
      g.lineWidth = 1;
      for (let l = 0; l < w; l += 5) {
        g.beginPath();
        g.moveTo(((-w / 2 + l) / LX) * PX, (-h / 2 / LZ) * PZ);
        g.lineTo(((-w / 2 + l) / LX) * PX, (h / 2 / LZ) * PZ);
        g.stroke();
      }
      g.strokeStyle = '#2f6b35';
      g.lineWidth = 3;
      g.strokeRect((-w / 2 / LX) * PX, (-h / 2 / LZ) * PZ, (w / LX) * PX, (h / LZ) * PZ);
      g.restore();
    }
    // Une rivière qui sinue derrière le circuit
    g.strokeStyle = '#4aa3d8';
    g.lineWidth = 34;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(px(-400), pz(-60));
    g.bezierCurveTo(px(-120), pz(-210), px(200), pz(20), px(380), pz(-170));
    g.bezierCurveTo(px(600), pz(-330), px(900), pz(-120), px(1400), pz(-260));
    g.stroke();
    g.strokeStyle = '#8fd0f0';
    g.lineWidth = 10;
    g.stroke();
    // Un étang dans l'enceinte du circuit
    g.fillStyle = '#4aa3d8';
    g.beginPath();
    g.ellipse(px(400), pz(300), 70, 44, 0.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#d9c9a0';
    g.lineWidth = 5;
    g.stroke();
    // Des chemins de terre
    g.strokeStyle = '#c9b48a';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(px(-400), pz(620));
    g.bezierCurveTo(px(100), pz(700), px(600), pz(640), px(1400), pz(720));
    g.stroke();
    g.beginPath();
    g.moveTo(px(980), pz(-380));
    g.bezierCurveTo(px(1040), pz(100), px(960), pz(400), px(1100), pz(900));
    g.stroke();
    // L'enceinte du circuit : une bande de pelouse soignée de chaque côté de la piste
    g.strokeStyle = 'rgb(86 168 84 / 0.95)';
    g.lineWidth = (150 / LX) * PX;
    g.lineJoin = 'round';
    g.beginPath();
    PISTE.forEach((q, i) => (i ? g.lineTo(px(q.x), pz(q.y)) : g.moveTo(px(q.x), pz(q.y))));
    g.closePath();
    g.stroke();
  }, false);
  champs.anisotropy = 16;
  const tapis = new T.Mesh(new T.PlaneGeometry(LX, LZ), new T.MeshStandardMaterial({ map: champs, roughness: 1 }));
  tapis.rotation.x = -Math.PI / 2;
  tapis.position.set(X0 + LX / 2, -0.2, Z0 + LZ / 2);
  tapis.receiveShadow = true;
  scene.add(tapis);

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
  for (let r = 0; r < 5; r++) {
    const marche = new T.Mesh(new T.BoxGeometry(380, 4, 6), [pilier, pilier, new T.MeshStandardMaterial({ map: foule, roughness: 1 }), pilier, new T.MeshStandardMaterial({ map: foule, roughness: 1 }), pilier]);
    marche.position.set(0, 2 + r * 4, -r * 6);
    marche.castShadow = marche.receiveShadow = true;
    tribune.add(marche);
  }
  tribune.position.set(560, 0, 22);
  scene.add(tribune);

  // ---------- Décor ----------
  const m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), e = new T.Vector3();
  const mate = (c: string, rough = 0.8, metal = 0) => new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
  const ombrer = <M extends import('three').Object3D>(o: M) => {
    o.traverse((x) => { if ((x as import('three').Mesh).isMesh) { x.castShadow = true; x.receiveShadow = true; } });
    return o;
  };
  const boite = (w: number, h: number, d: number, m: import('three').Material, x: number, y: number, z: number, parent: import('three').Object3D = scene) => {
    const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    parent.add(b);
    return b;
  };
  // Les zones à laisser libres pour les arbres et les maisons
  const interdit = (x: number, z: number) =>
    plusProche(x, z).d < DEMI + 36 ||
    (x > 235 && x < 650 && z > 440 && z < 500) || // les stands
    (x > 340 && x < 780 && z > -60 && z < 40) || // la tribune
    ((x - 400) / 92) ** 2 + ((z - 300) / 62) ** 2 < 1 || // l'étang
    Math.hypot(x - 478, z - 392) < 78 || // la cathédrale
    Math.hypot(x - 300, z - 345) < 55; // la grande roue

  // Les stands : un bâtiment long, avec un box coloré par écurie
  const stands = new T.Group();
  const couleursBox = ['#6b3bff', '#e8283b', '#ff9a1f', '#2fb7ff', '#27c28a', '#f2f2f2', '#ff6fae', '#ffd23f'];
  boite(380, 14, 20, mate('#e9e5f3', 0.6), 0, 7, 0, stands);
  boite(386, 1.6, 26, mate('#2a2633', 0.5, 0.3), 0, 14.8, 4, stands);
  couleursBox.forEach((c, k) => {
    boite(32, 10, 1, mate(c, 0.45), -165 + k * 47, 6.5, 10.6, stands);
    boite(32, 1.6, 4, mate(c, 0.5), -165 + k * 47, 12.6, 12, stands);
  });
  stands.position.set(440, 0, 470);
  scene.add(ombrer(stands));

  // Panneaux publicitaires le long des lignes droites
  const marques = ['FIGMA', 'ADOBE', 'CANVA', 'ASTRO', 'NFS ROUEN', 'ROUEN', 'GABRIEL ROGER', 'DESIGN'];
  const couleursPanneau = ['#7a3cff', '#ff3b30', '#00c4cc', '#ff5a1f', '#6b3bff', '#2a2633', '#6b3bff', '#ff6fae'];
  const panneaux = marques.map((nom, k) => new T.MeshStandardMaterial({
    map: texture(T, 512, 96, (g) => {
      g.fillStyle = couleursPanneau[k];
      g.fillRect(0, 0, 512, 96);
      g.fillStyle = '#fff';
      g.font = '800 54px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(nom, 256, 52);
    }, false),
    roughness: 0.5,
  }));
  let nbPanneau = 0;
  for (let d = 40; d < TOTAL - 40; d += 64) {
    const i = Math.floor(indexA(d));
    if (Math.abs(COURBE[i]) > 0.045 || Math.abs(COURBE[(i + 8) % N]) > 0.045) continue;
    const cote = nbPanneau % 2 ? 1 : -1;
    const pt = pointA(d, cote * (DEMI + 14));
    const pan = new T.Mesh(new T.BoxGeometry(30, 5.5, 0.8), panneaux[nbPanneau % panneaux.length]);
    pan.position.set(pt.x, 3.4, pt.y);
    pan.rotation.y = -pt.a;
    pan.castShadow = true;
    scene.add(pan);
    nbPanneau++;
  }

  // La cathédrale de Rouen, en version miniature
  const cath = new T.Group();
  const pierre = mate('#d9cfc0', 0.9);
  const ardoise = mate('#4b4a58', 0.7);
  boite(34, 26, 96, pierre, 0, 13, 0, cath);
  const toitNef = new T.Mesh(new T.CylinderGeometry(0.01, 21, 34, 3, 1), ardoise);
  toitNef.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  toitNef.scale.set(0.45, 1, 1.0);
  toitNef.position.set(0, 30, -4);
  cath.add(toitNef);
  boite(70, 20, 22, pierre, 0, 10, 0, cath); // le transept
  for (const dx of [-14, 14]) {
    boite(14, 52, 14, pierre, dx, 26, 50, cath); // les deux tours de la façade
    const fleche = new T.Mesh(new T.ConeGeometry(9, 22, 4), ardoise);
    fleche.rotation.y = Math.PI / 4;
    fleche.position.set(dx, 63, 50);
    cath.add(fleche);
  }
  const flecheCentrale = new T.Mesh(new T.ConeGeometry(8, 70, 6), mate('#6e7a86', 0.5, 0.5)); // la flèche en fonte
  flecheCentrale.position.set(0, 66, 4);
  cath.add(flecheCentrale);
  boite(10, 16, 2, mate('#8a7bd8', 0.5), 0, 12, 49, cath); // la rosace, en violet
  cath.position.set(478, 0, 392);
  cath.rotation.y = 0.5;
  scene.add(ombrer(cath));

  // La grande roue
  const roue = new T.Group();
  const acier = mate('#f4f1ea', 0.5, 0.4);
  const jante = new T.Mesh(new T.TorusGeometry(26, 0.9, 6, 36), acier);
  jante.position.y = 32;
  roue.add(jante);
  const nacelles: import('three').Mesh[] = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const rayon = boite(0.6, 52, 0.6, acier, 0, 32, 0, roue);
    rayon.rotation.z = a;
    rayon.rotation.z = a;
    const n = boite(5, 4, 5, mate(couleursBox[k % couleursBox.length], 0.5), Math.cos(a) * 26, 32 + Math.sin(a) * 26, 0, roue);
    nacelles.push(n);
  }
  const grandeRoue = new T.Group();
  grandeRoue.add(roue);
  for (const s of [-1, 1]) {
    const pied = boite(1.6, 34, 1.6, acier, 0, 17, s * 5, grandeRoue);
    pied.rotation.x = s * 0.18;
  }
  grandeRoue.position.set(300, 0, 345);
  grandeRoue.rotation.y = -0.35;
  scene.add(ombrer(grandeRoue));

  // Éoliennes au loin
  const eoliennes: import('three').Group[] = [];
  for (const [x, z] of [[1030, 120], [1100, 300], [1010, 470], [-110, 540], [-60, 130]]) {
    const mat = new T.Group();
    boite(2.4, 62, 2.4, mate('#f2f2f2', 0.5), 0, 31, 0, mat);
    const rotor = new T.Group();
    rotor.position.set(0, 62, 2.5);
    for (let k = 0; k < 3; k++) {
      const pale = boite(2, 30, 0.8, mate('#ffffff', 0.5), 0, 15, 0, rotor);
      pale.parent!.remove(pale);
      const bras = new T.Group();
      bras.rotation.z = (k / 3) * Math.PI * 2;
      bras.add(pale);
      rotor.add(bras);
    }
    mat.add(rotor);
    mat.position.set(x, 0, z);
    mat.rotation.y = -0.6;
    scene.add(ombrer(mat));
    eoliennes.push(rotor);
  }

  // Quelques maisons, en pierre claire et toit d'ardoise ou de tuiles
  const nbMaisons = 46;
  const corpsMaison = new T.InstancedMesh(new T.BoxGeometry(14, 9, 18), new T.MeshStandardMaterial({ roughness: 0.9 }), nbMaisons);
  const toitMaison = new T.InstancedMesh(new T.ConeGeometry(12, 7, 4), new T.MeshStandardMaterial({ roughness: 0.8 }), nbMaisons);
  corpsMaison.castShadow = toitMaison.castShadow = true;
  const murs = ['#e8dcc4', '#d9c8a6', '#efe6d4', '#cdbba0'], toits = ['#a4553a', '#4b4a58', '#8c4a3a', '#5b5a68'];
  let nm = 0, essaisM = 0;
  const coul = new T.Color();
  while (nm < nbMaisons && essaisM++ < 9000) {
    const centre = [[-150, 380], [1070, 560], [1060, -40], [380, -230], [760, 700], [-130, 640]][nm % 6];
    const x = centre[0] + (Math.random() - 0.5) * 190, z = centre[1] + (Math.random() - 0.5) * 140;
    if (interdit(x, z) || plusProche(x, z).d < 90) continue;
    const r = Math.random() * Math.PI;
    q.setFromEuler(new T.Euler(0, r, 0));
    m4.compose(v.set(x, 4.5, z), q, e.set(1, 1, 1));
    corpsMaison.setMatrixAt(nm, m4);
    corpsMaison.setColorAt(nm, coul.set(murs[nm % murs.length]));
    q.setFromEuler(new T.Euler(0, r + Math.PI / 4, 0));
    m4.compose(v.set(x, 12.4, z), q, e.set(1, 1, 1.05));
    toitMaison.setMatrixAt(nm, m4);
    toitMaison.setColorAt(nm, coul.set(toits[nm % toits.length]));
    nm++;
  }
  corpsMaison.count = toitMaison.count = nm;
  scene.add(corpsMaison, toitMaison);

  // Des arbres : des bosquets, et quelques-uns le long de la piste
  const nbArbres = 520;
  const conifere = new T.InstancedMesh(new T.ConeGeometry(9, 26, 7), new T.MeshStandardMaterial({ roughness: 0.9 }), nbArbres);
  const feuillu = new T.InstancedMesh(new T.IcosahedronGeometry(9, 0), new T.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), nbArbres);
  const tronc = new T.InstancedMesh(new T.CylinderGeometry(1.2, 1.6, 8, 6), new T.MeshStandardMaterial({ color: '#5b4030', roughness: 1 }), nbArbres);
  conifere.castShadow = feuillu.castShadow = true;
  const verts = ['#2f6b35', '#3a7a3c', '#285f30', '#4b8a3e'];
  const bosquets = Array.from({ length: 22 }, () => {
    for (;;) {
      const x = -330 + Math.random() * 1700, z = -300 + Math.random() * 1200;
      if (plusProche(x, z).d > 120 && !interdit(x, z)) return [x, z] as const;
    }
  });
  let nc = 0, nf = 0, nt = 0, essaisA = 0;
  while (nt < nbArbres && essaisA++ < 20000) {
    const [bx, bz] = bosquets[nt % bosquets.length];
    const sale = nt % 5 === 0; // quelques arbres isolés, plus près de la piste
    const x = sale ? -250 + Math.random() * 1500 : bx + (Math.random() + Math.random() + Math.random() - 1.5) * 90;
    const z = sale ? -250 + Math.random() * 1100 : bz + (Math.random() + Math.random() + Math.random() - 1.5) * 90;
    if (interdit(x, z) || (!sale && plusProche(x, z).d < 70)) continue;
    const k = 0.7 + Math.random() * 0.9;
    const rond = Math.random() > 0.5;
    m4.compose(v.set(x, 4 * k, z), q.identity(), e.set(k, k, k));
    tronc.setMatrixAt(nt, m4);
    if (rond) {
      m4.compose(v.set(x, 8 + 8 * k, z), q.identity(), e.set(k * 1.1, k * 1.2, k * 1.1));
      feuillu.setMatrixAt(nf, m4);
      feuillu.setColorAt(nf, coul.set(verts[(nt + 1) % verts.length]).offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.06));
      nf++;
    } else {
      m4.compose(v.set(x, 8 + 13 * k, z), q.identity(), e.set(k, k, k));
      conifere.setMatrixAt(nc, m4);
      conifere.setColorAt(nc, coul.set(verts[nt % verts.length]));
      nc++;
    }
    nt++;
  }
  conifere.count = nc;
  feuillu.count = nf;
  tronc.count = nt;
  scene.add(conifere, feuillu, tronc);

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

  return { rendu, scene, camera, soleil, feux, eoliennes, grandeRoue: roue, nacelles };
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
    chargement: el('[data-gp-chargement]'), position: el('[data-gp-position]'),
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
  let vue: 'diagonale' | 'poursuite' | 'haut' = 'diagonale';
  let cumul = LONG[4]; // distance parcourue par le joueur le long du tracé, tours compris
  const COULEURS_RIVAUX = ['#e8283b', '#ff9a1f', '#2fb7ff', '#27c28a', '#f2f2f2'];
  const CASQUES = ['#ffffff', '#1b1a20', '#ffd23f', '#ff6fae', '#e8283b'];
  type Rival = { s: number; v: number; vmax: number; decal: number; decalCible: number; phase: number; x: number; y: number; a: number };
  let rivaux: Rival[] = [];
  const creerRivaux = () => {
    rivaux = COULEURS_RIVAUX.map((_, k) => {
      const decalCible = [-17, -8.5, 0, 8.5, 17][(k * 2) % 5];
      const grille = k % 2 ? -9 : 9;
      const s = LONG[4] + 24 * (5 - k);
      const p = pointA(s, grille);
      return { s, v: 0, vmax: [268, 262, 255, 247, 240][k], decal: grille, decalCible, phase: k * 1.7, x: p.x, y: p.y, a: p.a };
    });
  };
  creerRivaux();
  let horloge = 0;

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
    cumul = LONG[4];
    creerRivaux();
    horloge = 0;
    enregistrement = [];
    tTour = 0;
    hud.tour.textContent = '1';
    hud.position.textContent = `P${COULEURS_RIVAUX.length + 1}/${COULEURS_RIVAUX.length + 1}`;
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

    // Une conduite d'arcade : de la relance, un freinage franc et une direction immédiate
    let v = voiture.v;
    if (gaz) v += (v < 0 ? 760 : 330) * dt;
    if (frein) v -= (v > 0 ? 980 : 260) * dt;
    if (!gaz && !frein) v -= Math.sign(v) * Math.min(Math.abs(v), 240 * dt);
    v -= v * (surPiste ? 0.14 : 0.75) * dt;
    v = Math.max(-80, Math.min(335, v));
    if (!surPiste && v > 120) v -= 520 * dt;

    const direction = (droite ? 1 : 0) - (gauche ? 1 : 0);
    voiture.braquage += (direction - voiture.braquage) * Math.min(1, dt * 22);
    // La voiture tourne d'autant plus vite qu'elle est lente, sans jamais se mettre en travers
    const prise = Math.max(-1, Math.min(1, v / 55)) * (1.05 - 0.42 * Math.min(1, Math.abs(v) / 335));
    voiture.a += voiture.braquage * 3.2 * prise * dt;
    // Braquer à fond coûte un peu de vitesse : on freine avant le virage
    v -= Math.abs(voiture.braquage) * Math.abs(v) * 0.16 * dt;
    voiture.v = v;
    voiture.x = Math.max(-200, Math.min(L + 200, voiture.x + Math.cos(voiture.a) * v * dt));
    voiture.y = Math.max(-200, Math.min(H + 200, voiture.y + Math.sin(voiture.a) * v * dt));

    // Les adversaires : on ne passe pas à travers
    for (const r of rivaux) {
      const dx = voiture.x - r.x, dy = voiture.y - r.y, dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 15) {
        const k = (15 - dist) / dist;
        voiture.x += dx * k * 0.7;
        voiture.y += dy * k * 0.7;
        voiture.v *= 1 - Math.min(0.5, dt * 9);
      }
    }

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
    let delta = LONG[i] - LONG[dernierIndex];
    if (delta < -TOTAL / 2) delta += TOTAL;
    else if (delta > TOTAL / 2) delta -= TOTAL;
    cumul += delta;
    dernierIndex = i;
    horloge += dt;
    avancerRivaux(dt);
    const devant = rivaux.filter((r) => r.s > cumul).length;
    hud.position.textContent = `P${devant + 1}/${rivaux.length + 1}`;
    hud.temps.textContent = formater(tTour);
    hud.vitesse.textContent = String(Math.round(Math.abs(v) * 1.05));
  }

  // ---------- Adversaires ----------
  function avancerRivaux(dt: number) {
    for (const r of rivaux) {
      const idx = Math.floor(indexA(r.s)) % N;
      let vmax = r.vmax;
      // Un peu d'élastique : celui qui est loin devant lève le pied, celui qui est loin derrière insiste
      const ecart = r.s - cumul;
      vmax *= ecart > 260 ? 0.93 : ecart < -260 ? 1.07 : 1;
      const cible = vmax * CIBLE[idx];
      r.v += Math.max(-520 * dt, Math.min(240 * dt, cible - r.v));
      r.s += r.v * dt;
      r.decal += (r.decalCible + Math.sin(horloge * 0.6 + r.phase) * 2.4 - r.decal) * Math.min(1, dt * 1.2);
      const p = pointA(r.s, r.decal);
      r.x = p.x;
      r.y = p.y;
      r.a = p.a;
    }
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
    rivaux.forEach((r, k) => point(r.x, r.y, COULEURS_RIVAUX[k]));
    point(voiture.x, voiture.y, '#ffd23f');
    cg.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------- 3D ----------
  let T: Three | null = null;
  let monde: Awaited<ReturnType<typeof construireScene>> | null = null;
  let auto: ReturnType<typeof construireVoiture>;
  let autosRivales: ReturnType<typeof construireVoiture>[] = [];
  let fantome: import('three').Group = { visible: false, position: { x: 0, z: 0 } } as unknown as import('three').Group;
  let allumerFeux = (_n: number) => {};
  const camPos = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, init: false };
  let horlogeCam = 0;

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
    autosRivales = COULEURS_RIVAUX.map((c, k) => {
      const r = construireVoiture(T!, c, false, CASQUES[k]);
      monde!.scene.add(r.groupe);
      return r;
    });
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
    // Voiture : un peu de roulis dans les virages, et le nez qui plonge au freinage
    auto.groupe.position.set(voiture.x, 0, voiture.y);
    auto.groupe.rotation.y = -voiture.a;
    auto.groupe.rotation.x = voiture.braquage * (Math.abs(voiture.v) / 335) * 0.07;
    auto.groupe.rotation.z = (touches.has('ArrowDown') || touches.has('KeyS') ? -1 : 0) * Math.min(1, Math.abs(voiture.v) / 200) * 0.02;
    const tourne = (voiture.v * dt) / 2.1;
    auto.roues.forEach((r, k) => {
      r.rotation.y -= tourne;
      if (k < 2) r.rotation.z = 0;
    });
    rivaux.forEach((r, k) => {
      const g = autosRivales[k];
      if (!g) return;
      g.groupe.position.set(r.x, 0, r.y);
      g.groupe.rotation.y = -r.a;
      g.roues.forEach((w) => (w.rotation.y -= (r.v * dt) / 2.1));
    });
    // Le décor qui vit : éoliennes et grande roue
    monde.eoliennes.forEach((e, k) => (e.rotation.z += dt * (0.9 + k * 0.08)));
    monde.grandeRoue.rotation.z += dt * 0.12;
    monde.nacelles.forEach((n) => (n.rotation.z = -monde!.grandeRoue.rotation.z));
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
    const vit = Math.min(1, Math.abs(voiture.v) / 335);
    let cible: [number, number, number];
    let regard: [number, number, number];
    let fovVoulu = 38;
    if (vue === 'diagonale') {
      // Vue de dessus en diagonale : l'angle ne tourne pas avec la voiture, comme dans un jeu d'arcade
      const az = etat === 'attente' ? 2.36 + Math.sin(horlogeCam * 0.35) * 0.35 : 2.36;
      const zoom = 1 + vit * 0.2;
      const avance = etat === 'attente' ? 70 : voiture.v * 0.12;
      cible = [voiture.x + cx * avance + Math.cos(az) * 150 * zoom, 146 * zoom, voiture.y + cz * avance + Math.sin(az) * 150 * zoom];
      regard = [voiture.x + cx * avance, 0, voiture.y + cz * avance];
    } else if (vue === 'haut') {
      cible = [voiture.x - cx * 20, 330 * (1 + vit * 0.15), voiture.y - cz * 20 + 40];
      regard = [voiture.x + cx * 30 * vit, 0, voiture.y + cz * 30 * vit];
      fovVoulu = 40;
    } else {
      const recul = 52 + Math.abs(voiture.v) * 0.04;
      cible = [voiture.x - cx * recul, 24, voiture.y - cz * recul];
      regard = [voiture.x + cx * 30, 6, voiture.y + cz * 30];
      fovVoulu = 55 + vit * 14;
    }
    horlogeCam += dt;
    const lissage = 1 - Math.exp(-dt * (etat === 'attente' ? 2.5 : vue === 'diagonale' ? 9 : 6));
    if (!camPos.init) {
      Object.assign(camPos, { x: cible[0], y: cible[1], z: cible[2], init: true, rx: regard[0], ry: regard[1], rz: regard[2] });
    }
    camPos.x += (cible[0] - camPos.x) * lissage;
    camPos.y += (cible[1] - camPos.y) * lissage;
    camPos.z += (cible[2] - camPos.z) * lissage;
    camPos.rx += (regard[0] - camPos.rx) * lissage;
    camPos.ry += (regard[1] - camPos.ry) * lissage;
    camPos.rz += (regard[2] - camPos.rz) * lissage;
    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(camPos.rx, camPos.ry, camPos.rz);
    if (Math.abs(camera.fov - fovVoulu) > 0.1) {
      camera.fov += (fovVoulu - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }
    // L'ombre suit la voiture
    soleil.position.set(voiture.x - 260, 420, voiture.y + 180);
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
    vue = vue === 'diagonale' ? 'poursuite' : vue === 'poursuite' ? 'haut' : 'diagonale';
    message(vue === 'diagonale' ? 'Caméra : vue diagonale' : vue === 'poursuite' ? 'Caméra : poursuite' : 'Caméra : vue du dessus');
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
