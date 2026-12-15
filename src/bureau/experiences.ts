// Les expériences cachées du bureau : chacune transforme vraiment l'interface.
// Gravité, Mac de 1984, Mission Control, économiseur d'écran, redémarrage,
// lampe torche, neige, Inspecteur de design et GabPaint.

type Api = {
  ouvrir: (id: string) => boolean;
  devant: (f: HTMLElement) => void;
  mobile: MediaQueryList;
  trouver: (id: string) => void;
  banniere: (titre: string, texte: string) => void;
};
let api: Api;
const reduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const html = document.documentElement;

// Une petite pastille en haut de l'écran pour sortir d'un mode
function pastille(texte: string, action: string, quitter: () => void) {
  const p = document.createElement('div');
  p.className = 'pastille-mode';
  p.innerHTML = `<span></span><button type="button"></button>`;
  p.querySelector('span')!.textContent = texte;
  const b = p.querySelector('button')!;
  b.textContent = action;
  b.addEventListener('click', quitter);
  document.body.append(p);
  return p;
}

// =========================================================
// 1. Gravité : tout le bureau tombe, et on peut le lancer
// =========================================================
let gravite: null | (() => void) = null;
export function basculerGravite() {
  if (gravite) return gravite();
  api.trouver('gravite');
  const elements = [...document.querySelectorAll<HTMLElement>('.icones > li, .widgets > *, .dock__app, .accueil-mobile li')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !e.hidden;
  });
  type Corps = { el: HTMLElement; x0: number; y0: number; x: number; y: number; vx: number; vy: number; a: number; va: number; r: number; w: number; h: number; tenu: boolean };
  const corps: Corps[] = elements.map((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { el, x0: x, y0: y, x, y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 200, a: 0, va: (Math.random() - 0.5) * 2, r: Math.min(r.width, r.height) / 2, w: r.width, h: r.height, tenu: false };
  });
  html.classList.add('gravite');
  let gx = 0, gy = 2400;
  let actif = true;

  // Sur téléphone, on incline l'écran et tout glisse
  const inclinaison = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    gx = Math.sin((e.gamma * Math.PI) / 180) * 2400;
    gy = Math.sin((Math.max(-90, Math.min(90, e.beta)) * Math.PI) / 180) * 2400;
  };
  const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (api.mobile.matches) {
    if (DOE?.requestPermission) DOE.requestPermission().then((r) => r === 'granted' && addEventListener('deviceorientation', inclinaison)).catch(() => {});
    else addEventListener('deviceorientation', inclinaison);
  }

  // Attraper et lancer
  let tenu: Corps | null = null;
  let suivi: { x: number; y: number; t: number }[] = [];
  const prendre = (e: PointerEvent) => {
    const c = corps.find((c) => c.el.contains(e.target as Node));
    if (!c) return;
    e.preventDefault();
    e.stopPropagation();
    tenu = c;
    c.tenu = true;
    suivi = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
  };
  const bouger = (e: PointerEvent) => {
    if (!tenu) return;
    tenu.x = e.clientX;
    tenu.y = e.clientY;
    suivi.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (suivi.length > 6) suivi.shift();
  };
  const lacher = () => {
    if (!tenu) return;
    const a = suivi[0], b = suivi[suivi.length - 1];
    const dt = Math.max(16, b.t - a.t) / 1000;
    tenu.vx = (b.x - a.x) / dt;
    tenu.vy = (b.y - a.y) / dt;
    tenu.va = tenu.vx / 300;
    tenu.tenu = false;
    tenu = null;
  };
  const bloquerClic = (e: Event) => {
    if (corps.some((c) => c.el.contains(e.target as Node))) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  addEventListener('pointerdown', prendre, true);
  addEventListener('pointermove', bouger);
  addEventListener('pointerup', lacher);
  addEventListener('click', bloquerClic, true);

  let precedent = performance.now();
  function pas(t: number) {
    if (!actif) return;
    const dt = Math.min(0.033, (t - precedent) / 1000);
    precedent = t;
    const W = innerWidth, H = innerHeight;
    for (const c of corps) {
      if (c.tenu) {
        c.vx = c.vy = 0;
        continue;
      }
      c.vx += gx * dt;
      c.vy += gy * dt;
      c.vx *= 0.995;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.a += c.va * dt;
      const demiW = c.w / 2, demiH = c.h / 2;
      if (c.y > H - demiH) { c.y = H - demiH; c.vy *= -0.38; c.vx *= 0.86; c.va *= 0.7; }
      if (c.y < demiH) { c.y = demiH; c.vy *= -0.38; }
      if (c.x > W - demiW) { c.x = W - demiW; c.vx *= -0.5; c.va = -c.va * 0.6; }
      if (c.x < demiW) { c.x = demiW; c.vx *= -0.5; c.va = -c.va * 0.6; }
      // Posé au sol : la rotation revient doucement à plat
      if (Math.abs(c.vy) < 30 && c.y >= H - demiH - 1) c.a *= 0.9;
    }
    // Collisions entre éléments (cercles), pour qu'ils s'empilent
    for (let i = 0; i < corps.length; i++)
      for (let j = i + 1; j < corps.length; j++) {
        const a = corps[i], b = corps[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r;
        if (d >= min) continue;
        const nx = dx / d, ny = dy / d, chev = (min - d) / 2;
        if (!a.tenu) { a.x -= nx * chev; a.y -= ny * chev; }
        if (!b.tenu) { b.x += nx * chev; b.y += ny * chev; }
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -rel * 0.6;
          if (!a.tenu) { a.vx -= nx * imp; a.vy -= ny * imp; }
          if (!b.tenu) { b.vx += nx * imp; b.vy += ny * imp; }
        }
      }
    for (const c of corps) {
      c.el.style.translate = `${c.x - c.x0}px ${c.y - c.y0}px`;
      c.el.style.rotate = `${c.a}rad`;
    }
    requestAnimationFrame(pas);
  }
  requestAnimationFrame(pas);

  const sortie = pastille('Gravité activée : attrapez et lancez les icônes', 'Tout ranger', () => basculerGravite());
  gravite = () => {
    actif = false;
    gravite = null;
    removeEventListener('pointerdown', prendre, true);
    removeEventListener('pointermove', bouger);
    removeEventListener('pointerup', lacher);
    removeEventListener('click', bloquerClic, true);
    removeEventListener('deviceorientation', inclinaison);
    sortie.remove();
    html.classList.add('gravite-retour');
    for (const c of corps) {
      c.el.style.translate = '';
      c.el.style.rotate = '';
    }
    setTimeout(() => html.classList.remove('gravite', 'gravite-retour'), 750);
  };
}

// =========================================================
// 2. Le Mac de 1984 : noir et blanc, pixels et fenêtres rayées
// =========================================================
let pastilleRetro: HTMLElement | null = null;
function appliquerRetro(actif: boolean) {
  html.classList.toggle('retro', actif);
  try { localStorage.setItem('mode-retro', actif ? '1' : '0'); } catch { /* rien */ }
  pastilleRetro?.remove();
  pastilleRetro = actif ? pastille('Macintosh, 1984', 'Revenir en 2026', () => basculerRetro(false)) : null;
}
export function basculerRetro(force?: boolean) {
  const actif = force ?? !html.classList.contains('retro');
  if (actif) {
    api.trouver('retro');
    demarrage({ retro: true, puis: () => appliquerRetro(true), court: true });
  } else appliquerRetro(false);
}

// =========================================================
// 3. Mission Control : toutes les fenêtres ouvertes, côte à côte
// =========================================================
let mission: null | ((choisie?: HTMLElement) => void) = null;
export function basculerMission() {
  if (mission) return mission();
  const fenetres = [...document.querySelectorAll<HTMLElement>('.fenetre:not([hidden])')];
  if (!fenetres.length) {
    api.banniere('Mission Control', 'Aucune fenêtre ouverte pour l’instant.');
    return;
  }
  api.trouver('mission');
  html.classList.add('mission');
  const haut = 70, bas = 110, marge = 40;
  const W = innerWidth - marge * 2, H = innerHeight - haut - bas;
  const n = fenetres.length;
  const cols = Math.ceil(Math.sqrt((n * W) / H));
  const lignes = Math.ceil(n / cols);
  const cw = W / cols, ch = H / lignes;
  fenetres.forEach((f, k) => {
    const r = f.getBoundingClientRect();
    const col = k % cols, lig = Math.floor(k / cols);
    const dansLigne = lig === lignes - 1 ? n - lig * cols : cols;
    const decal = ((cols - dansLigne) * cw) / 2;
    const cx = marge + decal + cw * col + cw / 2, cy = haut + ch * lig + ch / 2;
    const s = Math.min(1, (cw * 0.86) / r.width, (ch * 0.82) / r.height);
    f.style.transition = 'translate 0.45s cubic-bezier(0.32, 0.72, 0, 1), scale 0.45s cubic-bezier(0.32, 0.72, 0, 1)';
    f.style.translate = `${cx - (r.left + r.width / 2)}px ${cy - (r.top + r.height / 2)}px`;
    f.style.scale = String(s);
  });
  const choisir = (e: Event) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('.fenetre');
    e.preventDefault();
    e.stopPropagation();
    mission?.(f ?? undefined);
  };
  const touche = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      mission?.();
    }
  };
  addEventListener('click', choisir, true);
  addEventListener('keydown', touche, true);
  mission = (choisie) => {
    mission = null;
    removeEventListener('click', choisir, true);
    removeEventListener('keydown', touche, true);
    html.classList.remove('mission');
    fenetres.forEach((f) => {
      f.style.translate = '';
      f.style.scale = '';
      setTimeout(() => (f.style.transition = ''), 460);
    });
    if (choisie) api.devant(choisie);
  };
}

// =========================================================
// 4. Économiseur d'écran : le logo qui rebondit (et vise les coins)
// =========================================================
let veilleActive = false;
export function lancerVeille() {
  if (veilleActive) return;
  veilleActive = true;
  api.trouver('veille');
  const c = document.createElement('canvas');
  c.className = 'veille';
  document.body.append(c);
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  const g = c.getContext('2d')!;
  const couleurs = ['#6b3bff', '#ff6fae', '#3fd0ff', '#ffd23f', '#7cff9b', '#ff7a3f', '#c56cff'];
  let ci = 0;
  const logo = new Image();
  logo.src = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}logo-gr.svg`;
  const teinte = document.createElement('canvas');
  const lw = 220 * dpr, lh = 120 * dpr;
  teinte.width = lw;
  teinte.height = lh;
  const tg = teinte.getContext('2d')!;
  const peindre = () => {
    tg.clearRect(0, 0, lw, lh);
    tg.globalCompositeOperation = 'source-over';
    if (logo.complete && logo.naturalWidth) {
      const k = Math.min(lw / logo.naturalWidth, lh / logo.naturalHeight);
      tg.drawImage(logo, (lw - logo.naturalWidth * k) / 2, (lh - logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k);
    } else {
      tg.font = `800 ${90 * dpr}px system-ui`;
      tg.textAlign = 'center';
      tg.textBaseline = 'middle';
      tg.fillText('GR', lw / 2, lh / 2);
    }
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = couleurs[ci];
    tg.fillRect(0, 0, lw, lh);
  };
  logo.onload = peindre;
  peindre();
  let x = Math.random() * (c.width - lw), y = Math.random() * (c.height - lh);
  let vx = 160 * dpr, vy = 130 * dpr;
  let coins = 0;
  let precedent = performance.now();
  let actif = true;
  function image(t: number) {
    if (!actif) return;
    const dt = Math.min(0.05, (t - precedent) / 1000);
    precedent = t;
    x += vx * dt;
    y += vy * dt;
    let bords = 0;
    if (x <= 0 || x + lw >= c.width) { vx = -vx; x = Math.max(0, Math.min(c.width - lw, x)); bords++; }
    if (y <= 0 || y + lh >= c.height) { vy = -vy; y = Math.max(0, Math.min(c.height - lh, y)); bords++; }
    if (bords) {
      ci = (ci + 1) % couleurs.length;
      peindre();
      if (bords === 2) {
        coins++;
        api.trouver('coin');
      }
    }
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(teinte, x, y);
    // L'heure, discrète
    const d = new Date();
    g.fillStyle = 'rgb(255 255 255 / 0.55)';
    g.font = `600 ${15 * dpr}px system-ui`;
    g.textAlign = 'right';
    g.fillText(`${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${coins ? `  ·  coins parfaits : ${coins}` : ''}`, c.width - 24 * dpr, c.height - 24 * dpr);
    requestAnimationFrame(image);
  }
  requestAnimationFrame(image);
  const debut = performance.now();
  let depart: { x: number; y: number } | null = null;
  const reveil = (e: Event) => {
    if (performance.now() - debut < 600) return;
    if (e instanceof PointerEvent && e.type === 'pointermove') {
      depart ??= { x: e.clientX, y: e.clientY };
      if (Math.hypot(e.clientX - depart.x, e.clientY - depart.y) < 12) return;
    }
    actif = false;
    veilleActive = false;
    ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((t) => removeEventListener(t, reveil, true));
    c.classList.add('est-sortie');
    setTimeout(() => c.remove(), 400);
    e.preventDefault();
  };
  ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((t) => addEventListener(t, reveil, true));
}

// =========================================================
// 5. Redémarrer, éteindre, et le vrai écran de panique
// =========================================================
function carillon() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const a = new Ctx();
    const t = a.currentTime + 0.05;
    const total = a.createGain();
    total.gain.setValueAtTime(0.0001, t);
    total.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
    total.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    total.connect(a.destination);
    // Un accord de fa dièse majeur, comme le carillon des Mac
    [185, 233.08, 277.18, 369.99, 466.16].forEach((f) => {
      const o = a.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.connect(total);
      o.start(t);
      o.stop(t + 2.7);
    });
    setTimeout(() => a.close(), 3000);
  } catch { /* pas de son, tant pis */ }
}

function demarrage({ puis, retro = false, court = false }: { puis?: () => void; retro?: boolean; court?: boolean } = {}) {
  const e = document.createElement('div');
  e.className = `ecran-demarrage${retro ? ' ecran-demarrage--retro' : ''}`;
  e.innerHTML = retro
    ? `<div class="mac-content" aria-hidden="true"><svg viewBox="0 0 40 48"><rect x="2" y="2" width="36" height="44" rx="3" fill="#fff" stroke="#000" stroke-width="2.5"/><rect x="7" y="7" width="26" height="20" fill="#fff" stroke="#000" stroke-width="2"/><path d="M15 13v3M25 13v3M14 20q6 4 12 0" stroke="#000" stroke-width="2" fill="none"/><path d="M8 36h12" stroke="#000" stroke-width="2"/></svg></div><p>Bienvenue sur Macintosh.</p>`
    : `<img src="${import.meta.env.BASE_URL.replace(/\/?$/, '/')}logo-gr.svg" alt=""><div class="ecran-demarrage__barre"><i></i></div>`;
  document.body.append(e);
  if (!retro) {
    carillon();
    // Un redémarrage remet le bureau à zéro : on quitte les modes en cours
    lampe?.();
    neige?.();
    inspecteur?.();
    gravite?.();
    mission?.();
  }
  const duree = court ? 1500 : 3000;
  setTimeout(() => puis?.(), duree * 0.6);
  setTimeout(() => {
    e.classList.add('est-sortie');
    setTimeout(() => e.remove(), 600);
  }, duree);
}

function noir(texte = '', puis?: () => void) {
  const e = document.createElement('div');
  e.className = 'ecran-noir';
  if (texte) e.innerHTML = `<p></p>`;
  document.body.append(e);
  if (texte) setTimeout(() => (e.querySelector('p')!.textContent = texte), 1600);
  return {
    e,
    fin: () => {
      e.remove();
      puis?.();
    },
  };
}

export function redemarrer() {
  api.trouver('redemarrage');
  const n = noir();
  setTimeout(() => {
    n.fin();
    demarrage();
  }, 1400);
}

export function eteindre() {
  api.trouver('redemarrage');
  const n = noir('Appuyez sur une touche ou cliquez pour rallumer');
  const rallumer = () => {
    removeEventListener('keydown', rallumer, true);
    n.e.removeEventListener('click', rallumer);
    n.fin();
    demarrage();
  };
  setTimeout(() => {
    addEventListener('keydown', rallumer, true);
    n.e.addEventListener('click', rallumer);
  }, 900);
}

export function panique() {
  api.trouver('redemarrage');
  api.trouver('panique');
  const e = document.createElement('div');
  e.className = 'panique';
  e.innerHTML = `<div class="panique__boite"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="none" stroke="#fff" stroke-width="3"/><path d="M24 4v20" stroke="#fff" stroke-width="3"/></svg>
    <p>Vous devez redémarrer votre ordinateur. Maintenez la touche Démarrage enfoncée pendant plusieurs secondes ou appuyez sur le bouton Réinitialiser.</p>
    <p>You need to restart your computer. Hold down the Power button for several seconds or press the Restart button.</p>
    <p>Sie müssen Ihren Computer neu starten. Halten Sie dazu die Einschalttaste einige Sekunden gedrückt.</p>
    <p>コンピュータを再起動する必要があります。パワーボタンを数秒間押し続けるか、リセットボタンを押してください。</p></div>`;
  document.body.append(e);
  setTimeout(() => {
    e.remove();
    const n = noir();
    setTimeout(() => {
      n.fin();
      demarrage();
    }, 900);
  }, 4200);
}

// =========================================================
// 6. Lampe torche : le bureau dans le noir, la souris éclaire
// =========================================================
let lampe: null | (() => void) = null;
export function basculerLampe() {
  if (lampe) return lampe();
  api.trouver('lampe');
  const voile = document.createElement('div');
  voile.className = 'lampe';
  document.body.append(voile);
  const suivre = (e: PointerEvent) => {
    voile.style.setProperty('--x', `${e.clientX}px`);
    voile.style.setProperty('--y', `${e.clientY}px`);
  };
  voile.style.setProperty('--x', `${innerWidth / 2}px`);
  voile.style.setProperty('--y', `${innerHeight / 2}px`);
  addEventListener('pointermove', suivre);
  addEventListener('pointerdown', suivre);
  const sortie = pastille('Lampe torche : explorez le bureau dans le noir', 'Rallumer', () => basculerLampe());
  lampe = () => {
    lampe = null;
    removeEventListener('pointermove', suivre);
    removeEventListener('pointerdown', suivre);
    voile.classList.add('est-sortie');
    sortie.remove();
    setTimeout(() => voile.remove(), 500);
  };
}

// =========================================================
// 7. Neige : elle tombe, suit le vent de la souris et s'accumule
// =========================================================
let neige: null | (() => void) = null;
export function basculerNeige() {
  if (neige) return neige();
  api.trouver('neige');
  const c = document.createElement('canvas');
  c.className = 'neige';
  document.body.append(c);
  const g = c.getContext('2d')!;
  let W = 0, H = 0;
  let tas: Float32Array;
  const PAS = 6;
  const dimensionner = () => {
    W = c.width = innerWidth;
    H = c.height = innerHeight;
    tas = new Float32Array(Math.ceil(W / PAS) + 1);
  };
  dimensionner();
  addEventListener('resize', dimensionner);
  const flocons = Array.from({ length: Math.round(Math.min(260, W / 6)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, v: 30 + Math.random() * 60, p: Math.random() * 6 }));
  let vent = 0, dernierX = 0;
  const souffle = (e: PointerEvent) => {
    vent += (e.clientX - dernierX) * 0.6;
    dernierX = e.clientX;
  };
  addEventListener('pointermove', souffle);
  let actif = true, precedent = performance.now();
  function image(t: number) {
    if (!actif) return;
    const dt = Math.min(0.05, (t - precedent) / 1000);
    precedent = t;
    vent *= 0.96;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgb(255 255 255 / 0.9)';
    for (const f of flocons) {
      f.p += dt;
      f.y += f.v * dt;
      f.x += (Math.sin(f.p) * 18 + vent) * dt;
      if (f.x < 0) f.x += W;
      if (f.x > W) f.x -= W;
      const k = Math.min(tas.length - 1, Math.max(0, Math.round(f.x / PAS)));
      if (f.y >= H - tas[k]) {
        if (tas[k] < 70) {
          tas[k] += f.r * 0.5;
          if (k > 0) tas[k - 1] += f.r * 0.25;
          if (k < tas.length - 1) tas[k + 1] += f.r * 0.25;
        }
        f.y = -5;
        f.x = Math.random() * W;
      }
      g.beginPath();
      g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      g.fill();
    }
    // La couche de neige au sol
    g.beginPath();
    g.moveTo(0, H);
    for (let k = 0; k < tas.length; k++) g.lineTo(k * PAS, H - tas[k]);
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = 'rgb(250 250 255 / 0.95)';
    g.fill();
    requestAnimationFrame(image);
  }
  requestAnimationFrame(image);
  const sortie = pastille('Il neige sur le bureau', 'Arrêter', () => basculerNeige());
  neige = () => {
    neige = null;
    actif = false;
    removeEventListener('pointermove', souffle);
    removeEventListener('resize', dimensionner);
    sortie.remove();
    c.classList.add('est-sortie');
    setTimeout(() => c.remove(), 600);
  };
}

// =========================================================
// 8. Inspecteur de design : mesures, typo et couleurs au survol
// =========================================================
let inspecteur: null | (() => void) = null;
const hex = (couleur: string) => {
  const m = couleur.match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/);
  if (!m) return couleur;
  const h = '#' + [m[1], m[2], m[3]].map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('');
  return m[4] && +m[4] < 1 ? `${h} · ${Math.round(+m[4] * 100)} %` : h;
};
export function basculerInspecteur() {
  if (inspecteur) return inspecteur();
  api.trouver('inspecter');
  html.classList.add('inspecteur');
  const grille = document.createElement('div');
  grille.className = 'inspecteur-grille';
  const cadre = document.createElement('div');
  cadre.className = 'inspecteur-cadre';
  const fiche = document.createElement('div');
  fiche.className = 'inspecteur-fiche';
  document.body.append(grille, cadre, fiche);
  const survol = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (!el || el.closest('.inspecteur-fiche, .pastille-mode')) return;
    const r = el.getBoundingClientRect();
    Object.assign(cadre.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const s = getComputedStyle(el);
    const nom = `${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''}`;
    const police = s.fontFamily.split(',')[0].replace(/["']/g, '');
    const fond = s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? hex(s.backgroundColor) : '—';
    fiche.innerHTML = '';
    const ligne = (a: string, b: string, pastilleCouleur?: string) => {
      const p = document.createElement('p');
      const x = document.createElement('span');
      x.textContent = a;
      const y = document.createElement('b');
      if (pastilleCouleur) {
        const i = document.createElement('i');
        i.style.background = pastilleCouleur;
        y.append(i);
      }
      y.append(b);
      p.append(x, y);
      fiche.append(p);
    };
    const titre = document.createElement('strong');
    titre.textContent = nom;
    fiche.append(titre);
    ligne('Taille', `${Math.round(r.width)} × ${Math.round(r.height)}`);
    ligne('Police', `${police} ${s.fontWeight}`);
    ligne('Corps', `${parseFloat(s.fontSize)} px / ${s.lineHeight === 'normal' ? 'auto' : Math.round(parseFloat(s.lineHeight)) + ' px'}`);
    ligne('Texte', hex(s.color), s.color);
    ligne('Fond', fond, fond !== '—' ? s.backgroundColor : undefined);
    if (s.borderRadius !== '0px') ligne('Rayon', s.borderRadius.split(' ')[0]);
    const fx = Math.min(e.clientX + 16, innerWidth - 250), fy = Math.min(e.clientY + 18, innerHeight - 170);
    fiche.style.transform = `translate(${fx}px, ${fy}px)`;
  };
  addEventListener('pointermove', survol);
  const sortie = pastille('Inspecteur de design : survolez n’importe quel élément', 'Fermer', () => basculerInspecteur());
  inspecteur = () => {
    inspecteur = null;
    html.classList.remove('inspecteur');
    removeEventListener('pointermove', survol);
    grille.remove();
    cadre.remove();
    fiche.remove();
    sortie.remove();
  };
}

// =========================================================
// 9. GabPaint : un petit logiciel de dessin
// =========================================================
function installerPaint() {
  const fen = document.getElementById('fen-paint');
  const zone = fen?.querySelector<HTMLElement>('[data-paint]');
  if (!fen || !zone) return;
  const toile = zone.querySelector('canvas')!;
  const g = toile.getContext('2d')!;
  let couleur = '#6b3bff', taille = 6, outil: 'pinceau' | 'gomme' | 'spray' = 'pinceau';
  const dimensionner = () => {
    const w = toile.clientWidth, h = toile.clientHeight;
    if (!w || !h || (toile.width === w * 2 && toile.height === h * 2)) return;
    const ancien = document.createElement('canvas');
    ancien.width = toile.width;
    ancien.height = toile.height;
    if (toile.width) ancien.getContext('2d')!.drawImage(toile, 0, 0);
    toile.width = w * 2;
    toile.height = h * 2;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, toile.width, toile.height);
    g.drawImage(ancien, 0, 0);
  };
  new ResizeObserver(dimensionner).observe(toile);
  new MutationObserver(() => {
    if (!fen.hidden) {
      api.trouver('paint');
      document.querySelector<HTMLElement>('.dock__app[data-ouvrir="paint"]')?.removeAttribute('hidden');
      requestAnimationFrame(dimensionner);
    }
  }).observe(fen, { attributes: true, attributeFilter: ['hidden'] });

  let dernier: { x: number; y: number } | null = null;
  const point = (e: PointerEvent) => {
    const r = toile.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * toile.width, y: ((e.clientY - r.top) / r.height) * toile.height };
  };
  const tracer = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    if (outil === 'spray') {
      g.fillStyle = couleur;
      for (let k = 0; k < taille * 3; k++) {
        const an = Math.random() * Math.PI * 2, d = Math.random() * taille * 4;
        g.fillRect(b.x + Math.cos(an) * d, b.y + Math.sin(an) * d, 2, 2);
      }
      return;
    }
    g.strokeStyle = outil === 'gomme' ? '#fff' : couleur;
    g.lineWidth = (outil === 'gomme' ? taille * 3 : taille) * 2;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  };
  toile.addEventListener('pointerdown', (e) => {
    toile.setPointerCapture(e.pointerId);
    dernier = point(e);
    tracer(dernier, dernier);
  });
  toile.addEventListener('pointermove', (e) => {
    if (!dernier) return;
    const p = point(e);
    tracer(dernier, p);
    dernier = p;
  });
  const finir = () => (dernier = null);
  toile.addEventListener('pointerup', finir);
  toile.addEventListener('pointercancel', finir);

  zone.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>('[data-couleur]');
    if (c) {
      couleur = c.dataset.couleur!;
      if (outil === 'gomme') outil = 'pinceau';
    }
    const o = t.closest<HTMLElement>('[data-outil]');
    if (o) outil = o.dataset.outil as typeof outil;
    zone.querySelectorAll<HTMLElement>('[data-outil]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outil === outil)));
    zone.querySelectorAll<HTMLElement>('[data-couleur]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.couleur === couleur)));
    if (t.closest('[data-paint-effacer]')) {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, toile.width, toile.height);
    }
    if (t.closest('[data-paint-enregistrer]')) {
      const a = document.createElement('a');
      a.download = 'mon-dessin-gabpaint.png';
      a.href = toile.toDataURL('image/png');
      a.click();
    }
  });
  zone.querySelector<HTMLInputElement>('[data-paint-taille]')?.addEventListener('input', (e) => (taille = +(e.target as HTMLInputElement).value));
}

// =========================================================
// Les déclencheurs
// =========================================================
// Retire d'un coup tout ce qui a été activé : gravité, 1984, lampe, neige, inspecteur, Mission Control
export function toutEnlever(): string[] {
  const fait: string[] = [];
  if (gravite) { gravite(); fait.push('gravité'); }
  if (mission) { mission(); fait.push('Mission Control'); }
  if (lampe) { lampe(); fait.push('lampe torche'); }
  if (neige) { neige(); fait.push('neige'); }
  if (inspecteur) { inspecteur(); fait.push('inspecteur de design'); }
  if (html.classList.contains('retro')) { appliquerRetro(false); fait.push('mode 1984'); }
  return fait;
}

export const ACTIONS: Record<string, () => void> = {
  gravite: basculerGravite,
  retro: () => basculerRetro(),
  mission: basculerMission,
  veille: lancerVeille,
  redemarrer,
  eteindre,
  panique,
  lampe: basculerLampe,
  neige: basculerNeige,
  inspecter: basculerInspecteur,
  toutEnlever: () => { toutEnlever(); },
};

export function installerExperiences(a: Api) {
  api = a;
  installerPaint();

  // Le mode rétro reste actif d'une visite à l'autre
  try {
    if (localStorage.getItem('mode-retro') === '1') appliquerRetro(true);
  } catch { /* rien */ }

  // Tout ce qui porte data-experience="…" lance l'expérience
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-experience]');
    if (!b) return;
    const id = b.dataset.experience!;
    (document.querySelector('.menu-deroulant:popover-open') as HTMLElement | null)?.hidePopover?.();
    setTimeout(() => ACTIONS[id]?.(), 30);
  });

  // Raccourcis clavier, comme sur un Mac
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'F3' || (e.ctrlKey && e.key === 'ArrowUp')) {
      e.preventDefault();
      basculerMission();
    }
    if (e.altKey && e.metaKey && e.code === 'KeyI') {
      e.preventDefault();
      basculerInspecteur();
    }
  });

  // Coins actifs : en bas à gauche, Mission Control ; en bas à droite, l'économiseur
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let minuterie = 0;
    addEventListener('pointermove', (e) => {
      const bas = e.clientY >= innerHeight - 2;
      const coin = bas && e.clientX <= 2 ? 'mission' : bas && e.clientX >= innerWidth - 3 ? 'veille' : '';
      clearTimeout(minuterie);
      if (coin) minuterie = window.setTimeout(() => (coin === 'mission' ? basculerMission() : lancerVeille()), 350);
    });

    // Économiseur après deux minutes sans bouger
    let repos = 0;
    const relancer = () => {
      clearTimeout(repos);
      repos = window.setTimeout(() => {
        const jeu = document.getElementById('fen-f1');
        if (document.visibilityState === 'visible' && (!jeu || jeu.hidden) && !reduit()) lancerVeille();
      }, 120_000);
    };
    ['pointermove', 'keydown', 'wheel', 'pointerdown'].forEach((t) => addEventListener(t, relancer, { passive: true }));
    relancer();
  }
}
