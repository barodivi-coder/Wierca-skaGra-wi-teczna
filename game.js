/* =========================================================
   VierCleanÓwno — prosta gra przeglądarkowa 3D (Three.js r128)
   ========================================================= */

// Widoczny na ekranie komunikat błędu — gdyby coś w skrypcie rzuciło
// wyjątkiem, zobaczysz to od razu w przeglądarce (górny czerwony pasek)
// zamiast cichej awarii bez śladu w interfejsie.
window.addEventListener('error', (e) => {
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:999;background:#E4572E;color:#fff;font:13px/1.4 monospace;padding:8px 12px;';
  bar.textContent = 'Błąd skryptu: ' + (e.message || e.error) + ' (linia ' + e.lineno + ')';
  document.body.appendChild(bar);
});

// ---------- Bilety do kina (finał poziomu 5) ----------
// Podgląd (z zamazanymi kodami) leży w repozytorium; prawdziwe bilety są na dysku pod tym linkiem.
// Link do FOLDERU Google Drive otwiera się zwykłym linkiem (bezpośrednie pobieranie działa tylko dla pojedynczego pliku:
// wtedy zamień /file/d/ID/view na https://drive.google.com/uc?export=download&id=ID).
const TICKETS_DOWNLOAD_URL = 'https://drive.google.com/drive/folders/1FS2mJSKhV7EQApd7bKCFw78BdGv3LEI8';
const TICKETS_PREVIEW_SRC = 'bilety-podglad.jpg?v=1';

// ---------- Renderer / Scene / Camera ----------
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xCFDCE8);
scene.fog = new THREE.Fog(0xCFDCE8, 55, 175);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 500);

function onViewportResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onViewportResize);
window.addEventListener('orientationchange', () => setTimeout(onViewportResize, 250));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', onViewportResize);
}

// ---------- Toon shading helper ----------
function makeToonGradient() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 1;
  const ctx = c.getContext('2d');
  [70, 140, 200, 255].forEach((v, i) => {
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(i, 0, 1, 1);
  });
  const tex = new THREE.Texture(c);
  tex.needsUpdate = true;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}
const toonGradient = makeToonGradient();
function toonMat(color) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient });
}

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xEAF3FF, 0x6E9A66, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 1.05);
sun.position.set(35, 55, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -50;
sun.shadow.camera.right = 50;
sun.shadow.camera.top = 50;
sun.shadow.camera.bottom = -50;
scene.add(sun);


// ============================================================================
// ŚWIĄTECZNE DEKORACJE — zestaw pomocniczy (lampki, śnieg, wieńce, bombki, laski)
// Wszystko jest budowane w lokalnym układzie budynku/pojazdu i dodawane jako jego
// dziecko, więc dekoracje jeżdżą/obracają się razem z nim. Każdy element ma
// fizyczne mocowanie: klips na krawędzi dachu, gwóźdź, haczyk albo przewód.
// ============================================================================
const XMAS = {
  palette: [0xFF2D2D, 0x35E05A, 0x3F8CFF, 0xFF4FD8, 0xFF8A1F], // celowo bez żółtego — nie zleje się z żółtymi ścianami
  mats: [],
  twinkle: []
};
XMAS.palette.forEach((c, i) => {
  const m = new THREE.MeshBasicMaterial({ color: c });
  XMAS.mats.push(m);
  XMAS.twinkle.push({ mat: m, base: new THREE.Color(c), phase: i * 1.25 });
});
const xWireMat = toonMat(0x1F3D26);
const xGreenMat = toonMat(0x1F6B35);
const xGarlandMat = toonMat(0x2A8A43);
const xRedMat = toonMat(0xD62828);
const xWhiteMat = toonMat(0xF4F4F4);
const xGoldMat = new THREE.MeshPhongMaterial({ color: 0xE8B923, shininess: 70, specular: 0xffffff });
const xSnowMat = new THREE.MeshToonMaterial({
  color: 0xF6FAFF, gradientMap: toonGradient,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
});
const xUnitSphere = new THREE.SphereGeometry(1, 8, 6);
const xUnitSocket = new THREE.CylinderGeometry(0.4, 0.5, 1, 8);
const xUnitBox = new THREE.BoxGeometry(1, 1, 1);
const X_UP = new THREE.Vector3(0, 1, 0);

function xmasRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function xBakeGeo(geo, m) { const g = geo.clone(); g.applyMatrix4(m); return g; }

// Scala indeksowane BufferGeometry (position + normal) w jedną siatkę.
function xMerge(geos) {
  let vc = 0, ic = 0;
  geos.forEach((g) => { vc += g.attributes.position.count; ic += g.index.count; });
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  geos.forEach((g) => {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    const gi = g.index.array;
    for (let k = 0; k < gi.length; k++) idx[io + k] = gi[k] + vo;
    vo += g.attributes.position.count; io += gi.length;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// Kolejka lampek: żarówki z gniazdami, przewód i klipsy — wszystko scalane w kilka siatek.
class XmasLights {
  constructor(parent, scale) {
    this.parent = parent;
    this.s = scale || 1;
    this.R = 0.075 * this.s;                         // promień żarówki
    this.bulbGeos = XMAS.palette.map(() => []);
    this.darkGeos = [];                              // gniazda + klipsy + przewody
    this.n = 0;
  }
  // mount — punkt mocowania gniazda (na przewodzie/ścianie), dir — kierunek OD żarówki DO punktu mocowania
  bulb(mount, dir) {
    const R = this.R, d = dir.clone().normalize();
    const center = mount.clone().addScaledVector(d, -1.7 * R);
    const q = new THREE.Quaternion().setFromUnitVectors(X_UP, d);
    this.bulbGeos[this.n % XMAS.palette.length].push(
      xBakeGeo(xUnitSphere, new THREE.Matrix4().compose(center, q, new THREE.Vector3(R, R, R))));
    this.n++;
    const sc = center.clone().addScaledVector(d, 1.25 * R); // gniazdo: od 0.8R (w żarówce) do 1.7R (w punkcie mocowania)
    this.darkGeos.push(
      xBakeGeo(xUnitSocket, new THREE.Matrix4().compose(sc, q, new THREE.Vector3(R, 0.9 * R, R))));
  }
  // klips/wspornik między dwoma punktami
  clip(a, b, w) {
    const v = b.clone().sub(a), len = v.length();
    if (len < 1e-4) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.normalize());
    const t = w || 0.035 * this.s;
    this.darkGeos.push(xBakeGeo(xUnitBox,
      new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(t, t, len + 0.02))));
  }
  wire(points, r) {
    if (points.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(points);
    this.darkGeos.push(new THREE.TubeGeometry(curve, Math.max(4, points.length * 2), r || 0.013, 5, false));
  }
  // Girlanda zwisająca w „łukach” między klipsami na odcinku A→B.
  // arm — wektor od punktu na przewodzie do miejsca zamocowania klipsa na budynku.
  swag(A, B, o) {
    o = Object.assign({ every: 1.1, sag: 0.16, per: 2, arm: null, wireR: 0.013, noBulbs: false }, o || {});
    const n = Math.max(1, Math.round(A.distanceTo(B) / o.every));
    const SEG = 8, pts = [];
    const pt = (t, u) => { const p = A.clone().lerp(B, t); p.y -= o.sag * 4 * u * (1 - u); return p; };
    for (let i = 0; i < n; i++) {
      for (let k = (i === 0 ? 0 : 1); k <= SEG; k++) pts.push(pt((i + k / SEG) / n, k / SEG));
      if (!o.noBulbs) {
        for (let b = 1; b <= o.per; b++) {
          const u = b / (o.per + 1);
          this.bulb(pt((i + u) / n, u), X_UP);
        }
      }
    }
    const clips = [];
    for (let i = 0; i <= n; i++) {
      const cp = A.clone().lerp(B, i / n);
      clips.push(cp);
      if (o.arm) this.clip(cp.clone().add(o.arm), cp);
    }
    this.wire(pts, o.wireR);
    return { n, clips, at: (i, u) => pt((i + u) / n, u) };
  }
  build() {
    this.bulbGeos.forEach((list, ci) => {
      if (list.length) this.parent.add(new THREE.Mesh(xMerge(list), XMAS.mats[ci]));
    });
    if (this.darkGeos.length) this.parent.add(new THREE.Mesh(xMerge(this.darkGeos), xWireMat));
  }
}

// Punkty wzdłuż łamanej co `step` (do rozmieszczania żarówek na łuku/obrysie)
function xResample(points, step) {
  const out = [];
  let carry = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], seg = a.distanceTo(b);
    let d = carry;
    while (d <= seg) { out.push(a.clone().lerp(b, seg > 0 ? d / seg : 0)); d += step; }
    carry = d - seg;
  }
  return out;
}

// ---------- Łaty śniegu leżące DOKŁADNIE na powierzchni (płaszczyzna lub łuk) ----------
// surf(a,b) => { p: Vector3, n: Vector3 } — punkt na powierzchni i jej normalna względem środka łaty.
function xSnowGeo(surf, rx, rz, H, rng) {
  const K = 4, S = 16;
  const pos = [], idx = [];
  const c0 = surf(0, 0);
  pos.push(c0.p.x + c0.n.x * (0.02 + H), c0.p.y + c0.n.y * (0.02 + H), c0.p.z + c0.n.z * (0.02 + H));
  const wob = [];
  for (let j = 0; j < S; j++) wob.push(0.72 + rng() * 0.45);
  for (let k = 1; k <= K; k++) {
    const fk = k / K;
    for (let j = 0; j < S; j++) {
      const ang = (j / S) * Math.PI * 2;
      const f = wob[j] * fk;
      const s = surf(Math.cos(ang) * rx * f, Math.sin(ang) * rz * f);
      const h = 0.02 + H * (1 - fk * fk);
      pos.push(s.p.x + s.n.x * h, s.p.y + s.n.y * h, s.p.z + s.n.z * h);
    }
  }
  for (let j = 0; j < S; j++) idx.push(0, 1 + j, 1 + ((j + 1) % S));
  for (let k = 1; k < K; k++) {
    for (let j = 0; j < S; j++) {
      const a = 1 + (k - 1) * S + j, b = 1 + (k - 1) * S + ((j + 1) % S);
      const c = 1 + k * S + j, d = 1 + k * S + ((j + 1) % S);
      idx.push(a, c, b, b, c, d);
    }
  }
  // orientacja trójkątów: normalne mają patrzeć „w górę” od powierzchni
  const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const fn = new THREE.Vector3().subVectors(P(idx[1]), P(idx[0])).cross(new THREE.Vector3().subVectors(P(idx[2]), P(idx[0])));
  if (fn.dot(c0.n) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function xPlanar(origin, T, Zd, N) {
  return (a, b) => ({ p: origin.clone().addScaledVector(T, a).addScaledVector(Zd, b), n: N });
}
function xArc(r, yc, th0, zc) {
  return (a, b) => {
    const th = th0 + a / r;
    return { p: new THREE.Vector3(r * Math.cos(th), yc + r * Math.sin(th), zc + b), n: new THREE.Vector3(Math.cos(th), Math.sin(th), 0) };
  };
}
function xAddSnow(parent, geos) {
  if (!geos.length) return;
  const m = new THREE.Mesh(xMerge(geos), xSnowMat);
  m.receiveShadow = true;
  parent.add(m);
}

// ---------- Wieniec na drzwi: gwóźdź + wstążka-zawieszka, jagody, kokarda ----------
// Wieniec leży w płaszczyźnie XY, jego tył jest w z = -tube (przyłóż do ściany: position.z = ściana + tube).
function xmasWreath(R, tube, withNail) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 8, 28), xGreenMat);
  ring.castShadow = true;
  g.add(ring);
  const rng = xmasRng(Math.round(R * 1000));
  const needleGeo = new THREE.IcosahedronGeometry(tube * 0.95, 0);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const m = new THREE.Mesh(needleGeo, xGarlandMat);
    m.position.set(Math.cos(a) * R, Math.sin(a) * R, (rng() - 0.5) * tube * 0.5);
    g.add(m);
  }
  const berryGeo = new THREE.SphereGeometry(tube * 0.34, 8, 6);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const b = new THREE.Mesh(berryGeo, xRedMat);
    b.position.set(Math.cos(a) * R, Math.sin(a) * R, tube * 0.75);
    g.add(b);
  }
  // kokarda u góry (pętle + węzeł)
  const bowZ = tube * 0.85;
  [-1, 1].forEach((sx) => {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(tube * 0.8, 10, 8), xRedMat);
    loop.scale.set(1.5, 0.9, 0.5);
    loop.position.set(sx * tube * 1.1, R, bowZ);
    loop.rotation.z = sx * 0.35;
    g.add(loop);
  });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(tube * 0.5, 8, 6), xRedMat);
  knot.position.set(0, R, bowZ + tube * 0.1);
  g.add(knot);
  if (withNail) {
    // wstążka zawieszki wystaje ponad wieniec i jest nasunięta na gwóźdź wbity w drzwi
    const ny = R + tube + 0.16;
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.02), xRedMat);
    ribbon.position.set(0, R + tube + 0.06, 0);
    g.add(ribbon);
    const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, tube + 0.05, 6), xWireMat);
    nail.rotation.x = Math.PI / 2;
    nail.position.set(0, ny, (-tube + 0.05) / 2);
    g.add(nail);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), xGoldMat);
    head.position.set(0, ny, 0.05);
    g.add(head);
  }
  return g;
}

// ---------- Bombka na sznurku: pętelka + zatyczka + kula ----------
function xmasBauble(parent, top, r, color, hang) {
  const ballMat = new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0xffffff });
  const by = top.y - hang - r;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), ballMat);
  ball.position.set(top.x, by, top.z);
  ball.castShadow = true;
  parent.add(ball);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.36, r * 0.36, 8), xGoldMat);
  cap.position.set(top.x, by + r * 0.97, top.z);
  parent.add(cap);
  const capTop = by + r * 0.97 + r * 0.18;
  const strLen = Math.max(0.02, top.y - capTop);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, strLen, 4), xGoldMat);
  str.position.set(top.x, capTop + strLen / 2, top.z);
  parent.add(str);
}

// ---------- Laska cukrowa zawieszona haczykiem na przewodzie ----------
// Zwraca grupę, której początek leży w punkcie przewodu (W); +x lokalne = kierunek „do środka” (od zewnętrznej strony).
let _xCandyBase = null;
function xCandyTexture(repX, repY) {
  if (!_xCandyBase) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d'), img = ctx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const on = ((x + y) % 32) < 16, i = (y * 64 + x) * 4;
      img.data[i] = on ? 214 : 250; img.data[i + 1] = on ? 40 : 250; img.data[i + 2] = on ? 40 : 250; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    _xCandyBase = c;
  }
  const t = new THREE.CanvasTexture(_xCandyBase);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  return t;
}
function xmasCane(len, tubeR, hookR, wireR) {
  const pts = [];
  for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(0, -len + (len * i) / 6, 0));
  const a0 = Math.PI, a1 = Math.PI * 0.12;
  for (let i = 1; i <= 14; i++) {
    const a = a0 + (a1 - a0) * (i / 14);
    pts.push(new THREE.Vector3(hookR + hookR * Math.cos(a), hookR * Math.sin(a), 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const pathLen = curve.getLength();
  const mat = new THREE.MeshToonMaterial({ map: xCandyTexture(Math.round(pathLen / (2 * Math.PI * tubeR)), 1), gradientMap: toonGradient });
  const cane = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, tubeR, 8, false), mat);
  cane.castShadow = true;
  const end1 = new THREE.Mesh(new THREE.SphereGeometry(tubeR, 8, 6), xWhiteMat);
  end1.position.copy(pts[0]);
  const end2 = new THREE.Mesh(new THREE.SphereGeometry(tubeR, 8, 6), xRedMat);
  end2.position.copy(pts[pts.length - 1]);
  const inner = new THREE.Group();
  inner.add(cane, end1, end2);
  // przewód ma przechodzić przez środek haka, opierając się o jego wewnętrzny łuk
  inner.position.set(-hookR, -(hookR - tubeR - wireR), 0);
  const holder = new THREE.Group();
  holder.add(inner);
  return holder;
}


// Zielona girlanda owinięta spiralnie wokół słupa (dotyka słupa), z lampkami przykręconymi do girlandy
function xmasPostGarland(parent, x, z, y0, y1, postR) {
  const gr = 0.035, rad = postR + gr, turns = 4, N = turns * 10;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = u * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(x + Math.cos(a) * rad, y0 + (y1 - y0) * u, z + Math.sin(a) * rad));
  }
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 3, gr, 6, false), xGarlandMat);
  tube.castShadow = true;
  parent.add(tube);
  [pts[0], pts[pts.length - 1]].forEach((p) => {     // czerwone kokardki na końcach girlandy
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), xRedMat);
    knot.position.copy(p);
    parent.add(knot);
  });
  const L = new XmasLights(parent, 0.8);
  for (let i = 2; i < N - 1; i += 2) {
    const u = i / N, a = u * turns * Math.PI * 2;
    const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const mount = new THREE.Vector3(x + radial.x * (rad + gr), y0 + (y1 - y0) * u, z + radial.z * (rad + gr));
    L.bulb(mount, radial.clone().negate());
  }
  L.build();
}

// ---------- Prezent: pudełko + wstążka + kokarda (początek układu w środku podstawy) ----------
function xmasGift(w, h, d, color, ribColor, tilt) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toonMat(color));
  box.position.y = h / 2; box.castShadow = true; box.receiveShadow = true;
  g.add(box);
  const rm = toonMat(ribColor), rw = Math.min(w, d) * 0.16;
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(rw, h + 0.012, d + 0.012), rm);
  const s2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, rw), rm);
  s1.position.y = s2.position.y = h / 2;
  g.add(s1, s2);
  [-1, 1].forEach((k) => {
    const loop = new THREE.Mesh(xUnitSphere, rm);
    loop.scale.set(rw * 1.5, rw * 0.9, rw * 0.9);
    loop.position.set(k * rw * 1.2, h + rw * 0.3, 0);
    loop.rotation.z = k * 0.5;
    g.add(loop);
  });
  const knot = new THREE.Mesh(xUnitSphere, rm);
  knot.scale.setScalar(rw * 0.7); knot.position.y = h + rw * 0.25;
  g.add(knot);
  g.rotation.y = tilt || 0;
  return g;
}

// ---------- Ogrodzenie: girlanda przewieszona między słupkami + lampki, kokardy i laski cukrowe ----------
// spans: [{ x1, z1, x2, z2, parent, cane, last }]
function xmasDecorateFence(spans) {
  const FY = 1.52, SAG = 0.26;
  const groups = new Map();
  spans.forEach((sp, i) => {
    let G = groups.get(sp.parent);
    if (!G) { G = { L: new XmasLights(sp.parent, 0.75), tubes: [], bows: [] }; groups.set(sp.parent, G); }
    const A = new THREE.Vector3(sp.x1, FY, sp.z1), B = new THREE.Vector3(sp.x2, FY, sp.z2);
    const pt = (u) => { const p = A.clone().lerp(B, u); p.y -= SAG * 4 * u * (1 - u); return p; };
    const pts = [];
    for (let k = 0; k <= 10; k++) pts.push(pt(k / 10));
    G.tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.045, 6, false));
    for (let b = 1; b <= 3; b++) G.L.bulb(pt(b / 4).add(new THREE.Vector3(0, -0.04, 0)), X_UP);
    const bow = (v) => G.bows.push(xBakeGeo(xUnitSphere, new THREE.Matrix4().compose(v, new THREE.Quaternion(), new THREE.Vector3(0.095, 0.095, 0.095))));
    bow(A.clone());
    if (sp.last) bow(B.clone());
    if (sp.cane) {
      const cane = xmasCane(0.34, 0.032, 0.12, 0.045);
      cane.position.copy(pt(0.5));
      cane.rotation.y = Math.atan2(sp.x2 - sp.x1, sp.z2 - sp.z1) + (i % 2 ? Math.PI : 0);
      sp.parent.add(cane);
    }
  });
  groups.forEach((G, parent) => {
    G.L.build();
    const tm = new THREE.Mesh(xMerge(G.tubes), xGarlandMat); tm.castShadow = true; parent.add(tm);
    parent.add(new THREE.Mesh(xMerge(G.bows), xRedMat));
  });
}

// ---------- Dachy dwuspadowe: lampki na okapach i szczytach + plamy śniegu ----------
// o: width, length, wallHeight, pitchDeg, over (nawis dachu na końcach), thick (grubość połaci),
//    eave: { z0, z1, sides:[-1,1] } | null, rakes: [-1, 1] (które końce), snow: { bands:[[z0,z1,rzMax]], rxMax, slopes:[-1,1], count }
function xmasGable(g, o) {
  const over = o.over != null ? o.over : 0.3, thick = o.thick != null ? o.thick : 0.12;
  const halfW = o.width / 2, p = THREE.Math.degToRad(o.pitchDeg);
  const rise = halfW * Math.tan(p), slopeLen = halfW / Math.cos(p);
  const L = new XmasLights(g, 1);
  const rng = xmasRng(o.seed || 7);
  const snowGeos = [];
  [-1, 1].forEach((s) => {
    const E0 = new THREE.Vector3(s * halfW, o.wallHeight, 0);                 // środek czoła połaci na okapie
    const t = new THREE.Vector3(-s * Math.cos(p), Math.sin(p), 0);            // wzdłuż połaci ku kalenicy
    const nTop = new THREE.Vector3(s * Math.sin(p), Math.cos(p), 0);          // normalna górnej powierzchni
    // --- lampki na okapie: klipsy na czole połaci, girlanda zwisa przed ścianą
    if (o.eave && (o.eave.sides || [-1, 1]).indexOf(s) >= 0) {
      const off = 0.1;
      const A = new THREE.Vector3(s * (halfW + off), o.wallHeight - 0.03, o.eave.z0);
      const B = new THREE.Vector3(s * (halfW + off), o.wallHeight - 0.03, o.eave.z1);
      L.swag(A, B, { every: 1.15, sag: 0.17, per: 2, arm: new THREE.Vector3(-s * off, 0.03, 0) });
    }
    // --- lampki na szczytach: żarówki przykręcone do czoła połaci wzdłuż skosu
    (o.rakes || []).forEach((e) => {
      const zEnd = e * (o.length / 2 + over);
      const pts = [];
      const uMin = 0.28, uMax = slopeLen - 0.12;
      pts.push(E0.clone().addScaledVector(t, uMin).setZ(zEnd + e * 0.01));
      pts.push(E0.clone().addScaledVector(t, uMax).setZ(zEnd + e * 0.01));
      L.wire(pts, 0.014);
      const nb = Math.max(2, Math.floor((uMax - uMin) / 0.72));
      for (let i = 0; i <= nb; i++) {
        const u = uMin + ((uMax - uMin) * i) / nb;
        L.bulb(E0.clone().addScaledVector(t, u).setZ(zEnd), new THREE.Vector3(0, 0, -e));
      }
    });
    // --- śnieg
    if (o.snow && (o.snow.slopes || [-1, 1]).indexOf(s) >= 0) {
      const C = new THREE.Vector3(s * halfW / 2, o.wallHeight + rise / 2, 0);
      const bands = o.snow.bands || [[-(o.length / 2 - 1.0), o.length / 2 - 1.0, 1.4]];
      const rxMax = o.snow.rxMax || 1.3;
      bands.forEach((bd) => {
        const cnt = o.snow.count || Math.max(1, Math.round((bd[1] - bd[0]) / 5));
        for (let i = 0; i < cnt; i++) {
          const rz = Math.min(bd[2], (bd[1] - bd[0]) / 2) * (0.6 + rng() * 0.4);
          const rx = rxMax * (0.6 + rng() * 0.4);
          const mu = rx * 1.3 + 0.25;
          const uLo = -slopeLen / 2 + mu, uHi = slopeLen / 2 - mu;
          if (uHi <= uLo) continue;
          const u = uLo + rng() * (uHi - uLo);
          const z = bd[0] + rz + (bd[1] - bd[0] - 2 * rz) * (cnt === 1 ? 0.5 : (i + rng() * 0.6) / cnt);
          const origin = C.clone().addScaledVector(t, u).addScaledVector(nTop, thick / 2).setZ(z);
          snowGeos.push(xSnowGeo(xPlanar(origin, t, new THREE.Vector3(0, 0, 1), nTop), rx, rz, 0.1 + rng() * 0.1, rng));
        }
      });
    }
  });
  L.build();
  xAddSnow(g, snowGeos);
}

// ---------- Dach jednospadowy (skrzydła boczne): okap po stronie zewnętrznej ----------
function xmasLeanTo(g, o) {
  const halfW = o.width / 2, pitch = THREE.Math.degToRad(o.pitchDeg);
  const outerH = o.innerHeight - o.width * Math.tan(pitch);
  const innerX = o.innerSide * halfW, outerX = -o.innerSide * halfW;
  const s = -o.innerSide;                                     // strona zewnętrzna
  const dx = innerX - outerX, dy = o.innerHeight - outerH;
  const slopeLen = Math.hypot(dx, dy);
  const t = new THREE.Vector3(dx / slopeLen, dy / slopeLen, 0);
  const nTop = new THREE.Vector3(-t.y, t.x, 0);
  if (nTop.y < 0) nTop.negate();
  const E0 = new THREE.Vector3(outerX, outerH, 0);
  const L = new XmasLights(g, 1);
  const rng = xmasRng(o.seed || 11);
  const off = 0.1;
  let segs = [[-(o.length / 2 - 0.5), o.length / 2 - 0.5]];
  (o.gaps || []).forEach((gp) => {
    const next = [];
    segs.forEach((sg) => {
      if (gp[1] <= sg[0] || gp[0] >= sg[1]) { next.push(sg); return; }
      if (gp[0] > sg[0] + 0.6) next.push([sg[0], gp[0]]);
      if (gp[1] < sg[1] - 0.6) next.push([gp[1], sg[1]]);
    });
    segs = next;
  });
  segs.forEach((sg) => {
    L.swag(new THREE.Vector3(outerX + s * off, outerH - 0.03, sg[0]),
           new THREE.Vector3(outerX + s * off, outerH - 0.03, sg[1]),
           { every: 1.2, sag: 0.17, per: 2, arm: new THREE.Vector3(-s * off, 0.03, 0) });
  });
  [-1, 1].forEach((e) => {
    const zEnd = e * (o.length / 2 + 0.3);
    const uMin = 0.28, uMax = slopeLen - 0.12;
    L.wire([E0.clone().addScaledVector(t, uMin).setZ(zEnd + e * 0.01), E0.clone().addScaledVector(t, uMax).setZ(zEnd + e * 0.01)], 0.014);
    const nb = Math.max(2, Math.floor((uMax - uMin) / 0.72));
    for (let i = 0; i <= nb; i++) {
      const u = uMin + ((uMax - uMin) * i) / nb;
      L.bulb(E0.clone().addScaledVector(t, u).setZ(zEnd), new THREE.Vector3(0, 0, -e));
    }
  });
  L.build();
  const snow = [];
  const C = new THREE.Vector3((innerX + outerX) / 2, (o.innerHeight + outerH) / 2, 0);
  const cnt = Math.max(2, Math.round(o.length / 6));
  for (let i = 0; i < cnt; i++) {
    const rx = 1.0 * (0.6 + rng() * 0.4), rz = 1.6 * (0.6 + rng() * 0.4);
    const mu = rx * 1.3 + 0.4;
    const u = -slopeLen / 2 + mu + rng() * (slopeLen - 2 * mu);
    const zr = o.length / 2 - rz * 1.3 - 0.6;
    const z = -zr + (2 * zr) * ((i + rng() * 0.6) / cnt);
    const origin = C.clone().addScaledVector(t, u).addScaledVector(nTop, 0.06).setZ(z);
    snow.push(xSnowGeo(xPlanar(origin, t, new THREE.Vector3(0, 0, 1), nTop), rx, rz, 0.1 + rng() * 0.1, rng));
  }
  xAddSnow(g, snow);
}

// ---------- Hala łukowa: lampki na obu łukowych czołach, wieńce na bramach, śnieg na łuku ----------
function xmasDecorateHall(hall, length, width, wallHeight) {
  const r = width / 2;
  const L = new XmasLights(hall, 1);
  const rng = xmasRng(23);
  const rim = [new THREE.Vector3(-r, 0.45, 0), new THREE.Vector3(-r, wallHeight, 0)];
  const N = 40;
  for (let i = 1; i <= N; i++) {
    const th = Math.PI - (i / N) * Math.PI;
    rim.push(new THREE.Vector3(r * Math.cos(th), wallHeight + r * Math.sin(th), 0));
  }
  rim.push(new THREE.Vector3(r, 0.45, 0));
  [-1, 1].forEach((e) => {
    const zFace = e * length / 2;
    L.wire(rim.map((v) => v.clone().setZ(zFace + e * 0.01)), 0.016);
    xResample(rim, 0.8).forEach((v) => L.bulb(v.clone().setZ(zFace), new THREE.Vector3(0, 0, -e)));
    // wieniec na bramie: oparty o listwy bramy, zawieszony na gwoździu
    const tube = 0.16, R = 0.8;
    const w = xmasWreath(R, tube, true);
    w.position.set(0, 1.5, zFace + e * (0.08 + tube));
    if (e < 0) w.rotation.y = Math.PI;
    hall.add(w);
  });
  L.build();
  const snow = [];
  for (let i = 0; i < 7; i++) {
    const th = Math.PI / 2 + (rng() - 0.5) * 1.6;
    const rx = 1.2 + rng() * 0.6, rz = 1.6 + rng() * 1.0;
    const z = -(length / 2 - rz * 1.3 - 1.0) + (2 * (length / 2 - rz * 1.3 - 1.0)) * ((i + rng() * 0.5) / 7);
    snow.push(xSnowGeo(xArc(r, wallHeight, th, z), rx, rz, 0.12 + rng() * 0.1, rng));
  }
  xAddSnow(hall, snow);
}

// ---------- Opadający śnieg ----------
const SNOWFALL = { count: 1500, boxXZ: 80, boxY: 38, pts: null, vel: null, phase: null };
(function createSnowfall() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  const n = SNOWFALL.count;
  const pos = new Float32Array(n * 3);
  SNOWFALL.vel = new Float32Array(n);
  SNOWFALL.phase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * SNOWFALL.boxXZ;
    pos[i * 3 + 1] = Math.random() * SNOWFALL.boxY;
    pos[i * 3 + 2] = (Math.random() - 0.5) * SNOWFALL.boxXZ;
    SNOWFALL.vel[i] = 1.2 + Math.random() * 1.6;
    SNOWFALL.phase[i] = Math.random() * 6.28;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: tex, size: 0.34, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0.95 });
  mat.depthTest = false;   // iskierki zawsze widoczne
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = 11;
  pts.frustumCulled = false;
  scene.add(pts);
  SNOWFALL.pts = pts;
})();
function updateSnowfall(dt, t) {
  const a = SNOWFALL.pts.geometry.attributes.position, arr = a.array, B = SNOWFALL.boxXZ, H = SNOWFALL.boxY;
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < SNOWFALL.count; i++) {
    const k = i * 3;
    arr[k + 1] -= SNOWFALL.vel[i] * dt;
    arr[k] += Math.sin(t * 0.9 + SNOWFALL.phase[i]) * 0.35 * dt;
    arr[k + 2] += Math.cos(t * 0.7 + SNOWFALL.phase[i]) * 0.25 * dt;
    if (arr[k + 1] < 0) arr[k + 1] += H;
    let dx = arr[k] - cx; if (dx > B / 2) arr[k] -= B; else if (dx < -B / 2) arr[k] += B;
    let dz = arr[k + 2] - cz; if (dz > B / 2) arr[k + 2] -= B; else if (dz < -B / 2) arr[k + 2] += B;
  }
  a.needsUpdate = true;
}
function updateXmasLights(t) {
  XMAS.twinkle.forEach((e) => {
    e.mat.color.copy(e.base).multiplyScalar(0.6 + 0.4 * Math.sin(t * 2.4 + e.phase));
  });
}

// ---------- Field / Ground ----------
const FIELD = 30; // half-size of the playable meadow (x-extent for meadow, and south edge z)

// Plansze (łąka, hala, ujeżdżalnia) sięgają teraz tylko do PLAY_Z_MAX (zamiast
// do FIELD) — powyżej biegnie wydzielona ogrodzeniem droga (ROAD_Z_MIN..ROAD_Z_MAX)
// na całej szerokości świata gry (od wschodniej ściany łąki po zachodnią ścianę ujeżdżalni).
const PLAY_Z_MIN = -FIELD;      // -30, południowa krawędź wszystkich 3 plansz (bez zmian)
const PLAY_Z_MAX = 20;          // nowa, przycięta północna krawędź plansz
const PLAY_Z_CENTER = (PLAY_Z_MIN + PLAY_Z_MAX) / 2;
const PLAY_Z_HALF = (PLAY_Z_MAX - PLAY_Z_MIN) / 2;
const ROAD_Z_MIN = PLAY_Z_MAX;  // 20
const ROAD_Z_MAX = 28;          // zewnętrzna, północna granica całego świata gry

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(FIELD * 2 + 6, FIELD * 2 + 6, 1, 1),
  toonMat(0x5FAE3E)
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// subtle darker patches for texture variety
const patchMat = toonMat(0x4C8F32);
for (let i = 0; i < 40; i++) {
  const patchR = 1 + Math.random() * 2;
  const patchEdge = 0.8; // zapas od ogrodzenia / drogi gospodarczej — plama nigdy na nie nie wchodzi
  const patch = new THREE.Mesh(new THREE.CircleGeometry(patchR, 10), patchMat);
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(
    (-FIELD + patchR + patchEdge) + Math.random() * (2 * (FIELD - patchR - patchEdge)),
    0.02,
    (PLAY_Z_MIN + patchR + patchEdge) + Math.random() * ((PLAY_Z_MAX - PLAY_Z_MIN) - 2 * (patchR + patchEdge))
  );
  patch.receiveShadow = true;
  scene.add(patch);
}

// ---------- Zima: plamy śniegu leżące na trawie łąki ----------
(function addMeadowSnow() {
  const rng = xmasRng(2024);
  const geos = [];
  for (let i = 0; i < 46; i++) {
    const rx = 1.2 + rng() * 2.2, rz = 1.0 + rng() * 2.0;
    const edge = 1.0;
    const x = (-FIELD + rx + edge) + rng() * (2 * (FIELD - rx - edge));
    const z = (PLAY_Z_MIN + rz + edge) + rng() * ((PLAY_Z_MAX - PLAY_Z_MIN) - 2 * (rz + edge));
    const origin = new THREE.Vector3(x, 0.025, z);
    geos.push(xSnowGeo(xPlanar(origin, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)), rx, rz, 0.03, rng));
  }
  const m = new THREE.Mesh(xMerge(geos), xSnowMat);
  m.receiveShadow = true;
  scene.add(m);
})();

// ---------- Background hills (Podkarpacie) ----------
// Wzgórza są rozstawione wokół środka CAŁEGO terenu (łąka + druga działka),
// żeby żaden fragment nie wszedł na żadną z dwóch płaszczyzn.
// (addHills — patrz niżej, po zdefiniowaniu granic świata; potrzebuje WORLD_X_MIN)

function applyWallCollision(prevX, candidateX, wallX, margin, passable) {
  if (passable) return candidateX;
  if (prevX >= wallX && candidateX < wallX + margin) return wallX + margin;
  if (prevX < wallX && candidateX > wallX - margin) return wallX - margin;
  return candidateX;
}

// Jak applyWallCollision, ale ściana istnieje TYLKO w podanym zakresie z
// (poza nim brak kolizji — używane dla wewnętrznych działek, które nie
// sięgają na pas drogi).
function applyWallCollisionZRanged(prevX, candidateX, wallX, margin, z, zMin, zMax) {
  if (z < zMin || z > zMax) return candidateX;
  return applyWallCollision(prevX, candidateX, wallX, margin, false);
}

// Pozioma ściana z dowolną liczbą "okien" bram (przejezdna tylko w ich
// zakresie x, z uwzględnionym marginesem traktora).
function applyGatedHorizontalWall(prevZ, candidateZ, wallZ, margin, x, gates) {
  const passable = gates.some((g) => x >= g.from - margin * 0.3 && x <= g.to + margin * 0.3);
  if (passable) return candidateZ;
  if (prevZ <= wallZ && candidateZ > wallZ - margin) return wallZ - margin;
  if (prevZ > wallZ && candidateZ < wallZ + margin) return wallZ + margin;
  return candidateZ;
}

// ---------- Fence (generic builder, reused by both plots) ----------
const postMat = toonMat(0xF7F5EF);
const railMat = toonMat(0xEDEAdd);
const FENCE_SPACING = 4;

// gateGroup holds the fence posts/rails covering the gate opening in the
// meadow's left fence — initially visible (gate closed), hidden once the
// player unlocks the second plot (gate opens).
const gateGroup = new THREE.Group();
scene.add(gateGroup);
let gateOpen = false;

function buildFenceSegment(x1, z1, x2, z2, gate) {
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const n = Math.round(len / FENCE_SPACING);
  const angle = Math.atan2(dz, dx);

  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.7, 8), postMat);
    post.position.set(x1 + dx * t, 0.85, z1 + dz * t);
    post.castShadow = true;
    if (gate && t >= gate.from && t <= gate.to) {
      gateGroup.add(post);
    } else {
      scene.add(post);
    }
  }

  function addRailPiece(a, b, isGate) {
    const segLen = len * (b - a);
    const midT = (a + b) / 2;
    [0.55, 1.15].forEach((y) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.12, 0.12), railMat);
      rail.position.set(x1 + dx * midT, y, z1 + dz * midT);
      rail.rotation.y = -angle;
      rail.castShadow = true;
      (isGate ? gateGroup : scene).add(rail);
    });
  }

  if (gate) {
    if (gate.from > 0) addRailPiece(0, gate.from, false);
    addRailPiece(gate.from, gate.to, true);
    if (gate.to < 1) addRailPiece(gate.to, 1, false);
  } else {
    addRailPiece(0, 1, false);
  }

  // dekoracje świąteczne: girlanda na każdym przęśle (część bramy trafia do gateGroup)
  const spans = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    spans.push({
      x1: x1 + dx * t0, z1: z1 + dz * t0, x2: x1 + dx * t1, z2: z1 + dz * t1,
      parent: (gate && t0 >= gate.from - 1e-6 && t1 <= gate.to + 1e-6) ? gateGroup : scene,
      cane: i % 4 === 2, last: i === n - 1
    });
  }
  xmasDecorateFence(spans);
}

// ---------- Second plot: hala (concrete) + third plot: ujeżdżalnia (sand) ----------
const PLOT2_X_MIN = -90;
const PLOT2_X_MAX = -30; // shared border with the meadow's left fence
const PLOT2_Z_MIN = PLAY_Z_MIN;
const PLOT2_Z_MAX = PLAY_Z_MAX;

// Wewnętrzne ogrodzenie dzieli drugą działkę mniej więcej na pół:
// - PLOT2_DIVIDER_X..PLOT2_X_MAX -> plansza 2 (hala, beton)
// - PLOT2_X_MIN..PLOT2_DIVIDER_X -> plansza 3 (ujeżdżalnia, piasek)
const PLOT2_DIVIDER_X = (PLOT2_X_MIN + PLOT2_X_MAX) / 2; // -60
const PLOT2_CENTER_X = (PLOT2_DIVIDER_X + PLOT2_X_MAX) / 2;
const PLOT3_CENTER_X = (PLOT2_X_MIN + PLOT2_DIVIDER_X) / 2;

// ---------- Plansza 4: nowa działka, wielkości plansza-2, dalej na zachód ----------
const PLOT4_X_MAX = PLOT2_X_MIN;                      // -90, wspólna granica z plansza-3
const PLOT4_X_MIN = PLOT4_X_MAX - (PLOT2_X_MAX - PLOT2_DIVIDER_X); // -120 (ta sama szerokość co plansza-2)
const PLOT4_CENTER_X = (PLOT4_X_MIN + PLOT4_X_MAX) / 2; // -105

// ---------- Plansza 5: "parking" — pusty, szary plac za planszą-4 ----------
const PLOT5_X_MAX = PLOT4_X_MIN;                          // wspólna granica z plansza-4 (bez ogrodzenia)
const PLOT5_WIDTH = (PLOT4_X_MAX - PLOT4_X_MIN) * 0.75;   // 3/4 szerokości plansza-4
const PLOT5_X_MIN = PLOT5_X_MAX - PLOT5_WIDTH;
const PLOT5_CENTER_X = (PLOT5_X_MIN + PLOT5_X_MAX) / 2;

// Zachodnia krawędź plansza-5 to teraz prawdziwa granica całego świata gry.
let WORLD_X_MIN = PLOT5_X_MIN;

// ---------- Background hills (elipsa dopasowana do wydłużonego świata) ----------
// Świat gry jest dużo dłuższy (oś X, ~150) niż głęboki (oś Z, ~58), więc
// pagórki rozstawione są na elipsie dopasowanej do tych proporcji — dzięki
// temu żaden nie nachodzi na budynek przy skrajnej, zachodniej ścianie.
function addHills() {
  // Zielone podłoże sięgające horyzontu (zero wody / niebieskich prześwitów)
  const base = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), toonMat(0xE4ECF3));
  base.rotation.x = -Math.PI / 2;
  base.position.set((FIELD + WORLD_X_MIN) / 2, -0.06, (PLAY_Z_MIN + ROAD_Z_MAX) / 2);
  scene.add(base);

  // Dwa długie, niskie, łagodnie sfalowane pagórki biegnące przez całą długość planszy:
  // jeden po południowej, drugi po północnej stronie świata gry.
  const x0 = WORLD_X_MIN - 140, x1 = FIELD + 140;
  const lenX = x1 - x0;
  const depth = 70;      // głębokość pasa pagórków
  const gap = 5;         // odstęp od ogrodzenia, zanim teren zacznie się wznosić
  const segX = 140, segZ = 20;
  const colA = new THREE.Color(0xE9F0F6), colB = new THREE.Color(0xD5E1EC);   // ośnieżone wzgórza

  function makeRidge(side, seed) {
    // side = -1 (południe, z < PLAY_Z_MIN), +1 (północ, z > ROAD_Z_MAX)
    const geo = new THREE.PlaneGeometry(lenX, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);                 // -depth/2 .. +depth/2
      const t = (lz + depth / 2) / depth;     // 0 = przy ogrodzeniu, 1 = daleko
      const x = x0 + lenX / 2 + lx;
      // łagodny profil: 0 przy ogrodzeniu, grzbiet ok. t=0.55, potem opada
      const profile = Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.85), 2);
      const roll = 0.65 + 0.35 * Math.sin(x * 0.045 + seed) + 0.2 * Math.sin(x * 0.11 + seed * 2.3);
      const y = Math.max(0, profile * roll * 4.2);   // niski wznios (maks. ok. 4 m)
      pos.setY(i, -0.04 + y);
      const c = colA.clone().lerp(colB, 0.5 + 0.5 * Math.sin(x * 0.07 + t * 3 + seed));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient });
    const mesh = new THREE.Mesh(geo, mat);
    const edgeZ = side < 0 ? PLAY_Z_MIN - gap : ROAD_Z_MAX + gap;
    mesh.position.set(x0 + lenX / 2, 0, edgeZ + side * depth / 2);
    if (side < 0) mesh.rotation.y = Math.PI; // grzbiet po właściwej stronie
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  makeRidge(-1, 1.3);
  makeRidge(1, 4.1);
}
// addHills(); przeniesione na koniec, po integracji plansza-6

// Brama 1 (łąka -> droga): w rogu ogrodzenia łąki z halą (przy x = -30).
const GATE_WIDTH = 10;
const GATE1_X_MIN = PLOT2_X_MAX;              // -30
const GATE1_X_MAX = PLOT2_X_MAX + GATE_WIDTH; // -20
// Brama 2 (droga -> ujeżdżalnia): w rogu ogrodzenia ujeżdżalni z halą (przy x = -60).
const GATE2_X_MIN = PLOT2_DIVIDER_X - GATE_WIDTH; // -70
const GATE2_X_MAX = PLOT2_DIVIDER_X;              // -60

function makeConcreteTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#B7B6B0';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(90,88,82,0.35)';
  ctx.lineWidth = 3;
  const cell = size / 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
  }
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 8);
  return tex;
}

function makeSandTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#D9BB63';
  ctx.fillRect(0, 0, size, size);
  // delikatne, "zagrabione" faliste pasy jak na piaszczystej ujeżdżalni
  ctx.strokeStyle = 'rgba(150,118,45,0.25)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 10; i++) {
    ctx.beginPath();
    const y = i * (size / 9);
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.25, y + 10, size * 0.75, y - 10, size, y);
    ctx.stroke();
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(90,66,20,${Math.random() * 0.06})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 8);
  return tex;
}

function makePlankTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6B4526';
  ctx.fillRect(0, 0, size, size);
  const plankCount = 8;
  const plankW = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#7A4E2D' : '#6B4526';
    ctx.fillRect(i * plankW, 0, plankW - 3, size);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    const y = Math.random() * size;
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (Math.random() * 8 - 4));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}


function addPlot2Ground() {
  const mat = new THREE.MeshToonMaterial({ map: makeConcreteTexture(), gradientMap: toonGradient });
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PLOT2_X_MAX - PLOT2_DIVIDER_X, PLOT2_Z_MAX - PLOT2_Z_MIN),
    mat
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(PLOT2_CENTER_X, 0.01, PLAY_Z_CENTER);
  plane.receiveShadow = true;
  scene.add(plane);
}
addPlot2Ground();

function addPlot3Ground() {
  const mat = new THREE.MeshToonMaterial({ map: makeSandTexture(), gradientMap: toonGradient });
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PLOT2_DIVIDER_X - PLOT2_X_MIN, PLOT2_Z_MAX - PLOT2_Z_MIN),
    mat
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(PLOT3_CENTER_X, 0.011, PLAY_Z_CENTER);
  plane.receiveShadow = true;
  scene.add(plane);
}
addPlot3Ground();

function addPlot4Ground() {
  const mat = new THREE.MeshToonMaterial({ map: makeConcreteTexture(), gradientMap: toonGradient });
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PLOT4_X_MAX - PLOT4_X_MIN, PLAY_Z_MAX - PLAY_Z_MIN),
    mat
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(PLOT4_CENTER_X, 0.01, PLAY_Z_CENTER);
  plane.receiveShadow = true;
  scene.add(plane);
}
addPlot4Ground();

// ---------- Plansza 5: pusty, płaski, szary plac ("parking") ----------
// Ten sam kolor bazowy co beton przed halą na plansza-4, ale bez żadnej
// tekstury/linii — czysta, jednolita powierzchnia.
function addPlot5Ground() {
  const mat = toonMat(0xB7B6B0);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PLOT5_X_MAX - PLOT5_X_MIN, PLAY_Z_MAX - PLAY_Z_MIN),
    mat
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(PLOT5_CENTER_X, 0.01, PLAY_Z_CENTER);
  plane.receiveShadow = true;
  scene.add(plane);
}
// Globalna lista przeszkód kolizyjnych budynków (m.in. farma, garaże, plansza-6) —
// zadeklarowana wcześnie, żeby była dostępna dla całego kodu poniżej.
const FARM_BLOCKERS = [];
const ARSON_TARGETS = [];   // budynki, które podpala „wściekła Madzia” (kod sekretny); każdy wpis: { objs: [grupy] }

// Odstawione (swobodnie) narzędzia dostają kolizję złożoną z małych prostokątów,
// dzięki czemu obrócone narzędzie nie ma wielkiego, „pustego” obrysu AABB.
const deviceCells = { trailer: [], blade: [], mower: [], tedder: [], baler: [], hay: [] };
function clearDeviceCells(key) {
  deviceCells[key].forEach((c) => {
    const i = FARM_BLOCKERS.indexOf(c);
    if (i >= 0) FARM_BLOCKERS.splice(i, 1);
  });
  deviceCells[key] = [];
}
function setDeviceCells(key, cells) {
  clearDeviceCells(key);
  deviceCells[key] = cells;
  cells.forEach((c) => FARM_BLOCKERS.push(c));
}
// prostokąt [x1,x2]×[z1,z2] w układzie narzędzia (początek w px,pz; obrót yaw) → siatka małych AABB
function makeDeviceCells(px, pz, yaw, x1, x2, z1, z2, cell) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  const nx = Math.max(1, Math.round((x2 - x1) / cell)), nz = Math.max(1, Math.round((z2 - z1) / cell));
  const sx = (x2 - x1) / nx, sz = (z2 - z1) / nz;
  const hx = (Math.abs(cs) * sx + Math.abs(sn) * sz) / 2, hz = (Math.abs(sn) * sx + Math.abs(cs) * sz) / 2;
  const out = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const lx = x1 + (i + 0.5) * sx, lz = z1 + (j + 0.5) * sz;
      const wx = px + lx * cs + lz * sn, wz = pz - lx * sn + lz * cs;
      out.push({ x1: wx - hx, x2: wx + hx, z1: wz - hz, z2: wz + hz });
    }
  }
  return out;
}

addPlot5Ground();

// ==================== PLANSZA 6 (wklejona bez modyfikacji) ====================
// ============================================================================
// PLANSZA 6 — dodatkowa działka za parkingiem (plansza 5), ogrodzona żywopłotem
// ============================================================================
//
// Ten plik jest DOKLEJKĄ do istniejącego game.js — nie jest samodzielną grą.
// Zakłada, że w głównym pliku istnieją już (nie trzeba ich redefiniować):
//   - scene (THREE.Scene)
//   - toonMat(color), toonGradient
//   - PLAY_Z_MIN, PLAY_Z_MAX, PLAY_Z_CENTER   (=-30, 20, -5)
//   - PLOT4_X_MIN, PLOT4_X_MAX                (=-120, -90 — do wyliczenia szerokości)
//   - PLOT5_X_MIN                             (zachodnia krawędź parkingu — stary WORLD_X_MIN)
//   - FARM_BLOCKERS                           (globalna tablica {x1,x2,z1,z2} używana
//                                               już w pętli kolizji traktora, patrz game.js ~1612)
//   - createGableWing(...), createLeanToWing(...)  (funkcje budujące skrzydła
//                                               dachowe, już użyte przy budynku
//                                               na plansza-4, patrz game.js ~746 i ~1081)
//
// CO OPISUJE TA PLANSZA (zgodnie z ustaleniami):
//   - Zielona, trawiasta działka, taka sama szerokość (oś X) jak plansza 4.
//   - Przez całą jej długość (oś X) biegnie szara droga (kolor parkingu),
//     przesunięta od geometrycznego środka (nie centralnie) — patrz
//     PLOT6_ROAD_OFFSET niżej, łatwo odwrócić stronę zmieniając znak.
//   - Żywopłot z równo, prostokątnie przyciętych krzewów na 3 bokach
//     (zachód + dwa boki dłuższe). Strona wschodnia (granica z plansza-5,
//     parkingiem) jest CELOWO otwarta — bez żywopłotu, tak jak istniejąca
//     otwarta granica plansza-4 <-> plansza-5.
//   - Dokładnie tam, gdzie droga "wychodzi" przez zachodni żywopłot (czyli
//     tam, gdzie w innym wypadku dałoby się wyjechać poza mapę), stoi
//     zaparkowany Lexus UX 250h (dokładniejszy kształt: spindle grill,
//     wąskie reflektory, emblemat), zwrócony przodem na wschód (w stronę
//     reszty plansz) — jakby właśnie wjechał na podwórko. Zajmuje całą
//     szerokość drogi i ma pełną, niewidoczną kolizję.
//   - W rogu bliżej parkingu, w tej połowie działki gdzie jest więcej trawy
//     (dalej od drogi), stoi drewniany plac zabaw: huśtawki (2 deski na
//     łańcuchach na jednym stojaku) + domek na nóżkach ze zjeżdżalnią
//     skierowaną w stronę zachodniego żywopłotu (ta sama strona co auto).
//
// INSTRUKCJA DOKLEJENIA (dla Claude integrującego to z pełnym game.js):
//   1. Wklej całą zawartość tego pliku ZARAZ PO sekcji planszy 5
//      (po wywołaniu addPlot5Ground()), a PRZED addRoadStrip() / addHills().
//   2. Plansza 6 NIE jest połączona z górnym, łączącym pasem drogi
//      (ROAD_Z_MIN..ROAD_Z_MAX) — wchodzi się na nią wyłącznie z planszy 5,
//      przez otwartą granicę wschodnią. Jeśli kamera/limity świata mają
//      dynamicznie sięgać dalej na zachód, podmień referencje do starego
//      WORLD_X_MIN na PLOT6_X_MIN w np. addHills() i w clampie ruchu traktora.
//   3. Wywołaj na końcu: addPlot6Ground(); addPlot6Road(); addPlot6Hedges();
//      buildLexusUX(); addPlot6Playground(); buildYellowHouse();
//      (kolejność między nimi dowolna)
//   4. Kolizje: ten plik sam dopisuje wszystkie bounding boxy (żywopłot,
//      auto, huśtawki, domek) do istniejącej, globalnej tablicy FARM_BLOCKERS
//      — jeśli Twój game.js woła tę tablicę w pętli kolizji tak jak oryginał
//      (linia ok. 1612: "FARM_BLOCKERS.forEach(...)"), NIE musisz nic więcej
//      dopisywać w logice ruchu.
//   5. Wszystkie liczby są wydzielone jako stałe na górze — łatwo dostroić
//      bez grzebania w geometrii.
// ============================================================================


// ---------- Geometria działki ----------
const PLOT6_X_MAX = PLOT5_X_MIN;                    // = dotychczasowy WORLD_X_MIN; otwarta granica z parkingiem (plansza 5)
const PLOT6_WIDTH = (PLOT4_X_MAX - PLOT4_X_MIN) * 1.15; // skrócona względem poprzedniej wersji (była za duża)
const PLOT6_X_MIN = PLOT6_X_MAX - PLOT6_WIDTH;      // nowa, zachodnia krawędź całego świata gry
const PLOT6_CENTER_X = (PLOT6_X_MIN + PLOT6_X_MAX) / 2;

// Efektywna granica terenu/żywopłotu/drogi — tam gdzie faktycznie stoi ślepa
// ściana domu (czerwona linia), czyli PLOT6_X_MAX pomniejszone o margines
// domu od granicy i połowę jego długości (te same liczby co przy domu w
// buildYellowHouse — jeśli tamte wartości się zmienią, tu też trzeba
// zaktualizować). Dom SAM w sobie się nie rusza — tylko teren/żywopłot/droga
// kończą się teraz dokładnie na jego ślepej ścianie, zamiast ciągnąć się
// dalej w stronę parkingu.
const PLOT6_GROUND_X_MAX = PLOT6_X_MAX - 12 + 19 / 2; // = PLOT6_X_MAX - houseMarginFromParkingEdge + HOUSE_LENGTH/2

// ---------- Droga: pełna długość (oś X) planszy, przesunięta od środka ----------
const PLOT6_ROAD_WIDTH = 6;         // szerokość (w osi Z) szarego pasa drogi (zwężona na życzenie)
// UWAGA: znak tej stałej decyduje o tym, w którą stronę (Z+ czy Z-) droga
// jest przesunięta od PLAY_Z_CENTER. Był już raz odwrócony na życzenie —
// jeśli znowu wyjdzie w złą stronę, wystarczy zmienić znak na przeciwny.
const PLOT6_ROAD_OFFSET = 6;
const PLOT6_ROAD_Z_CENTER = PLAY_Z_CENTER + PLOT6_ROAD_OFFSET;
const PLOT6_ROAD_Z_MIN = PLOT6_ROAD_Z_CENTER - PLOT6_ROAD_WIDTH / 2;
const PLOT6_ROAD_Z_MAX = PLOT6_ROAD_Z_CENTER + PLOT6_ROAD_WIDTH / 2;

// Szerokości dwóch pasów trawy po obu stronach drogi — używane do wybrania
// szerszego pasa pod plac zabaw (patrz addPlot6Playground niżej).
const PLOT6_GRASS_STRIP_A_WIDTH = PLOT6_ROAD_Z_MIN - PLAY_Z_MIN; // pas od strony PLAY_Z_MIN
const PLOT6_GRASS_STRIP_B_WIDTH = PLAY_Z_MAX - PLOT6_ROAD_Z_MAX; // pas od strony PLAY_Z_MAX

// ---------- Kolory ----------
const PLOT6_GRASS_COLOR = 0x5FAE3E;       // ta sama zieleń trawy co reszta gry
const PLOT6_GRASS_PATCH_COLOR = 0x4C8F32; // ciemniejsze plamy dla urozmaicenia
const PLOT6_ROAD_COLOR = 0xB7B6B0;        // ten sam szary co plansza-5 (parking)
const PLOT6_HEDGE_COLOR = 0x1D8A3B;       // intensywna, nasycona zieleń żywopłotu
const PLOT6_WOOD_COLOR = 0x5C3D22;        // ciemne, impregnowane drewno (plac zabaw)
const PLOT6_WOOD_COLOR_DARK = 0x4A311B;   // jeszcze ciemniejszy akcent (deski/łańcuchy)


// ============================================================================
// PODŁOŻE: trawa na całej działce + subtelne, ciemniejsze plamy (poza drogą)
// ============================================================================
function addPlot6Ground() {
  const mat = toonMat(PLOT6_GRASS_COLOR);
  const groundWidth = PLOT6_GROUND_X_MAX - PLOT6_X_MIN;
  const groundCenterX = (PLOT6_X_MIN + PLOT6_GROUND_X_MAX) / 2;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(groundWidth, ROAD_Z_MAX - PLAY_Z_MIN),
    mat
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(groundCenterX, 0.01, (PLAY_Z_MIN + ROAD_Z_MAX) / 2);
  plane.receiveShadow = true;
  scene.add(plane);

  const patchMat = toonMat(PLOT6_GRASS_PATCH_COLOR);
  let placed = 0, attempts = 0;
  while (placed < 18 && attempts < 300) {
    attempts++;
    const x = PLOT6_X_MIN + Math.random() * groundWidth;
    const z = PLAY_Z_MIN + Math.random() * (PLAY_Z_MAX - PLAY_Z_MIN);
    const radius = 1 + Math.random() * 2;
    // Sprawdzamy kolizję PROMIENIA plamy z pasem drogi (nie samego środka),
    // żeby duże plamy nie "wystawały" na szary asfalt.
    if (z + radius > PLOT6_ROAD_Z_MIN - 0.3 && z - radius < PLOT6_ROAD_Z_MAX + 0.3) continue;
    if (x - radius < PLOT6_X_MIN + 0.5 || x + radius > PLOT6_GROUND_X_MAX - 0.5) continue;
    if (z - radius < PLAY_Z_MIN + 0.5 || z + radius > PLAY_Z_MAX - 0.5) continue;
    const patch = new THREE.Mesh(new THREE.CircleGeometry(radius, 10), patchMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(x, 0.02, z);
    patch.receiveShadow = true;
    scene.add(patch);
    placed++;
  }

  // zima: plamy śniegu na trawie działki (z dala od drogi)
  const rngS = xmasRng(606);
  const snowGeos = [];
  for (let k = 0, tries = 0; k < 14 && tries < 300; tries++) {
    const rx = 1.2 + rngS() * 1.8, rz = 1.0 + rngS() * 1.6;
    const x = PLOT6_X_MIN + rx + 1 + rngS() * (groundWidth - 2 * rx - 2);
    const z = PLAY_Z_MIN + rz + 1 + rngS() * ((PLAY_Z_MAX - PLAY_Z_MIN) - 2 * rz - 2);
    if (z + rz > PLOT6_ROAD_Z_MIN - 0.4 && z - rz < PLOT6_ROAD_Z_MAX + 0.4) continue;
    snowGeos.push(xSnowGeo(xPlanar(new THREE.Vector3(x, 0.03, z), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)), rx, rz, 0.03, rngS));
    k++;
  }
  if (snowGeos.length) {
    const sm = new THREE.Mesh(xMerge(snowGeos), xSnowMat);
    sm.receiveShadow = true;
    scene.add(sm);
  }
}


// ============================================================================
// DROGA: szary pas na całą szerokość (X) działki, przesunięty od środka
// ============================================================================
function addPlot6Road() {
  const mat = toonMat(PLOT6_ROAD_COLOR);
  const roadWidth = PLOT6_GROUND_X_MAX - PLOT6_X_MIN;
  const roadCenterX = (PLOT6_X_MIN + PLOT6_GROUND_X_MAX) / 2;
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(roadWidth, PLOT6_ROAD_WIDTH),
    mat
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(roadCenterX, 0.015, PLOT6_ROAD_Z_CENTER);
  road.receiveShadow = true;
  scene.add(road);
}


// ============================================================================
// ŻYWOPŁOT: 3 boki (zachód + dwa boki dłuższe). Wschodnia granica otwarta.
// Zachodni bok ma przerwę tam, gdzie kończy się droga — wypełnia ją Lexus.
// ============================================================================
const HEDGE_MAT = toonMat(PLOT6_HEDGE_COLOR);
const HEDGE_HEIGHT = 1.6;
const HEDGE_THICKNESS = 1.0;
const HEDGE_SEGMENT_LEN = 2;

function buildHedgeSegment(x1, z1, x2, z2, opening) {
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(len / HEDGE_SEGMENT_LEN));
  const angle = Math.atan2(dz, dx);

  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    if (opening && t1 > opening.from && t0 < opening.to) continue;
    const midT = (t0 + t1) / 2;
    const segLen = len / n + 0.15;
    const bush = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, HEDGE_HEIGHT, HEDGE_THICKNESS),
      HEDGE_MAT
    );
    bush.position.set(x1 + dx * midT, HEDGE_HEIGHT / 2, z1 + dz * midT);
    bush.rotation.y = -angle;
    bush.castShadow = true;
    bush.receiveShadow = true;
    scene.add(bush);
  }

  if (!opening) {
    FARM_BLOCKERS.push({
      x1: Math.min(x1, x2) - HEDGE_THICKNESS / 2,
      x2: Math.max(x1, x2) + HEDGE_THICKNESS / 2,
      z1: Math.min(z1, z2) - HEDGE_THICKNESS / 2,
      z2: Math.max(z1, z2) + HEDGE_THICKNESS / 2,
    });
  }
}

function addPlot6Hedges() {
  const openFrom = (PLOT6_ROAD_Z_MIN - PLAY_Z_MIN) / (PLAY_Z_MAX - PLAY_Z_MIN);
  const openTo = (PLOT6_ROAD_Z_MAX - PLAY_Z_MIN) / (PLAY_Z_MAX - PLAY_Z_MIN);

  buildHedgeSegment(PLOT6_X_MIN, PLAY_Z_MIN, PLOT6_X_MIN, PLAY_Z_MAX, { from: openFrom, to: openTo });
  buildHedgeSegment(PLOT6_X_MIN, PLAY_Z_MIN, PLOT6_GROUND_X_MAX, PLAY_Z_MIN);
  buildHedgeSegment(PLOT6_X_MIN, ROAD_Z_MAX, PLOT6_GROUND_X_MAX, ROAD_Z_MAX);
  buildHedgeSegment(PLOT6_X_MIN, PLAY_Z_MIN, PLOT6_X_MIN, ROAD_Z_MAX, { from: openFrom, to: openTo });
}


// ============================================================================
// TEKSTURA PRZODU AUTA (canvas) — grill "spindle", reflektory, emblemat,
// dolny spojler. Rysowana na płasko i naklejona na przód nadwozia.
// ============================================================================
function makeLexusFrontTexture(plateWidth, plateHeight) {
  const aspect = (plateWidth || 1.75) / (plateHeight || 1.05);
  const h = 340;
  const w = Math.round(h * aspect);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // Tło = kolor nadwozia
  ctx.fillStyle = '#76787A';
  ctx.fillRect(0, 0, w, h);

  const gcx = w / 2;

  // ---- Dolny srebrny spojler/skid-plate (jak na zdjęciu — jasny, nie czarny) ----
  ctx.fillStyle = '#B9BBBD';
  ctx.beginPath();
  ctx.moveTo(gcx - w * 0.30, h - 34);
  ctx.lineTo(gcx + w * 0.30, h - 34);
  ctx.lineTo(gcx + w * 0.26, h);
  ctx.lineTo(gcx - w * 0.26, h);
  ctx.closePath();
  ctx.fill();

  // ---- Czarny pas zderzaka pod spojlerem i po bokach ----
  ctx.fillStyle = '#161616';
  ctx.fillRect(0, h - 60, w, 26);

  // ---- Grill "spindle" — szeroka góra, zwężenie w połowie ("talia"), a
  // NIŻEJ rozszerzenie do szerokiej, płaskiej podstawy (bez ponownego
  // zwężania do szpica) ----
  function grillePath() {
    ctx.beginPath();
    ctx.moveTo(gcx - w * 0.20, h * 0.06);   // góra-lewo (szeroko)
    ctx.lineTo(gcx + w * 0.20, h * 0.06);   // góra-prawo (szeroko)
    ctx.lineTo(gcx + w * 0.14, h * 0.20);   // ramię prawe, zwężające się
    ctx.lineTo(gcx + w * 0.07, h * 0.42);   // "talia" — najwęższy punkt (prawo)
    ctx.lineTo(gcx + w * 0.24, h * 0.80);   // szeroka, płaska podstawa (prawo)
    ctx.lineTo(gcx - w * 0.24, h * 0.80);   // szeroka, płaska podstawa (lewo)
    ctx.lineTo(gcx - w * 0.07, h * 0.42);   // "talia" (lewo)
    ctx.lineTo(gcx - w * 0.14, h * 0.20);   // ramię lewe
    ctx.closePath();
  }
  // chromowana ramka
  ctx.strokeStyle = '#D4D4D4';
  ctx.lineWidth = 5;
  grillePath();
  ctx.stroke();
  // czarne wnętrze grilla
  ctx.fillStyle = '#0E0E0E';
  grillePath();
  ctx.fill();

  // Siateczka w kształcie rombów (diamond mesh) — przycięta do kształtu grilla
  ctx.save();
  grillePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(85,85,85,0.95)';
  ctx.lineWidth = 1.5;
  const cell = 13;
  for (let gy = -20; gy < h + 20; gy += cell) {
    for (let gx = -20; gx < w + 20; gx += cell) {
      const offset = (Math.round(gy / cell) % 2) * (cell / 2);
      ctx.beginPath();
      ctx.moveTo(gx + offset, gy - cell / 2);
      ctx.lineTo(gx + offset + cell / 2, gy);
      ctx.lineTo(gx + offset, gy + cell / 2);
      ctx.lineTo(gx + offset - cell / 2, gy);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  // ---- Emblemat na grillu — ABSTRAKCYJNY, uproszczony (nie kopia logo marki) ----
  ctx.fillStyle = '#C9C9C9';
  ctx.beginPath();
  ctx.ellipse(gcx, h * 0.34, w * 0.042, h * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0E0E0E';
  ctx.beginPath();
  ctx.ellipse(gcx, h * 0.34, w * 0.033, h * 0.03, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#E4E4E4';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // ---- Reflektory: DWUCZĘŚCIOWE — cienka, skośna smuga DRL bliżej grilla +
  // większa, kanciasta lampa główna w rogu zderzaka (jak na zdjęciu) ----
  function drawHeadlight(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }

    // Cienka, PROSTOKĄTNA smuga DRL nad główną lampą
    ctx.fillStyle = '#161616';
    ctx.fillRect(w * 0.03, h * 0.18, w * 0.24, h * 0.05);
    ctx.strokeStyle = '#CFE6FF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.05, h * 0.255);
    ctx.lineTo(w * 0.25, h * 0.255);
    ctx.stroke();

    // Główna lampa — PROSTOKĄTNA, czarna obudowa (obniżona zgodnie ze wskazaniem)
    ctx.fillStyle = '#141414';
    ctx.fillRect(w * 0.03, h * 0.33, w * 0.24, h * 0.24);
    // klosz lampy (jasne wnętrze), lekko mniejszy prostokąt w środku
    ctx.fillStyle = '#E8F1FF';
    ctx.fillRect(w * 0.055, h * 0.355, w * 0.19, h * 0.19);
    // mały, ciemny "projektor" wewnątrz lampy
    ctx.fillStyle = '#1A2530';
    ctx.beginPath();
    ctx.ellipse(w * 0.15, h * 0.45, w * 0.028, w * 0.028, 0, 0, Math.PI * 2);
    ctx.fill();

    // Czarny, poziomy element pod lampą (dodatkowy pas — zgodnie ze
    // wskazaniem na screenie referencyjnym)
    ctx.fillStyle = '#141414';
    ctx.fillRect(w * 0.02, h * 0.59, w * 0.20, h * 0.045);
    ctx.restore();
  }
  drawHeadlight(false);
  drawHeadlight(true);

  // ---- Wloty powietrza w zderzaku — pionowe, kanciaste, z siateczką (dolne rogi) ----
  function drawIntake(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.fillStyle = '#0A0A0A';
    ctx.beginPath();
    ctx.moveTo(w * 0.03, h - 100);
    ctx.lineTo(w * 0.19, h - 94);
    ctx.lineTo(w * 0.17, h - 60);
    ctx.lineTo(w * 0.05, h - 60);
    ctx.closePath();
    ctx.fill();
    // pionowe żeberka wlotu
    ctx.strokeStyle = 'rgba(60,60,60,0.9)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      ctx.beginPath();
      ctx.moveTo(w * (0.03 + t * 0.15), h - 98);
      ctx.lineTo(w * (0.05 + t * 0.12), h - 62);
      ctx.stroke();
    }
    ctx.restore();
  }
  drawIntake(false);
  drawIntake(true);

  // ---- Chromowana listwa nad dolnym, srebrnym spojlerem ----
  ctx.strokeStyle = '#C9C9C9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h - 62);
  ctx.lineTo(w * 0.78, h - 62);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  return tex;
}


// ============================================================================
// LEXUS UX 250h — blokuje wylot drogi w przerwie zachodniego żywopłotu
// ============================================================================
const carBulbGeo = new THREE.SphereGeometry(0.03, 6, 5);
const carBaubleGeo = new THREE.SphereGeometry(0.05, 8, 6);
function buildLexusUX() {
  const car = new THREE.Group();

  // ---------- Wymiary auta ----------
  // Szerokość i wysokość ZACHOWANE z poprzedniej wersji (na życzenie) — reszta
  // kształtu przeprojektowana od zera na podstawie zdjęć referencyjnych
  // (przód/tył/bok Lexusa UX).
  const CAR_LEN = 6.4;
  const CAR_WIDTH = 4.15 * (2 / 3);
  const CAR_HEIGHT = 2.9; // ta sama całkowita wysokość co poprzednia wersja
  const halfLen = CAR_LEN / 2;
  const halfW = CAR_WIDTH / 2;

  const bodyMat = toonMat(0x76787A);       // szary lakier (na życzenie - jak dotychczasowy zderzak)
  const bodyMatDark = toonMat(0x9A9C9E);
  const claddingMat = toonMat(0x1C1C1C);   // czarne plastikowe nakładki (nadkola, progi, zderzaki)
  const glassMat = toonMat(0x141618); // czarne, przyciemnione szyby
  const blackMat = toonMat(0x141414);
  const chromeMat = toonMat(0xDCDCDC);
  const rearLightMat = toonMat(0xC0392B);

  // ---------- Nadwozie: dolna bryła (spójny "kręgosłup" na całą długość) ----------
  const bodyBottom = 0.35;
  const bodyTop = 1.95;
  const bodyH = bodyTop - bodyBottom;
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.86, bodyH, CAR_WIDTH), bodyMat);
  lowerBody.position.set(-CAR_LEN * 0.02, (bodyBottom + bodyTop) / 2, 0);
  car.add(lowerBody);

  const rocker = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.82, 0.3, CAR_WIDTH + 0.08), claddingMat);
  rocker.position.set(-CAR_LEN * 0.02, bodyBottom + 0.05, 0);
  car.add(rocker);

  // Cienka linia charakteru na progu (jasny akcent, jak na zdjęciu bocznym)
  const beltLine = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.78, 0.05, CAR_WIDTH + 0.06), bodyMatDark);
  beltLine.position.set(-CAR_LEN * 0.02, bodyBottom + bodyH * 0.62, 0);
  car.add(beltLine);

  // ---------- Maska (płaska, szeroka) — ZACHODZI na nadwozie (nie stoi nad
  // nim z przerwą) i sięga aż do zderzaka ----------
  const hoodTop = bodyTop + 0.32;
  const hood1 = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.4, hoodTop - (bodyTop - 0.3), CAR_WIDTH - 0.15), bodyMat);
  hood1.position.set(halfLen * 0.58, (hoodTop + (bodyTop - 0.3)) / 2, 0);
  car.add(hood1);
  const hood2 = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.16, hoodTop - (bodyTop - 0.1), CAR_WIDTH - 0.25), bodyMat);
  hood2.position.set(halfLen * 0.76, (hoodTop + (bodyTop - 0.1)) / 2 - 0.08, 0);
  car.add(hood2);

  // ---------- Mała, udekorowana choinka stojąca na masce ----------
  (function addHoodXmasTree() {
    const t = new THREE.Group();
    const potMat = toonMat(0xC62828);
    const trunkMat = toonMat(0x6B4A2F);
    const needleDark = toonMat(0x1F6B2E);
    const needleLight = toonMat(0x2E8B3F);
    const goldMat = toonMat(0xFFC145);
    const silverMat = toonMat(0xE8EEF5);
    // doniczka-stojak (czerwone pudełko ze złotą wstążką) i pień
    const pot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), potMat);
    pot.position.y = 0.09;
    t.add(pot);
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.1), goldMat);
    ribbon.position.y = 0.1;
    t.add(ribbon);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.25, 6), trunkMat);
    trunk.position.y = 0.3;
    t.add(trunk);
    // trzy piętra koron
    const tiers = [[0.42, 0.5, 0.45], [0.33, 0.45, 0.75], [0.22, 0.4, 1.02]];
    tiers.forEach(([r, h, y], i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), i % 2 ? needleLight : needleDark);
      cone.position.y = y;
      cone.castShadow = true;
      t.add(cone);
      // girlanda ze światełek wokół piętra (kolory jak na drzewach — migają razem z nimi)
      const n = 8 + i * -1;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + i * 0.5;
        const rr = r * 0.78;
        const bulb = new THREE.Mesh(carBulbGeo, treeLightMats[(k + i) % treeLightMats.length]);
        bulb.position.set(Math.cos(a) * rr, y - h * 0.18, Math.sin(a) * rr);
        t.add(bulb);
      }
      // bombki: złote i srebrne kuleczki na zewnętrznej stronie piętra
      [0.9, 2.4, 4.0].forEach((a0, k) => {
        const a = a0 + i * 1.3;
        const rr = r * 0.55;
        const ball = new THREE.Mesh(carBaubleGeo, k % 2 ? goldMat : (i % 2 ? silverMat : potMat));
        ball.position.set(Math.cos(a) * rr, y - h * 0.38, Math.sin(a) * rr);
        t.add(ball);
      });
    });
    // gwiazda na czubku
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), goldMat);
    star.position.y = 1.3;
    star.scale.set(1, 1, 0.5);
    t.add(star);
    t.position.set(halfLen * 0.6, hoodTop - 0.02, 0);
    car.add(t);
  })();

  // ---------- Kabina: cofnięta, "coupé-SUV" — ZACHODZI na nadwozie od dołu
  // (dach opada ku tyłowi) ----------
  const cabinBottom = bodyTop - 0.25;
  const roofTop = 2.8;
  const cabinFront = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.33, roofTop - cabinBottom, CAR_WIDTH - 0.35), bodyMat);
  cabinFront.position.set(CAR_LEN * 0.04, (roofTop + cabinBottom) / 2 + 0.05, 0);
  car.add(cabinFront);
  const cabinRear = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.26, roofTop - 0.3 - cabinBottom, CAR_WIDTH - 0.5), bodyMat);
  cabinRear.position.set(-CAR_LEN * 0.27, (roofTop - 0.3 + cabinBottom) / 2, 0);
  car.add(cabinRear);
  const cabinBaseY = cabinBottom; // referencja wysokości dla elementów kabiny poniżej

  // Pas szyb — jaśniejszy niż nadwozie, ale C-słupek (tylna część) czarny,
  // tworzy efekt "pływającego dachu" charakterystyczny dla zdjęcia bocznego
  const glassBand = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.46, roofTop - 0.15 - (cabinBottom + 0.15), CAR_WIDTH - 0.3), glassMat);
  glassBand.position.set(-CAR_LEN * 0.01, (roofTop - 0.15 + cabinBottom + 0.15) / 2 + 0.1, 0);
  car.add(glassBand);
  const cPillar = new THREE.Mesh(new THREE.BoxGeometry(CAR_LEN * 0.16, roofTop - 0.1 - cabinBottom, CAR_WIDTH - 0.3), blackMat);
  cPillar.position.set(-CAR_LEN * 0.30, (roofTop - 0.1 + cabinBottom) / 2 + 0.05, 0);
  car.add(cPillar);

  // Przednia szyba — trapezoidalna, mocno pochylona
  const wsHalfW = halfW - 0.15;
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(-wsHalfW, 0);
  windshieldShape.lineTo(wsHalfW, 0);
  windshieldShape.lineTo(wsHalfW * 0.62, 1.05);
  windshieldShape.lineTo(-wsHalfW * 0.62, 1.05);
  windshieldShape.closePath();
  const windshieldGeo = new THREE.ShapeGeometry(windshieldShape);
  const windshieldMat = new THREE.MeshToonMaterial({ color: 0x141618, gradientMap: toonGradient, side: THREE.DoubleSide });
  const windshield = new THREE.Mesh(windshieldGeo, windshieldMat);
  windshield.rotation.set(0, Math.PI / 2, 0);
  windshield.rotation.z = -1.2;
  windshield.position.set(CAR_LEN * 0.20, cabinBaseY + 0.05, 0);
  car.add(windshield);

  [-1, 1].forEach((sign) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15, 0.08), blackMat);
    pillar.position.set(CAR_LEN * 0.16, cabinBaseY + 0.5, sign * wsHalfW * 1.02);
    pillar.rotation.z = -0.58;
    car.add(pillar);
  });

  // Antenka "shark fin" na dachu
  const finGeo = new THREE.ConeGeometry(0.06, 0.16, 6);
  const fin = new THREE.Mesh(finGeo, blackMat);
  fin.rotation.z = -Math.PI / 2.4;
  fin.position.set(-CAR_LEN * 0.32, roofTop - 0.02, 0);
  car.add(fin);

  // ---------- Przód: zderzak (na PEŁNĄ wysokość nadwozia, żeby nie było
  // przerwy między progiem a maską) + spindle grill (canvas texture) ----------
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.3, bodyH + 0.35, CAR_WIDTH + 0.05), claddingMat);
  frontBumper.position.set(halfLen - 0.12, bodyBottom + (bodyH + 0.35) / 2 - 0.05, 0);
  car.add(frontBumper);

  const facePlateH = 1.9;
  const faceTex = makeLexusFrontTexture(CAR_WIDTH, facePlateH);
  const faceMat = new THREE.MeshToonMaterial({ map: faceTex, gradientMap: toonGradient });
  const facePlate = new THREE.Mesh(new THREE.PlaneGeometry(CAR_WIDTH, facePlateH), faceMat);
  facePlate.rotation.y = Math.PI / 2;
  facePlate.position.set(halfLen + 0.08, bodyBottom + (bodyH + 0.35) / 2 - 0.05, 0);
  car.add(facePlate);

  // ---------- Tył: zderzak (na pełną wysokość), dyfuzor, pasek LED (WYŻEJ,
  // na wysokości pasa szyb — sygnaturowy element z Twoich zdjęć), spojler ----------
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.25, CAR_WIDTH + 0.05), bodyMat);
  rearBumper.position.set(-halfLen + 0.12, bodyBottom + 0.62, 0);
  car.add(rearBumper);

  // Czarny dyfuzor dolny ze skosem (jak na zdjęciu tyłu)
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, CAR_WIDTH - 0.3), blackMat);
  diffuser.position.set(-halfLen + 0.15, bodyBottom + 0.1, 0);
  car.add(diffuser);
  // Małe, trójkątne odblaski w rogach zderzaka
  [-1, 1].forEach((sign) => {
    const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.32), rearLightMat);
    reflector.position.set(-halfLen + 0.16, bodyBottom + 0.12, sign * (halfW - 0.45));
    car.add(reflector);
  });

  // Charakterystyczny, CIĄGŁY pasek LED na całą szerokość tyłu — PODNIESIONY,
  // na wysokości dolnej krawędzi szyb (widoczny na zdjęciach 2 i 4)
  const lightBarY = cabinBottom + 0.05;
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, CAR_WIDTH - 0.12), rearLightMat);
  lightBar.position.set(-halfLen + 0.11, lightBarY, 0);
  car.add(lightBar);
  // Chromowana listwa tuż pod paskiem LED (jak na zdjęciu referencyjnym)
  const rearGarnish = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, CAR_WIDTH - 0.16), chromeMat);
  rearGarnish.position.set(-halfLen + 0.06, lightBarY - 0.2, 0);
  car.add(rearGarnish);
  // Grubsze "kubełki" lamp po bokach (tam gdzie pasek się poszerza w rogach,
  // lekko zawinięte na bok jak na zdjęciu)
  [-1, 1].forEach((sign) => {
    const lampPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.55), rearLightMat);
    lampPod.position.set(-halfLen + 0.09, lightBarY, sign * (halfW - 0.3));
    car.add(lampPod);
    const lampPodSide = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.1), rearLightMat);
    lampPodSide.position.set(-halfLen + 0.2, lightBarY, sign * (halfW - 0.06));
    car.add(lampPodSide);
  });

  // Napis/emblemat z tyłu — jasny, prostokątny akcent (bez marki/tekstu)
  const rearBadge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.4), chromeMat);
  rearBadge.position.set(-halfLen + 0.03, bodyBottom + 0.55, 0);
  car.add(rearBadge);

  // Mały spojler / listwa na krawędzi klapy bagażnika
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, CAR_WIDTH - 0.4), blackMat);
  spoiler.position.set(-halfLen + 0.55, roofTop - 0.05, 0);
  car.add(spoiler);

  // ---------- Lusterka (poziomy, opływowy kształt) ----------
  [-1, 1].forEach((sign) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.34), bodyMatDark);
    housing.position.set(CAR_LEN * 0.14, cabinBaseY - 0.18, sign * (halfW + 0.2));
    housing.rotation.y = sign * 0.3;
    car.add(housing);
    const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.26), chromeMat);
    mirrorGlass.position.set(CAR_LEN * 0.14 - sign * 0.09, cabinBaseY - 0.18, sign * (halfW + 0.2));
    mirrorGlass.rotation.y = sign * 0.3;
    car.add(mirrorGlass);
  });

  // ---------- Klamki drzwi — cienkie, ciemne akcenty na obu bokach ----------
  [-1, 1].forEach((sign) => {
    [0.02, -0.24].forEach((xFrac) => {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.03), blackMat);
      handle.position.set(CAR_LEN * xFrac, bodyBottom + bodyH * 0.72, sign * (halfW + 0.02));
      car.add(handle);
    });
  });

  // ---------- Koła ----------
  const wheelR = 0.75;
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.44, 20);
  const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.46, 12);
  const capGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.48, 10);
  const wheelXOff = halfLen - 1.2;
  const wheelZOff = halfW - 0.14;
  [[wheelXOff, wheelZOff], [wheelXOff, -wheelZOff], [-wheelXOff, wheelZOff], [-wheelXOff, -wheelZOff]].forEach(([x, z]) => {
    const tire = new THREE.Mesh(tireGeo, blackMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(x, wheelR, z);
    car.add(tire);
    const hub = new THREE.Mesh(hubGeo, chromeMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(x, wheelR, z);
    car.add(hub);
    const cap = new THREE.Mesh(capGeo, blackMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, wheelR, z);
    car.add(cap);
  });

  car.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // Pozycja: CAŁKOWICIE wewnątrz planszy, na drodze, tuż za przerwą w
  // żywopłocie. rotation.y = 0 => lokalny przód (+X) wskazuje wschód / w
  // stronę parkingu.
  const carFrontMargin = 0.4;
  car.position.set(PLOT6_X_MIN + halfLen + carFrontMargin, 0, PLOT6_ROAD_Z_CENTER);
  car.rotation.y = 0;

  scene.add(car);

  FARM_BLOCKERS.push({
    x1: PLOT6_X_MIN - 0.6,
    x2: PLOT6_X_MIN + carFrontMargin + CAR_LEN + 0.6,
    z1: PLOT6_ROAD_Z_MIN - 0.3,
    z2: PLOT6_ROAD_Z_MAX + 0.3,
  });
}


// ============================================================================
// PLAC ZABAW: huśtawki + domek na nóżkach ze zjeżdżalnią w stronę żywopłotu
// po stronie auta. Umieszczony w rogu bliżej parkingu, w szerszym pasie trawy.
// ============================================================================
const woodMat = toonMat(PLOT6_WOOD_COLOR);
const woodMatDark = toonMat(PLOT6_WOOD_COLOR_DARK);
const slideMat = toonMat(0xFFC145);

// Buduje belkę (walec) dokładnie między dwoma punktami 3D — używane dla nóg
// stojaka, żeby wszystko było fizycznie połączone (bez "rozjechanych" brył).
function strutBetween(p1, p2, radius, mat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const length = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, length, 8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).addScaledVector(dir, 0.5);
  const axis = new THREE.Vector3(0, 1, 0);
  mesh.quaternion.setFromUnitVectors(axis, dir.clone().normalize());
  mesh.castShadow = true;
  return mesh;
}

// Rejestr elementów placu zabaw — potrzebny, żeby dało się go rozebrać (zadanie 2).
const PLAYGROUND = { groups: [], blockers: [] };

function buildSwingSet(cx, cz) {
  const group = new THREE.Group();
  const apexHeight = 2.2;   // wysokość punktu, w którym schodzą się nogi stojaka
  const legBaseSpread = 0.85; // rozstaw nóg u podstawy (w osi Z)
  const frameLen = 3.0;       // odległość między dwoma stojakami (A-ramami)

  // Dwa stojaki w kształcie litery A, każdy zbudowany z dwóch nóg schodzących
  // się w jednym punkcie (apex) na górze — tam mocuje się belka.
  const apexPoints = [];
  [-frameLen / 2, frameLen / 2].forEach((xOff) => {
    const apex = new THREE.Vector3(xOff, apexHeight, 0);
    const baseA = new THREE.Vector3(xOff, 0, legBaseSpread);
    const baseB = new THREE.Vector3(xOff, 0, -legBaseSpread);
    group.add(strutBetween(apex, baseA, 0.09, woodMat));
    group.add(strutBetween(apex, baseB, 0.09, woodMat));
    // pozioma belka u podstawy (stabilizacja) — łączy obie stopy nogi
    group.add(strutBetween(baseA, baseB, 0.07, woodMatDark));
    apexPoints.push(apex);
  });

  // Górna belka łącząca oba stojaki (na niej wiszą huśtawki)
  group.add(strutBetween(apexPoints[0], apexPoints[1], 0.11, woodMat));

  // Dwie pojedyncze huśtawki (deska na łańcuchach), zawieszone na górnej belce
  [-0.85, 0.85].forEach((xOff) => {
    const seatY = apexHeight - 1.3;
    const topPoint = new THREE.Vector3(xOff, apexHeight, 0);
    [-0.16, 0.16].forEach((zOff) => {
      const seatAttach = new THREE.Vector3(xOff, seatY + 0.03, zOff);
      group.add(strutBetween(topPoint, seatAttach, 0.02, woodMatDark));
    });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.24), woodMatDark);
    seat.position.set(xOff, seatY, 0);
    seat.castShadow = true;
    group.add(seat);
  });

  group.position.set(cx, 0, cz);
  scene.add(group);

  FARM_BLOCKERS.push({
    x1: cx - frameLen / 2 - 0.3,
    x2: cx + frameLen / 2 + 0.3,
    z1: cz - legBaseSpread - 0.2,
    z2: cz + legBaseSpread + 0.2,
  });
  PLAYGROUND.groups.push(group);
  PLAYGROUND.blockers.push(FARM_BLOCKERS[FARM_BLOCKERS.length - 1]);
}

function buildPlayhouse(cx, cz, slideTowardMinX) {
  const group = new THREE.Group();

  const legHeight = 1.55;
  const platformSize = 2.0;
  const wallHeight = 1.05;
  const roofHeight = 0.55;

  const legGeo = new THREE.CylinderGeometry(0.09, 0.09, legHeight, 8);
  [-1, 1].forEach((xs) => {
    [-1, 1].forEach((zs) => {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(xs * (platformSize / 2 - 0.12), legHeight / 2, zs * (platformSize / 2 - 0.12));
      leg.castShadow = true;
      group.add(leg);
    });
  });

  const platform = new THREE.Mesh(new THREE.BoxGeometry(platformSize, 0.14, platformSize), woodMatDark);
  platform.position.set(0, legHeight + 0.07, 0);
  platform.castShadow = true;
  platform.receiveShadow = true;
  group.add(platform);

  const wallBaseY = legHeight + 0.14;
  const wallThickness = 0.08;

  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(platformSize, wallHeight, wallThickness), woodMat);
  wallBack.position.set(0, wallBaseY + wallHeight / 2, -platformSize / 2 + wallThickness / 2);
  group.add(wallBack);

  [-1, 1].forEach((xs) => {
    const wallSide = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, wallHeight, platformSize), woodMat);
    wallSide.position.set(xs * (platformSize / 2 - wallThickness / 2), wallBaseY + wallHeight / 2, 0);
    group.add(wallSide);
  });

  const doorWidth = 0.7;
  const sideWallLen = (platformSize - doorWidth) / 2;
  [-1, 1].forEach((sign) => {
    const wallFrontPart = new THREE.Mesh(new THREE.BoxGeometry(sideWallLen, wallHeight, wallThickness), woodMat);
    wallFrontPart.position.set(sign * (doorWidth / 2 + sideWallLen / 2), wallBaseY + wallHeight / 2, platformSize / 2 - wallThickness / 2);
    group.add(wallFrontPart);
  });

  const window1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.02), toonMat(0xBFD9E8));
  window1.position.set(0, wallBaseY + wallHeight * 0.6, -platformSize / 2 + 0.05);
  group.add(window1);

  const roofPanelW = platformSize / 2 + 0.35;
  const roofPanelLen = Math.sqrt(roofPanelW * roofPanelW + roofHeight * roofHeight);
  const roofAngle = Math.atan2(roofHeight, roofPanelW);
  [-1, 1].forEach((sign) => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(platformSize + 0.3, 0.07, roofPanelLen), woodMatDark);
    panel.position.set(0, wallBaseY + wallHeight + roofHeight / 2, sign * (roofPanelW / 4));
    panel.rotation.x = sign * roofAngle;
    panel.castShadow = true;
    group.add(panel);
  });

  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(doorWidth, 0.12, 0.32), woodMatDark);
    step.position.set(0, 0.12 + i * 0.42, platformSize / 2 + 0.2 + (2 - i) * 0.32);
    group.add(step);
  }

  const slideDir = slideTowardMinX ? -1 : 1;
  const slideLen = 2.6;
  const slideDrop = wallBaseY - 0.1;
  const slideAngle = Math.atan2(slideDrop, slideLen);
  const slide = new THREE.Mesh(new THREE.BoxGeometry(slideLen / Math.cos(slideAngle), 0.06, 0.55), slideMat);
  slide.position.set(slideDir * (platformSize / 2 + (slideLen / 2) * Math.cos(slideAngle)), wallBaseY - (slideDrop / 2) + 0.05, 0);
  slide.rotation.z = -slideDir * slideAngle;
  slide.castShadow = true;
  group.add(slide);

  [-0.26, 0.26].forEach((zOff) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(slideLen / Math.cos(slideAngle), 0.14, 0.03), slideMat);
    rail.position.set(slideDir * (platformSize / 2 + (slideLen / 2) * Math.cos(slideAngle)), wallBaseY - (slideDrop / 2) + 0.11, zOff);
    rail.rotation.z = -slideDir * slideAngle;
    group.add(rail);
  });

  group.position.set(cx, 0, cz);
  scene.add(group);

  FARM_BLOCKERS.push({
    x1: cx - platformSize / 2 - 0.15,
    x2: cx + platformSize / 2 + 0.15,
    z1: cz - platformSize / 2 - 0.15,
    z2: cz + platformSize / 2 + 0.15,
  });
  PLAYGROUND.groups.push(group);
  PLAYGROUND.blockers.push(FARM_BLOCKERS[FARM_BLOCKERS.length - 1]);
}

function addPlot6Playground() {
  // Wybór pasa trawy: odwrócony względem poprzedniej wersji (był po złej
  // stronie drogi) — teraz świadomie bierzemy przeciwny pas.
  const useStripB = PLOT6_GRASS_STRIP_B_WIDTH < PLOT6_GRASS_STRIP_A_WIDTH;
  const stripCenterZ = useStripB
    ? (PLOT6_ROAD_Z_MAX + PLAY_Z_MAX) / 2
    : (PLAY_Z_MIN + PLOT6_ROAD_Z_MIN) / 2;

  const marginFromParkingEdge = HOUSE_LENGTH / 2; // ślepa ściana (GARAŻ) dotyka dokładnie granicy z parkingiem
  const houseX = PLOT6_X_MAX - marginFromParkingEdge;

  // Zjeżdżalnia domku wychodzi w stronę zachodniego żywopłotu (mniejsze X,
  // strona auta) — więc huśtawki stawiamy po PRZECIWNEJ stronie domku
  // (w stronę parkingu, większe X), żeby zjeżdżalnia w nie nie "wjeżdżała".
  // Odstęp dobrany tak, żeby huśtawki mieściły się w granicach planszy
  // (nie wchodziły na teren parkingu) i nie stykały się z domkiem.
  const swingX = houseX + 3.5;

  buildPlayhouse(houseX, stripCenterZ, true);
  buildSwingSet(swingX, stripCenterZ);
}


// ============================================================================
// ŻÓŁTY DOM — po przeciwnej stronie drogi niż plac zabaw, z odstępem trawy
// od drogi, blisko krańca planszy od strony parkingu (tak jak w inspiracji).
// ============================================================================
// UWAGA: ta sekcja PONOWNIE WYKORZYSTUJE dwie funkcje pomocnicze, które już
// istnieją w game.js (użyte przy budynku na plansza-4) — NIE trzeba ich
// definiować drugi raz, o ile ten plik jest wklejony PO ich deklaracji:
//   - createGableWing(width, length, wallHeight, pitchDeg, wallColor, roofColor, doorSize)
//   - createLeanToWing(width, length, innerHeight, pitchDeg, wallColor, roofColor, innerSide, doorSize)
// (Jeśli testujesz TYLKO ten plik w oderwaniu od game.js — np. we własnym
// podglądzie HTML — dopisz kopie tych dwóch funkcji przed wczytaniem tego pliku.)
//
// Kształt dachu: dwa bliźniacze szczyty (dwuspadowe "skrzydła" side-by-side,
// każde z własną kalenicą wzdłuż osi Z) — dają charakterystyczny, złamany
// dach z podwójnym trójkątem widoczny od frontu/tyłu, tak jak na zdjęciu
// inspiracji. Dodatkowo mniejsza, niższa dobudówka z boku (jednospadowy dach).

// Kształt dachu (poprawiony po szkicach): JEDNA, ciągła kalenica na stałej
// wysokości, biegnąca przez całą długość budynku (długa oś = Z, "w głąb"
// działki, od strony drogi). Od strony drogi budynek kończy się dużym
// naczółkiem/facjatą sięgającą PEŁNEJ wysokości tej kalenicy (to zwykły
// gable-end elongowanej bryły — createGableWing daje to "za darmo"). Po
// obu bokach głównej połaci wystają mniejsze, niższe lukarny (po 3 z każdej
// strony, symetrycznie) — budowane jako osobne, małe "skrzydła" doczepione
// prostopadle do głównej kalenicy.

const HOUSE_WIDTH = 10;          // szerokość (w poprzek kalenicy, oś X)
const HOUSE_LENGTH = 19;         // długość (wzdłuż kalenicy, oś Z — "w głąb" od drogi)
const HOUSE_WALL_HEIGHT = 7.5 * 0.75; // obniżone o 25% na życzenie (dach/lukarny bez zmian kształtu)
const HOUSE_PITCH_DEG = 30;      // stromy, "mieszkalny" dach
const HOUSE_WALL_COLOR = 0xE8C34A; // żółty
const HOUSE_ROOF_COLOR = 0x9C3A2C; // czerwono-bordowy dach
const HOUSE_FOUNDATION_H = 0.5;    // niski, betonowy cokół pod całym domem

const DORMER_WIDTH = 2.4;   // szerokość MAŁYCH lukarn (rozmiar bez zmian)
const DORMER_PROJECTION = 4.6;        // WYDŁUŻONA kalenica lukarny — wchodzi teraz głęboko w połać główną
                                       // (front i tak zawsze wypadnie dokładnie na ścianie — patrz wzór niżej)
const DORMER_WALL_HEIGHT = 2.6 * 0.75; // ścianki obniżone o 25% (daszek/kąt bez zmian)
const DORMER_PITCH_DEG = 32;
// Dwie MAŁE lukarny — przesunięte głębiej w stronę tylnej (krótszej) ściany
// (dalej od frontu niż poprzednio), odstęp między nimi zachowany (4.5, tak
// jak było: 1.0 i -3.5 -> teraz -2.0 i -6.5).
const SMALL_DORMER_Z_POSITIONS = [-2.0, -6.5];

// Duża, POPRZECZNA kalenica na całą szerokość budynku (zamiast dwóch
// osobnych "wypustek" po bokach) — krzyżuje się z główną kalenicą dokładnie
// w miejscu, gdzie ta jest teraz skrócona (CROSS_RIDGE_Z).
const CROSS_RIDGE_Z = 6.0;           // gdzie kalenica główna się kończy / kalenica poprzeczna krzyżuje
const CROSS_GABLE_PITCH_DEG = HOUSE_PITCH_DEG; // ten sam kąt co główny dach — czyste połączenie kalenic
const CROSS_GABLE_OVERHANG = 1.0;    // ile wystaje poza boczne ściany (okap), po 0.5 na stronę

function buildYellowHouse() {
  const group = new THREE.Group();

  // ---------- Fundament / cokół ----------
  const foundationMat = toonMat(0xC7C6C0);
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(HOUSE_WIDTH + 0.4, HOUSE_FOUNDATION_H, HOUSE_LENGTH + 0.4),
    foundationMat
  );
  foundation.position.set(0, HOUSE_FOUNDATION_H / 2, 0);
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  group.add(foundation);

  const houseBody = new THREE.Group();
  houseBody.position.y = HOUSE_FOUNDATION_H;
  group.add(houseBody);

  // ---------- Główna bryła: kalenica SKRÓCONA — kończy się dokładnie w
  // miejscu, gdzie krzyżuje się z poprzeczną kalenicą (CROSS_RIDGE_Z), a NIE
  // sięga już do samego frontu. Front budynku (od strony drogi) przejmuje
  // teraz poprzeczna kalenica (patrz niżej). ----------
  const mainWingLength = CROSS_RIDGE_Z + HOUSE_LENGTH / 2; // od tyłu (-L/2) do punktu przecięcia
  const mainWingCenterZ = (CROSS_RIDGE_Z - HOUSE_LENGTH / 2) / 2;
  const mainWing = createGableWing(HOUSE_WIDTH, mainWingLength, HOUSE_WALL_HEIGHT, HOUSE_PITCH_DEG, HOUSE_WALL_COLOR, HOUSE_ROOF_COLOR, null);
  mainWing.position.z = mainWingCenterZ;
  // Dekoracje: okap pomijamy przy poprzecznej kalenicy i płetwach ściennych (z > 2 m od środka frontu),
  // śnieg leży tylko w przerwach między lukarnami
  xmasGable(mainWing, { width: HOUSE_WIDTH, length: mainWingLength, wallHeight: HOUSE_WALL_HEIGHT, pitchDeg: HOUSE_PITCH_DEG,
    rakes: [-1], seed: 71,
    eave: { z0: -9.2 - mainWingCenterZ, z1: 2.0 - mainWingCenterZ },
    snow: { rxMax: 0.9, count: 1, bands: [[-9.2 - mainWingCenterZ, -7.9 - mainWingCenterZ, 0.55], [-5.1 - mainWingCenterZ, -3.4 - mainWingCenterZ, 0.7], [-0.5 - mainWingCenterZ, 2.2 - mainWingCenterZ, 0.9]] } });
  houseBody.add(mainWing);

  const eaveY = HOUSE_WALL_HEIGHT;
  const mainRise = (HOUSE_WIDTH / 2) * Math.tan(HOUSE_PITCH_DEG * Math.PI / 180);
  const mainRidgeY = eaveY + mainRise;

  // ---------- Dwie MAŁE lukarny — front (ścianka zewnętrzna, ta widoczna)
  // zlicowany dokładnie ze ścianą domu (nie wystaje na zewnątrz), a kalenica
  // wydłużona w głąb, żeby realnie wchodziła w główną połać. ----------
  SMALL_DORMER_Z_POSITIONS.forEach((z0) => {
    [-1, 1].forEach((side) => {
      const dormer = createGableWing(DORMER_WIDTH, DORMER_PROJECTION, DORMER_WALL_HEIGHT, DORMER_PITCH_DEG, HOUSE_WALL_COLOR, HOUSE_ROOF_COLOR, null);
      dormer.rotation.y = Math.PI / 2;
      // Front lukarny (zewnętrzny gable-end) ma wypaść dokładnie na linii
      // ściany (side*HOUSE_WIDTH/2). Ponieważ gable-end po rotacji siedzi
      // przy world x = position.x + side*(DORMER_PROJECTION/2), środek
      // lukarny cofamy o połowę projekcji względem linii ściany.
      const dormerX = side * (HOUSE_WIDTH / 2 - DORMER_PROJECTION / 2);
      dormer.position.set(dormerX, eaveY, z0);
      houseBody.add(dormer);

      // Standardowe okno na froncie lukarny — brązowa rama + błękitna szyba.
      // Dodane jako dziecko `dormer`, w TYM SAMYM lokalnym układzie co
      // wewnętrzny gable-end (z = +DORMER_PROJECTION/2), więc automatycznie
      // dziedziczy obrót całej lukarny (nie trzeba nic dodatkowo liczyć).
      const winW = DORMER_WIDTH * 0.5, winH = DORMER_WALL_HEIGHT * 0.55;
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), new THREE.MeshToonMaterial({ color: 0x6B4A2F, gradientMap: toonGradient, side: THREE.DoubleSide }));
      frame.position.set(0, DORMER_WALL_HEIGHT * 0.5, side * (DORMER_PROJECTION / 2 + 0.02));
      dormer.add(frame);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW * 0.8, winH * 0.8), new THREE.MeshToonMaterial({ color: 0x9FD3E8, gradientMap: toonGradient, side: THREE.DoubleSide }));
      glass.position.set(0, DORMER_WALL_HEIGHT * 0.5, side * (DORMER_PROJECTION / 2 + 0.03));
      dormer.add(glass);
    });
  });

  // ---------- Dobudowana ściana pod dużą, poprzeczną kalenicą ----------
  // Gdy skróciliśmy główną bryłę do CROSS_RIDGE_Z, fragment budynku od tego
  // punktu aż do frontu (+HOUSE_LENGTH/2) został bez ścian pod dachem —
  // dach "wisiał" w powietrzu. Domykamy tę przestrzeń pełnowymiarową ścianą
  // (taka sama wysokość jak reszta budynku), nie ruszając samych lukarn/dachu.
  const frontFillLen = HOUSE_LENGTH / 2 - CROSS_RIDGE_Z;
  const frontFillWall = new THREE.Mesh(
    new THREE.BoxGeometry(HOUSE_WIDTH, HOUSE_WALL_HEIGHT, frontFillLen),
    toonMat(HOUSE_WALL_COLOR)
  );
  frontFillWall.position.set(0, HOUSE_WALL_HEIGHT / 2, CROSS_RIDGE_Z + frontFillLen / 2);
  frontFillWall.castShadow = true;
  frontFillWall.receiveShadow = true;
  houseBody.add(frontFillWall);

  // ---------- Poprzeczna kalenica (dawne "duże lukarny" połączone w jedną
  // ciągłą całość na pełną szerokość budynku) — jej własna kalenica
  // krzyżuje się z główną DOKŁADNIE na wysokości mainRidgeY, w punkcie
  // CROSS_RIDGE_Z. Sięga od tego punktu aż po front budynku (+HOUSE_LENGTH/2),
  // czyli to ONA tworzy duży trójkąt widoczny od strony drogi. ----------
  const crossReach = HOUSE_LENGTH / 2 - CROSS_RIDGE_Z; // jak daleko do przodu (od punktu przecięcia do frontu)
  const crossGableWidthParam = crossReach * 2;          // symetryczny gable — tyle samo "do tyłu" (nakłada się na główny dach, bez znaczenia wizualnie)
  const crossHalfW = crossGableWidthParam / 2;
  const crossRise = crossHalfW * Math.tan(CROSS_GABLE_PITCH_DEG * Math.PI / 180);
  const crossWallHeight = Math.max(0.3, mainRidgeY - eaveY - crossRise); // tak, żeby kalenica trafiła dokładnie w mainRidgeY

  const crossGable = createGableWing(
    crossGableWidthParam,
    HOUSE_WIDTH + CROSS_GABLE_OVERHANG,
    crossWallHeight,
    CROSS_GABLE_PITCH_DEG,
    HOUSE_WALL_COLOR,
    HOUSE_ROOF_COLOR,
    null
  );
  crossGable.rotation.y = Math.PI / 2; // kalenica poprzeczna: teraz biegnie wzdłuż światowego X (w poprzek budynku)
  crossGable.position.set(0, eaveY, CROSS_RIDGE_Z);
  houseBody.add(crossGable);
  // lampki: okap od strony drogi (przednia połać z panelami — bez śniegu, żeby nie zasłaniać paneli) + oba szczyty boczne
  xmasGable(crossGable, { width: crossGableWidthParam, length: HOUSE_WIDTH + CROSS_GABLE_OVERHANG, wallHeight: crossWallHeight,
    pitchDeg: CROSS_GABLE_PITCH_DEG, rakes: [-1, 1], seed: 73,
    eave: { z0: -4.8, z1: 4.8, sides: [-1] } });

  // ---------- Panele fotowoltaiczne na przedniej połaci (ta od strony drogi) ----------
  // Dodane jako dzieci `crossGable`, w JEGO lokalnym układzie WEWNĘTRZNYM
  // (przed jego własną rotacją o 90°) — czyli dokładnie tak jak roofLeft w
  // createGableWing: lokalny x ujemny = ta połać, po rotacji trafia do przodu.
  const pvPitchRad = CROSS_GABLE_PITCH_DEG * Math.PI / 180;
  const pvMat = toonMat(0x1B2A4A);
  const pvFrameMat = toonMat(0x7A7A7A);
  const pvCols = 4, pvRows = 2;
  const pvMarginT = 0.14; // margines od kalenicy i okapu (ułamek 0..1 długości połaci)
  const pvSpanZ = (HOUSE_WIDTH + CROSS_GABLE_OVERHANG) * 0.62; // ile z szerokości zajmuje pole paneli
  for (let r = 0; r < pvRows; r++) {
    const t = pvMarginT + (r + 0.5) / pvRows * (1 - 2 * pvMarginT);
    const px = -t * crossHalfW;               // wzdłuż połaci: 0=kalenica, -crossHalfW=okap
    const py = crossWallHeight + crossRise * (1 - t) + 0.05; // mały offset nad połacią
    for (let c = 0; c < pvCols; c++) {
      const cz = (c + 0.5) / pvCols * pvSpanZ - pvSpanZ / 2;
      const panelW = crossRise > 0 ? (crossHalfW * (1 - 2 * pvMarginT) / pvRows) * 0.85 : 0.8;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.04, pvSpanZ / pvCols - 0.06), pvMat);
      panel.position.set(px, py, cz);
      panel.rotation.z = pvPitchRad;
      crossGable.add(panel);
    }
  }
  // cienka, jasna ramka wokół całego pola paneli (kosmetyka)
  const pvFieldFrame = new THREE.Mesh(
    new THREE.BoxGeometry(crossHalfW * (1 - 2 * pvMarginT) + 0.1, 0.02, pvSpanZ + 0.1),
    pvFrameMat
  );
  pvFieldFrame.position.set(-0.5 * crossHalfW, crossWallHeight + crossRise * 0.5 - 0.02, 0);
  pvFieldFrame.rotation.z = pvPitchRad;
  crossGable.add(pvFieldFrame);

  // Ściany pod wystającym okapem dużej kalenicy poprzecznej — ta wystaje
  // (CROSS_GABLE_OVERHANG) poza szerokość głównej bryły (HOUSE_WIDTH), więc
  // ten pasek okapu wisiał w powietrzu bez ściany pod spodem. Dobudowujemy
  // wąskie "płetwy" ścienne dokładnie pod całym zasięgiem tej kalenicy
  // (nie ruszając samej lukarny/dachu).
  const overhangFinWidth = CROSS_GABLE_OVERHANG / 2;
  const overhangSpanZ = crossGableWidthParam; // pełny zasięg kalenicy poprzecznej wzdłuż Z
  [-1, 1].forEach((side) => {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(overhangFinWidth, HOUSE_WALL_HEIGHT, overhangSpanZ),
      toonMat(HOUSE_WALL_COLOR)
    );
    fin.position.set(side * (HOUSE_WIDTH / 2 + overhangFinWidth / 2), HOUSE_WALL_HEIGHT / 2, CROSS_RIDGE_Z);
    fin.castShadow = true;
    fin.receiveShadow = true;
    houseBody.add(fin);
  });

  // Schodki przy wejściu — usunięte na życzenie (portyk niżej ma własne).

  // ---------- Portyk przy wejściu: dach dwuspadowy, szare słupy, żółta
  // ścianka szczytowa (jak dom), szare schody na 3 otwartych bokach ----------
  (function buildPorch() {
    const pWidth = 3.6;   // rozstaw słupów / szerokość dachu (lokalnie oś X)
    const pDepth = 2.6;   // jak daleko portyk wystaje od ściany (lokalnie oś Z)
    const pEaveH = 3.1;
    const pPitchDeg = 26;
    const halfW = pWidth / 2;
    const pitchRad = pPitchDeg * Math.PI / 180;
    const rise = halfW * Math.tan(pitchRad);
    const slopeLen = Math.sqrt(halfW * halfW + rise * rise);

    const postMat = toonMat(0x9A9A94);
    const stepMat = toonMat(0xB7B6B0);
    const roofMat = toonMat(HOUSE_ROOF_COLOR);
    const gableMat = new THREE.MeshToonMaterial({ color: HOUSE_WALL_COLOR, gradientMap: toonGradient, side: THREE.DoubleSide });

    const porch = new THREE.Group();

    // Słupy — tylko 2, na zewnętrznym końcu (tam gdzie zaczynają się schody)
    const postGeo = new THREE.CylinderGeometry(0.13, 0.13, pEaveH, 10);
    const outerPz = pDepth / 2 - 0.3;
    [-1, 1].forEach((xs) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(xs * (halfW - 0.2), pEaveH / 2, outerPz);
      post.castShadow = true;
      porch.add(post);
    });

    // Dach dwuspadowy — ta sama matematyka co przy głównym dachu (createGableWing)
    const roofGeo = new THREE.BoxGeometry(slopeLen, 0.08, pDepth + 0.5);
    const roofLeft = new THREE.Mesh(roofGeo, roofMat);
    roofLeft.position.set(-halfW / 2, pEaveH + rise / 2, 0);
    roofLeft.rotation.z = pitchRad;
    roofLeft.castShadow = true;
    porch.add(roofLeft);
    const roofRight = new THREE.Mesh(roofGeo, roofMat);
    roofRight.position.set(halfW / 2, pEaveH + rise / 2, 0);
    roofRight.rotation.z = -pitchRad;
    roofRight.castShadow = true;
    porch.add(roofRight);

    // Szczytowa ścianka (żółta, jak dom) na zewnętrznym, widocznym końcu
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfW, 0);
    gableShape.lineTo(halfW, 0);
    gableShape.lineTo(0, rise);
    gableShape.lineTo(-halfW, 0);
    const gableFront = new THREE.Mesh(new THREE.ShapeGeometry(gableShape), gableMat);
    gableFront.position.set(0, pEaveH, pDepth / 2);
    gableFront.castShadow = true;
    porch.add(gableFront);

    // Schodki (szare) na 3 otwartych bokach — od gruntu (lokalnie
    // y = -HOUSE_FOUNDATION_H) do poziomu podłogi portyku (y=0)
    const stepCount = 3, stepDepth = 0.4, stepH = HOUSE_FOUNDATION_H / stepCount;
    function addStepRow(getPos, getGeo) {
      for (let i = 0; i < stepCount; i++) {
        const step = new THREE.Mesh(getGeo(), stepMat);
        step.position.copy(getPos(i));
        step.castShadow = true;
        step.receiveShadow = true;
        porch.add(step);
      }
    }
    // Przód (zewnętrzny, otwarty koniec)
    addStepRow(
      (i) => new THREE.Vector3(0, -HOUSE_FOUNDATION_H + stepH * (i + 0.5), pDepth / 2 + 0.2 + (stepCount - i - 0.5) * stepDepth),
      () => new THREE.BoxGeometry(pWidth - 0.4, stepH, stepDepth)
    );
    // Lewy bok
    addStepRow(
      (i) => new THREE.Vector3(-halfW - 0.2 - (stepCount - i - 0.5) * stepDepth, -HOUSE_FOUNDATION_H + stepH * (i + 0.5), 0),
      () => new THREE.BoxGeometry(stepDepth, stepH, pDepth - 0.4)
    );
    // Prawy bok
    addStepRow(
      (i) => new THREE.Vector3(halfW + 0.2 + (stepCount - i - 0.5) * stepDepth, -HOUSE_FOUNDATION_H + stepH * (i + 0.5), 0),
      () => new THREE.BoxGeometry(stepDepth, stepH, pDepth - 0.4)
    );

    // Płaski, szary spocznik łączący wszystkie 3 schody w jedną całość
    const sideReach = stepCount * stepDepth + 0.2;
    const landingW = pWidth + 2 * sideReach;
    const landingD = pDepth + sideReach + 0.2;
    const landing = new THREE.Mesh(new THREE.BoxGeometry(landingW, 0.1, landingD), stepMat);
    landing.position.set(0, -HOUSE_FOUNDATION_H + 0.05, -pDepth / 2 + landingD / 2);
    landing.receiveShadow = true;
    landing.castShadow = true;
    porch.add(landing);

    // Rzutuje portyk na zewnątrz ściany (lokalny Z -> światowy X po tej rotacji).
    // Wewnętrzny koniec (przy ścianie) ląduje dokładnie na linii ściany domu.
    houseBody.userData.porch = porch;
    // Dekoracje portyku: lampki na okapach i froncie dachu, śnieg, girlandy z lampkami na słupach
    xmasGable(porch, { width: pWidth, length: pDepth, wallHeight: pEaveH, pitchDeg: pPitchDeg, over: 0.25, thick: 0.08,
      rakes: [1], seed: 77, eave: { z0: -pDepth / 2 + 0.2, z1: pDepth / 2 + 0.2 },
      snow: { rxMax: 0.4, count: 1, bands: [[-0.8, 0.8, 0.45]] } });
    [-1, 1].forEach((xs) => xmasPostGarland(porch, xs * (halfW - 0.2), outerPz, 0.25, pEaveH - 0.2, 0.13));
    porch.rotation.y = Math.PI / 2;
    porch.position.set(HOUSE_WIDTH / 2 + pDepth / 2 + 0.3, 0, 4.4);
    houseBody.add(porch);
  })();

  // ---------- Drzwi wejściowe — brązowe, pojedyncze, na środku ściany pod
  // portykiem. Pełna bryła 3D (nie płaszczyzna) + jasna rama + klamka —
  // maksymalnie odporne na jakiekolwiek problemy z widocznością/normalną. ----------
  const doorFrameMat = toonMat(0xEDE6D6);
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 1.05), doorFrameMat);
  doorFrame.position.set(HOUSE_WIDTH / 2 + 0.58, 1.13, 4.4);
  doorFrame.castShadow = true;
  houseBody.add(doorFrame);

  const doorMat = toonMat(0x6B4A2F);
  const frontDoor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.05, 0.9), doorMat);
  frontDoor.position.set(HOUSE_WIDTH / 2 + 0.67, 1.05, 4.4);
  frontDoor.castShadow = true;
  houseBody.add(frontDoor);
  // wieniec na drzwiach wejściowych (drzwi patrzą w +X; zewnętrzna powierzchnia drzwi: x = HOUSE_WIDTH/2 + 0.72)
  (function () {
    const tube = 0.06, R = 0.28;
    const w = xmasWreath(R, tube, true);
    w.rotation.y = Math.PI / 2;
    w.position.set(HOUSE_WIDTH / 2 + 0.72 + 0.01 + tube, 1.5, 4.4);
    houseBody.add(w);
  })();

  const doorHandleMat = toonMat(0xD9C24A);
  const doorHandle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), doorHandleMat);
  doorHandle.position.set(HOUSE_WIDTH / 2 + 0.73, 1.0, 4.4 + 0.32);
  houseBody.add(doorHandle);

  // ---------- Pomocnicza funkcja: standardowe okno wprost na ścianie
  // (brązowa rama + błękitna szyba, DoubleSide — widoczne z obu stron) ----------
  function addWallWindow(px, pz, w, h, y) {
    const frameMat = new THREE.MeshToonMaterial({ color: 0x6B4A2F, gradientMap: toonGradient, side: THREE.DoubleSide });
    const glassMat = new THREE.MeshToonMaterial({ color: 0x9FD3E8, gradientMap: toonGradient, side: THREE.DoubleSide });
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(w, h), frameMat);
    frame.rotation.y = Math.PI / 2;
    frame.position.set(px, y, pz);
    houseBody.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.8), glassMat);
    glass.rotation.y = Math.PI / 2;
    glass.position.set(px + (px > 0 ? 0.01 : -0.01), y, pz);
    houseBody.add(glass);
  }

  // Dwa okna na ścianie frontowej (ta dobudowana pod dużą lukarną) — po
  // jednym na każdej z dwóch długich ścian, na wysokości parteru
  addWallWindow(HOUSE_WIDTH / 2 + 0.55, CROSS_RIDGE_Z + frontFillLen / 2, 1.4, 1.7, 1.7);
  const bigLukarnaWallStart = CROSS_RIDGE_Z;
  const winGap = (frontFillLen - 2 * 1.4) / 3;
  const win2Z = bigLukarnaWallStart + frontFillLen - winGap - 0.7; // przy narożniku (front) — zostaje bez zmian
  const win1Z = win2Z - 1.4 - winGap * 9;                           // odstęp zwiększony o połowę obecnej odległości
  addWallWindow(-(HOUSE_WIDTH / 2 + 0.55), win1Z, 1.4, 1.7, 1.7);
  addWallWindow(-(HOUSE_WIDTH / 2 + 0.55), win2Z, 1.4, 1.7, 1.7);

  // Dwa okna centralnie pod małymi lukarnami (na wysokości parteru, ta sama
  // ściana co portyk/drzwi)
  SMALL_DORMER_Z_POSITIONS.forEach((z0) => {
    addWallWindow(HOUSE_WIDTH / 2 + 0.02, z0, 1.4, 1.7, 1.7);
  });

  // Dodatkowe okno na dużej lukarnie (ta sama ściana frontowa, inne miejsce
  // wzdłuż niej niż istniejące dwa okna)
  addWallWindow(HOUSE_WIDTH / 2 + 0.55, HOUSE_LENGTH / 2 - 2.0, 1.4, 1.7, 1.7);

  // Dwa symetryczne okna na krótkiej ścianie od strony drogi (front budynku,
  // z=HOUSE_LENGTH/2 — czołowa ściana frontFillWall), te same wymiary co
  // pozostałe okna. Ta ściana "patrzy" wprost w Z, więc bez obrotu 90°.
  function addFrontFacingWindow(px, pz, w, h, y) {
    const frameMat = new THREE.MeshToonMaterial({ color: 0x6B4A2F, gradientMap: toonGradient, side: THREE.DoubleSide });
    const glassMat = new THREE.MeshToonMaterial({ color: 0x9FD3E8, gradientMap: toonGradient, side: THREE.DoubleSide });
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(w, h), frameMat);
    frame.position.set(px, y, pz);
    houseBody.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.8), glassMat);
    glass.position.set(px, y, pz + 0.01);
    houseBody.add(glass);
  }
  [-1, 1].forEach((side) => {
    addFrontFacingWindow(side * (HOUSE_WIDTH / 4), HOUSE_LENGTH / 2 + 0.02, 1.4, 1.7, 1.7);
  });

  // Okno na ścianie od strony drabiny, pod skrajną (od strony parkingu,
  // czyli bliższą frontowi) małą lukarną — SMALL_DORMER_Z_POSITIONS[0] = -2.0
  addWallWindow(-(HOUSE_WIDTH / 2 + 0.02), SMALL_DORMER_Z_POSITIONS[0], 1.4, 1.7, 1.7);
  // Identyczne okno przy DRUGIEJ skrajnej (dalszej, bliżej tyłu) małej
  // lukarnie — SMALL_DORMER_Z_POSITIONS[1] = -6.5, ta sama, długa ściana
  addWallWindow(-(HOUSE_WIDTH / 2 + 0.02), SMALL_DORMER_Z_POSITIONS[1], 1.4, 1.7, 1.7);

  // ---------- Drabina — ciemnoszara, oparta ukośnie o DŁUGĄ ścianę (tę
  // PRZECIWNĄ do portyku), prowadząca do środkowej z małych lukarn ----------
  const ladderMat = toonMat(0x4A4A4A);
  const longWallX = -(HOUSE_WIDTH / 2); // przeciwna strona niż portyk (który jest na +HOUSE_WIDTH/2)
  const ladderTargetZ = -2.0;           // pozycja "środkowej" małej lukarny (SMALL_DORMER_Z_POSITIONS[0])
  const ladderTopY = eaveY * 0.85;
  const ladderBaseX = longWallX - 1.6;  // podstawa drabiny wysunięta na zewnątrz od ściany
  const ladderBottomLeft = new THREE.Vector3(ladderBaseX, -HOUSE_FOUNDATION_H, ladderTargetZ - 0.25);
  const ladderBottomRight = new THREE.Vector3(ladderBaseX, -HOUSE_FOUNDATION_H, ladderTargetZ + 0.25);
  const ladderTopLeft = new THREE.Vector3(longWallX - 0.05, ladderTopY, ladderTargetZ - 0.2);
  const ladderTopRight = new THREE.Vector3(longWallX - 0.05, ladderTopY, ladderTargetZ + 0.2);
  houseBody.add(strutBetween(ladderBottomLeft, ladderTopLeft, 0.05, ladderMat));
  houseBody.add(strutBetween(ladderBottomRight, ladderTopRight, 0.05, ladderMat));
  const ladderRungs = 7;
  for (let i = 1; i < ladderRungs; i++) {
    const t = i / ladderRungs;
    const rungL = new THREE.Vector3().lerpVectors(ladderBottomLeft, ladderTopLeft, t);
    const rungR = new THREE.Vector3().lerpVectors(ladderBottomRight, ladderTopRight, t);
    houseBody.add(strutBetween(rungL, rungR, 0.03, ladderMat));
  }

  // ---------- Taras — niski, szary podest, na TEJ SAMEJ (długiej) ścianie co
  // drabina, ale rozciągnięty wzdłuż DUŻEJ, poprzecznej lukarny (nie małych) ----------
  const deckHeight = 0.35;
  const deckMat = toonMat(0xB7B6B0);
  const deckMargin = 0.5;
  const deckZMin = ladderTargetZ + 0.8; // wydłużony w stronę drabiny — kończy się tuż przed nią
  const deckZMax = HOUSE_LENGTH / 2 - deckMargin;             // front budynku
  const deckLen = deckZMax - deckZMin;
  const deckCenterZ = (deckZMin + deckZMax) / 2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4, deckHeight, deckLen), deckMat);
  deck.position.set(longWallX - 2.5, -HOUSE_FOUNDATION_H + deckHeight / 2, deckCenterZ);
  deck.castShadow = true;
  deck.receiveShadow = true;
  houseBody.add(deck);

  // ---------- Drzwi tarasowe — podwójne, przeszklone, blisko jednego końca
  // tarasu, w długiej ścianie, wychodzące na taras ----------
  const patioDoorMat = toonMat(0x6B4A2F);
  const patioGlassMat = new THREE.MeshToonMaterial({ color: 0x9FD3E8, gradientMap: toonGradient, side: THREE.DoubleSide });
  const patioDoorZ = deckZMin + 1.4;
  [-1, 1].forEach((leaf) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 0.85), patioDoorMat);
    frame.position.set(longWallX - 0.08, 1.05, patioDoorZ + leaf * 0.44);
    houseBody.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 1.8), patioGlassMat);
    glass.rotation.y = Math.PI / 2;
    glass.position.set(longWallX - 0.19, 1.15, patioDoorZ + leaf * 0.44);
    houseBody.add(glass);
  });

  // ---------- Grill gazowy — stojący na tarasie, równolegle do długiej ściany ----------
  const grillBodyMat = toonMat(0x3A3A3A);
  const grillLidMat = toonMat(0x555555);
  const grillLegMat = toonMat(0x222222);
  const grillZ = patioDoorZ; // naprzeciw drzwi tarasowych
  const grillX = longWallX - 3.3;
  const grillGroup = new THREE.Group();
  const grillBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 1.1), grillBodyMat);
  grillBody.position.set(0, 0.75, 0);
  grillGroup.add(grillBody);
  const grillLid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.1, 12, 1, false, 0, Math.PI), grillLidMat);
  grillLid.rotation.z = Math.PI / 2;
  grillLid.position.set(0, 1.02, 0);
  grillGroup.add(grillLid);
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.72, 6);
  [[-0.22, -0.45], [-0.22, 0.45], [0.22, -0.45], [0.22, 0.45]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, grillLegMat);
    leg.position.set(lx, 0.36, lz);
    grillGroup.add(leg);
  });
  const sideTable = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 1.0), grillLidMat);
  sideTable.position.set(0.42, 0.78, 0);
  grillGroup.add(sideTable);
  grillGroup.position.set(grillX, deckHeight, grillZ);
  // Bez dodatkowego obrotu: dłuższy bok grilla (1.1, lokalna oś Z) jest już
  // równoległy do długiej ściany domu (ona też biegnie wzdłuż osi Z).
  houseBody.add(grillGroup);

  // ---------- Napis "GARAŻ" na ślepej, tylnej ścianie (bez okien) — tam,
  // gdzie ma się docelowo połączyć garaż z istniejącej gry ----------
  function makeGarageSignTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#3B2E22';
    ctx.font = 'bold 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GARAŻ', c.width / 2, c.height / 2 + 6);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }
  const garageSignTex = makeGarageSignTexture();
  const garageSignMat = new THREE.MeshBasicMaterial({ map: garageSignTex, transparent: true, side: THREE.DoubleSide });
  const garageSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.4), garageSignMat);
  garageSign.rotation.y = Math.PI; // ściana tylna (z = -HOUSE_LENGTH/2) patrzy w -Z
  garageSign.position.set(0, HOUSE_WALL_HEIGHT * 0.55, -HOUSE_LENGTH / 2 - 0.02);
  houseBody.add(garageSign);

  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // ---------- Pozycja na planszy 6 ----------
  // Budynek obrócony dodatkowo o 90° (na życzenie) — po tym obrocie to
  // HOUSE_WIDTH (a nie HOUSE_LENGTH) biegnie wzdłuż osi Z, czyli to ona
  // decyduje o odległości od drogi. Dalej blisko drogi, ale z tym samym
  // odstępem trawy co wcześniej (nie "przy samej", jak na zdjęciu satelitarnym).
  const HOUSE_EXTRA_ROTATION = Math.PI / 2;

  const houseUsesStripB = PLOT6_GRASS_STRIP_B_WIDTH < PLOT6_GRASS_STRIP_A_WIDTH; // plac zabaw jest w tym pasie...
  const grassGapFromRoad = 2.5;
  const houseNearRoadZ = houseUsesStripB
    ? PLOT6_ROAD_Z_MIN - grassGapFromRoad
    : PLOT6_ROAD_Z_MAX + grassGapFromRoad;
  const houseCenterZ = houseUsesStripB
    ? houseNearRoadZ - HOUSE_WIDTH / 2
    : houseNearRoadZ + HOUSE_WIDTH / 2;

  const houseMarginFromParkingEdge = 12;
  const houseCenterX = PLOT6_X_MAX - houseMarginFromParkingEdge;

  group.position.set(houseCenterX, 0, houseCenterZ);
  group.rotation.y = (houseUsesStripB ? 0 : Math.PI) + HOUSE_EXTRA_ROTATION + Math.PI;
  scene.add(group);
  ARSON_TARGETS.push({ objs: [group] });

  // ---------- Czerwona linia połączenia — dziecko houseBody (ta sama
  // lokalna współrzędna Z co ściana = zero przerwy między linią a ścianą).
  // KLUCZOWE: pozycja wzdłuż lokalnego X przesunięta o (PLAY_Z_CENTER -
  // houseCenterZ) — to jedyny sposób, żeby środek linii, po przeliczeniu
  // przez obrót domu, wypadł DOKŁADNIE na środku CAŁEJ planszy (a nie na
  // środku samego domu, jak poprzednio — stąd offset względem żywopłotów
  // widoczny na screenie). Dom, jego pozycja i wszystko inne — bez zmian. ----------
  // (czerwona linia połączenia usunięta na życzenie)

  // Mała odnoga drogi/dojście do domu — usunięta na życzenie.

  // ---------- Kolizja: główna bryła — po obrocie o 90° osie X/Z się
  // zamieniają (HOUSE_LENGTH biegnie teraz wzdłuż X, HOUSE_WIDTH wzdłuż Z) ----------
  const bx = houseCenterX, bz = houseCenterZ;
  FARM_BLOCKERS.push({
    x1: bx - HOUSE_LENGTH / 2,
    x2: bx + HOUSE_LENGTH / 2,
    z1: bz - HOUSE_WIDTH / 2 - 1.2,
    z2: bz + HOUSE_WIDTH / 2 + 1.2,
  });
  // taras (niski podest) i portyk z schodkami — też są przeszkodami
  group.updateMatrixWorld(true);
  const deckBox = new THREE.Box3().setFromObject(deck);
  FARM_BLOCKERS.push({ x1: deckBox.min.x - 0.05, x2: deckBox.max.x + 0.05, z1: deckBox.min.z - 0.05, z2: deckBox.max.z + 0.05, low: true });
  if (houseBody.userData.porch) {
    const pBox = new THREE.Box3().setFromObject(houseBody.userData.porch);
    FARM_BLOCKERS.push({ x1: pBox.min.x - 0.05, x2: pBox.max.x + 0.05, z1: pBox.min.z - 0.05, z2: pBox.max.z + 0.05, low: true });
  }
}


// ============================================================================
// DRZEWA LIŚCIASTE — generyczny budowniczy: pień + kilka nakładających się
// kul korony (dla bogatszego, mniej "kulkowego" wyglądu niż pojedyncza sfera).
// ============================================================================
// ---------- Światełka świąteczne na drzewach ----------
const TREE_LIGHT_COLORS = [0xFF3B30, 0xFFD60A, 0x34C759, 0x40A9FF];
const TREE_LIGHT_BASE = TREE_LIGHT_COLORS.map((c) => new THREE.Color(c));
const TREE_LIGHT_DIM = new THREE.Color(0x222222);
const treeLightMats = TREE_LIGHT_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
const treeBulbGeo = new THREE.SphereGeometry(0.12, 6, 5);
// bańki rozmieszczone po powierzchni kuli korony (spirala; pomija najniższy skrawek)
function addLightsOnSphere(group, cx, cy, cz, r, scaleY) {
  const n = Math.max(8, Math.round(r * r * 3.2));
  for (let i = 0; i < n; i++) {
    const y = 0.85 - 1.55 * ((i + 0.5) / n);         // od góry do ok. -0.7
    const rr = Math.sqrt(1 - y * y);
    const ang = i * 2.399963;                        // złoty kąt
    const bulb = new THREE.Mesh(treeBulbGeo, treeLightMats[i % treeLightMats.length]);
    bulb.position.set(cx + Math.cos(ang) * rr * r * 1.02, cy + y * r * (scaleY || 1) * 1.02, cz + Math.sin(ang) * rr * r * 1.02);
    group.add(bulb);
  }
}
function updateTreeLights(t) {
  treeLightMats.forEach((m, k) => {
    const on = 0.5 + 0.5 * Math.sin(t * 3.2 + k * 1.57);
    m.color.copy(TREE_LIGHT_DIM).lerp(TREE_LIGHT_BASE[k], 0.25 + 0.75 * on);
  });
}

function buildDeciduousTree(x, z, trunkHeight, trunkRadius, canopyDefs) {
  const group = new THREE.Group();
  const trunkMat = toonMat(0x6B4A2F);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(trunkRadius * 0.68, trunkRadius, trunkHeight, 8), trunkMat);
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  group.add(trunk);

  const canopyMatDark = toonMat(0x3E7A28);
  const canopyMatLight = toonMat(0x5FAE3E);
  canopyDefs.forEach((c, i) => {
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(c.r, 10, 8),
      i % 2 === 0 ? canopyMatDark : canopyMatLight
    );
    sphere.position.set(c.x || 0, trunkHeight + (c.y || 0), c.z || 0);
    sphere.castShadow = true;
    group.add(sphere);
    addLightsOnSphere(group, c.x || 0, trunkHeight + (c.y || 0), c.z || 0, c.r, 1);
  });

  group.position.set(x, 0, z);
  scene.add(group);

  FARM_BLOCKERS.push({
    x1: x - trunkRadius * 1.6, x2: x + trunkRadius * 1.6,
    z1: z - trunkRadius * 1.6, z2: z + trunkRadius * 1.6,
  });
}

function addPlot6Trees() {
  // Środki dwóch pasów trawy (te same, których używają dom i plac zabaw) —
  // dom siedzi w pasie "A" (bliżej PLAY_Z_MIN), plac zabaw w pasie "B"
  // (bliżej PLAY_Z_MAX) — patrz buildYellowHouse / addPlot6Playground.
  const stripZ_houseSide = (PLAY_Z_MIN + PLOT6_ROAD_Z_MIN) / 2;
  const stripZ_playgroundSide = (PLOT6_ROAD_Z_MAX + PLAY_Z_MAX) / 2;

  // Duże, rozłożyste drzewo z bogatą koroną — po stronie domu, między domem
  // a samochodem (czerwony prostokąt na mapce)
  buildDeciduousTree(
    PLOT6_X_MAX - 0.89 * PLOT6_WIDTH, stripZ_houseSide,
    5.0, 0.45,
    [
      { r: 3.4, y: 1.0, x: 0, z: 0 },
      { r: 2.6, y: 1.8, x: 1.8, z: 1.0 },
      { r: 2.6, y: 1.6, x: -1.8, z: -0.8 },
      { r: 2.3, y: 2.6, x: 0.4, z: -1.6 },
      { r: 2.3, y: 2.4, x: -1.2, z: 1.6 },
    ]
  );

  // Trzy niewielkie, ogrodowe drzewka z okrągłą koroną — po stronie placu
  // zabaw (niebieskie prostokąty na mapce)
  [0.62, 0.87].forEach((frac) => {
    buildDeciduousTree(
      PLOT6_X_MAX - frac * PLOT6_WIDTH, stripZ_playgroundSide,
      2.0, 0.18,
      [{ r: 1.3, y: 0.3 }]
    );
  });

  // Spore, ale nie ogromne drzewo ogrodowe — po stronie placu zabaw (żółty
  // prostokąt na mapce, między dwoma górnymi niebieskimi)
  buildDeciduousTree(
    PLOT6_X_MAX - 0.43 * PLOT6_WIDTH, stripZ_playgroundSide,
    3.2, 0.3,
    [
      { r: 2.1, y: 0.6, x: 0, z: 0 },
      { r: 1.5, y: 1.3, x: 1.0, z: 0.5 },
      { r: 1.5, y: 1.2, x: -0.9, z: -0.4 },
    ]
  );
}


// ============================================================================
// WYWOŁANIA
// ============================================================================
addPlot6Ground();
addPlot6Road();
addPlot6Hedges();
buildLexusUX();
addPlot6Playground();
// Plac zabaw jest od początku gry usunięty — na jego miejscu leżą kule śnieżne (poziom 4).
PLAYGROUND.groups.forEach((gr) => scene.remove(gr));
PLAYGROUND.blockers.forEach((b) => {
  const i = FARM_BLOCKERS.indexOf(b);
  if (i >= 0) FARM_BLOCKERS.splice(i, 1);
});
buildYellowHouse();
addPlot6Trees();
// ==================== KONIEC PLANSZA 6 ====================

// Łącznik podłoża między gruntem plansza-6 a parkingiem — zakrywa wąską
// szczelinę, przez którą prześwitywało tło (widoczne jako niebieski pasek).
// Kolor dokładnie taki jak podłoże parkingu, żeby się z nim zlewał.
(function addPlot6ToParkingSeam() {
  const gapMin = PLOT6_GROUND_X_MAX;
  const gapMax = PLOT5_X_MIN;
  const w = gapMax - gapMin;
  if (w <= 0) return;
  const seam = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 0.4, ROAD_Z_MAX - PLAY_Z_MIN),
    toonMat(0xB7B6B0)
  );
  seam.rotation.x = -Math.PI / 2;
  seam.position.set((gapMin + gapMax) / 2, 0.012, (PLAY_Z_MIN + ROAD_Z_MAX) / 2);
  seam.receiveShadow = true;
  scene.add(seam);
})();


// ---------- Renifer wchodzi po ISTNIEJĄCEJ drabinie przy tarasie domu
// (plansza-6) — sama drabina nie jest tu w żaden sposób modyfikowana,
// tylko obliczamy jej pozycję w świecie na potrzeby trasy ucieczki. ----------
const LADDER_BASE = { x: -152.5, z: -16.1 };
const LADDER_TOP = { x: -152.5, z: -14.55 };
const LADDER_TOP_Y = 5.28;
const MARTEN_TOP_Y = LADDER_TOP_Y - 1.2; // renifer zatrzymuje się tak, by głowa nie wchodziła w ścianę/dach

WORLD_X_MIN = PLOT6_X_MIN;
addHills();

// ---------- Dirt road: runs the FULL width of the game world ----------
// Od wschodniej ściany łąki (x = FIELD) po zachodnią ścianę ujeżdżalni
// (x = PLOT2_X_MIN) — jedna, ciągła, ubita droga ziemna nad wszystkimi trzema planszami.
function makeDirtRoadTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8A6A45';
  ctx.fillRect(0, 0, size, size);
  // nieregularne, ciemniejsze i jaśniejsze plamy ubitej ziemi
  for (let i = 0; i < 260; i++) {
    const shade = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${shade},${shade * 0.8},${shade * 0.55},${0.05 + Math.random() * 0.06})`;
    const r = 8 + Math.random() * 22;
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, r, r * 0.6, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(40,28,15,${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 2);
  return tex;
}

function makeRoadTransitionTexture() {
  const w = 256, h = 32;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#B7B6B0'); // szary (parking), zachód
  grad.addColorStop(1, '#8A6A45'); // ziemny brąz, wschód
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(c);
}

function addRoadStrip() {
  const roadDepth = ROAD_Z_MAX - ROAD_Z_MIN;
  const zC = (ROAD_Z_MIN + ROAD_Z_MAX) / 2;
  const transitionHalf = 10; // szerokość (połowa) strefy płynnego przejścia

  // odcinek ziemny — od wschodniej ściany łąki po strefę przejścia przy plansza-4/5
  const dirtWidth = FIELD - (PLOT4_X_MIN + transitionHalf);
  const dirtMat = new THREE.MeshToonMaterial({ map: makeDirtRoadTexture(), gradientMap: toonGradient });
  const dirtRoad = new THREE.Mesh(new THREE.PlaneGeometry(dirtWidth, roadDepth), dirtMat);
  dirtRoad.rotation.x = -Math.PI / 2;
  dirtRoad.position.set(FIELD - dirtWidth / 2, 0.015, zC);
  dirtRoad.receiveShadow = true;
  scene.add(dirtRoad);

  // strefa płynnego przejścia (gradient: szary -> ziemny brąz)
  const transitionMat = new THREE.MeshToonMaterial({ map: makeRoadTransitionTexture(), gradientMap: toonGradient });
  const transitionRoad = new THREE.Mesh(new THREE.PlaneGeometry(transitionHalf * 2, roadDepth), transitionMat);
  transitionRoad.rotation.x = -Math.PI / 2;
  transitionRoad.position.set(PLOT4_X_MIN, 0.015, zC);
  transitionRoad.receiveShadow = true;
  scene.add(transitionRoad);

  // odcinek szary — nad plansza-5, ten sam kolor co jej podłoże
  const grayWidth = (PLOT4_X_MIN - transitionHalf) - PLOT5_X_MIN;
  const grayMat = toonMat(0xB7B6B0);
  const grayRoad = new THREE.Mesh(new THREE.PlaneGeometry(grayWidth, roadDepth), grayMat);
  grayRoad.rotation.x = -Math.PI / 2;
  grayRoad.position.set(PLOT5_X_MIN + grayWidth / 2, 0.015, zC);
  grayRoad.receiveShadow = true;
  scene.add(grayRoad);
}
addRoadStrip();

// Subtelne koleiny od kół (dwa ciemniejsze pasy) — tylko na odcinku ziemnym
// (pasują do ubitej drogi, nie do szarego parkingu).
function addRoadWheelRuts() {
  const rutMat = toonMat(0x6B4F30);
  const zC = (ROAD_Z_MIN + ROAD_Z_MAX) / 2;
  const rutWidth = 0.35;
  const rutSpanWidth = FIELD - PLOT4_X_MIN - 4;
  const rutCenterX = (PLOT4_X_MIN + FIELD) / 2;
  [-1.4, 1.4].forEach((offset) => {
    const rut = new THREE.Mesh(
      new THREE.PlaneGeometry(rutSpanWidth, rutWidth),
      rutMat
    );
    rut.rotation.x = -Math.PI / 2;
    rut.position.set(rutCenterX, 0.02, zC + offset);
    scene.add(rut);
  });
}
addRoadWheelRuts();

// ---------- Świąteczny „stempel” na drodze gospodarczej i parkingu ----------
// Jedna, raz wygenerowana (kafelkowana) tekstura z półprzezroczystymi płatkami śniegu,
// gwiazdkami, choinkami i laskami cukrowymi. Płaski decal tuż nad podłożem — bez kolizji.
// Obejmuje WYŁĄCZNIE drogę (ROAD_Z_MIN..ROAD_Z_MAX) i parking (plansza 5); trawa, hala,
// ujeżdżalnia i reszta plansz zostają nietknięte.
function makeXmasStampTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const x = c.getContext('2d');
  let seed = 20261203;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const flake = (r, rot) => {
    x.rotate(rot);
    x.strokeStyle = 'rgba(74,127,181,0.5)'; x.lineWidth = Math.max(2.5, r * 0.11); x.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      x.save(); x.rotate(i * Math.PI / 3);
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, r); x.stroke();
      x.beginPath(); x.moveTo(0, r * 0.55); x.lineTo(r * 0.28, r * 0.8); x.moveTo(0, r * 0.55); x.lineTo(-r * 0.28, r * 0.8); x.stroke();
      x.restore();
    }
  };
  const star = (r, rot) => {
    x.rotate(rot);
    x.fillStyle = 'rgba(217,162,27,0.62)';
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.closePath(); x.fill();
  };
  const tree = (r, rot) => {
    x.rotate(rot);
    x.fillStyle = 'rgba(47,125,69,0.62)';
    for (let i = 0; i < 3; i++) {
      const w = r * (0.42 + i * 0.2), y0 = -r * 0.75 + i * r * 0.5;
      x.beginPath(); x.moveTo(0, y0 - r * 0.45); x.lineTo(-w, y0 + r * 0.3); x.lineTo(w, y0 + r * 0.3); x.closePath(); x.fill();
    }
    x.fillStyle = 'rgba(110,70,35,0.6)'; x.fillRect(-r * 0.09, r * 0.5, r * 0.18, r * 0.3);
    x.fillStyle = 'rgba(198,40,40,0.75)';
    [[-0.18, -0.2], [0.2, 0.05], [-0.12, 0.3]].forEach(([bx, by]) => { x.beginPath(); x.arc(bx * r, by * r, r * 0.08, 0, 7); x.fill(); });
    x.fillStyle = 'rgba(217,162,27,0.8)';
    x.beginPath(); x.arc(0, -r * 1.2, r * 0.1, 0, 7); x.fill();
  };
  const cane = (r, rot) => {
    x.rotate(rot);
    const path = () => {
      x.beginPath(); x.moveTo(0, r); x.lineTo(0, -r * 0.35);
      x.arc(r * 0.35, -r * 0.35, r * 0.35, Math.PI, 0); x.stroke();
    };
    x.lineCap = 'round'; x.setLineDash([]);
    x.lineWidth = r * 0.3; x.strokeStyle = 'rgba(120,30,30,0.6)'; path();      // ciemny obrys (widoczny na jasnym tle)
    x.lineWidth = r * 0.2; x.strokeStyle = 'rgba(250,250,250,0.9)'; path();     // biały rdzeń
    x.lineWidth = r * 0.2; x.strokeStyle = 'rgba(214,40,40,0.9)'; x.setLineDash([r * 0.17, r * 0.17]); path();   // czerwone paski
    x.setLineDash([]);
  };

  // kolejność: duże i rzadkie elementy najpierw; minimalny odstęp → nic się nie skleja
  const specs = [].concat(
    Array(8).fill([tree, 62, 82]), Array(8).fill([cane, 56, 72]),
    Array(12).fill([star, 20, 30]), Array(30).fill([flake, 26, 42])
  );
  const placed = [];
  specs.forEach(([fn, rMin, rMax]) => {
    for (let tries = 0; tries < 60; tries++) {
      const r = rMin + rnd() * (rMax - rMin), px = rnd() * S, py = rnd() * S;
      if (placed.some((p) => {
        let dx = Math.abs(p.x - px), dy = Math.abs(p.y - py);
        dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);   // odstęp liczony z zawijaniem kafelka
        return Math.hypot(dx, dy) < (p.r + r) * 1.15;
      })) continue;
      placed.push({ x: px, y: py, r });
      const rot = (rnd() - 0.5) * (fn === flake || fn === star ? Math.PI : 0.9);
      for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) {   // kopie na krawędziach → bezszwowy kafelek
        x.save(); x.translate(px + ox, py + oy); fn(r, rot); x.restore();
      }
      break;
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}
function addXmasStamp(x1, x2, z1, z2) {
  const TILE = 20;   // 1 kafelek = 20 m
  const tex = makeXmasStampTexture().clone();
  tex.needsUpdate = true;
  const w = x2 - x1, h = z2 - z1;
  tex.repeat.set(w / TILE, h / TILE);
  const mat = new THREE.MeshToonMaterial({
    map: tex, gradientMap: toonGradient, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x1 + x2) / 2, 0.026, (z1 + z2) / 2);
  m.receiveShadow = true;
  m.renderOrder = 1;
  scene.add(m);
}
(function addXmasStamps() {
  const inset = 0.5;   // zapas od płotów i trawy
  // droga gospodarcza (cała długość: parking → łąka)
  addXmasStamp(PLOT5_X_MIN + inset, FIELD - inset, ROAD_Z_MIN + inset, ROAD_Z_MAX - inset);
  // parking (plansza 5)
  addXmasStamp(PLOT5_X_MIN + inset, PLOT5_X_MAX - 0.01, PLAY_Z_MIN + inset, PLAY_Z_MAX - 0.01);
})();

// ---------- Fencing: outer walls + internal dividers + gated north edge ----------
function addAllFencing() {
  // Zewnętrzne ściany pionowe — pełna wysokość świata (plansze + droga), bez bram.
  buildFenceSegment(FIELD, PLAY_Z_MIN, FIELD, ROAD_Z_MAX);                // wschód (x = +30)
  // (zachodnia ściana plansza-6 to żywopłot, nie biały płot)

  // Południowa krawędź (front wszystkich 4 plansz), bez bram.
  buildFenceSegment(PLOT5_X_MIN, PLAY_Z_MIN, FIELD, PLAY_Z_MIN);
  // przerwa między końcem żywopłotu plansza-6 a parkingiem — domknięta białym płotem
  buildFenceSegment(PLOT6_GROUND_X_MAX, PLAY_Z_MIN, PLOT5_X_MIN, PLAY_Z_MIN);

  // Zewnętrzna, północna krawędź drogi (prawdziwa granica świata), bez bram.
  buildFenceSegment(PLOT5_X_MIN, ROAD_Z_MAX, FIELD, ROAD_Z_MAX);
  buildFenceSegment(PLOT6_GROUND_X_MAX, ROAD_Z_MAX, PLOT5_X_MIN, ROAD_Z_MAX);

  // Wewnętrzne działki (łąka|hala, hala|ujeżdżalnia, ujeżdżalnia|plansza-4) —
  // tylko na wysokości plansz (nie wchodzą na drogę), bez bram.
  buildFenceSegment(PLOT2_X_MAX, PLAY_Z_MIN, PLOT2_X_MAX, PLAY_Z_MAX);     // x = -30
  buildFenceSegment(PLOT2_DIVIDER_X, PLAY_Z_MIN, PLOT2_DIVIDER_X, PLAY_Z_MAX); // x = -60
  buildFenceSegment(PLOT4_X_MAX, PLAY_Z_MIN, PLOT4_X_MAX, PLAY_Z_MAX);     // x = -90

  // Granica plansze <-> droga (z = PLAY_Z_MAX):
  // - solidny odcinek na łące (od wschodu do bramy 1)
  // - brama 1, w rogu z halą (x = -30)
  // - CAŁY odcinek nad planszą-2 (halą) BEZ ogrodzenia — trwale otwarty
  // - brama 2, w rogu z halą (x = -60)
  // - solidny odcinek na ujeżdżalni i plansza-4 (na razie bez bramy — tylko wizualnie)
  buildFenceSegment(GATE1_X_MAX, PLAY_Z_MAX, FIELD, PLAY_Z_MAX);                 // -20..30 solidny
  buildFenceSegment(GATE1_X_MIN, PLAY_Z_MAX, GATE1_X_MAX, PLAY_Z_MAX, { from: 0, to: 1 }); // brama 1 (-30..-20)
  // (-60..-30 celowo bez ogrodzenia — hala ma stały, otwarty dostęp z drogi)
  buildFenceSegment(GATE2_X_MIN, PLAY_Z_MAX, GATE2_X_MAX, PLAY_Z_MAX, { from: 0, to: 1 }); // brama 2 (-70..-60)
  // (-120..-90 celowo bez ogrodzenia — plansza-4 ma stały, otwarty dostęp z drogi)
  buildFenceSegment(PLOT4_X_MAX, PLAY_Z_MAX, GATE2_X_MIN, PLAY_Z_MAX);            // -90..-70 solidny
}
addAllFencing();

// ---------- Red arch hall ("hala łukowa") ----------
function createArchHall(length, width, wallHeight, color) {
  const group = new THREE.Group();
  const r = width / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(-r, wallHeight);
  shape.absarc(0, wallHeight, r, Math.PI, 0, true);
  shape.lineTo(r, 0);
  shape.lineTo(-r, 0);

  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 20 });
  const body = new THREE.Mesh(geo, toonMat(color));
  body.position.z = -length / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // big closed doors on the two short (end) sides
  const doorMat = toonMat(0x33312F);
  const lineMat = toonMat(0x201F1D);
  const doorW = width * 0.62;
  const doorH = wallHeight * 0.92;
  [-1, 1].forEach((side) => {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
    door.position.set(0, doorH / 2, side * (length / 2 + 0.05));
    if (side < 0) door.rotation.y = Math.PI;
    group.add(door);
    for (let li = 1; li <= 2; li++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.94, 0.04, 0.02), lineMat);
      line.position.set(0, (doorH / 3) * li, side * (length / 2 + 0.06));
      group.add(line);
    }
  });

  return group;
}

function addHall() {
  const plotLen = PLOT2_X_MAX - PLOT2_X_MIN; // 60
  const plotWidth = PLOT2_Z_MAX - PLOT2_Z_MIN; // 50 (po przycięciu pod drogę)
  const hallLength = plotLen / 3;
  const hallWidth = (plotWidth / 3) * 0.72; // delikatnie węższa niż wcześniej
  const gapX = 1.5;  // odstęp od granicy z łąką
  const gapZ = 2.5;  // bazowy odstęp od południowego ogrodzenia
  const shiftTowardRoad = 11.5; // przesunięcie w stronę drogi (dalej od okólnika, zostawia przejazd)

  const hall = createArchHall(hallLength, hallWidth, 3.2, 0xB3352A);
  xmasDecorateHall(hall, hallLength, hallWidth, 3.2);
  // Obrócona o 90° względem poprzedniej wersji — bez rotacji Y oś długości
  // biegnie teraz wzdłuż Z (równolegle do ogrodzenia łąki), zamiast wgłąb działki.
  const hallCenterX = PLOT2_X_MAX - hallWidth / 2 - gapX;
  const hallCenterZ = -FIELD + hallLength / 2 + gapZ + shiftTowardRoad;
  hall.position.set(hallCenterX, 0, hallCenterZ);
  scene.add(hall);
  ARSON_TARGETS.push({ objs: [hall] });

  HALL_BOUNDS.xMin = hallCenterX - hallWidth / 2;
  HALL_BOUNDS.xMax = hallCenterX + hallWidth / 2;
  HALL_BOUNDS.zMin = hallCenterZ - hallLength / 2;
  HALL_BOUNDS.zMax = hallCenterZ + hallLength / 2;
}
const HALL_BOUNDS = { xMin: 0, xMax: 0, zMin: 0, zMax: 0 };
addHall();

// ---------- Okólnik: okrągły wybieg za halą, od strony ujeżdżalni ----------
function buildCircularFence(cx, cz, radius) {
  const postCount = Math.max(12, Math.round((2 * Math.PI * radius) / FENCE_SPACING));
  const pts = [];
  for (let i = 0; i < postCount; i++) {
    const angle = (i / postCount) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(angle) * radius, z: cz + Math.sin(angle) * radius });
  }
  pts.forEach((p) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.7, 8), postMat);
    post.position.set(p.x, 0.85, p.z);
    post.castShadow = true;
    scene.add(post);
  });
  for (let i = 0; i < postCount; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % postCount];
    const dx = p2.x - p1.x, dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    [0.55, 1.15].forEach((y) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.12), railMat);
      rail.position.set((p1.x + p2.x) / 2, y, (p1.z + p2.z) / 2);
      rail.rotation.y = -angle;
      rail.castShadow = true;
      scene.add(rail);
    });
  }
  xmasDecorateFence(pts.map((p1, i) => {
    const p2 = pts[(i + 1) % postCount];
    return { x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z, parent: scene, cane: i % 3 === 1, last: false };
  }));
}

function addOkolnik() {
  const radius = 6;
  // za halą (mniejsze x niż jej lewa krawędź), w rogu od strony ujeżdżalni
  // (blisko dzielnika hala|ujeżdżalnia i frontowego ogrodzenia); odsunięty
  // od hali nieco bardziej, żeby traktor mógł swobodnie przejechać między nimi.
  const cx = HALL_BOUNDS.xMin - radius - 3;
  const cz = PLAY_Z_MIN + radius + 1.5;

  const dirtTex = makeDirtRoadTexture();
  dirtTex.repeat.set(3, 3);
  const mat = new THREE.MeshToonMaterial({ map: dirtTex, gradientMap: toonGradient });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0.012, cz);
  ground.receiveShadow = true;
  scene.add(ground);

  buildCircularFence(cx, cz, radius);

  OKOLNIK_BOUNDS.cx = cx;
  OKOLNIK_BOUNDS.cz = cz;
  OKOLNIK_BOUNDS.r = radius;
}
const OKOLNIK_BOUNDS = { cx: 0, cz: 0, r: 0 };
addOkolnik();

// ---------- Płyta obornikowa: mniejsza, kwadratowa powierzchnia w narożniku
// plansza-2 przy ogrodzeniu z łąką, tuż za halą ----------
function addManureSlab() {
  const size = 7; // kwadrat
  // bliżej ogrodzenia z łąką (x = -30) i dalej od hali niż poprzednio
  const cx = -33.8;
  const cz = -23;

  const border = new THREE.Mesh(new THREE.PlaneGeometry(size + 0.5, size + 0.5), toonMat(0x2E2C29));
  border.rotation.x = -Math.PI / 2;
  border.position.set(cx, 0.012, cz);
  scene.add(border);

  const slab = new THREE.Mesh(new THREE.PlaneGeometry(size, size), toonMat(0x4A4A46));
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(cx, 0.013, cz);
  slab.receiveShadow = true;
  scene.add(slab);

  MANURE_SLAB_CENTER.x = cx;
  MANURE_SLAB_CENTER.z = cz;
}
const MANURE_SLAB_CENTER = { x: 0, z: 0 };
addManureSlab();

// Duży worek na śmieci — pojawia się dynamicznie w trakcie gry (patrz
// mechanika "płyty obornikowej" w sekcji stanu gry, niżej).
function createBigGarbageBag() {
  const g = new THREE.Group();
  const bagMat = toonMat(0xC62828);          // świąteczna czerwień
  const ribbonMat = toonMat(0xFFFFFF);
  const goldMat = toonMat(0xFFC145);
  const holly = toonMat(0x2E7D32);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), bagMat);
  body.scale.set(1, 0.82, 1.15);
  body.castShadow = true;
  g.add(body);
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.38, 8), bagMat);
  knot.position.set(0.08, 0.58, -0.08);
  knot.rotation.z = 0.35;
  knot.rotation.x = -0.2;
  g.add(knot);
  // biała wstążka owinięta wokół worka (poziomo i pionowo)
  const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.055, 6, 28), ribbonMat);
  band1.scale.set(1, 1.15, 0.82);
  band1.rotation.x = Math.PI / 2;
  band1.position.y = 0.05;
  g.add(band1);
  const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.055, 6, 28), ribbonMat);
  band2.scale.set(0.82, 1, 1.15);
  band2.rotation.y = Math.PI / 2;
  band2.position.y = 0.0;
  g.add(band2);
  // kokarda na szczycie: dwie "wstęgi" + węzełek + ostrokrzew z jagodami
  [-1, 1].forEach((sx) => {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), ribbonMat);
    loop.scale.set(1.4, 0.55, 0.8);
    loop.position.set(sx * 0.22, 0.66, 0.0);
    loop.rotation.z = -sx * 0.35;
    g.add(loop);
  });
  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), ribbonMat);
  bowKnot.position.set(0, 0.64, 0);
  g.add(bowKnot);
  [-1, 1].forEach((sx) => {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 5), holly);
    leaf.position.set(sx * 0.16, 0.78, 0.12);
    leaf.rotation.z = -sx * 1.1;
    g.add(leaf);
  });
  [[0.0, 0.76, 0.14], [0.07, 0.74, 0.18], [-0.06, 0.74, 0.18]].forEach(([x, y, z]) => {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), goldMat);
    berry.position.set(x, y, z);
    g.add(berry);
  });
  return g;
}

// ---------- Plansza 4: trójskrzydłowy budynek gospodarczy (żółty, dach dwuspadowy + kontynuacje jednospadowe) ----------
// Czysto wizualne — bez kolizji i bez możliwości wjazdu do środka (na razie).
function createGableWing(width, length, wallHeight, pitchDeg, wallColor, roofColor, doorSize) {
  const g = new THREE.Group();
  const halfW = width / 2;
  const pitchRad = THREE.Math.degToRad(pitchDeg);
  const rise = halfW * Math.tan(pitchRad);
  const slopeLength = Math.sqrt(halfW * halfW + rise * rise);

  const wallMat = toonMat(wallColor);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, length), wallMat);
  walls.position.y = wallHeight / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // trójkątne szczyty (wypełnienie pod dachem na obu krótszych bokach)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-halfW, 0);
  gableShape.lineTo(halfW, 0);
  gableShape.lineTo(0, rise);
  gableShape.lineTo(-halfW, 0);
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  const gableMat = new THREE.MeshToonMaterial({ color: wallColor, gradientMap: toonGradient, side: THREE.DoubleSide });
  const gableFront = new THREE.Mesh(gableGeo, gableMat);
  gableFront.position.set(0, wallHeight, length / 2);
  gableFront.castShadow = true;
  g.add(gableFront);
  const gableBack = new THREE.Mesh(gableGeo, gableMat);
  gableBack.position.set(0, wallHeight, -length / 2);
  gableBack.castShadow = true;
  g.add(gableBack);

  // dwuspadowy dach (dwie połacie)
  const roofMat = toonMat(roofColor);
  const roofGeo = new THREE.BoxGeometry(slopeLength, 0.12, length + 0.6);
  const roofLeft = new THREE.Mesh(roofGeo, roofMat);
  roofLeft.position.set(-halfW / 2, wallHeight + rise / 2, 0);
  roofLeft.rotation.z = pitchRad;
  roofLeft.castShadow = true;
  g.add(roofLeft);
  const roofRight = new THREE.Mesh(roofGeo, roofMat);
  roofRight.position.set(halfW / 2, wallHeight + rise / 2, 0);
  roofRight.rotation.z = -pitchRad;
  roofRight.castShadow = true;
  g.add(roofRight);

  // prostokątne drzwi na ścianie od strony drogi (stały, bezwzględny rozmiar —
  // niezależny od wysokości ściany, żeby jej podniesienie ich nie zmieniało)
  if (doorSize) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(doorSize.w, doorSize.h), toonMat(0x3B2E22));
    door.position.set(0, doorSize.h / 2, length / 2 + 0.03);
    g.add(door);
  }

  return g;
}

// Wariant środkowej części z PRAWDZIWYM otworem drzwiowym (bez drzwi) i pustym
// wnętrzem — "hala 2". Ściany budowane jako osobne, cienkie panele (nie jedna
// pełna bryła), więc w miejscu drzwi zostaje faktyczny, przejezdny otwór.
function createMiddleWingOpen(width, length, wallHeight, pitchDeg, wallColor, roofColor, doorW, doorH) {
  const g = new THREE.Group();
  const halfW = width / 2;
  const halfL = length / 2;
  const pitchRad = THREE.Math.degToRad(pitchDeg);
  const rise = halfW * Math.tan(pitchRad);
  const slopeLength = Math.sqrt(halfW * halfW + rise * rise);
  const wallMat = toonMat(wallColor);
  const T = 0.18; // grubość ścian zewnętrznych

  // tylna ściana (pełna)
  const back = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, T), wallMat);
  back.position.set(0, wallHeight / 2, -halfL + T / 2);
  back.castShadow = true;
  back.receiveShadow = true;
  g.add(back);

  // ściany boczne (pełne, na całej długości)
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(T, wallHeight, length), wallMat);
  sideL.position.set(-halfW + T / 2, wallHeight / 2, 0);
  sideL.castShadow = true;
  sideL.receiveShadow = true;
  g.add(sideL);
  const sideR = new THREE.Mesh(new THREE.BoxGeometry(T, wallHeight, length), wallMat);
  sideR.position.set(halfW - T / 2, wallHeight / 2, 0);
  sideR.castShadow = true;
  sideR.receiveShadow = true;
  g.add(sideR);

  // przednia ściana z PRAWDZIWYM otworem drzwiowym: lewy fragment, prawy
  // fragment, nadproże nad otworem — sam otwór zostaje pusty (przejezdny)
  const segW = (width - doorW) / 2;
  if (segW > 0.05) {
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(segW, wallHeight, T), wallMat);
    frontL.position.set(-halfW + segW / 2, wallHeight / 2, halfL - T / 2);
    frontL.castShadow = true;
    g.add(frontL);
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(segW, wallHeight, T), wallMat);
    frontR.position.set(halfW - segW / 2, wallHeight / 2, halfL - T / 2);
    frontR.castShadow = true;
    g.add(frontR);
  }
  const lintelH = wallHeight - doorH;
  if (lintelH > 0.05) {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintelH, T), wallMat);
    lintel.position.set(0, doorH + lintelH / 2, halfL - T / 2);
    lintel.castShadow = true;
    g.add(lintel);
  }

  // trójkątne szczyty
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-halfW, 0);
  gableShape.lineTo(halfW, 0);
  gableShape.lineTo(0, rise);
  gableShape.lineTo(-halfW, 0);
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  const gableMat = new THREE.MeshToonMaterial({ color: wallColor, gradientMap: toonGradient, side: THREE.DoubleSide });
  const gableFront = new THREE.Mesh(gableGeo, gableMat);
  gableFront.position.set(0, wallHeight, halfL);
  g.add(gableFront);
  const gableBack = new THREE.Mesh(gableGeo, gableMat);
  gableBack.position.set(0, wallHeight, -halfL);
  g.add(gableBack);

  // dwuspadowy dach (dwie połacie) — bez zmian
  const roofMat = toonMat(roofColor);
  const roofGeo = new THREE.BoxGeometry(slopeLength, 0.12, length + 0.6);
  const roofLeft = new THREE.Mesh(roofGeo, roofMat);
  roofLeft.position.set(-halfW / 2, wallHeight + rise / 2, 0);
  roofLeft.rotation.z = pitchRad;
  roofLeft.castShadow = true;
  g.add(roofLeft);
  const roofRight = new THREE.Mesh(roofGeo, roofMat);
  roofRight.position.set(halfW / 2, wallHeight + rise / 2, 0);
  roofRight.rotation.z = -pitchRad;
  roofRight.castShadow = true;
  g.add(roofRight);

  // ---------- Wnętrze: "hala 2" ----------
  const wainscotH = 1.4; // ok. połowa wysokości traktora
  const innerHalfW = halfW - T;
  const innerHalfL = halfL - T;

  // podłoga — piasek, jak na ujeżdżalni
  const sandTex = makeSandTexture();
  sandTex.repeat.set(2, 3);
  const floorMat = new THREE.MeshToonMaterial({ map: sandTex, gradientMap: toonGradient });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(innerHalfW * 2, innerHalfL * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.03, 0);
  floor.receiveShadow = true;
  g.add(floor);

  // ściany wewnątrz: czerwone, z drewnianą "obudową" z pionowych deseczek
  // do wysokości ok. połowy traktora
  const plankTex = makePlankTexture();
  const redMat = new THREE.MeshToonMaterial({ color: 0xB3352A, gradientMap: toonGradient, side: THREE.DoubleSide });

  function addInteriorBand(segLength, rotY, posX, posZ) {
    const tex = plankTex.clone();
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(Math.max(1, Math.round(segLength / 0.7)), 1);
    const plankMat = new THREE.MeshToonMaterial({ map: tex, gradientMap: toonGradient, side: THREE.DoubleSide });

    const wood = new THREE.Mesh(new THREE.PlaneGeometry(segLength, wainscotH), plankMat);
    wood.position.set(posX, wainscotH / 2, posZ);
    wood.rotation.y = rotY;
    g.add(wood);

    const red = new THREE.Mesh(new THREE.PlaneGeometry(segLength, wallHeight - wainscotH), redMat);
    red.position.set(posX, wainscotH + (wallHeight - wainscotH) / 2, posZ);
    red.rotation.y = rotY;
    g.add(red);
  }

  addInteriorBand(innerHalfW * 2, 0, 0, -innerHalfL + 0.04);          // tylna ściana
  addInteriorBand(innerHalfL * 2, Math.PI / 2, -innerHalfW + 0.04, 0); // lewa ściana
  addInteriorBand(innerHalfL * 2, Math.PI / 2, innerHalfW - 0.04, 0);  // prawa ściana

  // "Niby-drzwi" — tylko wizualne (bez kolizji/przejścia), po jednych na
  // każdej bocznej ścianie wnętrza, w tylnej części hali, naprzeciwko siebie —
  // symbolicznie prowadzą do bocznych skrzydeł budynku.
  function addFakeSideDoor(side) {
    const doorW = 1.1, doorH = 2.3;
    const doorZ = -innerHalfL + 3;
    const panelMat = toonMat(0x3B2E22);
    const frameMat2 = toonMat(0x5C4326);

    const grp = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), panelMat);
    grp.add(panel);
    // pionowe boki ramy
    [-1, 1].forEach((fx) => {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH + 0.1, 0.05), frameMat2);
      fr.position.set(fx * (doorW / 2 + 0.03), 0, -0.02);
      grp.add(fr);
    });
    // nadproże
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 0.08, 0.05), frameMat2);
    frameTop.position.set(0, doorH / 2 + 0.03, -0.02);
    grp.add(frameTop);
    // klamka
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), toonMat(0xC9C9C0));
    handle.position.set(side > 0 ? -doorW * 0.35 : doorW * 0.35, 0, 0.03);
    grp.add(handle);

    // świąteczny wieniec nad drzwiami (jak na drzwiach zewnętrznych)
    const wr = xmasWreath(0.36, 0.07, true);
    wr.position.set(0, doorH / 2 + 0.07 + 0.2 + 0.36, 0.06);
    grp.add(wr);

    grp.position.set(side * (innerHalfW - 0.1), doorH / 2, doorZ);
    grp.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(grp);
  }
  addFakeSideDoor(-1); // lewa ściana — w stronę lewego skrzydła
  addFakeSideDoor(1);  // prawa ściana — w stronę prawego skrzydła (naprzeciwko)

  // Świąteczne drobiazgi w środku: lampki na tylnej ścianie + prezenty w tylnych rogach
  (function xmasInterior() {
    const L = new XmasLights(g, 1);
    const zw = -innerHalfL + 0.2;
    L.swag(new THREE.Vector3(-innerHalfW + 0.4, 4.4, zw), new THREE.Vector3(innerHalfW - 0.4, 4.4, zw),
      { every: 1.6, sag: 0.45, per: 2, arm: new THREE.Vector3(0, 0, -0.16) });
    L.build();
    // dodatkowe drobne ozdoby: girlandy na bocznych ścianach, wieńce, bombki i choinka
    const L2 = new XmasLights(g, 1);
    [-1, 1].forEach((side) => {
      const xw = side * (innerHalfW - 0.2);
      L2.swag(new THREE.Vector3(xw, 3.6, -innerHalfL + 1.5), new THREE.Vector3(xw, 3.6, innerHalfL - 1.5),
        { every: 2.0, sag: 0.4, per: 2, arm: new THREE.Vector3(-side * 0.16, 0, 0) });
      [-0.3, 0.3].forEach((k) => {
        const w = xmasWreath(0.45, 0.09, false);
        w.position.set(side * (innerHalfW - 0.12), 2.4, innerHalfL * k);
        w.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(w);
      });
    });
    L2.build();
    [-0.5, -0.17, 0.17, 0.5].forEach((k, i) => {
      xmasBauble(g, new THREE.Vector3(innerHalfW * k, wallHeight + rise * (1 - Math.abs(k)) - 0.2, 0), 0.16,
        [0xD62828, 0xE8B923, 0x2F6FD0, 0xF4F4F4][i], 0.5);
    });
    (function hallTree() {
      const tr = new THREE.Group();
      [[1.0, 1.1, 0.9], [0.8, 1.0, 1.7], [0.55, 0.9, 2.4]].forEach(([r, h, y]) => {
        const c = new THREE.Mesh(new THREE.ConeGeometry(r, h * 1.6, 12), xGreenMat);
        c.position.y = y; c.castShadow = true; tr.add(c);
      });
      const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8), toonMat(0x5C3A1E));
      tk.position.y = 0.25; tr.add(tk);
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), xGoldMat);
      st.position.y = 3.35; tr.add(st);
      [[0.5, 1.0, 0.4, 0xD62828], [-0.45, 1.5, 0.3, 0xE8B923], [0.2, 2.0, 0.5, 0x2F6FD0], [-0.2, 2.5, 0.25, 0xD62828], [0.3, 1.3, -0.6, 0xF4F4F4]]
        .forEach(([x, y, z, col]) => {
          const bb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshPhongMaterial({ color: col, shininess: 90 }));
          bb.position.set(x, y, z); tr.add(bb);
        });
      tr.position.set(innerHalfW - 2.6, 0, -innerHalfL + 2.6);
      g.add(tr);
    })();
    [-1, 1].forEach((side) => {
      const cx = side * (innerHalfW - 1.1), cz = -innerHalfL + 1.1;
      const big = xmasGift(0.75, 0.6, 0.75, 0x1F7A3A, 0xF4F4F4, side * 0.25);
      big.position.set(cx, 0.03, cz);
      const mid = xmasGift(0.5, 0.42, 0.5, 0x2F6FD0, 0xF4F4F4, -side * 0.3);
      mid.position.set(cx - side * 0.8, 0.03, cz + 0.05);
      const small = xmasGift(0.34, 0.3, 0.34, 0xF4F4F4, 0xD62828, side * 0.6);
      small.position.set(cx, 0.63, cz);
      g.add(big, mid, small);
    });
  })();

  // Drewniany kozioł do skakania — jeden koniec ma nogi ok. 2x wyższe niż
  // drugi, przez co "grzbiet" jest pochylony. Ustawiony niedaleko wejścia,
  // po lewej stronie, ale bliżej środka (nie przy samej ścianie).
  function createVaultingHorse(lowLegH, highLegH, benchLen, benchW) {
    const vg = new THREE.Group();
    const woodMat = toonMat(0x8B5A2B);
    const padMat = toonMat(0x6B3E23);
    const legMat = toonMat(0x5C3A1E);
    const halfBenchL = benchLen / 2;

    function addLegPair(zPos, legH) {
      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, legH, 8), legMat);
        leg.position.set(side * (benchW / 2 - 0.1), legH / 2, zPos);
        leg.castShadow = true;
        vg.add(leg);
      });
      const brace = new THREE.Mesh(new THREE.BoxGeometry(benchW - 0.2, 0.05, 0.05), legMat);
      brace.position.set(0, legH * 0.35, zPos);
      vg.add(brace);
    }
    addLegPair(-halfBenchL + 0.15, lowLegH);
    addLegPair(halfBenchL - 0.15, highLegH);

    // pochylona, WALCOWATA belka (grzbiet kozła) — łączy oba końce na różnych
    // wysokościach; kolor granatowy, nieco grubsza niż wcześniejsza (płaska) wersja
    const navyMat = toonMat(0x1F3864);
    const dy = highLegH - lowLegH;
    const dz = benchLen;
    const beamLen = Math.hypot(dy, dz);
    const beamRadius = 0.4;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(beamRadius, beamRadius, beamLen, 14), navyMat);
    beam.position.set(0, (lowLegH + highLegH) / 2, 0);
    beam.rotation.x = Math.atan2(dz, dy);
    beam.castShadow = true;
    vg.add(beam);

    // ---- Świąteczny akcent: renifer z kozła (rogi + czerwony nos), wieniec i lampki ----
    (function xmasHorse() {
      const th = Math.atan2(dz, dy);
      const ax = new THREE.Vector3(0, Math.cos(th), Math.sin(th));    // oś belki (w stronę wysokiego końca)
      const up = new THREE.Vector3(0, Math.sin(th), -Math.cos(th));   // „góra” prostopadła do osi
      const C = new THREE.Vector3(0, (lowLegH + highLegH) / 2, 0);
      const pt = (t, r) => C.clone().addScaledVector(ax, t).addScaledVector(up, r);
      // lampki wzdłuż grzbietu
      const L = new XmasLights(vg, 1);
      L.swag(pt(-beamLen / 2 + 0.15, beamRadius + 0.03), pt(beamLen / 2 - 0.25, beamRadius + 0.03),
        { every: 0.55, sag: 0.04, per: 2 });
      L.build();
      // wieniec owinięty wokół belki (pierścień prostopadły do osi) z czerwoną kokardą
      const ring = new THREE.Group();
      const wr = xmasWreath(beamRadius + 0.02, 0.07, false);
      wr.rotation.x = Math.PI / 2;
      ring.add(wr);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), xRedMat);
      bow.position.set(0, 0, -(beamRadius + 0.08));
      ring.add(bow);
      ring.position.copy(pt(-beamLen * 0.12, 0));
      ring.rotation.x = th;
      vg.add(ring);
      // czerwony nos na wysokim końcu
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshPhongMaterial({ color: 0xD62828, shininess: 90, specular: 0xffffff }));
      nose.position.copy(C.clone().addScaledVector(ax, beamLen / 2 + 0.1));
      nose.castShadow = true;
      vg.add(nose);
      // rogi
      const antlerMat = toonMat(0xC9A26B);
      [-1, 1].forEach((sx) => {
        const base = pt(beamLen / 2 - 0.35, beamRadius - 0.05); base.x = sx * 0.2;
        const P = (dx, dy2, dz2) => base.clone().add(new THREE.Vector3(sx * dx, dy2, dz2));
        const main = new THREE.CatmullRomCurve3([P(0, 0, 0), P(0.1, 0.3, -0.03), P(0.28, 0.6, -0.08), P(0.32, 0.9, -0.02)]);
        const mk = (curve, r) => { const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, r, 6, false), antlerMat); m.castShadow = true; vg.add(m); };
        mk(main, 0.035);
        mk(new THREE.CatmullRomCurve3([P(0.1, 0.3, -0.03), P(0.22, 0.45, 0.1), P(0.34, 0.62, 0.2)]), 0.025);
        mk(new THREE.CatmullRomCurve3([P(0.28, 0.6, -0.08), P(0.42, 0.72, -0.18), P(0.52, 0.9, -0.2)]), 0.025);
        // czerwona bombka na czubku rogu
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), xRedMat);
        ball.position.copy(P(0.32, 0.95, -0.02));
        vg.add(ball);
      });
    })();

    return vg;
  }

  const vaultingHorse = createVaultingHorse(1.6 * 0.8, 3.2 * 0.8, 3.2, 0.7);
  vaultingHorse.position.set(-halfW * 0.4, 0, halfL - 5);
  vaultingHorse.rotation.y = -0.35; // lekki kąt — niższy koniec kieruje się w stronę środka hali
  g.add(vaultingHorse);

  // Stalowa kratownica dachowa — standardowy kształt jak w halach
  // przemysłowych: dwa pasy górne (pod kątem połaci dachu), pas dolny (poziomy,
  // na wysokości okapu) i skratowanie w zygzak pomiędzy nimi.
  function createRoofTruss(spanHalfW, riseH, thickness) {
    const truss = new THREE.Group();
    const steelMat = toonMat(0x8A8F94);
    const barR = 0.05;
    const braceR = barR * 0.7;

    // Łączy dwa punkty (x0,y0)-(x1,y1) prętem stalowym — jednoznaczna,
    // poprawna rotacja niezależnie od kierunku, więc nic nie "ucieka" w złą stronę.
    function addBar(x0, y0, x1, y1, radius) {
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 0.001) return;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), steelMat);
      bar.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      bar.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      bar.castShadow = true;
      truss.add(bar);
    }

    // pas dolny (poziomy) — dokładnie na wysokości okapu (y = 0); wszystkie
    // pozostałe pręty leżą WYŁĄCZNIE powyżej (y >= 0), nic nie wystaje poniżej.
    addBar(-spanHalfW, 0, spanHalfW, 0, barR);

    // dwa pasy górne (pod kątem połaci, od okapu do kalenicy)
    addBar(-spanHalfW, 0, 0, riseH, barR);
    addBar(0, riseH, spanHalfW, 0, barR);

    // słupek na kalenicy (środek, łączy pas dolny ze szczytem)
    addBar(0, 0, 0, riseH, barR);

    // skratowanie: słupki pionowe + skosy do dachu — standardowy układ,
    // wyłącznie w przestrzeni powyżej pasa dolnego.
    const segments = 3;
    [-1, 1].forEach((side) => {
      for (let i = 1; i < segments; i++) {
        const s = i / segments;
        const x = side * spanHalfW * (1 - s);
        const yTop = riseH * s;
        addBar(x, 0, x, yTop, braceR); // słupek pionowy
      }
      for (let i = 0; i < segments; i++) {
        const s0 = i / segments, s1 = (i + 1) / segments;
        const xBottom = side * spanHalfW * (1 - s0);
        const xTopNext = side * spanHalfW * (1 - s1);
        const yTopNext = riseH * s1;
        addBar(xBottom, 0, xTopNext, yTopNext, braceR); // skos
      }
    });

    truss.scale.z = thickness;
    return truss;
  }

  function addRoofTrusses() {
    const trussCount = 4;
    const margin = length * 0.12;
    const usable = length - margin * 2;
    for (let i = 0; i < trussCount; i++) {
      const t = trussCount === 1 ? 0.5 : i / (trussCount - 1);
      const z = -usable / 2 + t * usable;
      const truss = createRoofTruss(innerHalfW, rise - 0.05, 0.12);
      truss.position.set(0, wallHeight, z);
      g.add(truss);
    }
  }
  addRoofTrusses();

  g.userData.footprint = { halfW, halfL, T };
  return g;
}

// Boczne skrzydło z dachem JEDNOSPADOWYM będącym dosłowną kontynuacją połaci
// głównego (dwuspadowego) dachu — ta sama linia i kąt nachylenia, opadająca
// od wysokiej krawędzi (przy środkowej części) do niższej krawędzi zewnętrznej.
function createLeanToWing(width, length, innerHeight, pitchDeg, wallColor, roofColor, innerSide, doorSize) {
  const g = new THREE.Group();
  const halfW = width / 2;
  const pitchRad = THREE.Math.degToRad(pitchDeg);
  const outerHeight = innerHeight - width * Math.tan(pitchRad);
  const innerX = innerSide * halfW;
  const outerX = -innerSide * halfW;

  const wallMat = toonMat(wallColor);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, outerHeight, length), wallMat);
  walls.position.y = outerHeight / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // trójkątne wypełnienie od strony środkowej części (od outerHeight do innerHeight)
  const fillShape = new THREE.Shape();
  fillShape.moveTo(outerX, 0);
  fillShape.lineTo(innerX, 0);
  fillShape.lineTo(innerX, innerHeight - outerHeight);
  fillShape.lineTo(outerX, 0);
  const fillGeo = new THREE.ShapeGeometry(fillShape);
  const fillMat = new THREE.MeshToonMaterial({ color: wallColor, gradientMap: toonGradient, side: THREE.DoubleSide });
  const fillFront = new THREE.Mesh(fillGeo, fillMat);
  fillFront.position.set(0, outerHeight, length / 2);
  fillFront.castShadow = true;
  g.add(fillFront);
  // UWAGA: BEZ rotation.y=PI — dla tego asymetrycznego trójkąta taka rotacja
  // odwracała stronę z wysoką krawędzią (ta sama geometria + DoubleSide daje
  // poprawny, niemylony profil po obu stronach).
  const fillBack = new THREE.Mesh(fillGeo, fillMat);
  fillBack.position.set(0, outerHeight, -length / 2);
  fillBack.castShadow = true;
  g.add(fillBack);

  // jednospadowy dach — pojedyncza połać, kontynuacja tego samego kąta
  const dx = innerX - outerX;
  const dy = innerHeight - outerHeight;
  const slopeLen = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.12, length + 0.6), toonMat(roofColor));
  roof.position.set((innerX + outerX) / 2, (innerHeight + outerHeight) / 2, 0);
  roof.rotation.z = angle;
  roof.castShadow = true;
  g.add(roof);

  if (doorSize) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(doorSize.w, doorSize.h), toonMat(0x3B2E22));
    door.position.set(0, doorSize.h / 2, length / 2 + 0.03);
    g.add(door);
  }

  g.userData.outerHeight = outerHeight;
  return g;
}

// Prosta, stylizowana głowa konia (skierowana lokalnie w +Z), "wystająca" z okienka.
function createHorseHead() {
  const g = new THREE.Group();
  const skinMat = toonMat(0x8B5A2B);
  const darkMat = toonMat(0x241B12);
  const maneMat = toonMat(0x3B2A1A);
  const noseMat = toonMat(0x5C4033);

  const neckAngle = Math.PI / 4; // ok. 45° w górę od ściany
  const neckLength = 1.15;
  const neckDropAngle = 0.4;     // o tyle głowa "opada" w dół względem kierunku szyi

  // szyja — grupa obrócona pod kątem ok. 45° w górę; walec i grzywa są jej
  // dziećmi, więc grzywa poprawnie "jedzie" po wierzchu szyi niezależnie od kąta
  const neckGroup = new THREE.Group();
  neckGroup.rotation.x = neckAngle;
  g.add(neckGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.33, neckLength, 10), skinMat);
  neck.position.y = neckLength / 2;
  neck.castShadow = true;
  neckGroup.add(neck);

  // grzywa — cienki, ciągły pasek WYŁĄCZNIE na wierzchu szyi
  const neckMane = new THREE.Mesh(new THREE.BoxGeometry(0.07, neckLength * 0.92, 0.05), maneMat);
  neckMane.position.set(0, neckLength / 2, -0.29);
  neckGroup.add(neckMane);

  // głowa — osobna grupa zaczepiona na końcu szyi, opadająca naturalnie w dół
  const head = new THREE.Group();
  head.position.set(0, Math.sin(neckAngle) * neckLength, Math.cos(neckAngle) * neckLength);
  head.rotation.x = neckDropAngle;
  g.add(head);

  // czaszka — wydłużona, spłaszczona z boków (bardziej koński kształt niż kula)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), skinMat);
  skull.scale.set(0.85, 0.92, 1.15);
  skull.position.set(0, 0.1, 0.28);
  skull.castShadow = true;
  head.add(skull);

  // pysk — zwężający się w stronę nozdrzy
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.19, 0.6, 10), skinMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.05, 0.72);
  muzzle.castShadow = true;
  head.add(muzzle);

  // koniec pyska (nieco ciemniejszy, zaokrąglony)
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), noseMat);
  noseTip.position.set(0, -0.08, 1.02);
  head.add(noseTip);

  // chrapy
  const nostrilGeo = new THREE.SphereGeometry(0.028, 6, 6);
  const nostrilL = new THREE.Mesh(nostrilGeo, darkMat);
  nostrilL.position.set(-0.055, -0.08, 1.09);
  head.add(nostrilL);
  const nostrilR = new THREE.Mesh(nostrilGeo, darkMat);
  nostrilR.position.set(0.055, -0.08, 1.09);
  head.add(nostrilR);

  // oczy
  const eyeGeo = new THREE.SphereGeometry(0.042, 8, 8);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.26, 0.16, 0.35);
  head.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, darkMat);
  eyeR.position.set(0.26, 0.16, 0.35);
  head.add(eyeR);

  // uszy — postawione, lekko odchylone na boki
  const earGeo = new THREE.ConeGeometry(0.09, 0.3, 6);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(-0.15, 0.46, -0.02);
  earL.rotation.set(-0.15, 0, 0.3);
  head.add(earL);
  const earR = new THREE.Mesh(earGeo, skinMat);
  earR.position.set(0.15, 0.46, -0.02);
  earR.rotation.set(-0.15, 0, -0.3);
  head.add(earR);

  // grzywa na głowie (kontynuacja grzywy z szyi)
  const headMane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.27, 0.5), maneMat);
  headMane.position.set(0, 0.28, -0.08);
  head.add(headMane);

  return g;
}

// Dodaje 6 niewielkich, WYRAŹNIE widocznych okienek (bryłowa rama + ciemny
// otwór) z wystającymi głowami koni na zewnętrznej, dłuższej ścianie
// skrzydła (skierowanej lokalnie w +X).
function addStableWindows(wingGroup, width, length, wallH) {
  const halfW = width / 2;
  const winY = wallH * 0.58;
  const count = 6;
  const usableLen = length * 0.72;
  const winW = 0.85, winH = 0.95; // delikatnie powiększone (mieszczą kątowo wystającą szyję)
  const frameMat = toonMat(0xB3352A); // czerwona rama
  const holeMat = toonMat(0x0A0A0A);  // czarny otwór

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const z = -usableLen / 2 + t * usableLen;

    // rama okienna — bryła lekko wystająca ze ściany, dobrze widoczna z każdej strony
    const frameThickness = 0.22;
    const frameOuterX = halfW + 0.08 + frameThickness / 2; // najbardziej wysunięta na zewnątrz ściana ramy
    const frame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, winH + 0.16, winW + 0.16), frameMat);
    frame.position.set(halfW + 0.08, winY, z);
    frame.castShadow = true;
    wingGroup.add(frame);

    // ciemny otwór osadzony w ramie — celowo COFNIĘTY względem zewnętrznej
    // ściany ramy (inaczej ich powierzchnie pokrywałyby się dokładnie,
    // powodując migotanie / z-fighting)
    const holeThickness = 0.1;
    const holeOuterX = frameOuterX - 0.04; // margines, żeby nie stykać się z zewnętrzną ścianą ramy
    const hole = new THREE.Mesh(new THREE.BoxGeometry(holeThickness, winH, winW), holeMat);
    hole.position.set(holeOuterX - holeThickness / 2, winY, z);
    wingGroup.add(hole);

    // głowa konia wystająca z okna — nasada szyi zaczyna się w otworze,
    // cała szyja i łeb wystają wyraźnie na zewnątrz ściany
    const head = createHorseHead();
    head.rotation.y = Math.PI / 2;
    head.position.set(holeOuterX - holeThickness / 2, winY, z);
    head.scale.set(0.95, 0.95, 0.95);
    wingGroup.add(head);
  }
}

// Okna i pojedyncze drzwi na ścianie od strony plansza-5 (lewe skrzydło):
// 5 okien (licząc od strony wejścia do hali 2) + 1 drzwi + 2 okna. Okna są
// szerokie i niskie (pozioma linia dłuższa niż pionowa), umieszczone wyżej
// niż okna z końmi po drugiej stronie budynku.
function addOfficeWindowsAndDoor(wingGroup, width, length, wallH, realOuterHeight) {
  const halfW = width / 2;
  const stableWinY = wallH * 0.58; // wysokość okien z końmi (punkt odniesienia)
  const winY = Math.min(stableWinY * (5 / 3), wallH - 0.2 - 0.25); // "o 2/3 wyżej", z zapasem od dachu
  const winW = 1.1, winH = 0.45;
  const doorW = 1.3, doorH = 2.2;
  const frameMat = toonMat(0x3A3A3A);
  const paneMat = toonMat(0x9DBAC7);
  const doorFrameMat = toonMat(0x5C4326);
  const doorMat = toonMat(0x3B2E22);

  const usableLen = length * 0.78;
  const count = 8; // 5 okien + 1 drzwi + 2 okna
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const z = usableLen / 2 - t * usableLen; // start od frontu (strona wejścia do hali 2)
    const isDoor = i === 5;

    if (isDoor) {
      const frameThickness = 0.22;
      const dFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, doorH + 0.14, doorW + 0.14), doorFrameMat);
      dFrame.position.set(-(halfW + 0.08), doorH / 2, z);
      dFrame.castShadow = true;
      wingGroup.add(dFrame);
      const holeThickness = 0.1;
      const dHole = new THREE.Mesh(new THREE.BoxGeometry(holeThickness, doorH, doorW), doorMat);
      dHole.position.set(-(halfW + 0.08) + 0.04 + holeThickness / 2, doorH / 2, z);
      wingGroup.add(dHole);

      // Czerwone zadaszenie na brązowych słupkach — TERAZ z DOKŁADNIE takim
      // samym nachyleniem jak główny dach (10°) i osadzone równo na
      // wysokości okapu, więc jest prawdziwym, płynnym przedłużeniem
      // połaci dachu głównego skrzydła, a nie osobną konstrukcją pod innym kątem.
      const roofPitchRad = THREE.Math.degToRad(10);
      const canopyDepth = 1.15 * 3;
      const innerX = -(halfW + 0.08);
      const outerX = innerX - canopyDepth;
      const topY = realOuterHeight; // dokładnie linia okapu PRAWDZIWEGO, aktualnego dachu
      const outerY = topY - canopyDepth * Math.tan(roofPitchRad);
      const canopyPostMat = toonMat(0x6B4226);
      const canopyRoofMat = toonMat(0xB3352A);
      const canopyWidth = (doorW + 0.3) * 1.8;
      const postRadius = 0.1; // 2x grubsze niż wcześniej

      [-1, 1].forEach((s) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(postRadius, postRadius, outerY, 6), canopyPostMat);
        post.position.set(outerX + 0.2, outerY / 2, z + s * (canopyWidth / 2 - 0.15));
        post.castShadow = true;
        wingGroup.add(post);
      });

      const dxp = outerX - innerX;
      const dyp = outerY - topY;
      const canopyLen = Math.hypot(dxp, dyp);
      const canopyAngle = Math.atan2(dyp, dxp);
      const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(canopyLen, 0.09, canopyWidth), canopyRoofMat);
      canopyRoof.position.set((innerX + outerX) / 2, (topY + outerY) / 2, z);
      canopyRoof.rotation.z = canopyAngle;
      canopyRoof.castShadow = true;
      wingGroup.add(canopyRoof);
      // fragment "wypełniający" łączący zadaszenie z dachem głównego
      // skrzydła — DOTYKAJĄ SIĘ fizycznie, żeby zadaszenie sprawiało
      // wrażenie ciągłego przedłużenia dachu, a nie osobnej konstrukcji
      const filler = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, canopyWidth), canopyRoofMat);
      filler.position.set(innerX + 0.45, topY - 0.02, z);
      wingGroup.add(filler);
    } else {
      const frameThickness = 0.2;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, winH + 0.14, winW + 0.14), frameMat);
      frame.position.set(-(halfW + 0.08), winY, z);
      frame.castShadow = true;
      wingGroup.add(frame);
      const holeThickness = 0.08;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(holeThickness, winH, winW), paneMat);
      pane.position.set(-(halfW + 0.08) + 0.04 + holeThickness / 2, winY, z);
      wingGroup.add(pane);
    }
  }
}


// Wieniec na przednich drzwiach skrzydła bocznego (drzwi = płaszczyzna na z = length/2 + 0.03)
function xmasFrontDoorWreath(wing, door, zFront, R, tube) {
  const w = xmasWreath(R, tube, true);
  w.position.set(0, door.h * 0.62, zFront + 0.03 + 0.01 + tube);
  wing.add(w);
}
// Girlanda świateł i bombek nad wjazdem do hali 2 — przypięta klipsami do frontowej ściany (nad otworem)
function xmasHallFrontSwag(mid, width, length, wallHeight, doorW, doorH) {
  const L = new XmasLights(mid, 1);
  const zFace = length / 2, off = 0.22, y0 = Math.min(wallHeight - 0.7, doorH + 1.3);
  const sw = L.swag(new THREE.Vector3(-width / 2 + 0.4, y0, zFace + off), new THREE.Vector3(width / 2 - 0.4, y0, zFace + off),
                    { every: 1.5, sag: 0.4, per: 3, arm: new THREE.Vector3(0, 0, -off) });
  const cols = [0xD62828, 0x1E88E5, 0xC2185B, 0x2E9E3F];
  sw.clips.forEach((cp, i) => {
    if (i === 0 || i === sw.clips.length - 1) return;
    xmasBauble(mid, cp.clone(), 0.17, cols[i % cols.length], 0.35);
  });
  L.build();
}

const HALA2_BOUNDS = { xMin: 0, xMax: 0, zMin: 0, zMax: 0, doorHalfW: 0 };
function addFarmBuilding() {
  const hallLengthRef = (PLOT2_X_MAX - PLOT2_X_MIN) / 3; // 20 — punkt odniesienia (oryginalna długość hali z plansza-2)
  const hallWidthRef = ((PLAY_Z_MAX - PLAY_Z_MIN) / 3) * 0.72; // aktualna szerokość hali (12)

  const sideWidth = 8; // boczne skrzydła poszerzone (z 6 do 8 — bezpieczny margines od ogrodzeń działki)
  const midWidth = hallWidthRef;        // 12 — środkowe, szersze skrzydło
  const pitchDeg = 10;
  const prevWallHeight = 4 * 1.5;        // poprzednia wysokość (6) — punkt odniesienia dla drzwi/okien
  const wallHeight = prevWallHeight * 1.25; // o kolejne 25% wyższe (7.5)
  const wallColor = 0xE3B23C;   // żółty
  const roofColor = 0xB3352A;   // czerwony
  const T = 0.18;

  // Budynek wydłużony "z tyłu" (od południa) — front (drzwi/okna, strona
  // drogi) zostaje na miejscu, tył sięga niemal do ogrodzenia.
  const frontZ = PLAY_Z_CENTER + hallLengthRef / 2 + 4.8; // przesunięty ku drodze polnej
  const backZ = PLAY_Z_MIN + 2 + 4.8;               // przesunięty razem z frontem
  const length = frontZ - backZ;
  const buildingCenterZ = (frontZ + backZ) / 2;

  // Drzwi i okna liczone od POPRZEDNIEJ wysokości/długości oraz NOWEJ
  // (poszerzonej) szerokości skrzydeł bocznych — drzwi boczne skalują się
  // razem z poszerzeniem.
  const prevSideOuterHeight = prevWallHeight - sideWidth * Math.tan(THREE.Math.degToRad(pitchDeg));
  // PRAWDZIWA (aktualna) wysokość okapu bocznych skrzydeł — inna niż
  // prevSideOuterHeight, bo ta ostatnia celowo bazuje na starej wysokości
  // ściany (tylko po to, by drzwi/okna nie rosły). Zadaszenie musi znać
  // realną wysokość dachu, żeby się z nim naprawdę stykać.
  const realSideOuterHeight = wallHeight - sideWidth * Math.tan(THREE.Math.degToRad(pitchDeg));
  const middleDoor = { w: midWidth * 0.82, h: prevWallHeight * 0.92 };
  const sideDoor = { w: sideWidth * 0.5, h: prevSideOuterHeight * 0.75 };

  const building = new THREE.Group();

  // lewe skrzydło — jednospadowy dach, kontynuacja lewej połaci środkowej części;
  // od strony plansza-5: 5 okien + drzwi + 2 okna (patrz addOfficeWindowsAndDoor)
  const leftX = -(midWidth / 2 + sideWidth / 2);
  const left = createLeanToWing(sideWidth, length, wallHeight, pitchDeg, wallColor, roofColor, 1, sideDoor);
  left.position.x = leftX;
  addOfficeWindowsAndDoor(left, sideWidth, length, prevSideOuterHeight, realSideOuterHeight);
  // dekoracje: okap pomijamy tam, gdzie wystaje zadaszenie drzwi biurowych
  const officeDoorZ = (length * 0.78) / 2 - (5 / 7) * (length * 0.78);
  xmasLeanTo(left, { width: sideWidth, length, innerHeight: wallHeight, pitchDeg, innerSide: 1, seed: 31, gaps: [[officeDoorZ - 2.0, officeDoorZ + 2.0]] });
  xmasFrontDoorWreath(left, sideDoor, length / 2, 0.55, 0.1);
  building.add(left);

  // środkowa część — dwuspadowy dach, PRAWDZIWY otwór drzwiowy (tych samych
  // wymiarów co dawne drzwi) zamiast drzwi — to teraz wjezdna "hala 2"
  // (teraz też dłuższa, razem z całym budynkiem)
  const middle = createMiddleWingOpen(midWidth, length, wallHeight, pitchDeg, wallColor, roofColor, middleDoor.w, middleDoor.h);
  xmasGable(middle, { width: midWidth, length, wallHeight, pitchDeg, rakes: [-1, 1], seed: 37,
                      snow: { rxMax: 1.5, bands: [[-(length / 2 - 1.5), length / 2 - 1.5, 1.8]], count: 5 } });
  xmasHallFrontSwag(middle, midWidth, length, wallHeight, middleDoor.w, middleDoor.h);
  building.add(middle);

  const midFootprint = middle.userData.footprint;
  const midInnerHalfW = midFootprint.halfW - midFootprint.T;
  const midInnerHalfL = midFootprint.halfL - midFootprint.T;
  HALA2_BOUNDS.xMin = PLOT4_CENTER_X - midInnerHalfW;
  HALA2_BOUNDS.xMax = PLOT4_CENTER_X + midInnerHalfW;
  HALA2_BOUNDS.zMin = buildingCenterZ - midInnerHalfL;
  HALA2_BOUNDS.zMax = buildingCenterZ + midInnerHalfL;
  HALA2_BOUNDS.doorHalfW = middleDoor.w / 2;

  // prawe skrzydło (od strony ujeżdżalni) — jednospadowy dach + okienka z końmi (bez zmian)
  const rightX = midWidth / 2 + sideWidth / 2;
  const right = createLeanToWing(sideWidth, length, wallHeight, pitchDeg, wallColor, roofColor, -1, sideDoor);
  right.position.x = rightX;
  addStableWindows(right, sideWidth, length, prevSideOuterHeight);
  xmasLeanTo(right, { width: sideWidth, length, innerHeight: wallHeight, pitchDeg, innerSide: -1, seed: 41 });
  xmasFrontDoorWreath(right, sideDoor, length / 2, 0.55, 0.1);
  building.add(right);

  building.position.set(PLOT4_CENTER_X, 0, buildingCenterZ);
  scene.add(building);
  ARSON_TARGETS.push({ objs: [building] });

  // ---------- Kolizja ----------
  const bx = PLOT4_CENTER_X, bz = buildingCenterZ;
  const halfL = length / 2;
  // boczne skrzydła — w pełni solidne bryły (bez zmian, nadal niedostępne)
  FARM_BLOCKERS.push({ x1: bx + leftX - sideWidth / 2, x2: bx + leftX + sideWidth / 2, z1: bz - halfL, z2: bz + halfL });
  FARM_BLOCKERS.push({ x1: bx + rightX - sideWidth / 2, x2: bx + rightX + sideWidth / 2, z1: bz - halfL, z2: bz + halfL });
  // środkowa część — tylko ściany (bez otworu drzwiowego), żeby dało się wjechać do środka
  const mHalfW = midWidth / 2;
  FARM_BLOCKERS.push({ x1: bx - mHalfW, x2: bx + mHalfW, z1: bz - halfL, z2: bz - halfL + T }); // tylna ściana
  FARM_BLOCKERS.push({ x1: bx - mHalfW, x2: bx - mHalfW + T, z1: bz - halfL, z2: bz + halfL });  // lewa ściana
  FARM_BLOCKERS.push({ x1: bx + mHalfW - T, x2: bx + mHalfW, z1: bz - halfL, z2: bz + halfL });  // prawa ściana
  // przednia ściana — dwa fragmenty po bokach otworu drzwiowego (sam otwór zostaje wolny)
  const doorHalf = middleDoor.w / 2;
  FARM_BLOCKERS.push({ x1: bx - mHalfW, x2: bx - doorHalf, z1: bz + halfL - T, z2: bz + halfL });
  FARM_BLOCKERS.push({ x1: bx + doorHalf, x2: bx + mHalfW, z1: bz + halfL - T, z2: bz + halfL });
}
addFarmBuilding();

// ---------- Garaże na plansza-5 ----------
// Dach dwuspadowy — jeden spadek od strony drogi, drugi od strony końca
// planszy. Ściana szczytowa z wizualnymi (nieprzejezdnymi) drzwiami garażowymi.
function addGarageDoorDetail(wingGroup, doorW, doorH, halfLength) {
  const doorMat = toonMat(0x6B4226); // brązowe drzwi
  const door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
  door.position.set(0, doorH / 2, halfLength + 0.03);
  wingGroup.add(door);
  const lineMat = toonMat(0x4A2E19);
  const lines = 4;
  for (let i = 1; i <= lines; i++) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.96, 0.04, 0.02), lineMat);
    line.position.set(0, (doorH / (lines + 1)) * i, halfLength + 0.045);
    wingGroup.add(line);
  }
  // rama
  const frameMat = toonMat(0x4A4A46);
  [-1, 1].forEach((fx) => {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorH + 0.12, 0.06), frameMat);
    fr.position.set(fx * (doorW / 2 + 0.03), doorH / 2, halfLength + 0.02);
    wingGroup.add(fr);
  });
}

function createNumberPlate(number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#F7F5EF';
  roundRect(ctx, 10, 10, size - 20, size - 20, 26);
  ctx.fill();
  ctx.strokeStyle = '#2E2A20';
  ctx.lineWidth = 10;
  roundRect(ctx, 10, 10, size - 20, size - 20, 26);
  ctx.stroke();
  ctx.fillStyle = '#B3352A';
  ctx.font = 'bold 150px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), size / 2, size / 2 + 12);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), mat);
}

function addGarage(centerX, centerZ, rotationY, number, lengthOverride) {
  const garageWidthX = lengthOverride || 8;
  const garageDepthZ = 8;
  const wallHeight = 3.2;
  const pitchDeg = 20;
  const wallColor = 0xE3B23C; // żółty
  const roofColor = 0xB3352A; // czerwony

  const garage = createGableWing(garageDepthZ, garageWidthX, wallHeight, pitchDeg, wallColor, roofColor, null);
  addGarageDoorDetail(garage, garageDepthZ * 0.7, wallHeight * 0.75, garageWidthX / 2);
  xmasGable(garage, { width: garageDepthZ, length: garageWidthX, wallHeight, pitchDeg, rakes: [-1, 1], seed: 50 + number,
                      eave: { z0: -(garageWidthX / 2 - 0.5), z1: garageWidthX / 2 - 0.5 },
                      snow: { rxMax: 1.1, bands: [[-(garageWidthX / 2 - 0.9), garageWidthX / 2 - 0.9, 1.3]], count: 2 } });
  // wieniec na bramie garażowej (oparty o listwy bramy, na gwoździu)
  (function () {
    const tube = 0.1, R = 0.5;
    const w = xmasWreath(R, tube, true);
    w.position.set(0, wallHeight * 0.75 * 0.5, garageWidthX / 2 + 0.07 + tube);
    garage.add(w);
  })();

  // Numer na tylnej (bezdrzwiowej) ścianie — dokładnie naprzeciwko bramy garażowej.
  if (number !== 2) {   // garaż nr 2 nie ma tabliczki z numerem
    const plate = createNumberPlate(number);
    plate.position.set(0, wallHeight * 0.55, -garageWidthX / 2 - 0.03);
    plate.rotation.y = Math.PI; // odwrócona, żeby była widoczna od zewnątrz tylnej ściany
    garage.add(plate);
  }

  garage.rotation.y = rotationY;
  garage.position.set(centerX, 0, centerZ);
  scene.add(garage);
  ARSON_TARGETS.push({ objs: [garage] });

  FARM_BLOCKERS.push({
    x1: centerX - garageWidthX / 2, x2: centerX + garageWidthX / 2,
    z1: centerZ - garageDepthZ / 2, z2: centerZ + garageDepthZ / 2
  });
}

// Garaż 1: zaczyna się kawałeczek za miejscem, w którym droga staje się w
// pełni szara (x = -130); brama garażowa zwrócona w stronę otwartego
// parkingu (na północ), tył budynku niemal przylega do południowego
// ogrodzenia planszy (z = -30).
// Garaż 1: przeniesiony na przeciwległy bok (obok hali 2, od strony gdzie
// kończy się brązowa droga gospodarcza) — obrócony o 180°, jego tylna
// (bezokienna) ściana leży na linii przedniej ściany hali 2, odsunięty od
// niej o 1,5 szerokości traktora.
addGarage(-130.5, 23.5, Math.PI, 1);

// Garaż 2: obrócony o 90° względem poprzedniej wersji — brama garażowa
// zwrócona w stronę otwartego parkingu (na północ), nie w stronę hali 2.
addGarage(-141, -10.25, 0, 2, 6.5);

// ---------- Wierzba płacząca obok drzwi garażu nr 2, od strony vana ----------
function createWeepingWillow() {
  const g = new THREE.Group();
  const trunkMat = toonMat(0x6B4A2A);
  const leafMat = toonMat(0x7BB661);
  const leafMat2 = toonMat(0x8FCB70);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.55, 3.4, 8), trunkMat);
  trunk.position.y = 1.7;
  trunk.castShadow = true;
  g.add(trunk);

  // rozwidlenie konarów
  [[0.5, 0.4], [-0.45, -0.5], [0.15, -0.6]].forEach(([bx, bz]) => {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.5, 6), trunkMat);
    branch.position.set(bx * 0.7, 3.5, bz * 0.7);
    branch.rotation.set(bz * 0.5, 0, -bx * 0.5);
    g.add(branch);
  });

  // gęsta, kopulasta korona
  const crownSpots = [
    [0, 4.5, 0, 2.5], [1.5, 4.2, 0.6, 1.8], [-1.4, 4.3, -0.5, 1.9],
    [0.4, 4.1, 1.6, 1.7], [-0.6, 4.2, -1.6, 1.7], [0, 5.4, 0, 1.8]
  ];
  crownSpots.forEach(([cx, cy, cz, r], i) => {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), i % 2 ? leafMat2 : leafMat);
    blob.position.set(cx, cy, cz);
    blob.scale.y = 0.8;
    blob.castShadow = true;
    g.add(blob);
    addLightsOnSphere(g, cx, cy, cz, r, 0.8);
  });

  // opadające, "płaczące" witki po obwodzie korony
  const strands = 26;
  for (let i = 0; i < strands; i++) {
    const a = (i / strands) * Math.PI * 2;
    const rad = 1.7 + Math.random() * 0.9;
    const len = 1.8 + Math.random() * 1.6;
    const strand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.05, len, 5),
      i % 2 ? leafMat : leafMat2
    );
    strand.position.set(Math.cos(a) * rad, 4.1 - len / 2, Math.sin(a) * rad);
    strand.rotation.z = Math.cos(a) * 0.12;
    strand.rotation.x = -Math.sin(a) * 0.12;
    strand.castShadow = true;
    g.add(strand);
    const tip = new THREE.Mesh(treeBulbGeo, treeLightMats[i % treeLightMats.length]);
    tip.position.set(Math.cos(a) * rad + Math.cos(a) * 0.1, 4.1 - len, Math.sin(a) * rad + Math.sin(a) * 0.1);
    g.add(tip);
  }

  return g;
}

(function addWillowByGarage2() {
  const willow = createWeepingWillow();
  // tuż obok garażu nr 2, z jego boku od strony vana (+X),
  // na wysokości bramy wjazdowej do garażu
  // przesunięta o 1,9 m na wschód, żeby zielona korona nie wchodziła w garaż
  willow.position.set(-133.4, 0, -7.2);
  scene.add(willow);
  FARM_BLOCKERS.push({ x1: -134.2, x2: -132.6, z1: -8.0, z2: -6.4 });
})();

// ---------- 2 zaparkowane białe busy między halą 2 a garażem 2 ----------
function createVanBus() {
  const g = new THREE.Group();
  const bodyMat = toonMat(0xF2F2ED);
  const glassMat = toonMat(0x3A4A52);
  const wheelMat = toonMat(0x1A1A1A);
  const rimMat = toonMat(0xB8B8B0);
  const trimMat = toonMat(0xC9C9C0);
  const darkMat = toonMat(0x2A2A28);
  const lightMat = toonMat(0xFFE9A8);

  // Kabina (przód) — nieco niższa i krótsza niż skrzynia ładunkowa
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.7, 1.6), bodyMat);
  cab.position.set(0, 0.95, 1.9);
  cab.castShadow = true;
  g.add(cab);

  // Skrzynia ładunkowa (tył) — wyższa, bez okien bocznych, typowa dla vana
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.15, 3.6), bodyMat);
  box.position.set(0, 1.17, -0.6);
  box.castShadow = true;
  g.add(box);

  // maska/przód pod szybą
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.35, 0.5), bodyMat);
  hood.position.set(0, 0.55, 2.65);
  g.add(hood);

  // przednia szyba (lekko pochylona)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 0.08), glassMat);
  windshield.position.set(0, 1.55, 2.62);
  windshield.rotation.x = -0.18;
  g.add(windshield);

  // boczne szyby kabiny (tylko z przodu — skrzynia bez okien)
  [-1.11, 1.11].forEach((x) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 1.1), glassMat);
    win.position.set(x, 1.35, 1.9);
    g.add(win);
  });

  // grill i reflektory
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.06), darkMat);
  grille.position.set(0, 0.55, 2.91);
  g.add(grille);
  [-0.85, 0.85].forEach((x) => {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.05), lightMat);
    light.position.set(x, 0.6, 2.92);
    g.add(light);
  });

  // lusterka boczne
  [-1.15, 1.15].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.22), darkMat);
    mirror.position.set(x, 1.35, 2.35);
    g.add(mirror);
  });

  // linia podziału tylnych drzwi skrzyni ładunkowej + klamki
  const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.9, 0.03), darkMat);
  doorSeam.position.set(0, 1.15, -2.41);
  g.add(doorSeam);
  [-0.15, 0.15].forEach((x) => {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), darkMat);
    handle.position.set(x, 1.15, -2.43);
    g.add(handle);
  });

  // dolna listwa/zderzaki
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.15, 5.24), trimMat);
  trim.position.y = 0.32;
  g.add(trim);

  // koła z felgami
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.34, 10);
  [[-1.05, 1.7], [1.05, 1.7], [-1.05, -1.55], [1.05, -1.55]].forEach(([x, z]) => {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.42, z);
    wheel.castShadow = true;
    g.add(wheel);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(x, 0.42, z);
    g.add(rim);
  });

  return g;
}

function addParkedVan(centerX, centerZ, rotationY, scale) {
  const van = createVanBus();
  van.position.set(centerX, 0, centerZ);
  van.rotation.y = rotationY;
  van.scale.setScalar(scale);
  scene.add(van);
  const halfX = 1.15 * scale, halfZ = 2.65 * scale;
  FARM_BLOCKERS.push({ x1: centerX - halfX, x2: centerX + halfX, z1: centerZ - halfZ, z2: centerZ + halfZ });
}
// Jeden van (2x większy), stojący między garażem-2 a dużym budynkiem, blisko
// ogrodzenia, przodem skierowany w jego stronę (na południe).
addParkedVan(-127, -24.2, Math.PI, 2);

// ---------- Show-jumping obstacles on plansza-3 (ujeżdżalnia) ----------
// obstacles: lista prostokątnych "twardych" stref (AABB) blokujących traktor,
// tak jak ogrodzenie — traktor może je jedynie omijać.
const obstacles = [];
function registerObstacle(x, z, halfW, halfD) {
  obstacles.push({ x, z, halfW, halfD });
}

function createStandard(height, color) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.16), toonMat(0xF7F5EF));
  post.position.y = height / 2;
  post.castShadow = true;
  g.add(post);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.26), toonMat(color));
  cap.position.y = height;
  g.add(cap);
  return g;
}

function createPole(length, color) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, length, 10), toonMat(color));
  pole.rotation.z = Math.PI / 2;
  pole.castShadow = true;
  return pole;
}

// Pojedyncza stacjonata: dwa słupki + jedna pozioma żerdź.
function createVertical(width, height, color) {
  const g = new THREE.Group();
  const left = createStandard(height + 0.25, color);
  left.position.x = -width / 2;
  g.add(left);
  const right = createStandard(height + 0.25, color);
  right.position.x = width / 2;
  g.add(right);
  const pole = createPole(width + 0.3, color);
  pole.position.y = height;
  g.add(pole);
  return g;
}

// Okser: dwie równoległe żerdzie (przód niżej, tył wyżej) tworzące przeszkodę szerokościową.
function createOxer(width, height, spread, color1, color2) {
  const g = new THREE.Group();
  const front = createVertical(width, height * 0.82, color1);
  front.position.z = -spread / 2;
  g.add(front);
  const back = createVertical(width, height, color2);
  back.position.z = spread / 2;
  g.add(back);
  return g;
}

function placeVertical(x, z, width, height, color) {
  const obj = createVertical(width, height, color);
  obj.position.set(x, 0, z);
  scene.add(obj);
  registerObstacle(x, z, width / 2 + 0.4, 0.7);
}

function placeOxer(x, z, width, height, spread, color1, color2) {
  const obj = createOxer(width, height, spread, color1, color2);
  obj.position.set(x, 0, z);
  scene.add(obj);
  registerObstacle(x, z, width / 2 + 0.4, spread / 2 + 0.7);
}

function placeDoubleVertical(x, z, width, height, gap, color1, color2) {
  const g = new THREE.Group();
  const a = createVertical(width, height, color1);
  a.position.z = -gap / 2;
  g.add(a);
  const b = createVertical(width, height, color2);
  b.position.z = gap / 2;
  g.add(b);
  g.position.set(x, 0, z);
  scene.add(g);
  registerObstacle(x, z - gap / 2, width / 2 + 0.4, 0.7);
  registerObstacle(x, z + gap / 2, width / 2 + 0.4, 0.7);
}

function addJumpingObstacles() {
  const JW = 5; // szerokość pojedynczej przeszkody
  // rozstawione wzdłuż ujeżdżalni w paśmie z ∈ [-16,16], z dala od granicy z drogą
  placeVertical(PLOT3_CENTER_X + 6, -16, JW, 1.0, 0xE4572E);
  placeOxer(PLOT3_CENTER_X - 6, -8, JW, 1.0, 1.0, 0xE4572E, 0xFFC145);
  placeDoubleVertical(PLOT3_CENTER_X + 4, 0, JW, 1.0, 7, 0xE4572E, 0x2E7D32);
  placeOxer(PLOT3_CENTER_X - 6, 8, JW, 1.0, 1.0, 0xFFC145, 0xE4572E);
  placeVertical(PLOT3_CENTER_X + 6, 16, JW, 1.0, 0x2E7D32);
}
addJumpingObstacles();

function resolveObstacleCollision(x, z) {
  const R = 1.5; // efektywny promień kolizji traktora
  let px = x, pz = z;
  obstacles.forEach((o) => {
    const closestX = THREE.Math.clamp(px, o.x - o.halfW, o.x + o.halfW);
    const closestZ = THREE.Math.clamp(pz, o.z - o.halfD, o.z + o.halfD);
    const dx = px - closestX, dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < R * R) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = R - dist;
      px += (dx / dist) * overlap;
      pz += (dz / dist) * overlap;
    }
  });

  // Hala — pełnowymiarowa, prostokątna bryła blokująca traktor (jak płot).
  if (HALL_BOUNDS.xMax > HALL_BOUNDS.xMin) {
    const closestX = THREE.Math.clamp(px, HALL_BOUNDS.xMin, HALL_BOUNDS.xMax);
    const closestZ = THREE.Math.clamp(pz, HALL_BOUNDS.zMin, HALL_BOUNDS.zMax);
    const dx = px - closestX, dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < R * R) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = R - dist;
      px += (dx / dist) * overlap;
      pz += (dz / dist) * overlap;
    }
  }

  // Okólnik — okrągłe ogrodzenie blokujące traktor.
  if (OKOLNIK_BOUNDS.r > 0) {
    const dx = px - OKOLNIK_BOUNDS.cx, dz = pz - OKOLNIK_BOUNDS.cz;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const minDist = OKOLNIK_BOUNDS.r + R;
    if (dist < minDist) {
      const overlap = minDist - dist;
      px += (dx / dist) * overlap;
      pz += (dz / dist) * overlap;
    }
  }

  // Budynek na plansza-4 — boczne skrzydła w pełni solidne, środek solidny
  // poza otworem drzwiowym (dzięki temu można wjechać do "hali 2").
  FARM_BLOCKERS.forEach((o) => {
    const closestX = THREE.Math.clamp(px, o.x1, o.x2);
    const closestZ = THREE.Math.clamp(pz, o.z1, o.z2);
    const dx = px - closestX, dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < R * R) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = R - dist;
      px += (dx / dist) * overlap;
      pz += (dz / dist) * overlap;
    }
  });

  return { x: px, z: pz };
}

// ---------- Agnieszka (character) ----------
function createAgnieszka() {
  const p = new THREE.Group();
  const skinMat = toonMat(0xE8B792);
  const sweaterMat = toonMat(0xC62828);   // czerwony sweter
  const ribMat = toonMat(0xA11F1F);       // ściągacze swetra (ciut ciemniejsze)
  const hatMat = toonMat(0x1B1B1B);       // czarna czapka zimowa
  const pomMat = toonMat(0x111111);       // czarny pompon
  const hairMat = toonMat(0xE3C56B);

  // tułów — czerwony sweter
  // wzór swetra: czerwone tło + zielone choineczki (tekstura na tułowiu)
  const knitCanvas = document.createElement('canvas');
  knitCanvas.width = 128; knitCanvas.height = 128;
  (function () {
    const c = knitCanvas.getContext('2d');
    c.fillStyle = '#C62828'; c.fillRect(0, 0, 128, 128);
    const tree = (cx, cy, k) => {
      c.fillStyle = '#2E9B3E';
      for (let i = 0; i < 3; i++) {
        const w = (9 + i * 5) * k, y0 = cy + (i * 7 - 12) * k;
        c.beginPath(); c.moveTo(cx, y0 - 8 * k); c.lineTo(cx - w, y0 + 6 * k); c.lineTo(cx + w, y0 + 6 * k); c.closePath(); c.fill();
      }
      c.fillStyle = '#2E9B3E'; c.fillRect(cx - 2 * k, cy + 9 * k, 4 * k, 5 * k);
    };
    [[32, 34], [96, 34], [64, 94], [0, 94], [128, 94]].forEach(([x, y]) => tree(x, y, 1));
  })();
  const knitTex = new THREE.CanvasTexture(knitCanvas);
  knitTex.wrapS = knitTex.wrapT = THREE.RepeatWrapping;
  const knitMat = new THREE.MeshToonMaterial({ map: knitTex, gradientMap: toonGradient });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.38), knitMat);
  torso.position.y = 0.33;
  torso.castShadow = true;
  p.add(torso);

  // ściągacz u dołu swetra
  const hem = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.4), ribMat);
  hem.position.y = 0.045;
  p.add(hem);

  // półgolf (kołnierz swetra) — dolna część wchodzi w tułów, górna w głowę
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.13, 16), sweaterMat);
  collar.position.y = 0.70;
  collar.castShadow = true;
  p.add(collar);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 20), skinMat);
  head.position.y = 0.9;
  head.castShadow = true;
  p.add(head);

  // włosy wystające spod czapki (boki i tył głowy, nie twarz)
  const hairSide = new THREE.Mesh(
    new THREE.SphereGeometry(0.275, 20, 20, Math.PI / 2 + 0.9, Math.PI * 2 - 1.8, Math.PI * 0.4, Math.PI * 0.26),
    hairMat
  );
  hairSide.position.y = 0.9;
  hairSide.castShadow = true;
  p.add(hairSide);

  // czarna czapka zimowa: kopuła + podwinięty rąbek + czarny pompon
  const hatDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.29, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hatMat
  );
  hatDome.position.y = 0.9;
  hatDome.castShadow = true;
  p.add(hatDome);
  const hatCuffMat = new THREE.MeshToonMaterial({ color: 0x232323, gradientMap: toonGradient, side: THREE.DoubleSide });
  const hatCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.298, 0.298, 0.12, 24, 1, true), hatCuffMat);
  hatCuff.position.y = 0.86;
  hatCuff.castShadow = true;
  p.add(hatCuff);
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), pomMat);
  pom.position.y = 1.26;
  pom.castShadow = true;
  p.add(pom);

  // ręce: długi rękaw swetra ze ściągaczem przy dłoni
  [-1, 1].forEach((sx) => {
    const shoulder = new THREE.Vector3(sx * 0.29, 0.56, 0.0);
    const elbow = new THREE.Vector3(sx * 0.37, 0.27, -0.06);
    const hand = new THREE.Vector3(sx * 0.24, 0.4, 0.3);
    p.add(strutBetween(shoulder, elbow, 0.075, sweaterMat));   // ramię
    p.add(strutBetween(elbow, hand, 0.065, sweaterMat));        // przedramię (rękaw)
    const cuffA = new THREE.Vector3().lerpVectors(elbow, hand, 0.76);
    const cuffB = new THREE.Vector3().lerpVectors(elbow, hand, 0.92);
    p.add(strutBetween(cuffA, cuffB, 0.074, ribMat));            // ściągacz rękawa
    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), sweaterMat);
    shoulderJoint.position.copy(shoulder);
    p.add(shoulderJoint);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), sweaterMat);
    elbowJoint.position.copy(elbow);
    p.add(elbowJoint);
    const handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), skinMat);
    handMesh.position.copy(hand);
    p.add(handMesh);
  });

  return p;
}


// ---------- Traktor: lampki na dachu kabiny i masce, bombki i laski cukrowe na przewodzie, wieniec na osłonie chłodnicy ----------
function xmasDecorateTractor(visual) {
  const L = new XmasLights(visual, 0.7);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const WIRE_R = 0.0125, TUBE_R = 0.022, HOOK_R = 0.07;
  const roofY = 2.95;                 // przewód wisi tuż pod krawędzią dachu (dach: y 2.98–3.12)
  const swagOpts = { every: 0.34, sag: 0.05, per: 1, wireR: 0.011 };

  // przód dachu: lampki + bombki na klipsach + laski cukrowe zawieszone haczykiem na przewodzie
  const front = L.swag(V(-0.95, roofY, -0.33), V(0.95, roofY, -0.33),
    { every: 0.38, sag: 0.05, noBulbs: true, wireR: 0.011, arm: V(0, 0.05, 0.03) });
  [0, 2, 4].forEach((i) => L.bulb(front.at(i, 0.5), X_UP));
  [1, 3].forEach((i) => {
    const W = front.at(i, 0.5);
    const cane = xmasCane(0.5, TUBE_R, HOOK_R, WIRE_R);
    cane.position.copy(W);
    cane.rotation.y = -Math.PI / 2;           // haczyk obejmuje przewód, trzon zwisa na zewnątrz (−z)
    visual.add(cane);
  });
  const cols = [0xD62828, 0x1E88E5, 0xC2185B, 0x2E9E3F];
  [1, 2, 3, 4].forEach((i) => xmasBauble(visual, front.clips[i].clone(), 0.085, cols[i % 4], 0.12));

  // tył dachu
  L.swag(V(-0.95, roofY, 1.43), V(0.95, roofY, 1.43), Object.assign({ arm: V(0, 0.05, -0.03) }, swagOpts));
  // boki dachu: lampki + po dwie laski
  [-1, 1].forEach((s) => {
    const side = L.swag(V(s * 0.98, roofY, -0.3), V(s * 0.98, roofY, 1.4),
      { every: 0.34, sag: 0.05, noBulbs: true, wireR: 0.011, arm: V(-s * 0.03, 0.05, 0) });
    [0, 2, 4].forEach((i) => L.bulb(side.at(i, 0.5), X_UP));
    [1, 3].forEach((i) => {
      const cane = xmasCane(0.5, TUBE_R, HOOK_R, WIRE_R);
      cane.position.copy(side.at(i, 0.5));
      cane.rotation.y = s > 0 ? Math.PI : 0;  // +x lokalne ma wskazywać do środka dachu
      visual.add(cane);
    });
  });

  // maska: lampki wzdłuż górnej krawędzi (front i boki do korpusu), przypięte klipsami do maski
  L.swag(V(-0.85, 1.43, -2.72), V(0.85, 1.43, -2.72), Object.assign({ arm: V(0, 0.04, 0.07) }, swagOpts));
  [-1, 1].forEach((s) => {
    L.swag(V(s * 0.92, 1.43, -2.65), V(s * 0.92, 1.43, -1.72), Object.assign({ arm: V(-s * 0.07, 0.04, 0) }, swagOpts));
  });
  L.build();

  // wieniec z kokardą na osłonie chłodnicy (wsparty o grill, zwrócony do przodu = −z)
  const w = xmasWreath(0.27, 0.08, false);
  w.rotation.y = Math.PI;
  w.position.set(0, 0.85, -2.71 - 0.005 - 0.08);
  visual.add(w);
}

// ---------- Tractor ----------
// NOTE: the movement code treats local +Z as "forward" and drives the
// *outer* group's rotation.y for steering. All the visual meshes below are
// modeled with the hood at -Z (that used to be treated as forward, which
// is why the tractor appeared to drive backwards). To fix that without
// touching every coordinate, everything is built inside an inner "visual"
// group that is rotated 180° — so the hood ends up pointing towards +Z,
// matching the actual direction of travel.
function createTractor() {
  const g = new THREE.Group();
  const visual = new THREE.Group();
  visual.rotation.y = Math.PI;
  g.add(visual);

  const bodyMat = toonMat(0x2E7D32);
  const bodyMat2 = toonMat(0x43A047);
  const blackMat = toonMat(0x252525);
  const yellowMat = toonMat(0xFFC145);

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 3.2), bodyMat);
  body.position.y = 1.0;
  body.castShadow = true;
  visual.add(body);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 1.3), bodyMat2);
  hood.position.set(0, 1.05, -2.0);
  hood.castShadow = true;
  visual.add(hood);

  const grill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.1), blackMat);
  grill.position.set(0, 0.9, -2.66);
  visual.add(grill);

  // cabin roof — raised well above head height (head top sits around y=2.66)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 1.7), blackMat);
  roof.position.set(0, 3.05, 0.55);
  roof.castShadow = true;
  visual.add(roof);

  const pillarGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.98, 14);
  const candyPillarMat = new THREE.MeshToonMaterial({ map: xCandyTexture(1, 4.8), gradientMap: toonGradient });
  [[-0.85, -0.15], [0.85, -0.15], [-0.85, 1.25], [0.85, 1.25]].forEach(([x, z]) => {
    const pillar = new THREE.Mesh(pillarGeo, candyPillarMat);
    pillar.position.set(x, 2.01, z);
    visual.add(pillar);
  });

  const wheelGeoBig = new THREE.CylinderGeometry(0.85, 0.85, 0.5, 16);
  const wheelGeoSmall = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 16);
  const rimMat = yellowMat;

  function makeWheel(geo, x, z) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(geo, blackMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    w.add(tire);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(geo.parameters.radiusTop * 0.45, geo.parameters.radiusTop * 0.45, geo.parameters.height + 0.03, 10),
      rimMat
    );
    rim.rotation.z = Math.PI / 2;
    w.add(rim);
    w.rotation.order = 'YXZ';   // skręt (Y) nie może się mieszać z obrotem koła (X)
    w.position.set(x, geo.parameters.radiusTop, z);
    return w;
  }

  const wheelRL = makeWheel(wheelGeoBig, -1.2, 1.0);
  const wheelRR = makeWheel(wheelGeoBig, 1.2, 1.0);
  const wheelFL = makeWheel(wheelGeoSmall, -1.05, -1.9);
  const wheelFR = makeWheel(wheelGeoSmall, 1.05, -1.9);
  visual.add(wheelRL, wheelRR, wheelFL, wheelFR);

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8), blackMat);
  pipe.position.set(0.65, 2.1, -1.85);
  visual.add(pipe);

  // belka zaczepu z tyłu (do podpinania przyczepki) — w tym układzie tył to +Z
  const drawbar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.75), blackMat);
  drawbar.position.set(0, 0.62, 1.95);
  drawbar.castShadow = true;
  visual.add(drawbar);
  const hitchPin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), yellowMat);
  hitchPin.position.set(0, 0.72, 2.2);
  visual.add(hitchPin);

  xmasDecorateTractor(visual);
  const agnieszka = createAgnieszka();
  agnieszka.position.set(-0.32, 1.5, 0.5);
  agnieszka.rotation.y = Math.PI; // twarzą do kierunku jazdy
  visual.add(agnieszka);

  g.userData.spinWheels = [wheelFL, wheelFR, wheelRL, wheelRR];
  g.userData.steerWheels = [wheelFL, wheelFR];
  return g;
}

const tractor = createTractor();
tractor.position.set(0, 0, 10);
scene.add(tractor);

// ---------- Input: keyboard ----------
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// ---------- Input: virtual joystick (mobile / touch) ----------
// x, y są znormalizowane do zakresu -1..1 względem środka bazy joysticka.
// y < 0 = gałka pchnięta w górę (do przodu), x > 0 = w prawo.
const joystick = { active: false, x: 0, y: 0 };
const joyBase = document.getElementById('joystick-base');
const joyKnob = document.getElementById('joystick-knob');
let joyPointerId = null;

function setJoystickFromClient(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width / 2;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  joystick.x = dx / maxR;
  joystick.y = dy / maxR;
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
}

function resetJoystick() {
  joystick.active = false;
  joystick.x = 0;
  joystick.y = 0;
  joyKnob.style.transform = 'translate(0px, 0px)';
}

if (joyBase) {
  joyBase.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joystick.active = true;
    joyPointerId = e.pointerId;
    if (joyBase.setPointerCapture) joyBase.setPointerCapture(e.pointerId);
    setJoystickFromClient(e.clientX, e.clientY);
  });
  joyBase.addEventListener('pointermove', (e) => {
    if (!joystick.active || e.pointerId !== joyPointerId) return;
    e.preventDefault();
    setJoystickFromClient(e.clientX, e.clientY);
  });
  const endJoy = (e) => {
    if (e.pointerId !== joyPointerId) return;
    resetJoystick();
    joyPointerId = null;
  };
  joyBase.addEventListener('pointerup', endJoy);
  joyBase.addEventListener('pointercancel', endJoy);
}

// ---------- Tractor movement ----------
let speed = 0;
const maxSpeed = 9.5;
const accel = 15;
const friction = 11;
const turnSpeed = 2.2;
const DEADZONE = 0.14;
const STEER_DEADZONE = 0.28;     // joystick: większa martwa strefa skrętu — jazda prosto bez „uciekania” na bok
let steerSmooth = 0;             // wygładzony skręt (-1..1): kierownica obraca się płynnie, nie skokowo

// ---------- Kolizje ciała traktora i narzędzi (okręgi w układzie traktora: [x, z, r]) ----------
// +Z = przód. Lemiesz stoi przed traktorem, kosiarka za nim.
const TRACTOR_BODY_CIRCLES = [[0, -0.85, 1.35], [0, 1.4, 1.35]];
const BLADE_CIRCLES = [[-1.1, 3.7, 0.8], [0, 3.7, 0.8], [1.1, 3.7, 0.8]];
const MOWER_CIRCLES = [[-0.75, -3.3, 0.8], [0.75, -3.3, 0.8], [-0.75, -3.75, 0.8], [0.75, -3.75, 0.8]];
// pająk do siana (szerokość robocza 3,2 m) — też wisi z tyłu traktora
const TEDDER_CIRCLES = [[-1.6, -3.2, 0.85], [-0.8, -3.2, 0.85], [0, -3.2, 0.85], [0.8, -3.2, 0.85], [1.6, -3.2, 0.85]];
let implementPushedLast = false;

// Ruch środka traktora po wszystkich ograniczeniach samego traktora (granice, płoty, bramy, przeszkody)
function constrainTractorPos(prevX, prevZ, newX, newZ) {
  const M = 2.2; // margines ~ promień traktora
  newX = THREE.Math.clamp(newX, WORLD_X_MIN + M, FIELD - M);
  newZ = THREE.Math.clamp(newZ, PLAY_Z_MIN + M, ROAD_Z_MAX - M);
  newX = applyWallCollisionZRanged(prevX, newX, PLOT2_X_MAX, M, newZ, PLAY_Z_MIN, PLAY_Z_MAX);
  newX = applyWallCollisionZRanged(prevX, newX, PLOT2_DIVIDER_X, M, newZ, PLAY_Z_MIN, PLAY_Z_MAX);
  newX = applyWallCollisionZRanged(prevX, newX, PLOT4_X_MAX, M, newZ, PLAY_Z_MIN, PLAY_Z_MAX);
  // granica plansze <-> droga (z = PLAY_Z_MAX): odcinek nad halą trwale otwarty, bramy 1/2 tylko gdy otwarte
  newZ = applyGatedHorizontalWall(prevZ, newZ, PLAY_Z_MAX, M, newX, getGateWindows());
  return resolveObstacleCollision(newX, newZ);
}

// Najgłębsze przenikanie okręgu (cx,cz,r) w stały element świata. Strona ogrodzenia
// jest ustalana wg środka traktora (tx,tz), więc narzędzie „za płotem” jest zawsze
// wypychane z powrotem na stronę traktora.
function bodyCirclePush(cx, cz, r, tx, tz) {
  let best = null;
  const consider = (p) => { if (p && (!best || p.depth > best.depth)) best = p; };
  const c = r + 0.05;
  // zewnętrzne granice świata
  if (cx < WORLD_X_MIN + c) consider({ x: 1, z: 0, depth: WORLD_X_MIN + c - cx });
  if (cx > FIELD - c) consider({ x: -1, z: 0, depth: cx - (FIELD - c) });
  if (cz < PLAY_Z_MIN + c) consider({ x: 0, z: 1, depth: PLAY_Z_MIN + c - cz });
  if (cz > ROAD_Z_MAX - c) consider({ x: 0, z: -1, depth: cz - (ROAD_Z_MAX - c) });
  // pionowe ogrodzenia między planszami (odcinki z ∈ [PLAY_Z_MIN, PLAY_Z_MAX]; na końcach odcinka — wypychanie promieniowe)
  for (const wx of [PLOT2_X_MAX, PLOT2_DIVIDER_X, PLOT4_X_MAX]) {
    const side = tx >= wx ? 1 : -1;
    const dz = cz - THREE.Math.clamp(cz, PLAY_Z_MIN, PLAY_Z_MAX);
    if (dz === 0) {
      const sd = side * (cx - wx);
      if (sd < c) consider({ x: side, z: 0, depth: c - sd });
    } else if (Math.abs(cx - wx) < c) {
      const dx = cx - wx, d = Math.hypot(dx, dz);
      if (d < c) consider({ x: (dx !== 0 ? dx : side) / (d || 1), z: dz / (d || 1), depth: c - d });
    }
  }
  // ogrodzenie plansze <-> droga (z = PLAY_Z_MAX), przejezdne tylko przez otwarte bramy
  const sideZ = tz >= PLAY_Z_MAX ? 1 : -1;
  const sdz = sideZ * (cz - PLAY_Z_MAX);
  if (sdz < c && !getGateWindows().some((g) => cx >= g.from - 0.66 && cx <= g.to + 0.66)) {   // te same okna co dla środka traktora
    consider({ x: 0, z: sideZ, depth: c - sdz });
  }
  for (const o of obstacles) consider(rectPushOut(cx, cz, r, o.x - o.halfW, o.x + o.halfW, o.z - o.halfD, o.z + o.halfD));
  if (HALL_BOUNDS.xMax > HALL_BOUNDS.xMin) {
    consider(rectPushOut(cx, cz, r, HALL_BOUNDS.xMin, HALL_BOUNDS.xMax, HALL_BOUNDS.zMin, HALL_BOUNDS.zMax));
  }
  if (OKOLNIK_BOUNDS.r > 0) {
    const d = Math.hypot(cx - OKOLNIK_BOUNDS.cx, cz - OKOLNIK_BOUNDS.cz);
    if (d < OKOLNIK_BOUNDS.r + r) {
      const dd = d > 1e-6 ? d : 1;
      consider({ x: (cx - OKOLNIK_BOUNDS.cx) / dd, z: (cz - OKOLNIK_BOUNDS.cz) / dd, depth: OKOLNIK_BOUNDS.r + r - d });
    }
  }
  for (const o of FARM_BLOCKERS) consider(rectPushOut(cx, cz, r, o.x1, o.x2, o.z1, o.z2));
  return best;
}

function bodyPushAt(tx, tz, yaw, set) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  let best = null;
  for (let i = 0; i < set.length; i++) {
    const lx = set[i][0], lz = set[i][1], r = set[i][2];
    const p = bodyCirclePush(tx + lx * cs + lz * sn, tz - lx * sn + lz * cs, r, tx, tz);
    if (p && (!best || p.depth > best.depth)) best = p;
  }
  return best;
}

function updateTractor(dt) {
  const prevX = tractor.position.x, prevZ = tractor.position.z, prevYaw = tractor.rotation.y;
  let throttle = 0;
  if (keys['w'] || keys['arrowup']) {
    throttle = 1;
  } else if (keys['s'] || keys['arrowdown']) {
    throttle = -0.6;
  } else if (joystick.active) {
    const push = -joystick.y; // gałka w górę = jazda do przodu
    if (push > DEADZONE) throttle = Math.min(1, push);
    else if (push < -DEADZONE) throttle = Math.max(-0.6, push);
  }

  if (throttle !== 0) {
    speed += throttle * accel * dt;
  } else {
    speed -= Math.sign(speed) * friction * dt;
    if (Math.abs(speed) < 0.05) speed = 0;
  }
  speed = THREE.Math.clamp(speed, -maxSpeed * 0.5, maxSpeed);
  // z przyczepą na siano traktor jedzie wolno — dziadek idzie pieszo i musi nadążyć
  if (hayPhase === 'attached') speed = THREE.Math.clamp(speed, -HAY_MAX_REVERSE, HAY_MAX_SPEED);

  let turn = 0;
  if (keys['a'] || keys['arrowleft']) {
    turn = 1;
  } else if (keys['d'] || keys['arrowright']) {
    turn = -1;
  } else if (joystick.active && Math.abs(joystick.x) > DEADZONE) {
    const ax = (Math.abs(joystick.x) - STEER_DEADZONE) / 0.5;   // pełny skręt już przy ~78% wychylenia
    turn = THREE.Math.clamp(-Math.sign(joystick.x) * ax, -1, 1);
  }

  // płynne wchodzenie w skręt i szybki powrót do jazdy prosto
  const steerRate = (turn === 0 || Math.sign(turn) !== Math.sign(steerSmooth)) ? 10 : 5.5;
  const dSteer = turn - steerSmooth;
  steerSmooth += Math.sign(dSteer) * Math.min(Math.abs(dSteer), steerRate * dt);
  if (turn === 0 && Math.abs(steerSmooth) < 0.02) steerSmooth = 0;
  // mniejsza „czułość” skrętu przy większej prędkości i z doczepionym narzędziem holowanym
  const towingNow = trailerPhase === 'hitched' || balerPhase === 'attached' || hayPhase === 'attached';
  const turnGain = (towingNow ? 0.8 : 1) * (1 - 0.3 * Math.min(1, Math.abs(speed) / maxSpeed));

  if (Math.abs(speed) > 0.15) {
    tractor.rotation.y += steerSmooth * turnGain * turnSpeed * dt * (speed > 0 ? 1 : -1);
  } else if (implementPushedLast && throttle !== 0 && turn !== 0) {
    // dociśnięty narzędziem do przeszkody — pozwól skręcić nawet przy minimalnej prędkości
    tractor.rotation.y += turn * turnSpeed * 0.7 * dt * (throttle > 0 ? 1 : -1);
  }

  const dir = new THREE.Vector3(Math.sin(tractor.rotation.y), 0, Math.cos(tractor.rotation.y));
  let newX = tractor.position.x + dir.x * speed * dt;
  let newZ = tractor.position.z + dir.z * speed * dt;

  const resolved = constrainTractorPos(prevX, prevZ, newX, newZ);
  let finalX = resolved.x, finalZ = resolved.z;

  // Ciało traktora oraz podpięte narzędzia (lemiesz z przodu, kosiarka z tyłu) nie mogą
  // wchodzić w ogrodzenia, budynki ani inne przeszkody. Zamiast cofać ruch, traktor jest
  // WYPYCHANY z przeszkody (jak przy ścianie) — dzięki temu nigdy nie zakleszcza się w rogu:
  // zawsze można zjechać bokiem albo wycofać się.
  const sets = [TRACTOR_BODY_CIRCLES];
  if (bladePhase === 'attached') sets.push(BLADE_CIRCLES);
  if (mowerPhase === 'attached') sets.push(MOWER_CIRCLES);
  if (tedderPhase === 'attached') sets.push(TEDDER_CIRCLES);   // pająk z tyłu traktora
  let pushed = 0;
  for (let it = 0; it < 5; it++) {
    let worst = null;
    for (const set of sets) {
      const p = bodyPushAt(finalX, finalZ, tractor.rotation.y, set);
      if (p && (!worst || p.depth > worst.depth)) worst = p;
    }
    if (!worst || worst.depth < 0.004) break;
    const d = Math.min(worst.depth, 0.15, 0.3 - pushed);   // łagodne wypychanie (bez szarpania)
    if (d <= 0) break;
    const c = constrainTractorPos(prevX, prevZ, finalX + worst.x * d, finalZ + worst.z * d);
    finalX = c.x; finalZ = c.z;
    pushed += d;
  }
  implementPushedLast = pushed > 0.01;
  if (pushed > 0.03) speed *= 0.93;
  tractor.position.x = finalX;
  tractor.position.z = finalZ;

  tractor.userData.spinWheels.forEach((w) => { w.rotation.x -= speed * dt * 1.8; });
  tractor.userData.steerWheels.forEach((w) => { w.rotation.y = steerSmooth * 0.35; });
}

// ---------- Przyczepka jednoosiowa (podpinana z tyłu traktora klawiszem P) ----------
// Układ lokalny: początek = oczko zaczepu, +Z = przód (w stronę holującego
// pojazdu), korpus rozciąga się w stronę -Z, oś kół jest TRAILER_AXLE_DIST za oczkiem.
const TRAILER_AXLE_DIST = 2.9;
const TRACTOR_HITCH_DIST = 2.2;   // odległość zaczepu traktora za jego środkiem
const HITCH_RANGE = 1.7;          // jak blisko musi być zaczep, żeby P zadziałało
const TRAILER_START = { x: -133.5, z: -20.5, yaw: 0 }; // obok białego busa na parkingu
const TRAILER_BLOCKER = { x1: TRAILER_START.x - 1.2, x2: TRAILER_START.x + 1.2, z1: TRAILER_START.z - 4.2, z2: TRAILER_START.z - 0.2 };

function createTrailer() {
  const g = new THREE.Group();
  const metal = toonMat(0x8A9096);
  const metalDark = toonMat(0x5E6469);
  const metalLight = toonMat(0xA9AFB4);
  const tireMat = toonMat(0x1E1E1E);
  const lightRed = toonMat(0xC0392B);

  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  const bedLen = 2.4, bedW = 1.7;
  const bedCenterZ = -1.5 - bedLen / 2;   // od z=-1.5 do z=-3.9

  // podwozie i podłoga skrzyni
  box(bedW - 0.1, 0.08, bedLen, 0, 0.66, bedCenterZ, metalDark);
  box(bedW, 0.06, bedLen, 0, 0.73, bedCenterZ, metal);
  // burty: boczne, przód i tylna klapa
  [-1, 1].forEach((sx) => {
    box(0.06, 0.5, bedLen, sx * (bedW / 2), 1.01, bedCenterZ, metal);
    box(0.09, 0.06, bedLen + 0.04, sx * (bedW / 2), 1.27, bedCenterZ, metalLight); // górna krawędź
    for (let i = 0; i < 4; i++) {
      box(0.08, 0.46, 0.05, sx * (bedW / 2 + 0.01), 1.01, -1.7 - i * 0.65, metalDark); // żebra
    }
  });
  box(bedW, 0.5, 0.06, 0, 1.01, -1.5, metal);
  box(bedW + 0.04, 0.06, 0.09, 0, 1.27, -1.5, metalLight);
  box(bedW, 0.5, 0.06, 0, 1.01, -3.9, metal);
  box(bedW + 0.04, 0.06, 0.09, 0, 1.27, -3.9, metalLight);

  // dyszel w kształcie litery A + oczko zaczepu
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 0.6, 0.66, -1.55), new THREE.Vector3(0, 0.62, -0.12), 0.045, metalDark));
  });
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 14), metalDark);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.62, -0.05);
  g.add(eye);

  // oś i koła (grupy obracane wokół osi X przy jeździe)
  const axleZ = -TRAILER_AXLE_DIST;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), metalDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 0.5, axleZ);
  g.add(axle);
  const wheels = [];
  [-1, 1].forEach((sx) => {
    const wg = new THREE.Group();
    wg.position.set(sx * 1.0, 0.5, axleZ);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.22, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.24, 10), metalLight);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.08), metalDark);
    wg.add(bolt);
    g.add(wg);
    wheels.push(wg);
    // błotnik nad kołem
    box(0.3, 0.05, 1.15, sx * 1.0, 1.04, axleZ, metalDark);
  });

  // światła tylne
  [-1, 1].forEach((sx) => box(0.14, 0.1, 0.05, sx * 0.72, 0.95, -3.94, lightRed));

  // podpórka (kółko podporowe) — widoczna tylko gdy przyczepka jest odpięta
  const stand = new THREE.Group();
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), metalDark);
  leg.position.set(0, 0.32, -0.85);
  stand.add(leg);
  const jockey = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), tireMat);
  jockey.rotation.z = Math.PI / 2;
  jockey.position.set(0, 0.1, -0.85);
  stand.add(jockey);
  g.add(stand);

  // ---- Świąteczne ozdoby przyczepki ----
  (function xmasTrailerDeco() {
    const L = new XmasLights(g, 0.7);
    const zF = -1.5, zB = -3.9, yT = 1.33;
    [-1, 1].forEach((sx) => {
      L.swag(new THREE.Vector3(sx * (bedW / 2 + 0.02), yT, zF), new THREE.Vector3(sx * (bedW / 2 + 0.02), yT, zB),
        { every: 0.6, sag: 0.07, per: 2 });
    });
    L.swag(new THREE.Vector3(-bedW / 2, yT, zB - 0.03), new THREE.Vector3(bedW / 2, yT, zB - 0.03), { every: 0.6, sag: 0.07, per: 2 });
    L.swag(new THREE.Vector3(-bedW / 2, yT, zF + 0.03), new THREE.Vector3(bedW / 2, yT, zF + 0.03), { every: 0.6, sag: 0.07, per: 2 });
    L.build();
    // wieniec na tylnej klapie
    const wr = xmasWreath(0.27, 0.06, false);
    wr.position.set(0, 1.02, zB - 0.05);
    wr.rotation.y = Math.PI;
    g.add(wr);
    // wieniec na przednim burcie
    const wr2 = xmasWreath(0.22, 0.05, false);
    wr2.position.set(0, 1.02, zF + 0.05);
    g.add(wr2);
    // zielona girlanda wzdłuż burt i czerwone kokardy
    [-1, 1].forEach((sx) => {
      const gar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, bedLen), xGarlandMat);
      gar.position.set(sx * (bedW / 2 + 0.07), 1.2, bedCenterZ);
      g.add(gar);
      [0.55, -0.55].forEach((dz) => box(0.1, 0.1, 0.12, sx * (bedW / 2 + 0.1), 1.2, bedCenterZ + dz, xRedMat));
    });
    // bombki na rogach
    [[-1, zF], [1, zF], [-1, zB], [1, zB]].forEach(([sx, z], i) => {
      xmasBauble(g, new THREE.Vector3(sx * (bedW / 2), 1.3, z), 0.07, [0xD62828, 0xE8B923, 0x2F6FD0, 0xF4F4F4][i], 0.02);
    });
    // wnętrze paki zostaje puste (będzie tam renifer w klatce) — ozdoby tylko na zewnętrznych burtach

  })();

  g.userData.wheels = wheels;
  g.userData.stand = stand;
  return g;
}

const trailer = createTrailer();
scene.add(trailer);
const trailerAxle = { x: 0, z: 0 };
let trailerPhase = 'idle';   // 'idle' | 'awaiting' | 'hitched' | 'parked'
let hitchStage = null;       // gdy podpięta: 'loadCage' | 'toSlab' | 'toParking'
let trailerBlockerActive = false;
let trailerWasColliding = false;
const trailerTow = { lastDepth: 0, blockTime: 0, grace: 0 };   // stan „miękkich” kolizji holowanej przyczepki (patrz towImplement)
const TRAILER_SOFT_DEPTH = 0.05;   // do tylu metrów przyczepka może „wejść” w przeszkodę, zanim ruch zostanie wstrzymany

const hitchHintEl = document.getElementById('hitch-hint');
const hitchHintTextEl = document.getElementById('hitch-hint-text');
const hitchBtnEl = document.getElementById('hitch-btn');

// Środek skrzyni/dyszla przyczepki w jej układzie lokalnym (na osi -Z od oczka).
const TRAILER_CENTER_LOCAL_Z = -1.97;
const PARK_SPOT = { x: TRAILER_START.x, z: TRAILER_START.z + TRAILER_CENTER_LOCAL_Z };
const PARK_W = 7.0, PARK_L = 9.0;  // duże pole parkingowe (bus stoi 0,7 m dalej na wschód)

// ---------- Zielone, półprzezroczyste pole parkingowe + podskakująca strzałka ----------
const parkMarker = new THREE.Group();
parkMarker.visible = false;
const parkFill = new THREE.Mesh(
  new THREE.PlaneGeometry(PARK_W, PARK_L),
  new THREE.MeshBasicMaterial({ color: 0x3DDC5A, transparent: true, opacity: 0.35, depthWrite: false })
);
parkFill.rotation.x = -Math.PI / 2;
parkFill.position.y = 0.05;
parkMarker.add(parkFill);
(function buildParkBorder() {
  const mat = new THREE.MeshBasicMaterial({ color: 0x2BC24A, transparent: true, opacity: 0.85, depthWrite: false });
  const t = 0.2;
  [
    { w: PARK_W, h: t, x: 0, z: -PARK_L / 2 + t / 2 },
    { w: PARK_W, h: t, x: 0, z: PARK_L / 2 - t / 2 },
    { w: t, h: PARK_L, x: -PARK_W / 2 + t / 2, z: 0 },
    { w: t, h: PARK_L, x: PARK_W / 2 - t / 2, z: 0 }
  ].forEach((b) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(b.x, 0.055, b.z);
    parkMarker.add(strip);
  });
})();
const parkArrow = new THREE.Group();
(function buildParkArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0x3DDC5A });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.2, 16), mat);
  cone.rotation.x = Math.PI;      // czubek skierowany w dół
  cone.position.y = 0.6;
  parkArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.1, 12), mat);
  shaft.position.y = 1.75;
  parkArrow.add(shaft);
})();
parkArrow.scale.set(2.8, 2.8, 2.8);
parkMarker.add(parkArrow);
parkMarker.position.set(PARK_SPOT.x, 0, PARK_SPOT.z);
scene.add(parkMarker);

// skacząca strzałka nad przyczepką (jak przy kosiarce, pająku, prasie)
const trailerArrow = new THREE.Group();
(function buildTrailerArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xFFC145 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), mat);
  cone.rotation.x = Math.PI; cone.position.y = 0.45; trailerArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 12), mat);
  shaft.position.y = 1.3; trailerArrow.add(shaft);
})();
trailerArrow.visible = false;
trailerArrow.scale.setScalar(2);
trailerArrow.position.set(TRAILER_START.x, 5.6, TRAILER_START.z + TRAILER_CENTER_LOCAL_Z);
scene.add(trailerArrow);

function setHint(text, showButton, ready, keyLabel) {
  hitchHintEl.classList.remove('hidden');
  hitchHintTextEl.textContent = text;
  hitchBtnEl.textContent = keyLabel || 'P';
  hitchBtnEl.classList.toggle('hidden', !showButton);
  hitchHintEl.classList.toggle('ready', !!ready);
}
function hideHint() {
  hitchHintEl.classList.add('hidden');
  hitchHintEl.classList.remove('ready');
}

function resetTrailer() {
  clearDeviceCells('trailer');
  trailer.position.set(TRAILER_START.x, 0, TRAILER_START.z);
  trailer.rotation.y = TRAILER_START.yaw;
  trailer.userData.stand.visible = true;
  trailer.userData.wheels.forEach((w) => { w.rotation.x = 0; });
  setTrailerBlockerFromPose();
  trailerPhase = 'idle';
  hitchStage = null;
  trailerWasColliding = false;
  parkMarker.visible = false;
  trailerArrow.visible = false;
  hideHint();
  if (!trailerBlockerActive) {
    FARM_BLOCKERS.push(TRAILER_BLOCKER);
    trailerBlockerActive = true;
  }
}
resetTrailer();

function tractorHitchPoint(x, z, yaw) {
  return {
    x: (x === undefined ? tractor.position.x : x) - Math.sin(yaw === undefined ? tractor.rotation.y : yaw) * TRACTOR_HITCH_DIST,
    z: (z === undefined ? tractor.position.z : z) - Math.cos(yaw === undefined ? tractor.rotation.y : yaw) * TRACTOR_HITCH_DIST
  };
}

// Punkt na osi narzędzia holowanego (localZ metrów od oczka zaczepu; ujemne = w głąb korpusu).
// Wspólne dla przyczepki i prasy kostkującej.
function localPointOf(obj, localZ) {
  const yaw = obj.rotation.y;
  return {
    x: obj.position.x + Math.sin(yaw) * localZ,
    z: obj.position.z + Math.cos(yaw) * localZ
  };
}
function trailerBodyCenter() {
  return localPointOf(trailer, TRAILER_CENTER_LOCAL_Z);
}

// ---------- Kolizje przyczepki ze STAŁYMI elementami świata ----------
// Przyczepka jest przybliżona dwoma okręgami wzdłuż korpusu. Jeśli po ruchu
// traktora którykolwiek okrąg wchodzi w ogrodzenie/budynek/przeszkodę, ruch
// traktora jest cofany (przyczepka nie przejeżdża przez stałe elementy).
// Okręgi mogą mieć przesunięcie boczne x (w układzie narzędzia), dzięki czemu obrys wiernie
// obejmuje burty, koła i błotniki — nic nie wystaje poza obrys kolizji.
function circleGrid(xs, zs, r) { const a = []; xs.forEach((x) => zs.forEach((z) => a.push({ x, z, r }))); return a; }
const TRAILER_CIRCLES = [].concat(circleGrid([-0.8, 0.8], [-1.7, -2.7, -3.7], 0.55), circleGrid([0], [-2.2, -3.2], 0.65));

function getGateWindows() {
  const w = [
    { from: PLOT2_DIVIDER_X, to: PLOT2_X_MAX },
    { from: WORLD_X_MIN, to: PLOT4_X_MAX }
  ];
  if (gateOpen) {
    w.push({ from: GATE1_X_MIN, to: GATE1_X_MAX });
    w.push({ from: GATE2_X_MIN, to: GATE2_X_MAX });
  }
  return w;
}

function circleHitsRect(cx, cz, r, x1, x2, z1, z2) {
  const px = THREE.Math.clamp(cx, x1, x2), pz = THREE.Math.clamp(cz, z1, z2);
  return (cx - px) * (cx - px) + (cz - pz) * (cz - pz) < r * r;
}

function trailerCircleBlocked(cx, cz, r) {
  // zewnętrzne granice świata
  if (cx < WORLD_X_MIN + r + 0.12 || cx > FIELD - r - 0.12 || cz < PLAY_Z_MIN + r + 0.12 || cz > ROAD_Z_MAX - r - 0.12) return true;
  // pionowe ogrodzenia między planszami (tylko na wysokości plansz)
  if (cz >= PLAY_Z_MIN && cz <= PLAY_Z_MAX) {
    for (const wx of [PLOT2_X_MAX, PLOT2_DIVIDER_X, PLOT4_X_MAX]) {
      if (Math.abs(cx - wx) < r + 0.05) return true;
    }
  }
  // ogrodzenie plansze <-> droga (z = PLAY_Z_MAX), przejezdne tylko przez otwarte bramy
  if (Math.abs(cz - PLAY_Z_MAX) < r + 0.05) {
    const inGate = getGateWindows().some((g) => cx >= g.from + 0.3 && cx <= g.to - 0.3);
    if (!inGate) return true;
  }
  for (const o of obstacles) {
    if (circleHitsRect(cx, cz, r, o.x - o.halfW, o.x + o.halfW, o.z - o.halfD, o.z + o.halfD)) return true;
  }
  if (HALL_BOUNDS.xMax > HALL_BOUNDS.xMin &&
      circleHitsRect(cx, cz, r, HALL_BOUNDS.xMin, HALL_BOUNDS.xMax, HALL_BOUNDS.zMin, HALL_BOUNDS.zMax)) return true;
  if (OKOLNIK_BOUNDS.r > 0 && Math.hypot(cx - OKOLNIK_BOUNDS.cx, cz - OKOLNIK_BOUNDS.cz) < OKOLNIK_BOUNDS.r + r) return true;
  for (const o of FARM_BLOCKERS) {
    if (circleHitsRect(cx, cz, r, o.x1, o.x2, o.z1, o.z2)) return true;
  }
  return false;
}

function tcWorld(st, c) {
  const sn = Math.sin(st.yaw), cs = Math.cos(st.yaw), lx = c.x || 0;
  const dx = lx * cs + c.z * sn, dz = -lx * sn + c.z * cs;
  return { x: st.hx + dx, z: st.hz + dz, dx, dz };
}

function trailerStateCollides(st) {
  return TRAILER_CIRCLES.some((c) => { const w = tcWorld(st, c); return trailerCircleBlocked(w.x, w.z, c.r); });
}

// ---- Miękkie kolizje: przyczepka ŚLIZGA się po przeszkodach (skręca wokół zaczepu),
// ale nigdy nie blokuje jazdy traktora — gracz nie może przez nią utknąć.
function rectPushOut(cx, cz, r, x1, x2, z1, z2) {
  const px = THREE.Math.clamp(cx, x1, x2), pz = THREE.Math.clamp(cz, z1, z2);
  const dx = cx - px, dz = cz - pz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    return { x: dx / d, z: dz / d, depth: r - d };
  }
  // środek okręgu wewnątrz prostokąta — wypchnij najkrótszą drogą
  const opts = [
    { x: -1, z: 0, depth: cx - x1 + r }, { x: 1, z: 0, depth: x2 - cx + r },
    { x: 0, z: -1, depth: cz - z1 + r }, { x: 0, z: 1, depth: z2 - cz + r }
  ].sort((p, q) => p.depth - q.depth);
  return opts[0];
}

// najgłębsze przenikanie okręgu przyczepki w stały element (jednostkowy kierunek wypchnięcia + głębokość)
function trailerCirclePush(cx, cz, r) {
  let best = null;
  function consider(p) { if (p && (!best || p.depth > best.depth)) best = p; }
  const rb = r + 0.12;   // zewnętrzne ogrodzenie (słupki mają grubość)
  if (cx < WORLD_X_MIN + rb) consider({ x: 1, z: 0, depth: WORLD_X_MIN + rb - cx });
  if (cx > FIELD - rb) consider({ x: -1, z: 0, depth: cx - (FIELD - rb) });
  if (cz < PLAY_Z_MIN + rb) consider({ x: 0, z: 1, depth: PLAY_Z_MIN + rb - cz });
  if (cz > ROAD_Z_MAX - rb) consider({ x: 0, z: -1, depth: cz - (ROAD_Z_MAX - rb) });
  if (cz >= PLAY_Z_MIN && cz <= PLAY_Z_MAX) {
    for (const wx of [PLOT2_X_MAX, PLOT2_DIVIDER_X, PLOT4_X_MAX]) {
      const dist = Math.abs(cx - wx);
      if (dist < r + 0.05) consider({ x: cx >= wx ? 1 : -1, z: 0, depth: r + 0.05 - dist });
    }
  }
  const dzw = Math.abs(cz - PLAY_Z_MAX);
  if (dzw < r + 0.05 && !getGateWindows().some((g) => cx >= g.from + 0.3 && cx <= g.to - 0.3)) {
    consider({ x: 0, z: cz >= PLAY_Z_MAX ? 1 : -1, depth: r + 0.05 - dzw });
  }
  for (const o of obstacles) consider(rectPushOut(cx, cz, r, o.x - o.halfW, o.x + o.halfW, o.z - o.halfD, o.z + o.halfD));
  if (HALL_BOUNDS.xMax > HALL_BOUNDS.xMin) {
    consider(rectPushOut(cx, cz, r, HALL_BOUNDS.xMin, HALL_BOUNDS.xMax, HALL_BOUNDS.zMin, HALL_BOUNDS.zMax));
  }
  if (OKOLNIK_BOUNDS.r > 0) {
    const d = Math.hypot(cx - OKOLNIK_BOUNDS.cx, cz - OKOLNIK_BOUNDS.cz);
    if (d < OKOLNIK_BOUNDS.r + r) {
      const dd = d > 1e-6 ? d : 1;
      consider({ x: (cx - OKOLNIK_BOUNDS.cx) / dd, z: (cz - OKOLNIK_BOUNDS.cz) / dd, depth: OKOLNIK_BOUNDS.r + r - d });
    }
  }
  for (const o of FARM_BLOCKERS) consider(rectPushOut(cx, cz, r, o.x1, o.x2, o.z1, o.z2));
  return best;
}

function trailerPenetration(st, circles) {
  let d = 0;
  (circles || TRAILER_CIRCLES).forEach((c) => {
    const w = tcWorld(st, c);
    const p = trailerCirclePush(w.x, w.z, c.r);
    if (p && p.depth > d) d = p.depth;
  });
  return d;
}

// Odsuwa przyczepkę od przeszkód obrotem wokół zaczepu (składowa styczna wypchnięcia).
function slideTrailerState(st, tYaw, axleDist, circles) {
  const AD = axleDist || TRAILER_AXLE_DIST;
  for (let it = 0; it < 4; it++) {
    let worst = null, worstW = null;
    for (const c of (circles || TRAILER_CIRCLES)) {
      const w = tcWorld(st, c);
      const p = trailerCirclePush(w.x, w.z, c.r);
      if (p && (!worst || p.depth > worst.depth)) { worst = p; worstW = w; }
    }
    if (!worst) break;
    // obrót wokół zaczepu: prędkość punktu na okręgu ma kierunek (dz, -dx) względem zaczepu
    const den = worstW.dx * worstW.dx + worstW.dz * worstW.dz;
    if (den < 1e-4) break;
    const delta = THREE.Math.clamp((worstW.dz * worst.x - worstW.dx * worst.z) * worst.depth / den, -0.15, 0.15);
    if (Math.abs(delta) < 1e-4) break;
    st.yaw += delta;
    let rel = st.yaw - tYaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    if (Math.abs(rel) > 1.1) st.yaw = tYaw + Math.sign(rel) * 1.1;
  }
  st.ax = st.hx - Math.sin(st.yaw) * AD;
  st.az = st.hz - Math.cos(st.yaw) * AD;
}

// Kinematyka holowania: oś przyczepki jest ciągnięta w stronę zaczepu traktora.
function computeTrailerState(px, pz, tYaw, axle, axleDist) {
  const AD = axleDist || TRAILER_AXLE_DIST;
  const h = tractorHitchPoint(px, pz, tYaw);
  let yaw = Math.atan2(h.x - axle.x, h.z - axle.z);
  let rel = yaw - tYaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const maxRel = 1.1; // ograniczenie kąta złamania
  if (Math.abs(rel) > maxRel) yaw = tYaw + Math.sign(rel) * maxRel;
  return {
    yaw, hx: h.x, hz: h.z,
    ax: h.x - Math.sin(yaw) * AD,
    az: h.z - Math.cos(yaw) * AD
  };
}

// ============================================================================
// MINI-GRA: rysowanie liter przy podpinaniu narzędzi
//   przyczepka → P / p,  lemiesz → L / l,  kosiarka → K / k,  pająk do siana → P / p,  prasa kostkująca → Y / y
// Dziecko trzyma lewy przycisk myszki (lub palec) i prowadzi po szarym śladzie.
// ============================================================================
const LETTER_W = 360, LETTER_H = 330;
const LETTER_STEP = 6;     // odstęp punktów kontrolnych na śladzie (px)
const LETTER_HIT = 28;     // jak daleko od śladu może być kursor (px) — hojna tolerancja
const LETTER_AHEAD = 8;    // ile punktów naprzód można „złapać” jednym ruchem

// Litery: pociągnięcia w układzie x 0..100, y 0..180 (linia górna 20, podstawa 130, ogonek 175).
// M = start, L = linia prosta, A = łuk elipsy (cx,cy,rx,ry,kąt1°,kąt2°), Q = krzywa (cx,cy,x,y)
const LETTER_DEFS = {
  'P': [
    [['M', 30, 20], ['L', 30, 130]],
    [['M', 30, 20], ['L', 58, 20], ['A', 58, 50, 30, 30, -90, 90], ['L', 30, 80]]
  ],
  'p': [
    [['M', 30, 70], ['L', 30, 175]],
    [['A', 56, 100, 26, 30, 180, 540]]
  ],
  'e': [
    [['M', 26, 100], ['L', 74, 100], ['A', 50, 100, 24, 30, 0, -315]]
  ],
  'o': [
    [['A', 50, 100, 26, 30, -90, -450]]
  ],
  'w': [
    [['M', 12, 70], ['L', 30, 130], ['L', 50, 86], ['L', 70, 130], ['L', 88, 70]]
  ],
  'c': [
    [['A', 52, 100, 24, 30, -40, -320]]
  ],
  's': [
    [['A', 50, 85, 22, 15, -35, -270], ['A', 50, 115, 22, 15, -90, 145]]
  ],
  'ś': [
    [['A', 50, 85, 22, 15, -35, -270], ['A', 50, 115, 22, 15, -90, 145]],
    [['M', 44, 56], ['L', 58, 42]]
  ],
  'ć': [
    [['A', 52, 100, 24, 30, -40, -320]],
    [['M', 46, 56], ['L', 60, 42]]
  ],
  'u': [
    [['M', 28, 70], ['L', 28, 100], ['A', 50, 100, 22, 30, 180, 0]],
    [['M', 72, 70], ['L', 72, 130]]
  ],
  'a': [
    [['A', 48, 100, 24, 30, -40, -400]],
    [['M', 72, 70], ['L', 72, 130]]
  ],
  'L': [
    [['M', 30, 20], ['L', 30, 130], ['L', 78, 130]]
  ],
  'l': [
    [['M', 50, 20], ['L', 50, 112], ['Q', 50, 130, 70, 128]]
  ],
  'K': [
    [['M', 28, 20], ['L', 28, 130]],
    [['M', 76, 20], ['L', 30, 82]],
    [['M', 30, 82], ['L', 78, 130]]
  ],
  'k': [
    [['M', 28, 20], ['L', 28, 130]],
    [['M', 66, 70], ['L', 30, 102]],
    [['M', 30, 102], ['L', 68, 130]]
  ],
  // Y: lewe ramię w dół do środka i dalej trzonek, potem prawe ramię
  'Y': [
    [['M', 20, 20], ['L', 50, 75], ['L', 50, 130]],
    [['M', 80, 20], ['L', 50, 75]]
  ],
  // y: lewe ramię, potem prawe ramię przechodzące w ogonek poniżej linii
  'y': [
    [['M', 22, 70], ['L', 50, 130]],
    [['M', 78, 70], ['L', 50, 130], ['L', 30, 175]]
  ]
};

function letterSegsToPolyline(segs) {
  const poly = [];
  segs.forEach((sg) => {
    if (sg[0] === 'M' || sg[0] === 'L') {
      poly.push([sg[1], sg[2]]);
    } else if (sg[0] === 'A') {
      const [, cx, cy, rx, ry, a1, a2] = sg;
      const n = Math.max(8, Math.ceil(Math.abs(a2 - a1) / 6));
      for (let i = 0; i <= n; i++) {
        const a = (a1 + (a2 - a1) * (i / n)) * Math.PI / 180;
        poly.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
      }
    } else if (sg[0] === 'Q') {
      const p0 = poly[poly.length - 1], [, qx, qy, ex, ey] = sg;
      for (let i = 1; i <= 14; i++) {
        const t = i / 14, u = 1 - t;
        poly.push([u * u * p0[0] + 2 * u * t * qx + t * t * ex, u * u * p0[1] + 2 * u * t * qy + t * t * ey]);
      }
    }
  });
  return poly;
}

// równomierne próbkowanie łamanej co `step` pikseli
function resamplePolyline(poly, step) {
  const out = [poly[0].slice()];
  let carry = 0;
  for (let i = 1; i < poly.length; i++) {
    let [x0, y0] = poly[i - 1];
    const [x1, y1] = poly[i];
    let segLen = Math.hypot(x1 - x0, y1 - y0);
    while (carry + segLen >= step) {
      const t = (step - carry) / segLen;
      x0 += (x1 - x0) * t; y0 += (y1 - y0) * t;
      out.push([x0, y0]);
      segLen = Math.hypot(x1 - x0, y1 - y0);
      carry = 0;
    }
    carry += segLen;
  }
  const last = poly[poly.length - 1], lp = out[out.length - 1];
  if (Math.hypot(last[0] - lp[0], last[1] - lp[1]) > 1) out.push(last.slice());
  return out;
}

function buildLetterStrokes(ch) {
  const polys = LETTER_DEFS[ch].map(letterSegsToPolyline);
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  polys.forEach((p) => p.forEach(([x, y]) => {
    x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
  }));
  const sc = Math.min(2.3, (LETTER_W - 90) / (x2 - x1), (LETTER_H - 90) / (y2 - y1));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  return polys.map((p) => {
    const scaled = p.map(([x, y]) => [(x - mx) * sc + LETTER_W / 2, (y - my) * sc + LETTER_H / 2]);
    return { pts: resamplePolyline(scaled, LETTER_STEP), next: 0 };
  });
}

const letterModalEl = document.getElementById('letter-modal');
const letterCanvas = document.getElementById('letter-canvas');
const letterCtx = letterCanvas.getContext('2d');
const letterTitleEl = document.getElementById('letter-title');
const letterUpperEl = document.getElementById('letter-upper');
const letterLowerEl = document.getElementById('letter-lower');
const letterInstrEl = document.getElementById('letter-instruction');
const letterRetryEl = document.getElementById('letter-retry');
let letterTask = null;
let letterRaf = 0;

// title (opcjonalny) zastępuje domyślne zdanie „X zaczyna się na literę Y” — potrzebne, gdy nazwa narzędzia nie zaczyna się od rysowanej litery (prasa → Y)
// Tryb „słowa”: openWordTask('pupa', ...) — gracz kolejno obrysowuje każdą literę słowa.
const letterPairEl = document.querySelector('.letter-pair');
let letterWordEls = [];
function setWordMode(word) {
  clearWordMode();
  letterPairEl.classList.add('word-mode');
  letterUpperEl.style.display = 'none';
  letterLowerEl.style.display = 'none';
  word.split('').forEach((ch) => {
    const sp = document.createElement('span');
    sp.textContent = ch;
    letterPairEl.appendChild(sp);
    letterWordEls.push(sp);
  });
}
function clearWordMode() {
  letterWordEls.forEach((e) => e.remove());
  letterWordEls = [];
  letterPairEl.classList.remove('word-mode');
  letterUpperEl.style.display = '';
  letterLowerEl.style.display = '';
}
function openWordTask(word, onDone, title) {
  if (letterTask) return;
  letterTask = { word, seq: word.split(''), total: word.length, onDone, step: 0, strokes: [], ink: [], drawing: false, last: null, locked: false };
  gameActive = false;
  letterTitleEl.textContent = title || ('Napisz słowo „' + word + '”.');
  setWordMode(word);
  startLetterStep(0);
  letterModalEl.classList.remove('hidden');
  cancelAnimationFrame(letterRaf);
  letterRaf = requestAnimationFrame(renderLetterLoop);
}

function openLetterTask(word, upper, lower, onDone, title) {
  if (letterTask) return;
  clearWordMode();
  letterTask = { word, upper, lower, total: 2, onDone, step: 0, strokes: [], ink: [], drawing: false, last: null, locked: false };
  gameActive = false;  // gra stoi na czas zadania
  letterTitleEl.textContent = title || ('„' + word + '” zaczyna się na literę „' + upper + '”.');
  letterUpperEl.textContent = upper;
  letterLowerEl.textContent = lower;
  startLetterStep(0);
  letterModalEl.classList.remove('hidden');
  cancelAnimationFrame(letterRaf);
  letterRaf = requestAnimationFrame(renderLetterLoop);
}

function startLetterStep(step) {
  const t = letterTask;
  if (!t) return;
  t.step = step;
  t.locked = false;
  t.drawing = false;
  t.last = null;
  t.ink = [];
  if (t.seq) {
    t.strokes = buildLetterStrokes(t.seq[step]);
    letterWordEls.forEach((e, i) => { e.className = i < step ? 'done' : (i === step ? 'active' : ''); });
    letterInstrEl.textContent = (step === 0
      ? 'Napisz po kolei litery słowa „' + t.word + '”. Zaczynamy od litery ' + t.seq[0] + ': '
      : 'Świetnie! Teraz litera ' + t.seq[step] + ' (' + (step + 1) + ' z ' + t.total + '): ')
      + 'przytrzymaj lewy przycisk myszki (lub palec) i prowadź po śladzie, zaczynając od zielonej kropki.';
    return;
  }
  t.strokes = buildLetterStrokes(step === 0 ? t.upper : t.lower);
  letterUpperEl.className = step === 0 ? 'active' : 'done';
  letterLowerEl.className = step === 0 ? '' : 'active';
  letterInstrEl.textContent = step === 0
    ? 'Narysuj wielką literę ' + t.upper + '. Przytrzymaj lewy przycisk myszki (lub palec) i prowadź po śladzie, zaczynając od zielonej kropki.'
    : 'Świetnie! Teraz narysuj małą literę ' + t.lower + '. Zacznij od zielonej kropki.';
}

function closeLetterTask(t) {
  if (letterTask !== t) return;
  cancelAnimationFrame(letterRaf);
  letterModalEl.classList.add('hidden');
  letterTask = null;
  clearWordMode();
  gameActive = true;
  if (t.onDone) t.onDone();
}

// bez wywołania akcji (np. restart gry w trakcie zadania)
function cancelLetterTask() {
  cancelAnimationFrame(letterRaf);
  letterModalEl.classList.add('hidden');
  letterTask = null;
  clearWordMode();
}

function letterActiveStroke() {
  return letterTask.strokes.find((s) => s.next < s.pts.length) || null;
}

function processLetterPoint(px, py) {
  const t = letterTask;
  if (!t || t.locked) return;
  const st = letterActiveStroke();
  if (!st) return;
  const maxJ = Math.min(st.pts.length - 1, st.next + (st.next === 0 ? 3 : LETTER_AHEAD));
  let best = -1;
  for (let j = st.next; j <= maxJ; j++) {
    if (Math.hypot(st.pts[j][0] - px, st.pts[j][1] - py) <= LETTER_HIT) best = j;
  }
  if (best >= 0) st.next = best + 1;
  if (!letterActiveStroke()) letterStepDone();
}

function letterStepDone() {
  const t = letterTask;
  t.locked = true;
  t.drawing = false;
  if (t.seq) {
    if (letterWordEls[t.step]) letterWordEls[t.step].className = 'done';
    if (t.step < t.total - 1) {
      letterInstrEl.textContent = 'Świetnie! Litera ' + t.seq[t.step] + ' gotowa!';
      setTimeout(() => { if (letterTask === t) startLetterStep(t.step + 1); }, 900);
    } else {
      letterInstrEl.textContent = 'Brawo! Napisałeś „' + t.word + '”! 🎉';
      setTimeout(() => closeLetterTask(t), 1400);
    }
    return;
  }
  if (t.step === 0) {
    letterInstrEl.textContent = 'Świetnie! Wielka litera ' + t.upper + ' gotowa!';
    setTimeout(() => { if (letterTask === t) startLetterStep(1); }, 1000);
  } else {
    letterLowerEl.className = 'done';
    letterInstrEl.textContent = 'Brawo! Udało się! 🎉';
    setTimeout(() => closeLetterTask(t), 1400);
  }
}

function letterPointerPos(e) {
  const r = letterCanvas.getBoundingClientRect();
  return [(e.clientX - r.left) * (LETTER_W / r.width), (e.clientY - r.top) * (LETTER_H / r.height)];
}

letterCanvas.addEventListener('pointerdown', (e) => {
  const t = letterTask;
  if (!t || t.locked) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  try { letterCanvas.setPointerCapture(e.pointerId); } catch (_) {}
  const p = letterPointerPos(e);
  t.drawing = true;
  t.last = p;
  t.ink.push([p]);
  processLetterPoint(p[0], p[1]);
});
letterCanvas.addEventListener('pointermove', (e) => {
  const t = letterTask;
  if (!t || !t.drawing || t.locked) return;
  e.preventDefault();
  const p = letterPointerPos(e);
  // gęsta interpolacja, żeby szybki ruch myszką nie „przeskakiwał” śladu
  const dist = Math.hypot(p[0] - t.last[0], p[1] - t.last[1]);
  const n = Math.max(1, Math.ceil(dist / 4));
  for (let i = 1; i <= n; i++) {
    processLetterPoint(t.last[0] + (p[0] - t.last[0]) * (i / n), t.last[1] + (p[1] - t.last[1]) * (i / n));
  }
  const inkLine = t.ink[t.ink.length - 1];
  if (inkLine) inkLine.push(p);
  t.last = p;
});
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => {
  letterCanvas.addEventListener(ev, () => { if (letterTask) letterTask.drawing = false; });
});
letterRetryEl.addEventListener('click', () => {
  if (letterTask && !(letterTask.step === letterTask.total - 1 && letterTask.locked)) startLetterStep(letterTask.step);
});

function strokePath(ctx, pts, upTo) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < upTo; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

function renderLetterLoop() {
  const t = letterTask;
  if (!t) return;
  const ctx = letterCtx;
  const now = performance.now() / 1000;
  ctx.clearRect(0, 0, LETTER_W, LETTER_H);
  ctx.fillStyle = '#FFFDF4';
  ctx.fillRect(0, 0, LETTER_W, LETTER_H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // szeroki, jasny ślad do obrysowania
  t.strokes.forEach((s) => {
    strokePath(ctx, s.pts, s.pts.length);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#E3DEC8';
    ctx.lineWidth = 40;
    ctx.stroke();
  });
  // przerywana linia środkowa
  t.strokes.forEach((s) => {
    strokePath(ctx, s.pts, s.pts.length);
    ctx.setLineDash([2, 10]);
    ctx.strokeStyle = '#A9A28A';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  ctx.setLineDash([]);
  // już obrysowane — zielone
  t.strokes.forEach((s) => {
    if (s.next > 1) {
      strokePath(ctx, s.pts, s.next);
      ctx.strokeStyle = '#7BD054';
      ctx.lineWidth = 30;
      ctx.stroke();
    }
  });
  // ślad rysowany przez gracza
  ctx.strokeStyle = 'rgba(228, 87, 46, 0.85)';
  ctx.lineWidth = 8;
  t.ink.forEach((line) => {
    if (line.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(line[0][0], line[0][1]);
    for (let i = 1; i < line.length; i++) ctx.lineTo(line[i][0], line[i][1]);
    ctx.stroke();
  });

  // znaczniki startu
  const multi = t.strokes.length > 1;
  const active = t.locked ? null : letterActiveStroke();
  t.strokes.forEach((s, si) => {
    if (s.next >= s.pts.length) return;
    const isActive = s === active;
    const i0 = Math.min(s.next, s.pts.length - 1);
    const [x, y] = s.pts[i0];
    if (isActive) {
      const r = 16 + 3 * Math.sin(now * 6);
      ctx.fillStyle = '#2FB34A';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // strzałka kierunku
      const j = Math.min(s.pts.length - 1, i0 + 6);
      let dx = s.pts[j][0] - x, dy = s.pts[j][1] - y;
      const dl = Math.hypot(dx, dy);
      if (dl > 1) {
        dx /= dl; dy /= dl;
        const ax = x + dx * (r + 14), ay = y + dy * (r + 14);
        ctx.fillStyle = '#2FB34A';
        ctx.beginPath();
        ctx.moveTo(ax + dx * 9, ay + dy * 9);
        ctx.lineTo(ax - dx * 5 - dy * 8, ay - dy * 5 + dx * 8);
        ctx.lineTo(ax - dx * 5 + dy * 8, ay - dy * 5 - dx * 8);
        ctx.closePath(); ctx.fill();
      }
      if (multi) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 18px Fredoka, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(si + 1), x, y + 1);
      }
    } else if (multi) {
      ctx.fillStyle = '#9C9680';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 14px Fredoka, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(si + 1), x, y + 1);
    }
  });

  letterRaf = requestAnimationFrame(renderLetterLoop);
}

// ---------- Podpinanie (P) ----------
function startHitchPhase() {
  if (trailerPhase === 'hitched') {
    // przyczepka jest już podpięta (swobodne podpinanie) — od razu etap ładowania
    hitchStage = null;
    return;
  }
  clearDeviceCells('trailer');
  trailerPhase = 'awaiting';
  trailerArrow.position.set(trailer.position.x, 5.6, trailer.position.z + TRAILER_CENTER_LOCAL_Z);
  trailerArrow.visible = true;
  setHint('Cofnij do świątecznej przyczepki (obok busa) i naciśnij P', true, false);
}

function hitchTrailer() {
  if (hayHitchBlocked()) return;
  if (balerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij prasę (Y)!'); return; }
  if (mowerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij kosiarkę (K)!'); return; }
  if (tedderPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij pająka (P)!'); return; }
  const h = tractorHitchPoint();
  const d = Math.hypot(h.x - trailer.position.x, h.z - trailer.position.z);
  if (d > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej świątecznej przyczepki!');
    return;
  }
  // za pierwszym razem: zadanie z literą P/p; przy ponownym podpinaniu — od razu
  if (secondHitch) { doHitchTrailer(); return; }
  openWordTask('pupa', doHitchTrailer, 'Aby podpiąć świąteczną przyczepkę, napisz słowo „pupa”.');
}

function doHitchTrailer() {
  const h = tractorHitchPoint();
  // doczepienie: przyczepka ustawia się prosto za traktorem
  const yaw = tractor.rotation.y;
  trailer.position.set(h.x, 0, h.z);
  trailer.rotation.y = yaw;
  trailerAxle.x = h.x - Math.sin(yaw) * TRAILER_AXLE_DIST;
  trailerAxle.z = h.z - Math.cos(yaw) * TRAILER_AXLE_DIST;
  trailer.userData.stand.visible = false;
  clearDeviceCells('trailer');
  const bi = FARM_BLOCKERS.indexOf(TRAILER_BLOCKER);
  if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
  trailerBlockerActive = false;
  trailerWasColliding = false;
  resetTowState(trailerTow);
  trailerPhase = 'hitched';
  hitchStage = null;
  trailerArrow.visible = false;
  hideHint();
  hitchStage = 'loadCage';
  setHint('Podjedź do klatki z reniferem i najedź na nią', false, false);
}

// odpięcie i zaparkowanie na zielonym polu
function parkOk() {
  const c = trailerBodyCenter();
  const near = Math.abs(c.x - PARK_SPOT.x) < 2.2 && Math.abs(c.z - PARK_SPOT.z) < 2.4;
  let a = trailer.rotation.y % Math.PI;
  if (a > Math.PI / 2) a -= Math.PI;
  if (a < -Math.PI / 2) a += Math.PI;
  return near && Math.abs(a) < 0.7;
}

// prostokąt kolizji (AABB) obejmujący przyczepkę w jej aktualnym ustawieniu
function setTrailerBlockerFromPose() {
  const yaw = trailer.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
  [[-1.1, -0.6], [1.1, -0.6], [-1.1, -4.0], [1.1, -4.0]].forEach(([lx, lz]) => {
    const wx = trailer.position.x + lx * cs + lz * sn;
    const wz = trailer.position.z - lx * sn + lz * cs;
    x1 = Math.min(x1, wx); x2 = Math.max(x2, wx);
    z1 = Math.min(z1, wz); z2 = Math.max(z2, wz);
  });
  TRAILER_BLOCKER.x1 = x1; TRAILER_BLOCKER.x2 = x2;
  TRAILER_BLOCKER.z1 = z1; TRAILER_BLOCKER.z2 = z2;
}

function parkTrailer() {
  if (!parkOk()) {
    showSpeech('Agnieszka: Ustaw świąteczną przyczepkę na zielonym polu!');
    return;
  }
  // przyczepka zostaje dokładnie tam, gdzie stoi (bez teleportu) — odpinamy ją
  trailer.userData.stand.visible = true;
  setTrailerBlockerFromPose();
  if (!trailerBlockerActive) {
    FARM_BLOCKERS.push(TRAILER_BLOCKER);
    trailerBlockerActive = true;
  }
  trailerPhase = 'parked';
  hitchStage = null;
  parkMarker.visible = false;
  hideHint();
  // POZIOM 3 (łapanie renifera + wywózka klatki) ukończony -> ekran końca dnia
  setTimeout(() => {
    if (trailerPhase === 'parked') showDayDone(3);
  }, 900);
}

function onHitchKey() {
  if (!gameActive) return;
  if (trailerPhase === 'awaiting') hitchTrailer();
  else if (trailerPhase === 'hitched' && hitchStage === 'toParking') parkTrailer();
  else if (trailerPhase === 'parked' && trailerFreeAllowed()) freeHitchTrailer();
  else if (trailerPhase === 'hitched' && hitchStage === null) freeDetachTrailer();
}

function onBladeKey() {
  if (!gameActive) return;
  if (bladePhase === 'awaiting') attachBlade();
  else if (bladePhase === 'detached') freeAttachBlade();
  else if (bladeFree()) freeDetachBlade();
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.key === 'p' || e.key === 'P') onPKey();   // pająk (jeśli w grze) albo przyczepka
  if (e.key === 'l' || e.key === 'L') onBladeKey();
  if (e.key === 'k' || e.key === 'K') onMowerKey();
  if (e.key === 'y' || e.key === 'Y') onBalerKey();   // prasa kostkująca
});
// przycisk w podpowiedzi (telefony): działa jak aktualnie wskazany klawisz
hitchBtnEl.addEventListener('click', () => {
  if (bladePhase === 'awaiting') onBladeKey();
  else if (mowerPhase === 'awaiting') onMowerKey();
  else if (mowerPhase === 'attached') {
    if (mowStage === 'return' && mowerRaised) onMowerKey(); else toggleMowerLift();
  } else if (tedderPhase === 'awaiting') onTedderKey();
  else if (tedderPhase === 'attached') {
    if (tedStage === 'return' && tedderRaised) onTedderKey(); else toggleTedderLift();
  } else if (balerPhase === 'awaiting' || (balerPhase === 'attached' && balerStage === 'return')) onBalerKey();   // prasa: przycisk Y
  else onPKey();
});

// ============================================================================
// SWOBODNE PODPINANIE I ODSTAWIANIE NARZĘDZI
// Zadania fabularne zostają bez zmian (np. przyczepkę trzeba zaparkować na zielonym polu).
// Gdy narzędzie nie jest akurat potrzebne w zadaniu, gracz może je odpiąć gdziekolwiek
// (P — przyczepka, L — lemiesz, K — kosiarka) i później podpiąć ponownie.
// ============================================================================
function angDiff(a, b) {
  const d = a - b;
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
}
// przyczepka jest „wolna” dopiero po pierwszym zadaniu (gdy ruszyła faza lemiesza)
function trailerFreeAllowed() { return bladePhase !== 'idle'; }
// lemiesz jest „wolny” po zgarnięciu szczątków
function bladeFree() {
  return bladePhase === 'attached' && (bladeTaskStage === 'snowmanDone' || bladeTaskStage === 'done');
}

function freeHitchTrailer() {
  if (hayHitchBlocked()) return;
  if (balerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij prasę (Y)!'); return; }
  if (mowerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij kosiarkę (K)!'); return; }
  if (tedderPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij pająka (P)!'); return; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - trailer.position.x, h.z - trailer.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej świątecznej przyczepki!');
    return;
  }
  const yaw = tractor.rotation.y;
  trailer.position.set(h.x, 0, h.z);
  trailer.rotation.y = yaw;
  trailerAxle.x = h.x - Math.sin(yaw) * TRAILER_AXLE_DIST;
  trailerAxle.z = h.z - Math.cos(yaw) * TRAILER_AXLE_DIST;
  trailer.userData.stand.visible = false;
  clearDeviceCells('trailer');
  const bi = FARM_BLOCKERS.indexOf(TRAILER_BLOCKER);
  if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
  trailerBlockerActive = false;
  trailerWasColliding = false;
  resetTowState(trailerTow);
  trailerPhase = 'hitched';
  hitchStage = null;
}

function freeDetachTrailer() {
  trailer.userData.stand.visible = true;
  setDeviceCells('trailer', makeDeviceCells(trailer.position.x, trailer.position.z, trailer.rotation.y, -1.1, 1.1, -4.0, -0.6, 0.55));
  trailerPhase = 'parked';
  hitchStage = null;
}

function freeAttachBlade() {
  const f = bladeFrontPoint();
  if (Math.hypot(f.x - blade.position.x, f.z - blade.position.z) > BLADE_HITCH_RANGE) {
    showSpeech('Agnieszka: Podjedź przodem do lemiesza!');
    return;
  }
  if (angDiff(tractor.rotation.y, blade.rotation.y) > 0.9) {
    showSpeech('Agnieszka: Ustaw traktor prosto do lemiesza!');
    return;
  }
  scene.remove(blade);
  tractor.add(blade);
  blade.position.set(0, 0, BLADE_FRONT_DIST);
  blade.rotation.set(0, 0, 0);
  blade.userData.stand.visible = false;
  clearDeviceCells('blade');
  bladePhase = 'attached';
}

function freeDetachBlade() {
  const f = bladeFrontPoint(), yaw = tractor.rotation.y;
  tractor.remove(blade);
  scene.add(blade);
  blade.position.set(f.x, 0, f.z);
  blade.rotation.set(0, yaw, 0);
  blade.userData.stand.visible = true;
  setDeviceCells('blade', makeDeviceCells(f.x, f.z, yaw, -1.85, 1.85, 0.15, 1.75, 0.55));
  bladePhase = 'detached';
}

function freeHitchMower() {
  if (hayHitchBlocked()) return;
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return; }
  if (tedderPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij pająka (P)!'); return; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - mower.position.x, h.z - mower.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej kosiarki!');
    return;
  }
  scene.remove(mower);
  tractor.add(mower);
  mower.position.set(0, 0, -TRACTOR_HITCH_DIST);
  mower.rotation.set(0, 0, 0);
  mower.userData.stand.visible = false;
  clearDeviceCells('mower');
  mowerPhase = 'attached';
  mowerRaised = true;
  mowerLift = 0;
}

function freeDetachMower() {
  const h = tractorHitchPoint(), yaw = tractor.rotation.y;
  tractor.remove(mower);
  scene.add(mower);
  mower.position.set(h.x, 0, h.z);
  mower.rotation.set(0, yaw, 0);
  mower.userData.stand.visible = true;
  setDeviceCells('mower', makeDeviceCells(h.x, h.z, yaw, -1.55, 1.55, -2.3, -0.6, 0.55));
  mowerPhase = 'detached';
}

// ---------- Podpowiedź swobodnego podpinania (osobny pasek nad głównym) ----------
const freeHintEl = document.getElementById('free-hint');
const freeHintTextEl = document.getElementById('free-hint-text');
const freeHintBtnEl = document.getElementById('free-hint-btn');
let freeHintAction = null, freeHintKey = '', freeHintShown = false, freeStillTime = 0;

function showFreeHint(text, key, ready, fn) {
  freeHintAction = fn;
  if (!freeHintShown || freeHintTextEl.textContent !== text || freeHintKey !== key) {
    freeHintTextEl.textContent = text;
    freeHintBtnEl.textContent = key;
    freeHintKey = key;
  }
  freeHintEl.classList.toggle('ready', !!ready);
  if (!freeHintShown) { freeHintEl.classList.remove('hidden'); freeHintShown = true; }
}
function hideFreeHint() {
  freeHintAction = null;
  if (freeHintShown) { freeHintEl.classList.add('hidden'); freeHintShown = false; }
}
freeHintBtnEl.addEventListener('click', () => { if (gameActive && freeHintAction) freeHintAction(); });

function updateFreeHints(dt) {
  const h = tractorHitchPoint(), f = bladeFrontPoint();
  const near = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) <= r;
  let want = null;
  const hayOn = hayPhase === 'attached';
  // 1) podpięcie odstawionego narzędzia — gdy jest w zasięgu
  if (hayOn) {
    // zaczep zajęty przez przyczepę na siano — inne narzędzia nie są oferowane
  } else if (hayPhase === 'detached' && trailerPhase !== 'hitched' && near(h, hayTrailer.position, HITCH_RANGE)) {
    want = ['Naciśnij P, aby podpiąć przyczepę na siano', 'P', true, onPKey];
  } else if (trailerPhase === 'parked' && trailerFreeAllowed() && mowerPhase !== 'attached' && tedderPhase !== 'attached' && balerPhase !== 'attached' && near(h, trailer.position, HITCH_RANGE)) {
    want = ['Naciśnij P, aby podpiąć świąteczną przyczepkę', 'P', true, onHitchKey];
  } else if (bladePhase === 'detached' && near(f, blade.position, BLADE_HITCH_RANGE) && angDiff(tractor.rotation.y, blade.rotation.y) < 0.9) {
    want = ['Naciśnij L, aby podpiąć lemiesz', 'L', true, onBladeKey];
  } else if (mowerPhase === 'detached' && trailerPhase !== 'hitched' && near(h, mower.position, HITCH_RANGE)) {
    want = ['Naciśnij K, aby podpiąć kosiarkę', 'K', true, onMowerKey];
  } else if (tedderPhase === 'detached' && trailerPhase !== 'hitched' && near(h, tedder.position, HITCH_RANGE)) {
    want = ['Naciśnij P, aby podpiąć pająka', 'P', true, onTedderKey];
  } else if (balerPhase === 'detached' && trailerPhase !== 'hitched' && near(h, baler.position, HITCH_RANGE)) {
    want = ['Naciśnij Y, aby podpiąć prasę', 'Y', true, onBalerKey];
  }
  // 2) odpięcie — gdy traktor chwilę stoi
  if (want) {
    freeStillTime = 0;
  } else {
    freeStillTime = Math.abs(speed) < 0.3 ? freeStillTime + dt : 0;
    if (freeStillTime > 0.6) {
      const opts = [];
      if (trailerPhase === 'hitched' && hitchStage === null) opts.push(['Naciśnij P, aby odpiąć świąteczną przyczepkę tutaj', 'P', false, onHitchKey]);
      if (mowerPhase === 'attached' && mowStage === 'mowing') opts.push(['Naciśnij K, aby odpiąć kosiarkę tutaj', 'K', false, onMowerKey]);
      if (tedderPhase === 'attached' && tedStage === 'tedding') opts.push(['Naciśnij P, aby odpiąć pająka tutaj', 'P', false, onTedderKey]);
      if (balerPhase === 'attached' && (balerStage === 'toMeadow' || balerStage === 'baling')) opts.push(['Naciśnij Y, aby odpiąć prasę tutaj', 'Y', false, onBalerKey]);
      if (hayOn && (hayStage === 'toMeadow' || hayStage === 'loading')) opts.push(['Naciśnij P, aby odpiąć przyczepę na siano tutaj', 'P', false, onPKey]);
      if (bladeFree()) opts.push(['Naciśnij L, aby odpiąć lemiesz tutaj', 'L', false, onBladeKey]);
      if (opts.length) want = opts[Math.floor(performance.now() / 2500) % opts.length];
    }
  }
  if (want) showFreeHint(want[0], want[1], want[2], want[3]);
  else hideFreeHint();
}

// ---------- Etapy z klatką ----------
function cageTouched() {
  if (!martenCage) return false;
  const cx = martenCage.position.x, cz = martenCage.position.z;
  function rectDist(px, pz) {
    const dx = Math.max(Math.abs(px - cx) - 0.7, 0);
    const dz = Math.max(Math.abs(pz - cz) - 1.1, 0);
    return Math.hypot(dx, dz);
  }
  const bc = trailerBodyCenter();
  return rectDist(tractor.position.x, tractor.position.z) < 1.6 || rectDist(bc.x, bc.z) < 1.3;
}

function loadCageOnTrailer() {
  hitchStage = null;
  hideHint();
  trailer.add(martenCage);
  martenCage.position.set(0, 0.76, -2.7);
  martenCage.rotation.set(0, 0, 0);
  if (martenMesh) {
    martenCage.add(martenMesh);
    martenMesh.position.set(0, 0.06, 0);
    martenMesh.rotation.set(0, Math.PI, 0);
  }
  showDialogueModal(['Agnieszka: Wywozimy reniferka na płytę obornikową, żeby Mikołaj mógł go z niej odebrać!'], () => {
    hitchStage = 'toSlab';
    setHint('Zawieź klatkę z reniferem na płytę obornikową — Mikołaj odbierze go stamtąd', false, false);
  });
}

function trailerOnManureSlab() {
  const c = trailerBodyCenter();
  return Math.abs(c.x - MANURE_SLAB_CENTER.x) < 3.5 && Math.abs(c.z - MANURE_SLAB_CENTER.z) < 3.5;
}

function unloadCageOnSlab() {
  hitchStage = null;
  hideHint();
  // miejsce na płycie (po wschodniej stronie, z dala od worków) — wybieramy to dalsze od przyczepki
  const c = trailerBodyCenter();
  const spots = [
    { x: MANURE_SLAB_CENTER.x + 1.5, z: MANURE_SLAB_CENTER.z - 1.9 },
    { x: MANURE_SLAB_CENTER.x + 1.5, z: MANURE_SLAB_CENTER.z + 1.9 }
  ];
  const spot = Math.hypot(spots[0].x - c.x, spots[0].z - c.z) > Math.hypot(spots[1].x - c.x, spots[1].z - c.z)
    ? spots[0] : spots[1];
  trailer.remove(martenCage);
  scene.add(martenCage);
  martenCage.position.set(spot.x, 0.013, spot.z);
  martenCage.rotation.set(0, 0, 0);
  showDialogueModal(['Agnieszka: Renifer czeka na płycie na Mikołaja. Odstawmy świąteczną przyczepkę na parking.'], () => {
    hitchStage = 'toParking';
    parkMarker.visible = true;
    setHint('Zaparkuj świąteczną przyczepkę na zielonym polu i naciśnij P', true, false);
  });
}

// ---------- Wspólna kinematyka holowania (przyczepka + prasa kostkująca) ----------
// Narzędzie holowane (obj) ma oczko zaczepu w początku układu, oś kół TRAILER_AXLE_DIST za nim
// i jest ciągnięte za zaczepem traktora. Ślizga się po przeszkodach (obraca wokół zaczepu);
// ts = { lastDepth, blockTime, grace } to stan „miękkich” kolizji danego narzędzia.
function resetTowState(ts) { ts.lastDepth = 0; ts.blockTime = 0; ts.grace = 0; }

function towImplement(obj, axle, ts, dt, prev, cfg) {
  const AD = cfg && cfg.axleDist, CIR = cfg && cfg.circles;   // własny rozstaw/okręgi (przyczepa na siano); domyślnie jak przyczepka
  // --- ruch narzędzia; o przeszkody ślizga się (obraca wokół zaczepu) ---
  // Wspomaganie jazdy prosto: gdy nie skręcasz i jedziesz do przodu, oś przyczepy łagodnie
  // wraca na linię za traktorem — zestaw nie „pływa” na boki i nie ucieka w bok.
  if (Math.abs(steerSmooth) < 0.1 && speed > 0.3 && ts.lastDepth < 0.05) {
    const hp = tractorHitchPoint(tractor.position.x, tractor.position.z, tractor.rotation.y);
    const ad = AD || TRAILER_AXLE_DIST;
    const k = 1 - Math.exp(-dt * 2.2 * Math.min(1, speed / 3));
    axle.x += (hp.x - Math.sin(tractor.rotation.y) * ad - axle.x) * k;
    axle.z += (hp.z - Math.cos(tractor.rotation.y) * ad - axle.z) * k;
  }
  let st = computeTrailerState(tractor.position.x, tractor.position.z, tractor.rotation.y, axle, AD);
  slideTrailerState(st, tractor.rotation.y, AD, CIR);
  // Łagodne ograniczenie: dopuszczamy lekkie wejście narzędzia w przeszkodę, ale
  // ruch, który pogłębiałby głębokie przenikanie (np. cofanie prosto w ścianę),
  // jest wstrzymywany. Każdy ruch, który przenikanie zmniejsza, jest zawsze
  // dozwolony, a po chwili zatrzymania działa zawór bezpieczeństwa — gracz nie utknie.
  const depthNow = trailerPenetration(st, CIR);
  // blokada tylko przy cofaniu (narzędzie jest wtedy „z przodu” ruchu) albo gdy przenikanie jest bardzo głębokie
  const pushingIn = speed < -0.05 || depthNow > 0.06;
  if (prev && pushingIn && depthNow > TRAILER_SOFT_DEPTH && depthNow > ts.lastDepth + 0.002 && ts.grace <= 0) {
    tractor.position.x = prev.x;
    tractor.position.z = prev.z;
    if (prev.r !== undefined) tractor.rotation.y = prev.r;   // obrót też cofnięty — zestaw nie zamiata przyczepą przez płot
    speed *= 0.2;
    st = computeTrailerState(tractor.position.x, tractor.position.z, tractor.rotation.y, axle, AD);
    slideTrailerState(st, tractor.rotation.y, AD, CIR);
    ts.blockTime += dt;
    implementPushedLast = true;   // pozwala skręcić nawet przy zatrzymanym zestawie — nie da się zakleszczyć
    if (ts.blockTime > 1.2 && depthNow < 0.5) { ts.grace = 0.25; ts.blockTime = 0; }   // tylko przy minimalnym wejściu; nigdy nie przepuszcza przez płot
  } else {
    ts.blockTime = Math.max(0, ts.blockTime - dt * 2);
  }
  if (ts.grace > 0) ts.grace -= dt;
  ts.lastDepth = trailerPenetration(st, CIR);

  const prevX = axle.x, prevZ = axle.z;
  axle.x = st.ax;
  axle.z = st.az;
  obj.position.set(st.hx, 0, st.hz);
  obj.rotation.y = st.yaw;
  const moved = (axle.x - prevX) * Math.sin(st.yaw) + (axle.z - prevZ) * Math.cos(st.yaw);
  const wheelR = obj.userData.wheelR || 0.5;
  obj.userData.wheels.forEach((w) => { w.rotation.x += moved / wheelR; });
}

function updateTrailer(dt, prev) {
  if (trailerPhase === 'awaiting') {
    const h = tractorHitchPoint();
    const near = Math.hypot(h.x - trailer.position.x, h.z - trailer.position.z) <= HITCH_RANGE;
    setHint(near ? 'Naciśnij P, aby podpiąć świąteczną przyczepkę' : 'Cofnij do świątecznej przyczepki (obok busa) i naciśnij P', true, near);
    trailerArrow.position.y = 5.6 + 0.5 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
    return;
  }
  if (trailerPhase !== 'hitched') return;

  // --- ruch przyczepki: wspólna kinematyka holowania (taka sama jak w prasie kostkującej) ---
  towImplement(trailer, trailerAxle, trailerTow, dt, prev);

  // --- etapy fabuły ---
  if (hitchStage === 'loadCage' && cageTouched()) {
    loadCageOnTrailer();
  } else if (hitchStage === 'toSlab' && trailerOnManureSlab()) {
    unloadCageOnSlab();
  } else if (hitchStage === 'toParking') {
    const ok = parkOk();
    setHint(ok ? 'Naciśnij P, aby odpiąć i zaparkować' : 'Zaparkuj świąteczną przyczepkę na zielonym polu i naciśnij P', true, ok);
    const now = performance.now() / 1000;
    parkFill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
    parkArrow.position.y = 5.4 + 0.5 * Math.abs(Math.sin(now * 3.2));
  }
}

// ============================================================================
// ZADANIE 2: rozbiórka placu zabaw
//   1) po odstawieniu przyczepki Agnieszka zapowiada zadanie,
//   2) gracz podpina z przodu lemiesz (stoi na parkingu obok przyczepki) klawiszem P,
//   3) dojeżdża do placu zabaw -> mini-gra z wyborem narzędzi,
//   4) pasek rozbiórki (6 s), plac zabaw znika, koniec gry.
// ============================================================================
const BLADE_START = { x: -141.5, z: -21.5, yaw: Math.PI };
const BLADE_FRONT_DIST = 2.75;      // punkt zaczepu z przodu traktora
const BLADE_HITCH_RANGE = 1.8;
const BLADE_BLOCKER = { x1: BLADE_START.x - 1.9, x2: BLADE_START.x + 1.9, z1: BLADE_START.z - 1.95, z2: BLADE_START.z - 0.2 };

function createBlade() {
  const g = new THREE.Group();
  const yellow = toonMat(0xF2B800);
  const yellowDark = toonMat(0xC99400);
  const steel = toonMat(0x4A4F55);
  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  // płyta lemiesza (jak w spycharce): blacha + wywinięta górna krawędź + stalowe ostrze
  box(3.6, 0.95, 0.14, 0, 0.62, 1.6, yellow);
  box(3.6, 0.14, 0.32, 0, 1.12, 1.7, yellowDark);
  box(3.6, 0.14, 0.2, 0, 0.1, 1.62, steel);
  [-1, 1].forEach((sx) => {
    box(0.12, 0.9, 0.6, sx * 1.74, 0.62, 1.35, yellowDark);          // burty boczne
    box(0.16, 0.18, 1.6, sx * 0.6, 0.55, 0.8, yellow);               // ramiona pchające
    g.add(strutBetween(new THREE.Vector3(sx * 0.6, 0.62, 0.9), new THREE.Vector3(sx * 1.2, 1.05, 1.55), 0.05, steel)); // zastrzały
  });
  box(1.4, 0.16, 0.16, 0, 0.55, 0.12, yellow);                       // poprzeczka przy zaczepie
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 14), steel);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.55, -0.08);
  g.add(eye);
  // nóżki podporowe, gdy lemiesz stoi odpięty
  const stand = new THREE.Group();
  [-1, 1].forEach((sx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), steel);
    leg.position.set(sx * 0.6, 0.25, 0.3);
    stand.add(leg);
  });
  g.add(stand);
  g.userData.stand = stand;
  return g;
}

const blade = createBlade();
let bladePhase = 'idle'; // 'idle' | 'awaiting' | 'attached'  (potem: zadanie na placu zabaw)
let bladeTaskStage = null; // 'toPlayground' | 'minigame' | 'demolition'
let bladeBlockerActive = false;
let playgroundRemoved = true;   // plac zabaw nie istnieje od początku gry

const bladeArrow = new THREE.Group();
(function buildBladeArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xFFC145 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), mat);
  cone.rotation.x = Math.PI;
  cone.position.y = 0.45;
  bladeArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 12), mat);
  shaft.position.y = 1.3;
  bladeArrow.add(shaft);
})();
bladeArrow.visible = false;
bladeArrow.scale.setScalar(2);
scene.add(bladeArrow);

function resetBladeTask() {
  clearDeviceCells('blade');
  if (blade.parent) blade.parent.remove(blade);
  scene.add(blade);
  blade.position.set(BLADE_START.x, 0, BLADE_START.z);
  blade.rotation.set(0, BLADE_START.yaw, 0);
  blade.userData.stand.visible = true;
  bladePhase = 'idle';
  bladeTaskStage = null;
  bladeArrow.visible = false;
  bladeArrow.position.set(BLADE_START.x, 5.6, BLADE_START.z - 0.9);
  if (!bladeBlockerActive) {
    FARM_BLOCKERS.push(BLADE_BLOCKER);
    bladeBlockerActive = true;
  }
  toolsModalEl.classList.add('hidden');
  demolitionEl.classList.add('hidden');
  toolsLocked = false;
  secondHitch = false;
  removeSnowman();
  spawnDebris();            // kule śnieżne wracają na miejsce dawnego placu zabaw
  debrisField.visible = false;
  resetSnow();         // śnieg i kupki z poziomu 5 znikają
  resetMowerTask();
  resetTedderTask();   // pająk wraca na miejsce, wały siana znikają (resetGrass)
  resetBalerTask();    // prasa wraca na miejsce, kostki znikają
  resetHayTask();      // przyczepa na siano wraca na miejsce, dziadek znika
}

function startBladePhase() {
  bladePhase = 'awaiting';
  bladeArrow.visible = true;
  setHint('Podjedź przodem do lemiesza (na parkingu) i naciśnij L', true, false, 'L');
}

function bladeFrontPoint() {
  return {
    x: tractor.position.x + Math.sin(tractor.rotation.y) * BLADE_FRONT_DIST,
    z: tractor.position.z + Math.cos(tractor.rotation.y) * BLADE_FRONT_DIST
  };
}

function bladeAligned() {
  let d = tractor.rotation.y - BLADE_START.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) < 0.9;
}

function attachBlade() {
  const f = bladeFrontPoint();
  const d = Math.hypot(f.x - BLADE_START.x, f.z - BLADE_START.z);
  if (d > BLADE_HITCH_RANGE || !bladeAligned()) {
    showSpeech('Agnieszka: Podjedź przodem do lemiesza!');
    return;
  }
  openWordTask('lelawość', doAttachBlade, 'Aby podpiąć lemiesz, napisz słowo „lelawość”.');
}

function doAttachBlade() {
  scene.remove(blade);
  tractor.add(blade);
  blade.position.set(0, 0, BLADE_FRONT_DIST);
  blade.rotation.set(0, 0, 0);
  blade.userData.stand.visible = false;
  const bi = FARM_BLOCKERS.indexOf(BLADE_BLOCKER);
  if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
  bladeBlockerActive = false;
  bladeArrow.visible = false;
  bladePhase = 'attached';
  bladeTaskStage = 'toPlayground';
  hideHint();
  showDialogueModal(['Agnieszka: Pojedź na miejsce dawnego placu zabaw. Leżą tam kule śnieżne.'], () => {
    if (bladeTaskStage === 'toPlayground') setHint('Zawieź lemiesz na miejsce dawnego placu zabaw', false, false);
  });
}

function playgroundDistance() {
  return Math.hypot(tractor.position.x - SNOW_SITE.x, tractor.position.z - SNOW_SITE.z);
}

function updateBlade(dt) {
  updateDebris(dt);
  if (bladePhase === 'awaiting') {
    const f = bladeFrontPoint();
    const near = Math.hypot(f.x - BLADE_START.x, f.z - BLADE_START.z) <= BLADE_HITCH_RANGE && bladeAligned();
    setHint(near ? 'Naciśnij L, aby podpiąć lemiesz' : 'Podjedź przodem do lemiesza (na parkingu) i naciśnij L', true, near, 'L');
    const now = performance.now() / 1000;
    bladeArrow.position.y = 5.6 + 0.5 * Math.abs(Math.sin(now * 3.2));
    return;
  }
  if (bladePhase === 'attached' && bladeTaskStage === 'toPlayground') {
    if (playgroundDistance() < 7) startDebrisTask();   // kule śnieżne czekają na zepchnięcie lemieszem
  }
}

// ---------- Mini-gra: wybór narzędzi do demontażu ----------
const toolsModalEl = document.getElementById('tools-modal');
const toolsSourceEl = document.getElementById('tools-source');
const toolsTargetEl = document.getElementById('tools-target');
const demolitionEl = document.getElementById('demolition');
const demoFillEl = document.getElementById('demo-fill');
let toolsLocked = false;

const TOOL_ITEMS = [
  { id: 'megaphone', name: 'Megafon', sub: 'żeby krzyczeć na dzieci', good: true, tip: 'Żeby krzyczeć na dzieci',
    svg: '<path d="M10 24 h12 l24 -13 v42 l-24 -13 h-12z" fill="#E4572E"/><rect x="10" y="24" width="12" height="16" fill="#B8421F"/><rect x="14" y="40" width="9" height="15" rx="2" fill="#2f3438"/><path d="M50 22 q6 10 0 20" stroke="#7d8790" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M55 16 q10 16 0 32" stroke="#7d8790" stroke-width="3.5" fill="none" stroke-linecap="round"/>' },
  { id: 'mulledwine', name: 'Grzaniec', good: true, tip: 'Na lepszy humor',
    svg: '<rect x="10" y="24" width="30" height="32" rx="6" fill="#B5453A"/><rect x="10" y="24" width="30" height="7" rx="3" fill="#8c2a36"/><path d="M40 30 h5 q9 0 9 9 t-9 9 h-5" stroke="#B5453A" stroke-width="5" fill="none"/><circle cx="25" cy="41" r="6" fill="#F4A340"/><path d="M25 35 v12 M19 41 h12" stroke="#fff" stroke-width="1.2"/><path d="M17 17 q-4 -5 0 -10 M25 17 q-4 -5 0 -10 M33 17 q-4 -5 0 -10" stroke="#b8bec4" stroke-width="2.5" fill="none" stroke-linecap="round"/>' },
  { id: 'socks', name: 'Świąteczne skarpety', good: true, tip: 'Ciepłe stopy to podstawa',
    svg: '<path d="M22 8 h20 v28 l12 8 q6 7 -2 13 q-9 4 -15 -3 l-15 -10 z" fill="#C62828"/><rect x="20" y="6" width="24" height="9" rx="3" fill="#fff"/><path d="M42 50 q4 4 10 2 q4 -3 0 -7 l-6 -4z" fill="#fff"/><circle cx="31" cy="28" r="2.2" fill="#fff"/><circle cx="35" cy="22" r="2.2" fill="#fff"/><circle cx="29" cy="20" r="2.2" fill="#fff"/>' },
  { id: 'mittens', name: 'Rękawiczki robione na drutach', good: true, tip: 'Ciepłe dłonie to podstawa',
    svg: '<path d="M8 30 q0 -18 11 -18 q11 0 11 18 v16 q0 9 -11 9 q-11 0 -11 -9z" fill="#2E7D32"/><path d="M30 34 q9 -5 11 4 q2 8 -6 11" fill="#2E7D32"/><rect x="8" y="42" width="22" height="8" fill="#fff"/><path d="M14 24 l5 -5 l5 5 l-5 5z" fill="#fff"/><path d="M38 22 q0 -14 9 -14 q9 0 9 14 v14 q0 8 -9 8 q-9 0 -9 -8z" fill="#C62828"/><rect x="38" y="34" width="18" height="7" fill="#fff"/><path d="M43 20 l4 -4 l4 4 l-4 4z" fill="#fff"/>' },
  { id: 'hairdryer', name: 'Suszarka do włosów', good: false,
    svg: '<rect x="8" y="14" width="36" height="20" rx="10" fill="#E77EAA"/><rect x="42" y="19" width="12" height="10" fill="#c85f8a"/><rect x="20" y="32" width="11" height="26" rx="4" fill="#E77EAA"/><rect x="24" y="52" width="3" height="6" fill="#a04670"/>' },
  { id: 'tire', name: 'Opona', good: false,
    svg: '<circle cx="32" cy="32" r="25" fill="#23272b"/><circle cx="32" cy="32" r="12" fill="#b8bec4"/><circle cx="32" cy="32" r="5" fill="#5b6268"/><circle cx="32" cy="32" r="19" fill="none" stroke="#3a4046" stroke-width="2"/>' },
  { id: 'carpet', name: 'Dywan', good: false,
    svg: '<rect x="8" y="12" width="48" height="36" rx="3" fill="#B5453A"/><rect x="14" y="18" width="36" height="24" fill="none" stroke="#F1D9A0" stroke-width="3"/><rect x="26" y="27" width="12" height="6" fill="#F1D9A0"/><path d="M12 48v8M20 48v8M28 48v8M36 48v8M44 48v8M52 48v8" stroke="#F1D9A0" stroke-width="2"/>' },
  { id: 'pillow', name: 'Poduszka', good: false,
    svg: '<rect x="7" y="14" width="50" height="36" rx="14" fill="#8EC5E8"/><path d="M15 22 q17 8 34 0" stroke="#6aa7cf" stroke-width="2" fill="none"/><circle cx="32" cy="32" r="2.5" fill="#6aa7cf"/>' },
  { id: 'tie', name: 'Krawat', good: false,
    svg: '<path d="M25 6 h14 l-3 9 h-8z" fill="#B23A48"/><path d="M28 15 h8 l7 34 -11 11 -11 -11z" fill="#B23A48"/><path d="M29 26 l3 6 3 -6" stroke="#8c2a36" stroke-width="2" fill="none"/>' }
];

function shuffleArray(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildToolsGame() {
  toolsSourceEl.innerHTML = '';
  toolsTargetEl.innerHTML = '';
  toolsLocked = false;
  toolsTargetEl.classList.remove('done');
  shuffleArray(TOOL_ITEMS.slice()).forEach((item) => {
    const card = document.createElement('div');
    card.className = 'tool-card';
    card._item = item;
    card.innerHTML = '<svg viewBox="0 0 64 64" class="tool-icon">' + item.svg + '</svg><span class="tool-label">' + item.name + '</span>' + (item.sub ? '<span class="tool-sub">' + item.sub + '</span>' : '');
    if (item.tip) card.title = item.tip;
    attachToolDrag(card);
    toolsSourceEl.appendChild(card);
  });
}

function moveToolCard(card, zone) {
  if (toolsLocked || card.parentElement === zone) return;
  if (zone === toolsTargetEl && !card._item.good) {
    // zły wybór — karta i pole mrugają na czerwono, przedmiot zostaje na miejscu
    card.classList.remove('wrong'); void card.offsetWidth; card.classList.add('wrong');
    toolsTargetEl.classList.remove('wrong'); void toolsTargetEl.offsetWidth; toolsTargetEl.classList.add('wrong');
    return;
  }
  zone.appendChild(card);
  card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  checkToolsDone();
}

function checkToolsDone() {
  const goodTotal = TOOL_ITEMS.filter((t) => t.good).length;
  if (toolsTargetEl.querySelectorAll('.tool-card').length >= goodTotal) {
    toolsLocked = true;
    toolsTargetEl.classList.add('done');
    setTimeout(() => {
      toolsModalEl.classList.add('hidden');
      startSnowmanBuild();
    }, 800);
  }
}

// Przeciąganie (mysz/dotyk) + zwykłe kliknięcie/dotknięcie przenosi kartę na drugie pole.
function attachToolDrag(card) {
  let startX = 0, startY = 0, dragging = false, ghost = null, pid = null;
  function zoneAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest('.tools-drop') : null;
  }
  card.addEventListener('pointerdown', (e) => {
    if (toolsLocked) return;
    pid = e.pointerId;
    startX = e.clientX; startY = e.clientY; dragging = false;
    card.setPointerCapture(pid);
  });
  card.addEventListener('pointermove', (e) => {
    if (pid !== e.pointerId) return;
    if (!dragging && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
      dragging = true;
      ghost = card.cloneNode(true);
      ghost.classList.add('tool-ghost');
      document.body.appendChild(ghost);
      card.classList.add('dragging');
    }
    if (dragging) {
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
      const z = zoneAt(e.clientX, e.clientY);
      toolsSourceEl.classList.toggle('hover', z === toolsSourceEl);
      toolsTargetEl.classList.toggle('hover', z === toolsTargetEl);
    }
  });
  function finish(e, cancelled) {
    if (pid !== e.pointerId) return;
    pid = null;
    try { card.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    toolsSourceEl.classList.remove('hover');
    toolsTargetEl.classList.remove('hover');
    if (dragging) {
      if (ghost) ghost.remove();
      ghost = null;
      card.classList.remove('dragging');
      dragging = false;
      if (!cancelled) {
        const z = zoneAt(e.clientX, e.clientY);
        if (z) moveToolCard(card, z);
      }
    } else if (!cancelled) {
      // zwykłe kliknięcie: przenieś na przeciwne pole
      moveToolCard(card, card.parentElement === toolsSourceEl ? toolsTargetEl : toolsSourceEl);
    }
  }
  card.addEventListener('pointerup', (e) => finish(e, false));
  card.addEventListener('pointercancel', (e) => finish(e, true));
}

function openToolsGame() {
  bladeTaskStage = 'minigame';
  gameActive = false;
  hideHint();
  buildToolsGame();
  toolsModalEl.classList.remove('hidden');
}

// ---------- Zadanie 4: kule śnieżne na miejscu dawnego placu zabaw → bałwan ----------
const DEBRIS_FIELD = { x: -158.4, z: 12.0, w: 7.2, l: 6.6 };   // zielone pole pod dużym drzewem
// kule śnieżne: x, z, promień
const SNOWBALL_DEF = [
  [-153.4, 11.2, 0.55], [-151.2, 13.0, 0.7], [-149.6, 10.4, 0.45], [-147.6, 13.6, 0.8],
  [-152.6, 9.6, 0.5], [-150.0, 14.6, 0.4], [-154.4, 13.6, 0.6], [-148.4, 11.8, 0.35],
  [-152.8, 12.0, 0.75], [-150.6, 11.0, 0.5], [-154.9, 10.4, 0.45], [-148.9, 12.8, 0.55],
  [-146.8, 10.6, 0.6], [-151.6, 15.4, 0.5]
];
const SNOW_SITE = {
  x: SNOWBALL_DEF.reduce((a, d) => a + d[0], 0) / SNOWBALL_DEF.length,
  z: SNOWBALL_DEF.reduce((a, d) => a + d[1], 0) / SNOWBALL_DEF.length
};
let debrisPieces = [];
let debrisDrops = [];
let secondHitch = false;
let snowman = null;
let snowmanBlocker = null;

function createFieldMarker(w, l) {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({ color: 0x3DDC5A, transparent: true, opacity: 0.35, depthWrite: false })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.05;
  g.add(fill);
  const bm = new THREE.MeshBasicMaterial({ color: 0x2BC24A, transparent: true, opacity: 0.85, depthWrite: false });
  const t = 0.2;
  [
    { bw: w, bh: t, x: 0, z: -l / 2 + t / 2 }, { bw: w, bh: t, x: 0, z: l / 2 - t / 2 },
    { bw: t, bh: l, x: -w / 2 + t / 2, z: 0 }, { bw: t, bh: l, x: w / 2 - t / 2, z: 0 }
  ].forEach((b) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(b.bw, b.bh), bm);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(b.x, 0.055, b.z);
    g.add(strip);
  });
  const arrow = new THREE.Group();
  const am = new THREE.MeshBasicMaterial({ color: 0x3DDC5A });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.2, 16), am);
  cone.rotation.x = Math.PI; cone.position.y = 0.6; arrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.1, 12), am);
  shaft.position.y = 1.75; arrow.add(shaft);
  arrow.scale.set(2.8, 2.8, 2.8);
  g.add(arrow);
  g.userData.fill = fill;
  g.userData.arrow = arrow;
  return g;
}
const debrisField = createFieldMarker(DEBRIS_FIELD.w, DEBRIS_FIELD.l);
debrisField.position.set(DEBRIS_FIELD.x, 0, DEBRIS_FIELD.z);
debrisField.visible = false;
scene.add(debrisField);

const snowMat = toonMat(0xF4F8FF);
const snowGeo = new THREE.SphereGeometry(1, 14, 10);
// kule śnieżne leżą na miejscu dawnego placu zabaw od początku gry
function spawnDebris() {
  removeDebris();
  SNOWBALL_DEF.forEach(([x, z, r]) => {
    const mesh = new THREE.Mesh(snowGeo, snowMat);
    mesh.scale.setScalar(r);
    mesh.position.set(x, r, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.r = r + 0.15;
    mesh.userData.radius = r;
    scene.add(mesh);
    debrisPieces.push(mesh);
  });
}

function removeDebris() {
  debrisPieces.forEach((m) => { if (m.parent) m.parent.remove(m); });
  debrisPieces = [];
  debrisDrops = [];
}

spawnDebris();   // kule śnieżne leżą na miejscu dawnego placu zabaw od samego początku

// Lemiesz spycha kule przed sobą (kinematycznie, wzdłuż osi jazdy) i je toczy.
function pushDebrisWithBlade() {
  const th = tractor.rotation.y;
  const fx = Math.sin(th), fz = Math.cos(th), rx = Math.cos(th), rz = -Math.sin(th);
  const plateFront = BLADE_FRONT_DIST + 1.6 + 0.07;
  debrisPieces.forEach((m) => {
    const dx = m.position.x - tractor.position.x, dz = m.position.z - tractor.position.z;
    const lz = dx * fx + dz * fz, lx = dx * rx + dz * rz;
    const r = m.userData.r;
    if (Math.abs(lx) < 1.85 + r * 0.5 && lz > BLADE_FRONT_DIST + 0.6 && lz < plateFront + r) {
      const push = plateFront + r - lz;
      m.position.x += fx * push;
      m.position.z += fz * push;
      m.rotation.x += push / (m.userData.radius || 0.5) * fz;
      m.rotation.z -= push / (m.userData.radius || 0.5) * fx;
    }
  });
}

function debrisInField() {
  const x1 = DEBRIS_FIELD.x - DEBRIS_FIELD.w / 2 + 0.1, x2 = DEBRIS_FIELD.x + DEBRIS_FIELD.w / 2 - 0.1;
  const z1 = DEBRIS_FIELD.z - DEBRIS_FIELD.l / 2 + 0.1, z2 = DEBRIS_FIELD.z + DEBRIS_FIELD.l / 2 - 0.1;
  return debrisPieces.length > 0 && debrisPieces.every((m) =>
    m.position.x > x1 && m.position.x < x2 && m.position.z > z1 && m.position.z < z2);
}

function startDebrisTask() {
  debrisField.visible = true;
  bladeTaskStage = 'pushDebris';
  setHint('Zepchnij lemieszem kule śnieżne na zielone pole pod drzewem', false, false);
}

// wszystkie kule na zielonym polu → od razu wybór przedmiotów do lepienia bałwana
function debrisPushed() {
  debrisField.visible = false;
  hideHint();
  openToolsGame();
}

function updateDebris(dt) {
  const now = performance.now() / 1000;
  if (debrisField.visible) {
    debrisField.userData.fill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
    debrisField.userData.arrow.position.y = 8.0 + 0.5 * Math.abs(Math.sin(now * 3.2));
  }
  if (bladeTaskStage === 'pushDebris') {
    pushDebrisWithBlade();
    if (debrisInField()) debrisPushed();
  }
}

// ---------- Bałwan ----------
function createSnowman() {
  const g = new THREE.Group();
  const white = toonMat(0xF7FAFF);
  const coal = toonMat(0x1A1A1A);
  const carrot = toonMat(0xFF7A1A);
  const red = toonMat(0xC62828);
  const brown = toonMat(0x6B4A2A);
  const green = toonMat(0x2E7D32);
  function part(y) { const p = new THREE.Group(); p.position.y = y; g.add(p); return p; }
  function ball(parent, r, y) {
    const m = new THREE.Mesh(snowGeo, white);
    m.scale.setScalar(r); m.position.y = y; m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  // dół, środek, głowa (każda część rośnie od swojej podstawy)
  const bottom = part(0);
  ball(bottom, 1.55, 1.55);
  const mid = part(2.6);
  ball(mid, 1.15, 1.15);
  const head = part(4.5);
  ball(head, 0.85, 0.85);

  // środek: guziki i ręce z czerwonymi rękawiczkami
  [0.55, 1.15, 1.75].forEach((y, i) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), coal);
    b.position.set(0, y - 0.05, Math.sqrt(Math.max(0.01, 1.15 * 1.15 - Math.pow(y - 1.15, 2))) * 0.98);
    mid.add(b);
  });
  [-1, 1].forEach((sx) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.0, 6), brown);
    arm.position.set(sx * 1.85, 1.65, 0.1);
    arm.rotation.z = -sx * 1.0;
    arm.castShadow = true;
    mid.add(arm);
    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), red);
    mitten.position.set(sx * 2.62, 2.2, 0.1);
    mid.add(mitten);
  });

  // głowa: oczy, marchewka, uśmiech, szalik, cylinder z ostrokrzewem
  [-1, 1].forEach((sx) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), coal);
    eye.position.set(sx * 0.3, 1.05, 0.76);
    head.add(eye);
  });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.85, 8), carrot);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.85, 1.15);
  head.add(nose);
  for (let i = 0; i < 7; i++) {
    const a = -0.9 + i * 0.3;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), coal);
    m.position.set(Math.sin(a) * 0.5, 0.52 - Math.cos(a * 1.1) * 0.12 + 0.05, 0.66 + Math.cos(a) * 0.1);
    head.add(m);
  }
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.2, 8, 20), red);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.1;
  head.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.0, 0.12), red);
  tail.position.set(0.5, -0.4, 0.78);
  tail.rotation.z = 0.15;
  head.add(tail);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 18), coal);
  brim.position.y = 1.55;
  head.add(brim);
  const topHat = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.95, 16), coal);
  topHat.position.y = 2.05;
  topHat.castShadow = true;
  head.add(topHat);
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.2, 16), red);
  hatBand.position.y = 1.7;
  head.add(hatBand);
  [-1, 1].forEach((sx) => {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 5), green);
    leaf.position.set(sx * 0.18, 1.82, 0.64);
    leaf.rotation.z = -sx * 1.1;
    head.add(leaf);
  });
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), red);
  berry.position.set(0, 1.82, 0.68);
  head.add(berry);

  g.userData.parts = [bottom, mid, head];
  g.rotation.y = Math.PI / 2;      // twarz w stronę, z której przyjeżdża traktor
  g.position.set(SNOW_SITE.x, 0, SNOW_SITE.z);   // miejsce dawnego placu zabaw (z dala od drzewa)
  return g;
}

function setSnowmanProgress(u) {
  if (!snowman) return;
  snowman.userData.parts.forEach((pt, i) => {
    const k = THREE.Math.clamp(u * 3 - i, 0, 1);
    const e = 1 - Math.pow(1 - k, 3);
    pt.scale.setScalar(Math.max(0.001, e));
    pt.visible = k > 0;
  });
}

function buildSnowmanInstant() {
  removeSnowman();
  snowman = createSnowman();
  scene.add(snowman);
  setSnowmanProgress(1);
  snowmanBlocker = { x1: SNOW_SITE.x - 1.8, x2: SNOW_SITE.x + 1.8, z1: SNOW_SITE.z - 1.8, z2: SNOW_SITE.z + 1.8 };
  FARM_BLOCKERS.push(snowmanBlocker);
}

function removeSnowman() {
  if (snowman && snowman.parent) snowman.parent.remove(snowman);
  snowman = null;
  if (snowmanBlocker) {
    const i = FARM_BLOCKERS.indexOf(snowmanBlocker);
    if (i >= 0) FARM_BLOCKERS.splice(i, 1);
    snowmanBlocker = null;
  }
}

// ---------- Lepienie bałwana: migające okienko + pasek 6 s ----------
function startSnowmanBuild() {
  bladeTaskStage = 'building';
  gameActive = false; // gra stoi na czas lepienia
  const txt = demolitionEl.querySelector('.demo-text');
  if (txt) txt.textContent = 'LEPIENIE BAŁWANA';
  demolitionEl.classList.remove('hidden');
  demoFillEl.style.transition = 'none';
  demoFillEl.style.width = '0%';
  void demoFillEl.offsetWidth;
  demoFillEl.style.transition = 'width 6s linear';
  demoFillEl.style.width = '100%';
  // bałwan rośnie na zielonym polu, a kule śnieżne się w niego „zbierają”
  removeSnowman();
  snowman = createSnowman();
  scene.add(snowman);
  setSnowmanProgress(0);
  const t0 = performance.now();
  const balls = debrisPieces.slice();
  (function tick() {
    if (bladeTaskStage !== 'building') return;      // restart gry w trakcie
    const u = Math.min(1, (performance.now() - t0) / 6000);
    setSnowmanProgress(u);
    const shrink = 1 - Math.min(1, u / 0.45);
    balls.forEach((m) => { m.scale.setScalar(Math.max(0.001, (m.userData.radius || 0.5) * shrink)); });
    if (u < 1) requestAnimationFrame(tick);
  })();
  setTimeout(finishSnowmanBuild, 6000);
}

function finishSnowmanBuild() {
  if (bladeTaskStage !== 'building') return; // gra zrestartowana w międzyczasie
  demolitionEl.classList.add('hidden');
  removeDebris();
  setSnowmanProgress(1);
  snowmanBlocker = { x1: SNOW_SITE.x - 1.8, x2: SNOW_SITE.x + 1.8, z1: SNOW_SITE.z - 1.8, z2: SNOW_SITE.z + 1.8 };
  FARM_BLOCKERS.push(snowmanBlocker);
  bladeTaskStage = 'snowmanDone';
  hideHint();
  gameActive = true;  // chwila na podziwianie bałwana
  setTimeout(() => {
    if (bladeTaskStage !== 'snowmanDone') return;
    showDayDone(4);   // POZIOM 4 ukończony -> ekran końca dnia (poziom 5 odblokuje się następnego dnia)
  }, 4000);
}

// ============================================================================
// ZADANIE 5 (poziom 5): odśnieżanie łąki lemieszem (zamiast koszenia)
//   - lemiesz zostaje na traktorze (podpinany od razu na starcie poziomu),
//   - łąka jest pokryta śniegiem: ok. 2500 białych płatków (InstancedMesh, 1 na ~1 m²),
//   - pas pracy lemiesza kasuje płatki; 90% odśnieżenia = koniec poziomu,
//   - lemiesz sypie sól: odśnieżone płatki się topią (bez kupek po bokach), więc przejazd czyści pas do zera.
// Trawa i tablica grassCut NIE są ruszane, więc poziomy 6–8 (siano) działają jak dotąd.
// ============================================================================
const SNOW_AREA = { x1: -27.5, x2: 27.5, z1: -27.5, z2: 17.5 };
const SNOW_CELL = 0.7;                                        // drobniejsze płatki = czyste krawędzie śladu
const SNOW_DONE_RATIO = 0.9;
const SNOW_BAND_HALF_W = 1.8;                                   // szerokość płyty lemiesza 3,6 m
const SNOW_BAND_Z1 = BLADE_FRONT_DIST + 0.9, SNOW_BAND_Z2 = BLADE_FRONT_DIST + 1.75;   // pas przed płytą (układ traktora)
const SNOW_PILE_MAX = 1200, SNOW_PILE_STEP = 1.0;               // limit kupek (recykling najstarszych) i odstęp co 1 m jazdy
const snowNX = Math.ceil((SNOW_AREA.x2 - SNOW_AREA.x1) / SNOW_CELL);
const snowNZ = Math.ceil((SNOW_AREA.z2 - SNOW_AREA.z1) / SNOW_CELL);
const snowCount = snowNX * snowNZ;
const snowX = new Float32Array(snowCount), snowZ = new Float32Array(snowCount);
const snowR = new Float32Array(snowCount), snowH = new Float32Array(snowCount);
const snowAlive = new Uint8Array(snowCount);
const snowDummy = new THREE.Object3D();
const snowColor = new THREE.Color();
const snowMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), toonMat(0xFFFFFF), snowCount);
snowMesh.frustumCulled = false;
snowMesh.receiveShadow = true;
snowMesh.visible = false;
scene.add(snowMesh);
const snowPiles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), toonMat(0xFFFFFF), SNOW_PILE_MAX);
snowPiles.frustumCulled = false;
snowPiles.castShadow = true;
snowPiles.receiveShadow = true;
snowPiles.visible = false;
scene.add(snowPiles);
let snowStage = null;        // null | 'clearing' | 'finishing'
let snowClearedCount = 0, snowPileNext = 0, snowTravel = 0, lastSnowHint = '';
let snowLastX = 0, snowLastZ = 0;

// Topnienie: odśnieżony płatek w ~0,5 s się zapada i znika (sól z lemiesza), zamiast odkładać się w kupki.
const SNOW_MELT_TIME = 0.5;
const snowMelting = [];                       // indeksy topniejących płatków
const snowMeltT = new Float32Array(snowCount);
function snowStartMelt(i) {
  snowMeltT[i] = 0;
  snowMelting.push(i);
}
function snowFlushMelt() {                    // kończy topnienie natychmiast (koniec odśnieżania / restart)
  for (let k = 0; k < snowMelting.length; k++) snowHidePatch(snowMelting[k]);
  snowMelting.length = 0;
  snowMesh.instanceMatrix.needsUpdate = true;
}
function updateSnowMelt(dt) {
  if (!snowMelting.length) return;
  for (let k = snowMelting.length - 1; k >= 0; k--) {
    const i = snowMelting[k];
    snowMeltT[i] += dt / SNOW_MELT_TIME;
    const p = snowMeltT[i];
    if (p >= 1) {
      snowHidePatch(i);
      snowMelting[k] = snowMelting[snowMelting.length - 1];
      snowMelting.pop();
      continue;
    }
    const q = 1 - p * p;                      // szybciej na początku, łagodnie na końcu
    snowDummy.position.set(snowX[i], -0.15 * p, snowZ[i]);
    snowDummy.rotation.set(0, 0, 0);
    snowDummy.scale.set(snowR[i] * (0.4 + 0.6 * q), snowH[i] * q, snowR[i] * (0.4 + 0.6 * q));
    snowDummy.updateMatrix();
    snowMesh.setMatrixAt(i, snowDummy.matrix);
  }
  snowMesh.instanceMatrix.needsUpdate = true;
}

function snowHidePatch(i) {
  snowDummy.position.set(snowX[i], 0, snowZ[i]);
  snowDummy.rotation.set(0, 0, 0);
  snowDummy.scale.set(0, 0, 0);
  snowDummy.updateMatrix();
  snowMesh.setMatrixAt(i, snowDummy.matrix);
}

function snowFillPatches() {
  snowMelting.length = 0;
  const shades = [0xFFFFFF, 0xF1F6FC, 0xE6EEF8];
  for (let cz = 0; cz < snowNZ; cz++) {
    for (let cx = 0; cx < snowNX; cx++) {
      const i = cx + cz * snowNX;
      snowX[i] = SNOW_AREA.x1 + (cx + 0.5 + (Math.random() - 0.5) * 0.6) * SNOW_CELL;
      snowZ[i] = SNOW_AREA.z1 + (cz + 0.5 + (Math.random() - 0.5) * 0.6) * SNOW_CELL;
      snowR[i] = 0.62 + Math.random() * 0.16;
      snowH[i] = 0.5 + Math.random() * 0.15;     // ponad kępkami trawy (max ok. 0,52 m)
      snowAlive[i] = 1;
      snowDummy.position.set(snowX[i], 0, snowZ[i]);
      snowDummy.rotation.set(0, Math.random() * 6.28, 0);
      snowDummy.scale.set(snowR[i], snowH[i], snowR[i]);
      snowDummy.updateMatrix();
      snowMesh.setMatrixAt(i, snowDummy.matrix);
      snowColor.setHex(shades[i % 3]);
      snowMesh.setColorAt(i, snowColor);
    }
  }
  snowClearedCount = 0;
  snowMesh.instanceMatrix.needsUpdate = true;
  snowMesh.instanceColor.needsUpdate = true;
}

function snowClearPiles() {
  snowDummy.position.set(0, -5, 0);
  snowDummy.rotation.set(0, 0, 0);
  snowDummy.scale.set(0, 0, 0);
  snowDummy.updateMatrix();
  for (let i = 0; i < SNOW_PILE_MAX; i++) snowPiles.setMatrixAt(i, snowDummy.matrix);
  snowPiles.instanceMatrix.needsUpdate = true;
  snowPileNext = 0;
}

// wywoływane z resetBladeTask() (start / restart poziomu): śnieg i kupki znikają
function resetSnow() {
  snowMelting.length = 0;
  snowStage = null;
  snowMesh.visible = false;
  snowPiles.visible = false;
  snowTravel = 0;
  lastSnowHint = '';
  snowClearPiles();
  resetGift();
}

// Kasuje płatki na całym śladzie traktora: pas lemiesza z przodu + pas pod samym traktorem (sól sypie się z traktora).
// Płatek znika, jeśli jego kółko choć trochę zachodzi na ślad — dzięki temu w przejechanym pasie nie zostają żadne resztki.
const SNOW_SWEEP_LZ1 = -3.0, SNOW_SWEEP_LZ2 = BLADE_FRONT_DIST + 1.65;   // od tyłu traktora do płyty lemiesza
const SNOW_SWEEP_HW_BODY = 1.45, SNOW_SWEEP_HW_BLADE = 1.7;              // połowa szerokości śladu (traktor / lemiesz)
function sweepSnow() {
  const th = tractor.rotation.y, sn = Math.sin(th), cs = Math.cos(th);
  const tx = tractor.position.x, tz = tractor.position.z;
  const reach = SNOW_SWEEP_HW_BLADE + 1.0;
  const corners = [[-reach, SNOW_SWEEP_LZ1 - 1], [reach, SNOW_SWEEP_LZ1 - 1], [-reach, SNOW_SWEEP_LZ2 + 1], [reach, SNOW_SWEEP_LZ2 + 1]]
    .map(([lx, lz]) => [tx + lx * cs + lz * sn, tz - lx * sn + lz * cs]);
  const minX = Math.min(...corners.map((c) => c[0])), maxX = Math.max(...corners.map((c) => c[0]));
  const minZ = Math.min(...corners.map((c) => c[1])), maxZ = Math.max(...corners.map((c) => c[1]));
  const cx1 = Math.max(0, Math.floor((minX - SNOW_AREA.x1) / SNOW_CELL)), cx2 = Math.min(snowNX - 1, Math.floor((maxX - SNOW_AREA.x1) / SNOW_CELL));
  const cz1 = Math.max(0, Math.floor((minZ - SNOW_AREA.z1) / SNOW_CELL)), cz2 = Math.min(snowNZ - 1, Math.floor((maxZ - SNOW_AREA.z1) / SNOW_CELL));
  let cleared = 0;
  for (let cz = cz1; cz <= cz2; cz++) {
    for (let cx = cx1; cx <= cx2; cx++) {
      const i = cx + cz * snowNX;
      if (!snowAlive[i]) continue;
      const dx = snowX[i] - tx, dz = snowZ[i] - tz;
      const lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;
      const r = snowR[i] * 0.85;
      const hw = (lz > BLADE_FRONT_DIST - 0.6 ? SNOW_SWEEP_HW_BLADE : SNOW_SWEEP_HW_BODY) + r;
      if (Math.abs(lx) <= hw && lz >= SNOW_SWEEP_LZ1 - r && lz <= SNOW_SWEEP_LZ2 + r) {
        snowAlive[i] = 0;
        snowStartMelt(i);
        cleared++;
      }
    }
  }
  if (cleared) snowClearedCount += cleared;
  return cleared;
}

// Jedna kupka śniegu (ring buffer — najstarsze są nadpisywane), pozycja w układzie traktora.
function spawnSnowPile(lx, lz, big) {
  const th = tractor.rotation.y, sn = Math.sin(th), cs = Math.cos(th);
  const i = snowPileNext;
  snowPileNext = (snowPileNext + 1) % SNOW_PILE_MAX;
  const k = big ? 1 : 0.6;
  snowDummy.position.set(
    tractor.position.x + lx * cs + lz * sn,
    big ? 0 : 0.28,
    tractor.position.z - lx * sn + lz * cs
  );
  snowDummy.rotation.set(0, Math.random() * 6.28, 0);
  snowDummy.scale.set((0.55 + Math.random() * 0.45) * k * 1.2, (0.45 + Math.random() * 0.35) * k, (0.55 + Math.random() * 0.5) * k * 1.2);
  snowDummy.updateMatrix();
  snowPiles.setMatrixAt(i, snowDummy.matrix);
  snowColor.setHex(Math.random() < 0.5 ? 0xFFFFFF : 0xEEF4FB);
  snowPiles.setColorAt(i, snowColor);
  snowPiles.instanceMatrix.needsUpdate = true;
  snowPiles.instanceColor.needsUpdate = true;
}

function attachBladeInstant() {
  if (bladePhase !== 'attached') {
    scene.remove(blade);
    tractor.add(blade);
    blade.position.set(0, 0, BLADE_FRONT_DIST);
    blade.rotation.set(0, 0, 0);
    blade.userData.stand.visible = false;
    clearDeviceCells('blade');
    const bi = FARM_BLOCKERS.indexOf(BLADE_BLOCKER);
    if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
    bladeBlockerActive = false;
    bladeArrow.visible = false;
    bladePhase = 'attached';
  }
  bladeTaskStage = 'snowClearing';   // nie 'done' — w trakcie odśnieżania lemiesza nie da się odpiąć
}

// Start poziomu 5 (też sekretny kod „koszenie”): lemiesz podpięty od razu, łąka zasypana.
function startSnowLevel() {
  prepareSkipToMowing();
  attachBladeInstant();
  snowFillPatches();
  snowClearPiles();
  snowMesh.visible = true;
  snowPiles.visible = true;
  showDialogueModal(['Agnieszka: Odśnież łąkę lemieszem, a z traktora syp sól kupioną w sklepie przy niebieskich domkach. Dzięki temu łąka będzie czysta i gotowa na lądowanie Mikołaja. Nie przejmuj się, gdy trochę śniegu zostanie na łące. Sól dokończy robotę!'], startSnowPhase);
}

// Płynne przejście z poziomu 4 do 5: bałwan i lemiesz zostają, łąka zostaje zasypana.
function continueToSnowLevel() {
  bladeTaskStage = 'snowClearing';   // w trakcie odśnieżania lemiesza nie da się odpiąć
  snowFillPatches();
  snowClearPiles();
  snowMesh.visible = true;
  snowPiles.visible = true;
  showDialogueModal(['Agnieszka: Odśnież łąkę lemieszem, a z traktora syp sól kupioną w sklepie przy niebieskich domkach. Dzięki temu łąka będzie czysta i gotowa na lądowanie Mikołaja. Nie przejmuj się, gdy trochę śniegu zostanie na łące. Sól dokończy robotę!'], startSnowPhase);
}

function startSnowPhase() {
  snowStage = 'clearing';
  snowTravel = 0;
  snowLastX = tractor.position.x; snowLastZ = tractor.position.z;
  lastSnowHint = '';
  setHint('Odśnieżanie łąki: 0%  (cel: 90%)', false, false);
}

function updateSnow(dt) {
  updateSnowMelt(dt);
  if (bladePhase !== 'attached') return;
  // po osiągnięciu 90% ('finishing') lemiesz nadal topi śnieg — reszta zostaje, ale można ją sobie odśnieżyć na luzie
  if (snowStage === 'clearing' || snowStage === 'finishing') sweepSnow();
  if (snowStage !== 'clearing') return;
  const pct = Math.floor((snowClearedCount / snowCount) * 100);
  const text = 'Odśnieżanie łąki: ' + pct + '%  (cel: 90%) · sól topi śnieg';
  if (text !== lastSnowHint) { lastSnowHint = text; setHint(text, false, false); }
  if (snowClearedCount / snowCount >= SNOW_DONE_RATIO) {
    snowStage = 'finishing';
    hideHint();
    lastSnowHint = '';
    // POZIOM 5 zostaje zaliczony dopiero po biletach (niżej)
    showDialogueModal(['Łąka odśnieżona i gotowa na lądowanie Mikołaja! Mikołaj zostawił dla Ciebie coś obok bałwana.'], () => {
      if (snowStage !== 'finishing') return;   // restart gry w międzyczasie
      startGiftPhase();
    });
  }
}

// ---------- Finał poziomu 5: poduszka obok bałwana, a pod nią bilety do kina ----------
//   1) po odśnieżeniu okienko z gratulacjami → dopiero WTEDY pojawia się poduszka (wcześniej jej nie ma),
//   2) gracz jedzie do bałwana → okienko „Odsuń poduszkę…”,
//   3) lemiesz odsuwa poduszkę → pod nią leży złota koperta → traktor sam się cofa, kamera podjeżdża, koperta się unosi i otwiera,
//      wynurza się czarna kartka, obraca się i pokazuje bilety → okno z podglądem biletów
//      i przyciskiem „Pobierz bilety” (link do prawdziwych biletów na dysku).
const GIFT_POS = { x: SNOW_SITE.x + 3.4, z: SNOW_SITE.z + 1.2 };   // obok bałwana, na dawnym placu zabaw
const GIFT_PILLOW_R = 1.5;
const GIFT_MOVE_DONE = 3.2;      // o tyle (m) trzeba odsunąć poduszkę, żeby odsłonić kartkę
const giftPillow = new THREE.Group();
(function buildGiftPillow() {
  // zielona tkanina w świąteczne wzory: czapki Mikołaja i laski cukrowe
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#2E8B3E'; x.fillRect(0, 0, 256, 256);
  const hat = (cx, cy, rot) => {
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.fillStyle = '#D62828';
    x.beginPath(); x.moveTo(-18, 10); x.quadraticCurveTo(-14, -26, 12, -30); x.quadraticCurveTo(22, -26, 20, -14); x.lineTo(18, 10); x.closePath(); x.fill();
    x.fillStyle = '#FFFFFF'; x.fillRect(-21, 8, 42, 10);
    x.beginPath(); x.arc(20, -30, 7, 0, 7); x.fill();
    x.restore();
  };
  const cane = (cx, cy, rot) => {
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.lineCap = 'round'; x.lineWidth = 9; x.strokeStyle = '#FFFFFF';
    x.beginPath(); x.moveTo(0, 26); x.lineTo(0, -12); x.arc(10, -12, 10, Math.PI, 0); x.stroke();
    x.lineWidth = 9; x.strokeStyle = '#D62828'; x.setLineDash([6, 6]);
    x.beginPath(); x.moveTo(0, 26); x.lineTo(0, -12); x.arc(10, -12, 10, Math.PI, 0); x.stroke();
    x.restore();
  };
  [[64, 64, -0.3], [192, 64, 0.3], [64, 192, 0.3], [192, 192, -0.3]].forEach(([px, py, r]) => hat(px, py, r));
  [[128, 64, 0.15], [128, 192, -0.15], [0, 128, 0.2], [256, 128, -0.2]].forEach(([px, py, r]) => cane(px, py, r));
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  // kształt poduszki: płaska „kopertowa” bryła, wypukła w środku i zwężona ku rogom (lekko wklęsłe boki)
  const PW = 1.7, PD = 1.3, PH = 0.5;
  const pg = new THREE.BoxGeometry(PW, PH, PD, 28, 10, 22);
  const pp = pg.attributes.position;
  for (let k = 0; k < pp.count; k++) {
    let px = pp.getX(k), py = pp.getY(k), pz = pp.getZ(k);
    const u = px / (PW / 2), v = pz / (PD / 2);
    const fu = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.55);
    const fv = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 2.4)), 0.55);
    py *= 0.1 + 0.9 * fu * fv;                         // grubość maleje ku brzegom i rogom
    px *= 1 - 0.05 * (1 - v * v);                      // boki lekko wklęsłe między rogami
    pz *= 1 - 0.05 * (1 - u * u);
    pp.setXYZ(k, px, py, pz);
  }
  pg.computeVertexNormals();
  const body = new THREE.Mesh(pg, new THREE.MeshToonMaterial({ map: tex, gradientMap: toonGradient }));
  body.position.y = PH / 2;
  body.castShadow = true;
  giftPillow.add(body);
  // guzik pośrodku (czerwony)
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toonMat(0xD62828));
  tuft.scale.y = 0.6;
  tuft.position.y = PH * 0.97;
  giftPillow.add(tuft);
  // czerwone kulki na rogach
  const tasselMat = toonMat(0xD62828);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), tasselMat);
    t.position.set(sx * (PW / 2 - 0.02), PH / 2, sz * (PD / 2 - 0.02));
    giftPillow.add(t);
  });
  giftPillow.scale.setScalar(2);   // poduszka 2x większa
})();
giftPillow.visible = false;
scene.add(giftPillow);

// ---------- Kartka z biletami: czarny rewers + złota ramka, awers = podgląd biletów ----------
// Hierarchia: giftCard (pozycja + obrót ku kamerze) → giftCardTilt (leży / stoi + kołysanie) → giftCardFlip (obrót 0→180° wokół Y)
const GIFT_CARD_H = 2.0;
const GIFT_CARD_W = GIFT_CARD_H * 480 / 910;   // proporcje biletu (480 x 910)
const GIFT_FX_COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const giftCard = new THREE.Group();
const giftCardTilt = new THREE.Group();
const giftCardFlip = new THREE.Group();
let giftCardFrontMat = null;
let giftCardMesh = null;
const giftCardMats = [];
(function buildGiftCard() {
  // rewers: czarny z cienką złotą ramką
  const c = document.createElement('canvas');
  c.width = 256; c.height = 486;
  const x = c.getContext('2d');
  x.fillStyle = '#0B0B0B'; x.fillRect(0, 0, 256, 486);
  x.strokeStyle = '#F2C14E'; x.lineWidth = 5; x.strokeRect(8, 8, 240, 470);
  x.lineWidth = 1.5; x.strokeRect(18, 18, 220, 450);
  x.fillStyle = '#F2C14E'; x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 12 : 28, a = -Math.PI / 2 + i * Math.PI / 5;
    x.lineTo(128 + Math.cos(a) * r, 243 + Math.sin(a) * r);
  }
  x.closePath(); x.fill();
  const backTex = new THREE.CanvasTexture(c);
  backTex.anisotropy = 4;
  const backMat = new THREE.MeshBasicMaterial({ map: backTex });
  // awers: podgląd biletów z pliku (gdyby go zabrakło — czarna kartka z napisem)
  giftCardFrontMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  giftCardFrontMat.map = new THREE.TextureLoader().load(TICKETS_PREVIEW_SRC, (t) => {
    t.anisotropy = 4;
    giftCardFrontMat.needsUpdate = true;
  }, undefined, () => {
    const f = document.createElement('canvas');
    f.width = 256; f.height = 486;
    const fx = f.getContext('2d');
    fx.fillStyle = '#0B0B0B'; fx.fillRect(0, 0, 256, 486);
    fx.strokeStyle = '#F2C14E'; fx.lineWidth = 5; fx.strokeRect(8, 8, 240, 470);
    fx.fillStyle = '#F2C14E'; fx.textAlign = 'center';
    fx.font = 'bold 40px Arial, sans-serif'; fx.fillText('2 BILETY', 128, 220); fx.fillText('DO KINA', 128, 270);
    giftCardFrontMat.map = new THREE.CanvasTexture(f);
    giftCardFrontMat.needsUpdate = true;
  });
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xF2C14E });
  // BoxGeometry: +x, -x, +y, -y, +z (rewers, czarny), -z (awers, bilety)
  giftCardMesh = new THREE.Mesh(new THREE.BoxGeometry(GIFT_CARD_W, GIFT_CARD_H, 0.03),
    [edgeMat, edgeMat, edgeMat, edgeMat, backMat, giftCardFrontMat]);
  giftCardMats.push(edgeMat, backMat, giftCardFrontMat);
  giftCardFlip.add(giftCardMesh);
})();
giftCardTilt.add(giftCardFlip);
giftCard.add(giftCardTilt);
// w trakcie animacji kartka jest zawsze na wierzchu (żadne drzewo ani budynek jej nie zasłoni)
function giftCardOnTop(on) {
  giftCardMats.forEach((m) => { m.depthTest = !on; m.transparent = !!on; });
  giftCardMesh.renderOrder = on ? 10 : 0;
}
function giftCardRest() {   // kartka leży płasko pod poduszką, czarną stroną do góry
  giftCardOnTop(false);
  giftCard.position.set(GIFT_POS.x, 0.06, GIFT_POS.z);
  giftCard.rotation.set(0, 0.5, 0);
  giftCard.scale.setScalar(1);
  giftCardTilt.rotation.set(-Math.PI / 2, 0, 0);
  giftCardFlip.rotation.set(0, 0, 0);
}
giftCardRest();
giftCard.visible = false;
scene.add(giftCard);

// ---------- Lekkie cząsteczki (iskierki / konfetti) — jeden Points + prosty shader, bez bibliotek ----------
const giftFx = (function buildGiftFx() {
  const N = GIFT_FX_COARSE ? 70 : 180;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const size = new Float32Array(N), alpha = new Float32Array(N), shape = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), maxLife = new Float32Array(N);
  const baseSize = new Float32Array(N), grav = new Float32Array(N), drag = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aShape', new THREE.BufferAttribute(shape, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true, depthWrite: false,
    vertexShader:
      'attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aShape;' +
      'uniform float uScale; varying vec3 vC; varying float vA; varying float vS;' +
      'void main(){ vC=aColor; vA=aAlpha; vS=aShape; vec4 mv=modelViewMatrix*vec4(position,1.0);' +
      'gl_PointSize=aSize*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }',
    fragmentShader:
      'varying vec3 vC; varying float vA; varying float vS;' +
      'void main(){ vec2 p=gl_PointCoord*2.0-1.0; float d=(vS>0.5)?(abs(p.x)+abs(p.y)):length(p);' +
      'float a=1.0-smoothstep(0.7,1.0,d); if(a<0.01) discard; gl_FragColor=vec4(vC,a*vA); }'
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  scene.add(pts);
  const palette = [0xD62828, 0x2E8B3E, 0xF2C14E, 0xFFFFFF].map((h) => new THREE.Color(h));
  const api = {
    active: false,
    // n cząsteczek wokół (x,y,z) w losowym promieniu spread; speed = prędkość rozbiegu, up = dodatkowy ruch w górę
    emit(n, x, y, z, spread, speed, up) {
      for (let k = 0, i = 0; k < n; k++) {
        while (i < N && life[i] > 0) i++;
        if (i >= N) break;
        const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * 2, s = speed * (0.4 + Math.random() * 0.6);
        pos[i * 3] = x + (Math.random() - 0.5) * spread;
        pos[i * 3 + 1] = y + (Math.random() - 0.5) * spread;
        pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
        vel[i * 3] = Math.cos(a) * s * (1 - Math.abs(b) * 0.4);
        vel[i * 3 + 1] = b * s * 0.6 + up * (0.5 + Math.random());
        vel[i * 3 + 2] = Math.sin(a) * s * (1 - Math.abs(b) * 0.4);
        const c = palette[(Math.random() * palette.length) | 0];
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        life[i] = maxLife[i] = 0.7 + Math.random() * 0.8;
        baseSize[i] = 0.07 + Math.random() * 0.1;
        shape[i] = Math.random() < 0.5 ? 1 : 0;
        grav[i] = 1.2 + Math.random() * 2;
        drag[i] = 1.2;
        alpha[i] = 1; size[i] = baseSize[i];
        api.active = true; pts.visible = true;
      }
    },
    update(dt, viewportH, fov) {
      if (!api.active) return;
      mat.uniforms.uScale.value = viewportH / (2 * Math.tan(fov * Math.PI / 360));
      let alive = 0;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { alpha[i] = 0; size[i] = 0; continue; }
        alive++;
        const k = Math.max(0, 1 - drag[i] * dt);
        vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - grav[i] * dt; vel[i * 3 + 2] *= k;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const f = life[i] / maxLife[i];
        alpha[i] = Math.min(1, f * 3);
        size[i] = baseSize[i] * (0.6 + 0.4 * f);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aShape.needsUpdate = true;
      if (!alive) { api.active = false; pts.visible = false; }
    },
    clear() {
      life.fill(0); alpha.fill(0); size.fill(0);
      geo.attributes.aSize.needsUpdate = true; geo.attributes.aAlpha.needsUpdate = true;
      api.active = false; pts.visible = false;
    }
  };
  return api;
})();

const giftArrow = new THREE.Group();
(function buildGiftArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xFFC145 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), mat);
  cone.rotation.x = Math.PI; cone.position.y = 0.45; giftArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 12), mat);
  shaft.position.y = 1.3; giftArrow.add(shaft);
})();
giftArrow.visible = false;
scene.add(giftArrow);
let giftStage = null;   // null | 'toPillow' | 'pillowDialogue' | 'pushPillow' | 'reveal' (animacja kartki) | 'tickets' (okno z biletami)
let giftReveal = null;  // stan animacji: { phase: 1|2|3|4, t, ... }
const ticketsScreenEl = document.getElementById('tickets-screen');
document.getElementById('tickets-download').href = TICKETS_DOWNLOAD_URL;
document.getElementById('tickets-img').src = TICKETS_PREVIEW_SRC;

function resetGift() {
  giftStage = null;
  giftReveal = null;
  giftPillow.visible = false;
  giftCard.visible = false;
  giftCardRest();
  giftEnvRest();
  giftEnv.visible = false;
  giftGlow.visible = false;
  giftGroundGlow.visible = false;
  giftCamActive = false;
  giftFlashSet(0);
  giftArrow.visible = false;
  giftFx.clear();
  ticketsScreenEl.classList.add('hidden');
  ticketsScreenEl.style.opacity = '';
}

function startGiftPhase() {
  giftPillow.position.set(GIFT_POS.x, 0, GIFT_POS.z);
  giftPillow.rotation.set(0, 0, 0);
  giftCardRest();
  giftCard.visible = false;    // kartka siedzi w kopercie — pojawi się dopiero przy wynurzaniu
  giftEnvRest();
  giftEnv.visible = true;      // koperta leży pod poduszką (poduszka w całości ją zakrywa)
  giftPillow.visible = true;
  giftArrow.position.set(GIFT_POS.x, 3, GIFT_POS.z);
  giftArrow.visible = true;
  giftStage = 'toPillow';
  setHint('Pojedź do bałwana — Mikołaj zostawił tam poduszkę', false, false);
}

// Lemiesz odsuwa poduszkę (kinematycznie, wzdłuż osi jazdy — jak kule śnieżne).
function pushPillowWithBlade() {
  const th = tractor.rotation.y;
  const fx = Math.sin(th), fz = Math.cos(th), rx = Math.cos(th), rz = -Math.sin(th);
  const plateFront = BLADE_FRONT_DIST + 1.6 + 0.07;
  const dx = giftPillow.position.x - tractor.position.x, dz = giftPillow.position.z - tractor.position.z;
  const lz = dx * fx + dz * fz, lx = dx * rx + dz * rz;
  const r = GIFT_PILLOW_R;
  if (Math.abs(lx) < 1.85 + r * 0.5 && lz > BLADE_FRONT_DIST + 0.6 && lz < plateFront + r) {
    const push = plateFront + r - lz;
    giftPillow.position.x += fx * push;
    giftPillow.position.z += fz * push;
  }
}

function updateGift(dt) {
  if (!giftStage) return;
  if (giftArrow.visible) giftArrow.position.y = 3 + 0.5 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
  if (giftStage === 'toPillow') {
    if (Math.hypot(tractor.position.x - GIFT_POS.x, tractor.position.z - GIFT_POS.z) < 9) {
      giftStage = 'pillowDialogue';
      hideHint();
      showDialogueModal(['Odsuń poduszkę i zobacz, co Mikołaj zostawił pod nią dla Ciebie.'], () => {
        if (giftStage !== 'pillowDialogue') return;
        giftStage = 'pushPillow';
        setHint('Odsuń poduszkę lemieszem', false, false);
      });
    }
  } else if (giftStage === 'pushPillow') {
    pushPillowWithBlade();
    if (Math.hypot(giftPillow.position.x - GIFT_POS.x, giftPillow.position.z - GIFT_POS.z) > GIFT_MOVE_DONE) {
      startGiftReveal();
    }
  }
}

function giftCardFaceCamera(extraYaw) {
  giftCard.rotation.y = Math.atan2(camera.position.x - giftCard.position.x, camera.position.z - giftCard.position.z) + (extraYaw || 0);
}

// ---------- Koperta: złota, z czerwoną wstążką (leży pod poduszką, w środku czarna kartka z biletami) ----------
// Lokalnie: x = szerokość, y = wysokość, +z = przód (z klapką). Leży na ziemi przy giftEnvTilt.rotation.x = -90°.
const GIFT_ENV_W = 1.7, GIFT_ENV_H = 1.1, GIFT_ENV_T = 0.1;
const GIFT_ENV_REST_YAW = 0.5;
const giftEnv = new THREE.Group();
const giftEnvTilt = new THREE.Group();
const giftEnvFlap = new THREE.Group();   // zawias klapki = górna krawędź koperty
const giftEnvMats = [];                  // materiały, którym podbijamy emissive („świecenie”)
(function buildGiftEnvelope() {
  const mk = (color, emissive, side) => {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient, emissive, side: side || THREE.FrontSide });
    giftEnvMats.push(m);
    return m;
  };
  const gold = mk(0xE8B22E, 0x3A2600), goldDark = mk(0xC98F12, 0x3A2600, THREE.DoubleSide);
  const goldLight = mk(0xF4CC5A, 0x3A2600), red = mk(0xD62828, 0x300000);
  const W = GIFT_ENV_W, H = GIFT_ENV_H, T = GIFT_ENV_T;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, T), gold);
  body.castShadow = true;
  giftEnvTilt.add(body);
  // dolny „trójkąt” koperty
  const vs = new THREE.Shape();
  vs.moveTo(-W / 2, -H / 2); vs.lineTo(W / 2, -H / 2); vs.lineTo(0, 0); vs.closePath();
  const vMesh = new THREE.Mesh(new THREE.ShapeGeometry(vs), goldLight);
  vMesh.position.z = T / 2 + 0.004;
  giftEnvTilt.add(vMesh);
  // czerwony pas w poprzek
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.16, T + 0.014), red);
  band.position.y = 0;
  giftEnvTilt.add(band);
  // klapka (trójkąt) + pionowa wstążka + kokarda; wszystko obraca się razem z zawiasem
  const L = H / 2;   // czubek klapki dokładnie w środku koperty
  const fs = new THREE.Shape();
  fs.moveTo(-W / 2, 0); fs.lineTo(W / 2, 0); fs.lineTo(0, -L); fs.closePath();
  const flap = new THREE.Mesh(new THREE.ShapeGeometry(fs), goldDark);
  flap.castShadow = true;
  giftEnvFlap.add(flap);
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, L, 0.012), red);
  rib.position.set(0, -L / 2, 0.007);
  giftEnvFlap.add(rib);
  const bow = new THREE.Group();
  bow.position.set(0, -L, 0.04);   // kokarda w centrum koperty
  [-1, 1].forEach((s) => {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 6, 14), red);
    loop.position.x = s * 0.15; loop.rotation.z = s * 0.6;
    bow.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.02), red);
    tail.position.set(s * 0.1, -0.2, -0.01); tail.rotation.z = s * 0.35;
    bow.add(tail);
  });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), red);
  knot.scale.z = 0.6;
  bow.add(knot);
  giftEnvFlap.add(bow);
  giftEnvFlap.position.set(0, H / 2, T / 2 + 0.012);
  giftEnvTilt.add(giftEnvFlap);
})();
giftEnv.add(giftEnvTilt);
function giftEnvGlow(k) { giftEnvMats.forEach((m) => { m.emissiveIntensity = k; }); }
function giftEnvRest() {
  giftEnv.position.set(GIFT_POS.x, 0.06, GIFT_POS.z);
  giftEnv.rotation.set(0, GIFT_ENV_REST_YAW, 0);
  giftEnvTilt.rotation.set(-Math.PI / 2, 0, 0);
  giftEnvFlap.rotation.set(0, 0, 0);
  giftEnvGlow(1);
}
giftEnvRest();
giftEnv.visible = false;
scene.add(giftEnv);

// ---------- Poświata (sprite + plama na śniegu, addytywne) — zamiast PointLight, żeby nie przekompilowywać shaderów całej sceny ----------
const giftGlowTex = (function () {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const giftGlow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: giftGlowTex, color: 0xFFD36B, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false
}));
giftGlow.renderOrder = 5;
giftGlow.visible = false;
scene.add(giftGlow);
const giftGroundGlow = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({
  map: giftGlowTex, color: 0xFFC94A, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
}));
giftGroundGlow.rotation.x = -Math.PI / 2;
giftGroundGlow.visible = false;
scene.add(giftGroundGlow);

// biały błysk na ekranie (div tworzony tutaj — bez zmian w CSS)
const giftFlashEl = document.createElement('div');
giftFlashEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:16;';
document.body.appendChild(giftFlashEl);
let giftFlashV = 0;
function giftFlashSet(v) { giftFlashV = v; giftFlashEl.style.opacity = String(v); }

// proste dźwięki (Web Audio, bez plików); respektują przycisk wyciszenia
let giftAC = null;
function giftTone(f0, f1, dur, vol, type, delay) {
  if (soundMuted) return;
  try {
    if (!giftAC) giftAC = new (window.AudioContext || window.webkitAudioContext)();
    if (giftAC.state === 'suspended') giftAC.resume();
    const t0 = giftAC.currentTime + (delay || 0);
    const o = giftAC.createOscillator(), g = giftAC.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.03, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(giftAC.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  } catch (e) { /* brak audio — trudno */ }
}

// ---------- Animacja finału (etap 'reveal'; sterowanie zablokowane, gameActive = false) ----------
// Etapy (czasy w s w GIFT_T — łatwo regulować):
//   rev  traktor sam cofa się z pikaniem (schodzi z koperty), kamera jedzie za nim
//   cam  kamera po łuku zbliża się do koperty, rośnie złota poświata
//   lift koperta unosi się i obraca (pełny obrót, kołysanie, iskry)
//   hold chwila napięcia: koperta drży, poświata pulsuje, narasta dźwięk
//   open klapka się odchyla, błysk, wybuch iskier
//   rise z koperty wynurza się czarna kartka (rewersem do kamery)
//   turn kartka obraca się i pokazuje bilety, „puf” iskier
//   zoom bilety wypełniają ekran, biały błysk
//   fade okno HTML z biletami się rozjaśnia, 3D znika → etap 'tickets'
const GIFT_T = { rev: 1.8, cam: 2.0, lift: 1.5, hold: 0.8, open: 1.2, rise: 1.4, turn: 1.5, zoom: 1.0, fade: 0.5 };
const GIFT_REV_CLEAR = 8.5;                     // docelowa odległość środka traktora od koperty (m)
const GIFT_ENV_HOVER_Y = 1.25;                  // wysokość środka koperty w locie
const GIFT_CAM_R1 = 6.4, GIFT_CAM_H1 = 2.7;     // kamera po zbliżeniu (promień od koperty, wysokość)
const GIFT_CAM_R2 = 5.6, GIFT_CAM_H2 = 3.0;     // powolny dolly podczas unoszenia/otwierania
const GIFT_FLAP_OPEN = -Math.PI * 1.35;
const GIFT_CARD_S0 = 0.42;                      // skala kartki „w środku” (rośnie do 1 przy wynurzaniu)
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
let giftCamActive = false;   // true = updateCamera() nie rusza kamery (steruje nią animacja)

function startGiftReveal() {
  giftStage = 'reveal';
  gameActive = false;
  speed = 0;
  hideHint();
  giftArrow.visible = false;
  giftCardRest();
  giftCard.visible = false;
  giftEnvRest();
  giftEnv.visible = true;
  const th = tractor.rotation.y;
  const d = Math.hypot(tractor.position.x - GIFT_POS.x, tractor.position.z - GIFT_POS.z);
  giftReveal = {
    phase: 'rev', t: 0, clock: 0, emitAcc: 0, beepT: 0, driftT: 0, glow: 0,
    burst: false, onTop: false, turnBurst: false, sweep: false, chime: false, ding: false,
    rev: { x0: tractor.position.x, z0: tractor.position.z, dx: -Math.sin(th), dz: -Math.cos(th), dist: THREE.Math.clamp(GIFT_REV_CLEAR - d, 3.5, 8), moved: 0 },
    cam: null, from: new THREE.Vector3(), tilt0: 0, cardPos0: new THREE.Vector3(), yawEnd: 0
  };
  giftTone(1000, 1000, 0.2, 0.05, 'square');   // pierwsze piknięcie cofania
}

// Plan kamery: po łuku (biegunowo wokół koperty) z miejsca za traktorem na bok — omija traktor, bałwana i poduszkę
function giftPlanCamera(r) {
  const G = GIFT_POS;
  const dx = camera.position.x - G.x, dz = camera.position.z - G.z;
  const R0 = Math.hypot(dx, dz) || 12, a0 = Math.atan2(dz, dx);
  const segDist = (px, pz, ax, az, bx, bz) => {
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
    const t = THREE.Math.clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
    return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
  };
  let a1 = a0 + 0.9;
  const cand = [0.7, -0.7, 1.0, -1.0, 1.3, -1.3, 0.45, -0.45];
  for (let i = 0; i < cand.length; i++) {
    const a = a0 + cand[i], px = G.x + GIFT_CAM_R1 * Math.cos(a), pz = G.z + GIFT_CAM_R1 * Math.sin(a);
    const hit = bodyCirclePush(px, pz, 1.0, px, pz);
    if (hit && hit.depth > 0.05) continue;
    if (segDist(SNOW_SITE.x, SNOW_SITE.z, px, pz, G.x, G.z) < 2.2) continue;
    if (segDist(giftPillow.position.x, giftPillow.position.z, px, pz, G.x, G.z) < 1.8) continue;
    if (Math.hypot(px - tractor.position.x, pz - tractor.position.z) < 4) continue;
    a1 = a; break;
  }
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  r.cam = {
    R0, a0, a1, h0: camera.position.y,
    lookStart: camera.position.clone().add(dir.multiplyScalar(Math.max(8, R0 * 0.7)))
  };
  r.faceYaw = Math.atan2(Math.cos(a1), Math.sin(a1));   // kierunek „twarzą do kamery” (kamera stoi na kącie a1)
  let y = r.faceYaw;
  while (y < GIFT_ENV_REST_YAW + Math.PI) y += Math.PI * 2;
  r.yawEnd = y;                                         // koperta wykona 1–1,5 obrotu, kończąc przodem do kamery
}

function giftApplyCamera(r) {
  const G = GIFT_POS, c = r.cam;
  if (!c) return;
  let R, a, h, ly = 0.7, look = null;
  if (r.phase === 'cam') {
    const e = easeInOutCubic(Math.min(1, r.t / GIFT_T.cam));
    R = c.R0 + (GIFT_CAM_R1 - c.R0) * e;
    a = c.a0 + (c.a1 - c.a0) * e;
    h = c.h0 + (GIFT_CAM_H1 - c.h0) * e;
    look = new THREE.Vector3().copy(c.lookStart).lerp(new THREE.Vector3(G.x, 0.7, G.z), e);
  } else {
    const dr = easeInOutCubic(Math.min(1, r.driftT / (GIFT_T.lift + GIFT_T.hold + GIFT_T.open + GIFT_T.rise)));
    R = GIFT_CAM_R1 + (GIFT_CAM_R2 - GIFT_CAM_R1) * dr;
    a = c.a1;
    h = GIFT_CAM_H1 + (GIFT_CAM_H2 - GIFT_CAM_H1) * dr;
    if (r.phase === 'lift') ly = 0.7 + 0.7 * easeInOutCubic(Math.min(1, r.t / GIFT_T.lift));
    else if (r.phase === 'hold' || r.phase === 'open') ly = 1.4;
    else if (r.phase === 'rise') ly = 1.4 + 0.9 * easeInOutCubic(Math.min(1, r.t / GIFT_T.rise));
    else ly = 2.3;
    look = new THREE.Vector3(G.x, ly, G.z);
  }
  camera.position.set(G.x + R * Math.cos(a), h, G.z + R * Math.sin(a));
  camera.lookAt(look);
}

// poświata: level 0..1, y = wysokość środka
function giftGlowApply(level, y) {
  const vis = level > 0.01;
  giftGlow.visible = vis; giftGroundGlow.visible = vis;
  if (!vis) return;
  const cx = camera.position.x - GIFT_POS.x, cz = camera.position.z - GIFT_POS.z, cl = Math.hypot(cx, cz) || 1;
  giftGlow.material.opacity = 0.8 * level;
  const sc = 3.2 + 3.2 * level;
  giftGlow.scale.set(sc, sc, 1);
  giftGlow.position.set(GIFT_POS.x - cx / cl * 0.5, y, GIFT_POS.z - cz / cl * 0.5);   // tuż za kopertą
  giftGroundGlow.material.opacity = 0.65 * level;
  giftGroundGlow.scale.setScalar(2.2 + 2.2 * level);
  giftGroundGlow.position.set(GIFT_POS.x, 0.12, GIFT_POS.z);
}

function giftSparks(r, dt, rate, x, y, z, spread, speedV, up) {
  r.emitAcc += dt * rate * (GIFT_FX_COARSE ? 0.45 : 1);
  const n = Math.floor(r.emitAcc); r.emitAcc -= n;
  if (n > 0) giftFx.emit(n, x, y, z, spread, speedV, up);
}

function giftEndReveal() {
  giftCard.visible = false;
  giftEnv.visible = false;
  giftGlow.visible = false; giftGroundGlow.visible = false;
  giftCamActive = false;   // kamera wraca do podążania za traktorem (pod oknem z biletami)
}

function updateGiftReveal(dt) {
  updateSnowMelt(dt);   // topniejące płatki dokańczają się, mimo że gra stoi
  giftFx.update(dt, renderer.domElement.height, camera.fov);
  if (giftFlashV > 0 && giftStage === 'reveal' && giftReveal && giftReveal.phase !== 'zoom') {
    giftFlashSet(Math.max(0, giftFlashV - dt * 1.8));
  }
  if (giftStage !== 'reveal' || !giftReveal) return;
  const r = giftReveal, G = GIFT_POS;
  r.t += dt; r.clock += dt;
  if (r.phase === 'lift' || r.phase === 'hold' || r.phase === 'open' || r.phase === 'rise') r.driftT += dt;

  // ---- 1. cofanie traktora ----
  if (r.phase === 'rev') {
    const rv = r.rev;
    const p = Math.min(1, r.t / GIFT_T.rev), e = easeInOutCubic(p);
    const target = rv.dist * e;
    const nx = rv.x0 + rv.dx * target, nz = rv.z0 + rv.dz * target;
    const blocked = bodyPushAt(nx, nz, tractor.rotation.y, TRACTOR_BODY_CIRCLES);
    if (!blocked || blocked.depth < 0.05) {
      const prevX = tractor.position.x, prevZ = tractor.position.z;
      const c = constrainTractorPos(prevX, prevZ, nx, nz);
      tractor.position.x = c.x; tractor.position.z = c.z;
      const moved = Math.hypot(c.x - prevX, c.z - prevZ);
      tractor.userData.spinWheels.forEach((w) => { w.rotation.x += moved * 1.8; });
    }
    tractor.userData.steerWheels.forEach((w) => { w.rotation.y = 0; });
    r.beepT += dt;
    if (r.beepT >= 0.45) { r.beepT -= 0.45; giftTone(1000, 1000, 0.2, 0.05, 'square'); }
    giftSparks(r, dt, 6, G.x, 0.4, G.z, 0.9, 0.5, 0.8);   // pierwsze, nieśmiałe iskierki spod miejsca po poduszce
    if (p >= 1) {
      giftPlanCamera(r);
      giftCamActive = true;
      r.phase = 'cam'; r.t = 0;
    }
    return;
  }

  giftApplyCamera(r);

  // ---- 2. zbliżenie kamery + rosnąca poświata ----
  if (r.phase === 'cam') {
    const p = Math.min(1, r.t / GIFT_T.cam);
    r.glow = 0.55 * easeInOutCubic(p);
    giftGlowApply(r.glow * (0.9 + 0.1 * Math.sin(r.clock * 5)), 0.5);
    giftEnvGlow(1 + 1.2 * p);
    giftSparks(r, dt, 14, G.x, 0.3, G.z, 1.2, 0.6, 1.0);
    if (p >= 1) { r.phase = 'lift'; r.t = 0; }
    return;
  }

  // ---- 3. koperta unosi się i obraca ----
  if (r.phase === 'lift') {
    if (!r.sweep) { r.sweep = true; giftTone(260, 1100, GIFT_T.lift + GIFT_T.hold, 0.05, 'sine'); }
    const p = Math.min(1, r.t / GIFT_T.lift), e = easeInOutCubic(p);
    const bob = 0.07 * Math.sin(r.clock * 3.1) * e;
    giftEnv.position.set(G.x, 0.06 + (GIFT_ENV_HOVER_Y - 0.06) * e + bob, G.z);
    giftEnvTilt.rotation.x = -Math.PI / 2 * (1 - e);
    giftEnvTilt.rotation.z = 0.05 * Math.sin(r.clock * 2.3) * e;
    giftEnv.rotation.y = GIFT_ENV_REST_YAW + (r.yawEnd - GIFT_ENV_REST_YAW) * e;
    giftEnvGlow(2.2 + 0.8 * p);
    r.glow = 0.55 + 0.2 * p;
    giftGlowApply(r.glow * (0.9 + 0.1 * Math.sin(r.clock * 6)), giftEnv.position.y);
    giftSparks(r, dt, 40, G.x, giftEnv.position.y, G.z, 1.3, 0.8, 0.9);
    if (p >= 1) { giftEnv.rotation.y = r.faceYaw; r.phase = 'hold'; r.t = 0; }
    return;
  }

  // ---- 4. napięcie: koperta drży, poświata pulsuje coraz szybciej ----
  if (r.phase === 'hold') {
    const p = Math.min(1, r.t / GIFT_T.hold);
    giftEnv.position.set(G.x + 0.02 * Math.sin(r.clock * 41) * p, GIFT_ENV_HOVER_Y + 0.06 * Math.sin(r.clock * 4), G.z);
    giftEnvTilt.rotation.z = 0.04 * Math.sin(r.clock * 2.3) + 0.035 * Math.sin(r.clock * 36) * p;
    giftEnvGlow(3 + 1.5 * p);
    r.glow = 0.75 + 0.2 * p;
    giftGlowApply(r.glow * (0.8 + 0.2 * Math.sin(r.clock * (8 + 22 * p))), giftEnv.position.y);
    giftSparks(r, dt, 40 + 50 * p, G.x, giftEnv.position.y, G.z, 1.2, 1.0, 1.0);
    if (p >= 1) { r.phase = 'open'; r.t = 0; }
    return;
  }

  // ---- 5. klapka się otwiera ----
  if (r.phase === 'open') {
    const p = Math.min(1, r.t / GIFT_T.open), e = easeInOutCubic(p);
    giftEnv.position.set(G.x, GIFT_ENV_HOVER_Y + 0.06 * Math.sin(r.clock * 4), G.z);
    giftEnvTilt.rotation.z = 0.04 * Math.sin(r.clock * 2.3);
    giftEnvFlap.rotation.x = GIFT_FLAP_OPEN * e;
    if (!r.burst && p >= 0.3) {
      r.burst = true;
      giftFx.emit(GIFT_FX_COARSE ? 30 : 80, G.x, giftEnv.position.y + 0.5, G.z, 0.6, 4.5, 3.0);
      giftFlashSet(0.6);
      giftTone(880, 880, 0.45, 0.06, 'sine', 0);
      giftTone(1175, 1175, 0.45, 0.06, 'sine', 0.12);
      giftTone(1568, 1568, 0.6, 0.06, 'sine', 0.24);
    }
    giftEnvGlow(4.5);
    r.glow = p < 0.3 ? 0.95 : 1;
    giftGlowApply(r.glow, giftEnv.position.y + 0.3);
    giftSparks(r, dt, p > 0.3 ? 70 : 40, G.x, giftEnv.position.y + 0.5, G.z, 1.0, 1.2, 2.0);
    if (p >= 1) {
      giftEnvFlap.rotation.x = GIFT_FLAP_OPEN;
      r.phase = 'rise'; r.t = 0;
      giftCardRest();
      giftCardOnTop(false);          // w kopercie karta jest zasłaniana przez jej ściankę
      giftCard.visible = true;
      giftCard.scale.setScalar(GIFT_CARD_S0);
      giftCard.position.set(G.x, GIFT_ENV_HOVER_Y, G.z);   // schowana w kopercie
      giftCardFaceCamera(0);
      giftCardTilt.rotation.set(0, 0, 0);
      giftCardFlip.rotation.set(0, 0, 0);
    }
    return;
  }

  // ---- 6. czarna kartka wynurza się z koperty (rewersem do kamery) ----
  if (r.phase === 'rise') {
    const p = Math.min(1, r.t / GIFT_T.rise), e = easeInOutCubic(p);
    const ey = GIFT_ENV_HOVER_Y + 0.06 * Math.sin(r.clock * 4);
    giftEnv.position.set(G.x, ey, G.z);
    giftEnvTilt.rotation.z = 0.04 * Math.sin(r.clock * 2.3);
    const s = GIFT_CARD_S0 + (1 - GIFT_CARD_S0) * e;
    const bottom = -GIFT_CARD_S0 + (GIFT_ENV_H / 2 + 0.3 + GIFT_CARD_S0) * e;   // dolna krawędź względem środka koperty
    giftCard.scale.setScalar(s);
    giftCard.position.set(G.x, ey + bottom + s * GIFT_CARD_H / 2, G.z);
    giftCardFaceCamera(0);
    giftCardTilt.rotation.z = Math.sin(r.clock * 4) * 0.04;
    if (!r.onTop && bottom >= GIFT_ENV_H / 2 + 0.02) { r.onTop = true; giftCardOnTop(true); }
    giftEnvGlow(4.5 - 1.5 * e);
    r.glow = 1 - 0.25 * e;
    giftGlowApply(r.glow * (0.9 + 0.1 * Math.sin(r.clock * 7)), ey + 0.5 + bottom * 0.5 + 0.5);
    giftSparks(r, dt, 55, G.x, ey + GIFT_ENV_H / 2, G.z, 0.9, 0.9, 1.4);
    if (p >= 1) {
      if (!r.onTop) { r.onTop = true; giftCardOnTop(true); }
      r.cardPos0.copy(giftCard.position);
      r.phase = 'turn'; r.t = 0;
    }
    return;
  }

  // ---- 7. kartka obraca się i pokazuje bilety ----
  if (r.phase === 'turn') {
    const p = Math.min(1, r.t / GIFT_T.turn), e = easeInOutCubic(p);
    const ey = GIFT_ENV_HOVER_Y + 0.06 * Math.sin(r.clock * 4);
    giftEnv.position.set(G.x, ey, G.z);
    giftCardFlip.rotation.y = Math.PI * e;
    giftCard.position.set(r.cardPos0.x, r.cardPos0.y + 0.25 * Math.sin(Math.PI * p), r.cardPos0.z);
    giftCardTilt.rotation.z = Math.sin((r.clock + 0.5) * 5) * 0.06 * (1 - p);
    giftCardFaceCamera(0);
    giftEnvGlow(3);
    r.glow = 0.7;
    giftGlowApply(r.glow * (0.9 + 0.1 * Math.sin(r.clock * 6)), ey + 1.0);
    giftSparks(r, dt, 30, giftCard.position.x, giftCard.position.y, giftCard.position.z, 1.1, 0.8, 0.6);
    if (!r.turnBurst && p >= 0.5) {   // „puf” w chwili, gdy kartka jest bokiem
      r.turnBurst = true;
      giftFx.emit(GIFT_FX_COARSE ? 28 : 70, giftCard.position.x, giftCard.position.y, giftCard.position.z, 0.6, 5, 1.5);
      giftTone(1568, 1568, 0.5, 0.06, 'sine', 0);
      giftTone(2093, 2093, 0.7, 0.05, 'sine', 0.1);
    }
    if (p >= 1) {
      giftCardFlip.rotation.y = Math.PI;
      giftCardTilt.rotation.z = 0;
      r.phase = 'zoom'; r.t = 0;
      r.from.copy(giftCard.position);
      r.tilt0 = giftCardTilt.rotation.x;
    }
    return;
  }

  // ---- 8. bilety wypełniają ekran, biały błysk ----
  if (r.phase === 'zoom') {
    const p = Math.min(1, r.t / GIFT_T.zoom), e = easeInOutCubic(p);
    const tanH = Math.tan(camera.fov * Math.PI / 360);
    const visH = Math.max(GIFT_CARD_H / 0.8, GIFT_CARD_W / (0.9 * camera.aspect));
    const d = visH / (2 * tanH);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const target = camera.position.clone().add(dir.clone().multiplyScalar(d));
    giftCard.position.copy(r.from).lerp(target, e);
    giftCardFaceCamera(0);
    const down = Math.asin(Math.max(-1, Math.min(1, -dir.y)));   // kartka równolegle do ekranu
    giftCardTilt.rotation.x = r.tilt0 + (-down - r.tilt0) * e;
    r.glow = 0.7 * (1 - e);
    giftGlowApply(r.glow, GIFT_ENV_HOVER_Y + 1.0);
    if (p > 0.7) giftFlashSet(0.95 * (p - 0.7) / 0.3);
    if (p >= 1) {
      giftFlashSet(0.95);
      r.phase = 'fade'; r.t = 0;
      ticketsScreenEl.classList.remove('hidden');
      ticketsScreenEl.style.opacity = '0';
      void ticketsScreenEl.offsetWidth;
      ticketsScreenEl.style.opacity = '1';
      hudEl.classList.add('hidden');
      markLevelDone(5);   // poziom 5 zaliczony w chwili pokazania okna z biletami
    }
    return;
  }

  // ---- 9. okno HTML się rozjaśnia, błysk gaśnie ----
  if (r.phase === 'fade') {
    giftFlashSet(Math.max(0, giftFlashV - dt * 1.9));
    if (r.t >= GIFT_T.fade) {
      giftFlashSet(0);
      giftEndReveal();
      giftStage = 'tickets';
      giftReveal = null;
    }
  }
}

// ============================================================================
// ZADANIE 4: koszenie łąki kosiarką rotacyjną (zaczep z tyłu traktora, klawisz K)
//   1) po wywiezieniu szczątków na płytę Agnieszka zapowiada koszenie,
//   2) kosiarka stoi przy garażu 1 blisko ogrodzenia — trzeba do niej wycofać i nacisnąć K,
//   3) Agnieszka: „Ruszaj na łąkę.” — jazda z kosiarką po łące kładzie źdźbła,
//   4) gdy cała łąka jest skoszona — koniec gry.
// ============================================================================
const MOWER_START = { x: -137.3, z: 23.6, yaw: Math.PI };   // oczko zaczepu; korpus ciągnie się w stronę ogrodzenia
const MOWER_HALF_W = 1.4;                                   // szerokość robocza 2,8 m
const MOWER_CUT_Z1 = -TRACTOR_HITCH_DIST - 2.1, MOWER_CUT_Z2 = -TRACTOR_HITCH_DIST - 0.5; // pasmo koszenia (układ traktora)
const MOWER_BLOCKER = { x1: MOWER_START.x - 1.6, x2: MOWER_START.x + 1.6, z1: MOWER_START.z - 0.2, z2: MOWER_START.z + 2.5 };
const MOWER_DONE_RATIO = 0.95;                              // tyle trawy musi leżeć, by łąka była „skoszona”

function createMower() {
  const g = new THREE.Group();
  const orange = toonMat(0xE06B1A);
  const orangeDark = toonMat(0xB04E10);
  const dark = toonMat(0x3A3F44);
  const steel = toonMat(0x8A9096);
  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  // obudowa tarczy tnącej + kurtyny
  box(MOWER_HALF_W * 2, 0.36, 1.6, 0, 0.55, -1.45, orange);
  box(MOWER_HALF_W * 2 + 0.06, 0.1, 1.66, 0, 0.76, -1.45, orangeDark);
  box(MOWER_HALF_W * 2, 0.32, 0.05, 0, 0.3, -0.62, dark);
  box(MOWER_HALF_W * 2, 0.32, 0.05, 0, 0.3, -2.28, dark);
  // koła kopiujące teren i wałek tylny
  [-1, 1].forEach((sx) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(sx * (MOWER_HALF_W + 0.06), 0.2, -2.0);
    wheel.castShadow = true;
    g.add(wheel);
  });
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, MOWER_HALF_W * 2 - 0.2, 12), steel);
  roller.rotation.z = Math.PI / 2;
  roller.position.set(0, 0.14, -2.3);
  g.add(roller);
  // przekładnia, wał WOM i ramiona zaczepu
  box(0.55, 0.34, 0.55, 0, 1.0, -1.1, dark);
  g.add(strutBetween(new THREE.Vector3(0, 0.85, -0.05), new THREE.Vector3(0, 0.95, -0.85), 0.045, dark));
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 0.45, 0.8, -0.05), new THREE.Vector3(sx * 0.9, 0.72, -0.7), 0.05, dark));
  });
  g.add(strutBetween(new THREE.Vector3(0, 1.25, -0.05), new THREE.Vector3(0, 1.1, -1.0), 0.04, dark));
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 14), dark);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.8, -0.03);
  g.add(eye);
  // wirnik widoczny na górze (kręci się podczas koszenia)
  const rotor = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 16), orangeDark);
  rotor.add(disc);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.1), steel);
  bar.position.y = 0.05;
  rotor.add(bar);
  rotor.position.set(0, 1.2, -1.1);
  g.add(rotor);
  g.userData.rotor = rotor;
  // nóżki, gdy kosiarka stoi odpięta
  const stand = new THREE.Group();
  [-1, 1].forEach((sx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), dark);
    leg.position.set(sx * 0.9, 0.25, -0.75);
    stand.add(leg);
  });
  g.add(stand);
  g.userData.stand = stand;
  return g;
}

const mower = createMower();
let mowerPhase = 'idle';   // 'idle' | 'awaiting' | 'attached'
let mowStage = null;       // 'intro' | 'mowing' | 'done'
let mowerBlockerActive = false;
let lastMowPct = -1;
const MOWER_LIFT = 1.0;           // kosiarka w transporcie jest ok. 1 m nad ziemią
let mowerRaised = true, mowerLift = 0;
let lastMowHint = '';

// zielone pole przy garażu 1 — miejsce, gdzie trzeba odstawić kosiarkę po pracy
const mowerField = createFieldMarker(6.0, 6.0);
mowerField.position.set(MOWER_START.x, 0, MOWER_START.z + 1.2);
mowerField.visible = false;
scene.add(mowerField);

const mowerArrow = new THREE.Group();
(function buildMowerArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xFFC145 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), mat);
  cone.rotation.x = Math.PI; cone.position.y = 0.45; mowerArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 12), mat);
  shaft.position.y = 1.3; mowerArrow.add(shaft);
})();
mowerArrow.visible = false;
mowerArrow.scale.setScalar(2);
scene.add(mowerArrow);

// ---------- Wyrośnięta trawa na łące (instancjonowane kępki) ----------
const MEADOW_GRASS = { x1: -29.0, x2: 29.0, z1: -29.0, z2: 19.0 };  // cała łąka z marginesem na ogrodzenia
const GRASS_DENSITY = 12;        // kępek na m² (gęsta trawa — wyraźnie widać, co już skoszono)
const GRASS_CELL = 2;
let grassMesh = null, grassCount = 0, grassCutCount = 0, grassHayCount = 0;   // grassHayCount: skoszona trawa przewrócona pająkiem
let grassX, grassZ, grassYaw, grassH, grassW, grassTilt, grassCut, grassHay, grassColor, grassCells, grassCellsX;   // grassHay: 0 = skoszona, 1 = przewrócone siano
const _gDummy = new THREE.Object3D();
const _gColor = new THREE.Color();

function createTuftGeometry() {
  // jedna kępka = 7 źdźbeł (trójkątów) rozchylonych na boki, ciemniejsze u nasady, jaśniejsze na czubku
  const pos = [], col = [];
  for (let k = 0; k < 7; k++) {
    const phi = (k / 7) * Math.PI * 2 + k * 0.4;
    const bx = Math.cos(phi) * 0.06, bz = Math.sin(phi) * 0.06;
    const tx = -Math.sin(phi), tz = Math.cos(phi);       // kierunek styczny (szerokość źdźbła)
    const tipX = Math.cos(phi) * (0.16 + (k % 3) * 0.03), tipZ = Math.sin(phi) * (0.16 + (k % 3) * 0.03);
    const hh = 0.8 + (k % 4) * 0.08;
    pos.push(bx + tx * 0.03, 0, bz + tz * 0.03, bx - tx * 0.03, 0, bz - tz * 0.03, tipX, hh, tipZ);
    col.push(0.45, 0.55, 0.35, 0.45, 0.55, 0.35, 1, 1, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function setGrassStanding(i) {
  _gDummy.position.set(grassX[i], 0, grassZ[i]);
  _gDummy.rotation.set(grassTilt[i], grassYaw[i], grassTilt[i] * 0.7, 'YXZ');
  _gDummy.scale.set(grassW[i], grassH[i], grassW[i]);
  _gDummy.updateMatrix();
  grassMesh.setMatrixAt(i, _gDummy.matrix);
  _gColor.setHex(grassColor[i]);
  grassMesh.setColorAt(i, _gColor);
}

function setGrassLying(i) {
  _gDummy.position.set(grassX[i], 0.03, grassZ[i]);
  _gDummy.rotation.set(1.38 + (i % 5) * 0.02, grassYaw[i], 0, 'YXZ');   // położone na ziemi
  _gDummy.scale.set(grassW[i], grassH[i] * 0.75, grassW[i]);
  _gDummy.updateMatrix();
  grassMesh.setMatrixAt(i, _gDummy.matrix);
  _gColor.setHex(0xB5D468);                                              // skoszona trawa jaśnieje
  grassMesh.setColorAt(i, _gColor);
}

function buildGrass() {
  const w = MEADOW_GRASS.x2 - MEADOW_GRASS.x1, d = MEADOW_GRASS.z2 - MEADOW_GRASS.z1;
  grassCount = Math.floor(w * d * GRASS_DENSITY);
  grassX = new Float32Array(grassCount); grassZ = new Float32Array(grassCount);
  grassYaw = new Float32Array(grassCount); grassH = new Float32Array(grassCount);
  grassW = new Float32Array(grassCount); grassTilt = new Float32Array(grassCount);
  grassCut = new Uint8Array(grassCount); grassHay = new Uint8Array(grassCount); grassColor = new Uint32Array(grassCount);
  grassCellsX = Math.ceil(w / GRASS_CELL);
  const cellsZ = Math.ceil(d / GRASS_CELL);
  grassCells = Array.from({ length: grassCellsX * cellsZ }, () => []);
  const greens = [0x4F9E33, 0x5CAB38, 0x69B73F, 0x77C247, 0x56A236];
  grassMesh = new THREE.InstancedMesh(
    createTuftGeometry(),
    new THREE.MeshLambertMaterial({ color: 0xFFFFFF, vertexColors: true, side: THREE.DoubleSide }),
    grassCount
  );
  grassMesh.frustumCulled = false;
  grassMesh.receiveShadow = true;
  for (let i = 0; i < grassCount; i++) {
    grassX[i] = MEADOW_GRASS.x1 + Math.random() * w;
    grassZ[i] = MEADOW_GRASS.z1 + Math.random() * d;
    grassYaw[i] = Math.random() * Math.PI * 2;
    grassH[i] = 0.3 + Math.random() * 0.22;        // „trochę wyrośnięta”: 30–52 cm
    grassW[i] = 0.85 + Math.random() * 0.5;
    grassTilt[i] = (Math.random() - 0.5) * 0.18;
    grassColor[i] = greens[i % greens.length];
    const cx = Math.min(grassCellsX - 1, Math.floor((grassX[i] - MEADOW_GRASS.x1) / GRASS_CELL));
    const cz = Math.min(cellsZ - 1, Math.floor((grassZ[i] - MEADOW_GRASS.z1) / GRASS_CELL));
    grassCells[cx + cz * grassCellsX].push(i);
    setGrassStanding(i);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);
}
buildGrass();

function resetGrass() {
  for (let i = 0; i < grassCount; i++) {
    if (grassCut[i]) { grassCut[i] = 0; grassHay[i] = 0; setGrassStanding(i); }
  }
  grassCutCount = 0;
  grassHayCount = 0;
  resetHayState();   // wały siana znikają razem z przewróconą trawą
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
}

// Wspólny „pas pracy” narzędzia za traktorem (prostokąt w układzie traktora):
// dla każdej kępki w pasie, dla której want(i) jest prawdą, wywołuje apply(i). Zwraca liczbę zmienionych.
function sweepGrassBand(halfW, z1, z2, want, apply) {
  const th = tractor.rotation.y, sn = Math.sin(th), cs = Math.cos(th);
  const tx = tractor.position.x, tz = tractor.position.z;
  const corners = [[-halfW, z1], [halfW, z1], [-halfW, z2], [halfW, z2]]
    .map(([lx, lz]) => [tx + lx * cs + lz * sn, tz - lx * sn + lz * cs]);
  const minX = Math.min(...corners.map((c) => c[0])), maxX = Math.max(...corners.map((c) => c[0]));
  const minZ = Math.min(...corners.map((c) => c[1])), maxZ = Math.max(...corners.map((c) => c[1]));
  const cellsZ = Math.ceil((MEADOW_GRASS.z2 - MEADOW_GRASS.z1) / GRASS_CELL);
  const cx1 = Math.max(0, Math.floor((minX - MEADOW_GRASS.x1) / GRASS_CELL)), cx2 = Math.min(grassCellsX - 1, Math.floor((maxX - MEADOW_GRASS.x1) / GRASS_CELL));
  const cz1 = Math.max(0, Math.floor((minZ - MEADOW_GRASS.z1) / GRASS_CELL)), cz2 = Math.min(cellsZ - 1, Math.floor((maxZ - MEADOW_GRASS.z1) / GRASS_CELL));
  if (cx1 > cx2 || cz1 > cz2) return 0;
  let changed = 0;
  for (let cz = cz1; cz <= cz2; cz++) {
    for (let cx = cx1; cx <= cx2; cx++) {
      const list = grassCells[cx + cz * grassCellsX];
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (!want(i)) continue;
        const dx = grassX[i] - tx, dz = grassZ[i] - tz;
        const lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;
        if (Math.abs(lx) <= halfW && lz >= z1 && lz <= z2) {
          apply(i);
          changed++;
        }
      }
    }
  }
  if (changed) {
    grassMesh.instanceMatrix.needsUpdate = true;
    grassMesh.instanceColor.needsUpdate = true;
  }
  return changed;
}

// Kosiarka kładzie źdźbła w pasie za traktorem (stan 0 → 1: skoszona trawa).
function mowUnderMower() {
  sweepGrassBand(MOWER_HALF_W, MOWER_CUT_Z1, MOWER_CUT_Z2,
    (i) => !grassCut[i],
    (i) => { grassCut[i] = 1; grassCutCount++; setGrassLying(i); });
}

// Drugi stan skoszonej trawy (stan 1 → 2): trawa zgrabiona pająkiem — znika z łąki i trafia do wału siana.
function setGrassHay(i) {
  _gDummy.position.set(grassX[i], 0, grassZ[i]);
  _gDummy.rotation.set(0, 0, 0);
  _gDummy.scale.set(0, 0, 0);
  _gDummy.updateMatrix();
  grassMesh.setMatrixAt(i, _gDummy.matrix);
}

// ---------- Etapy zadania ----------
function resetMowerTask() {
  clearDeviceCells('mower');
  if (mower.parent) mower.parent.remove(mower);
  scene.add(mower);
  mower.position.set(MOWER_START.x, 0, MOWER_START.z);
  mower.rotation.set(0, MOWER_START.yaw, 0);
  mower.userData.stand.visible = true;
  mowerPhase = 'idle';
  mowStage = null;
  lastMowPct = -1;
  lastMowHint = '';
  mowerRaised = true;
  mowerLift = 0;
  mowerField.visible = false;
  mowerArrow.visible = false;
  mowerArrow.position.set(MOWER_START.x, 5.6, MOWER_START.z + 1.4);
  if (!mowerBlockerActive) {
    FARM_BLOCKERS.push(MOWER_BLOCKER);
    mowerBlockerActive = true;
  }
  resetGrass();
}

// przyczepka zostaje odstawiona tam, gdzie stoi — tył traktora jest potrzebny kosiarce
function detachTrailerHere() {
  if (trailerPhase !== 'hitched') return;
  trailer.userData.stand.visible = true;
  setTrailerBlockerFromPose();
  if (!trailerBlockerActive) {
    FARM_BLOCKERS.push(TRAILER_BLOCKER);
    trailerBlockerActive = true;
  }
  trailerPhase = 'parked';
  hitchStage = null;
}

function startMowerPhase() {
  mowerPhase = 'awaiting';
  mowStage = 'intro';
  mowerArrow.visible = true;
  setHint('Cofnij do kosiarki i naciśnij K', true, false, 'K');
}

function attachMower() {
  if (hayHitchBlocked()) return;
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return; }
  const h = tractorHitchPoint();
  const d = Math.hypot(h.x - mower.position.x, h.z - mower.position.z);
  if (d > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej kosiarki!');
    return;
  }
  openLetterTask('Kosiarka', 'K', 'k', doAttachMower);
}

function doAttachMower() {
  scene.remove(mower);
  tractor.add(mower);
  mower.position.set(0, 0, -TRACTOR_HITCH_DIST);
  mower.rotation.set(0, 0, 0);
  mower.userData.stand.visible = false;
  const bi = FARM_BLOCKERS.indexOf(MOWER_BLOCKER);
  if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
  mowerBlockerActive = false;
  mowerArrow.visible = false;
  mowerPhase = 'attached';
  mowerRaised = true;   // w transporcie kosiarka wisi ok. 1 m nad ziemią
  mowerLift = 0;
  hideHint();
  mowStage = 'mowing';   // bez okienka — od razu na łąkę
  lastMowPct = -1;
}

function toggleMowerLift() {
  if (!gameActive || mowerPhase !== 'attached') return;
  mowerRaised = !mowerRaised;
}

function onMowerKey() {
  if (!gameActive) return;
  if (mowerPhase === 'awaiting') attachMower();
  else if (mowerPhase === 'attached' && mowStage === 'return') parkMower();
  else if (mowerPhase === 'attached' && mowStage === 'mowing') freeDetachMower();
  else if (mowerPhase === 'detached') freeHitchMower();
}

// Czy kosiarka stoi na zielonym polu przy garażu 1 (zaczep w okolicach dawnego miejsca, kierunek zbliżony)?
function mowerParkOk() {
  const h = tractorHitchPoint();
  let dy = tractor.rotation.y - MOWER_START.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return Math.abs(h.x - MOWER_START.x) < 2.5 && Math.abs(h.z - (MOWER_START.z + 1.2)) < 3.0 && Math.abs(dy) < 0.9;
}

function parkMower() {
  if (!mowerParkOk()) {
    showSpeech('Agnieszka: Odstaw kosiarkę na zielonym polu!');
    return;
  }
  const h = tractorHitchPoint();
  const yaw = tractor.rotation.y;
  tractor.remove(mower);
  scene.add(mower);
  mower.position.set(h.x, 0, h.z);
  mower.rotation.set(0, yaw, 0);
  mower.userData.stand.visible = true;
  // prostokąt kolizji (AABB) obejmujący odstawioną kosiarkę
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
  [[-1.5, 0.1], [1.5, 0.1], [-1.5, -2.4], [1.5, -2.4]].forEach(([lx, lz]) => {
    const wx = h.x + lx * cs + lz * sn, wz = h.z - lx * sn + lz * cs;
    x1 = Math.min(x1, wx); x2 = Math.max(x2, wx); z1 = Math.min(z1, wz); z2 = Math.max(z2, wz);
  });
  MOWER_BLOCKER.x1 = x1; MOWER_BLOCKER.x2 = x2; MOWER_BLOCKER.z1 = z1; MOWER_BLOCKER.z2 = z2;
  if (!mowerBlockerActive) { FARM_BLOCKERS.push(MOWER_BLOCKER); mowerBlockerActive = true; }
  mowerPhase = 'parked';
  mowStage = 'done';
  mowerField.visible = false;
  hideHint();
  // kosiarka odstawiona → nowy etap: przewracanie siana (koniec gry dopiero po odstawieniu pająka)
  setTimeout(() => {
    if (mowerPhase !== 'parked' || tedderPhase !== 'idle') return;
    showDialogueModal(['Agnieszka: Teraz czas na pająka!'], startTedderPhase);
  }, 1200);
}

// Spacja opuszcza / podnosi kosiarkę (tylko gdy nie trwa okienko dialogowe)
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (e.repeat || dialogueActive) return;
  if (mowerPhase === 'attached' && gameActive) {
    e.preventDefault();
    toggleMowerLift();
  }
});

function setMowHint(text, button, label, ready) {
  const key = text + '|' + button + '|' + label + '|' + ready;
  if (key === lastMowHint) return;
  lastMowHint = key;
  setHint(text, button, ready, label);
}

function updateMower(dt) {
  if (mowerPhase === 'awaiting') {
    const h = tractorHitchPoint();
    const near = Math.hypot(h.x - mower.position.x, h.z - mower.position.z) <= HITCH_RANGE;
    setHint(near ? 'Naciśnij K, aby podpiąć kosiarkę' : 'Cofnij do kosiarki i naciśnij K', true, near, 'K');
    mowerArrow.position.y = 5.6 + 0.5 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
    return;
  }
  if (mowerPhase !== 'attached') return;

  // płynne podnoszenie / opuszczanie kosiarki
  const target = mowerRaised ? MOWER_LIFT : 0;
  mowerLift += (target - mowerLift) * Math.min(1, dt * 7);
  mower.position.y = mowerLift;
  mower.rotation.x = -(mowerLift / MOWER_LIFT) * 0.1;
  const lowered = mowerLift < 0.12;

  if (mowStage === 'mowing') {
    if (lowered) {
      mower.userData.rotor.rotation.y += dt * 25;
      mowUnderMower();
    }
    const pct = Math.floor((grassCutCount / grassCount) * 100);
    if (mowerRaised && grassCutCount === 0) {
      setMowHint('Na łące naciśnij SPACJĘ, aby opuścić kosiarkę', true, 'SPACJA', false);
    } else if (mowerRaised) {
      setMowHint('Koszenie wstrzymane (' + pct + '%) — SPACJA opuszcza kosiarkę', true, 'SPACJA', false);
    } else {
      setMowHint('Koszenie łąki: ' + pct + '%   (SPACJA podnosi kosiarkę)', false, 'SPACJA', false);
    }
    if (grassCutCount / grassCount >= MOWER_DONE_RATIO) {
      mowStage = 'finishing';
      hideHint();
      lastMowHint = '';
      showDialogueModal(['Agnieszka: Podnieś kosiarkę i odstaw na miejsce.'], () => {
        mowStage = 'return';
        mowerField.visible = true;
      });
    }
    return;
  }

  if (mowStage === 'return') {
    if (lowered) {
      mower.userData.rotor.rotation.y += dt * 25;
      mowUnderMower();
    }
    const ok = mowerParkOk();
    if (!mowerRaised) setMowHint('Podnieś kosiarkę SPACJĄ i odstaw ją na swoje miejsce', true, 'SPACJA', false);
    else if (ok) setMowHint('Naciśnij K, aby odstawić kosiarkę', true, 'K', true);
    else setMowHint('Odstaw kosiarkę na zielonym polu przy garażu 1 i naciśnij K', true, 'K', false);
    const now = performance.now() / 1000;
    mowerField.userData.fill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
    mowerField.userData.arrow.position.y = 6.0 + 0.5 * Math.abs(Math.sin(now * 3.2));
  }
}

// ============================================================================
// ZADANIE 5: przewracanie siana pająkiem (zaczep z tyłu traktora, klawisz P)
//   1) po odstawieniu kosiarki Agnieszka zapowiada przewracanie siana,
//   2) pająk stoi po PRZECIWNEJ stronie garażu 1 niż kosiarka (ta sama wysokość Z,
//      ten sam dystans od garażu, od strony drogi gospodarczej) — trzeba do niego
//      wycofać i nacisnąć P (za pierwszym razem rysowanie liter P / p),
//   3) jazda z OPUSZCZONYM pająkiem zamienia skoszoną trawę w przewrócone siano
//      i układa je w wały (windrows) — każdy wał to osobny obiekt w HayStore,
//   4) gdy ≥ 95% skoszonej trawy jest przewrócone → Agnieszka każe odstawić pająka,
//   5) odstawienie na zielonym polu → zadanie zaliczone → ZADANIE 6 (prasa kostkująca, niżej).
// Podpinanie / spacja / podpowiedzi działają tak samo jak w kosiarce — wspólne
// są: openLetterTask, makeDeviceCells / setDeviceCells, createFieldMarker,
// tractorHitchPoint, sweepGrassBand (pas pracy) oraz system podpowiedzi (setHint).
// ============================================================================
const GARAGE1_X = -130.5;   // środek garażu 1 (patrz addGarage(-130.5, 23.5, ...))
// lustrzane odbicie miejsca kosiarki względem osi garażu → druga strona, od strony drogi gospodarczej
const TEDDER_START = { x: -122.0, z: MOWER_START.z, yaw: MOWER_START.yaw };
const TEDDER_HALF_W = 2.1333;                                // szerokość robocza ok. 4,27 m (2 wirniki, ok. 1/3 szerzej niż wcześniej)
const TEDDER_CUT_Z1 = MOWER_CUT_Z1, TEDDER_CUT_Z2 = MOWER_CUT_Z2;   // ten sam pas pracy co kosiarka
const TEDDER_WINDROW_Z = (TEDDER_CUT_Z1 + TEDDER_CUT_Z2) / 2;       // oś wału w układzie traktora
const TEDDER_DONE_RATIO = 0.95;                              // tyle skoszonej trawy musi zostać przewrócone
const TEDDER_LIFT = 1.0;                                     // w transporcie pająk wisi ok. 1 m nad ziemią

function createTedder() {
  const g = new THREE.Group();
  const red = toonMat(0xC8372D);
  const redDark = toonMat(0x8E2620);
  const dark = toonMat(0x3A3F44);
  const steel = toonMat(0x8A9096);
  const tineMat = toonMat(0xE2C93C);
  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  // belka poprzeczna z dyszlem w kształcie litery A (początek układu = oczko zaczepu, korpus w stronę -Z)
  box(TEDDER_HALF_W * 2 + 0.1, 0.14, 0.2, 0, 0.8, -1.3, red);
  box(TEDDER_HALF_W * 2 + 0.1, 0.05, 0.22, 0, 0.9, -1.3, redDark);
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 0.45, 0.82, -0.05), new THREE.Vector3(sx * 1.07, 0.8, -1.22), 0.05, dark));
  });
  g.add(strutBetween(new THREE.Vector3(0, 1.25, -0.05), new THREE.Vector3(0, 0.95, -1.3), 0.04, dark));
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 14), dark);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.8, -0.03);
  g.add(eye);
  // dwa wirniki z ramionami i sprężynującymi palcami (kręcą się po opuszczeniu)
  const rotors = [];
  [-1, 1].forEach((sx, n) => {
    const cx = sx * 1.09;
    box(0.4, 0.26, 0.4, cx, 0.66, -1.3, dark);                              // przekładnia
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8), steel);
    shaft.position.set(cx, 0.52, -1.3);
    g.add(shaft);
    const rotor = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 14), redDark);
    rotor.add(hub);
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + n * Math.PI / 6;                          // wirniki przesunięte względem siebie
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.035, 0.06), red);
      arm.position.set(Math.cos(a) * 0.47, 0, Math.sin(a) * 0.47);
      arm.rotation.y = -a;
      arm.castShadow = true;
      rotor.add(arm);
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), tineMat);
      tine.position.set(Math.cos(a) * 0.74, -0.15, Math.sin(a) * 0.74);
      rotor.add(tine);
    }
    rotor.position.set(cx, 0.42, -1.3);
    g.add(rotor);
    rotors.push(rotor);
  });
  g.userData.rotors = rotors;
  // koła podporowe na końcach belki
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 2.07, 0.8, -1.3), new THREE.Vector3(sx * 2.37, 0.25, -1.3), 0.035, steel));
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(sx * 2.37, 0.2, -1.3);
    wheel.castShadow = true;
    g.add(wheel);
  });
  // nóżki, gdy pająk stoi odpięty
  const stand = new THREE.Group();
  [-1, 1].forEach((sx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), dark);
    leg.position.set(sx * 1.2, 0.25, -0.75);
    stand.add(leg);
  });
  g.add(stand);
  g.userData.stand = stand;
  return g;
}

const tedder = createTedder();
let tedderPhase = 'idle';   // 'idle' | 'awaiting' | 'attached' | 'detached' | 'parked'
let tedStage = null;        // 'intro' | 'tedding' | 'finishing' | 'return' | 'done'
let tedderRaised = true, tedderLift = 0;
let tedTarget = 1;          // ile kępek skoszonej trawy było na starcie etapu (mianownik procentu)
let lastTedHint = '';

// zielone pole obok garażu 1 (od strony drogi) — tu trzeba odstawić pająka
const tedderField = createFieldMarker(6.0, 6.0);
tedderField.position.set(TEDDER_START.x, 0, TEDDER_START.z + 1.2);
tedderField.visible = false;
scene.add(tedderField);
// duża ZIELONA strzałka nad pająkiem (skacze jak strzałka przy kosiarce)
const tedderArrow = new THREE.Group();
(function buildTedderArrow() {
  const mat = new THREE.MeshBasicMaterial({ color: 0x2ECC40 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), mat);
  cone.rotation.x = Math.PI; cone.position.y = 0.45; tedderArrow.add(cone);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 12), mat);
  shaft.position.y = 1.3; tedderArrow.add(shaft);
  tedderArrow.scale.setScalar(4.4);
})();
tedderArrow.visible = false;
scene.add(tedderArrow);
const TEDDER_ARROW_BASE_Y = 6.4;
// punkt nad korpusem odstawionego pająka (korpus leży w stronę -Z od oczka zaczepu)
function placeTedderArrow() {
  tedderArrow.position.set(TEDDER_START.x - Math.sin(TEDDER_START.yaw) * 1.3, TEDDER_ARROW_BASE_Y, TEDDER_START.z - Math.cos(TEDDER_START.yaw) * 1.3);
}
placeTedderArrow();

// ---------- Wały siana (windrows) — architektura danych pod przyszłą prasę ----------
// Każdy wał to OSOBNY obiekt:
//   { id, state: 'ready' | 'collected',
//     x, z            — początek wału,        endX, endZ — koniec wału,
//     centerX, centerZ — środek, yaw — kierunek wału (rad),
//     length          — długość w metrach,    width — szerokość w metrach,
//     amount          — ilość materiału w kg (zmniejsza ją HayStore.take),
//     tufts           — z ilu kępek trawy powstał,
//     points          — łamana osi wału [[x,z],...] (prasa może po niej jechać),
//     lumps           — indeksy brył w InstancedMesh (tylko do rysowania) }
// Prasa kostkująca używa: HayStore.findNear(x,z,r) → wały w zasięgu,
// HayStore.pickLump(wał, k) → zdjęcie jednej bryły wału (patrz ZADANIE 6).
// HayStore.take(wał, kg) → pobranie materiału hurtowo (zostaje do przyszłych funkcji).
const HAY_KG_PER_TUFT = 0.03;      // ilość suchego siana z jednej kępki
const HAY_LUMP_STEP = 0.6;         // co tyle metrów jazdy dokładamy kolejną bryłę wału
const HAY_LUMP_MIN_TUFTS = 6;      // tyle świeżo przewróconych kępek potrzeba na kolejną bryłę
const HAY_LUMP_CAP = 12000;         // limit brył w scenie
const HAY_WINDROW_WIDTH = 1.1;
const HAY_COLORS = [0xA8E85C, 0xBCF074, 0x95DB4A, 0xCCF58A, 0xB0EC66, 0x9FE152];   // jasna zieleń, każda bryła trochę inna
const HAY_PEAK = 0.8;              // wysokość szczytu wału ≈ połowa wysokości koła traktora (koło ⌀ 1,7 m)

const HayStore = {
  windrows: [],
  nextId: 1,
  totalKg: 0,
  // wały gotowe do zebrania, których oś przebiega w promieniu radius od punktu
  findNear(x, z, radius) {
    return this.windrows.filter((w) => w.state === 'ready' && w.points.some((p) => Math.hypot(p[0] - x, p[1] - z) <= radius));
  },
  // pobiera do kg materiału z wału i odpowiednio „chudnie” jego wygląd; zwraca pobraną ilość
  take(w, kg) {
    if (w.state !== 'ready') return 0;
    const took = Math.min(kg, w.amount);
    w.amount -= took;
    this.totalKg -= took;
    const keep = Math.ceil(w.lumps.length * (w.initialAmount > 0 ? w.amount / w.initialAmount : 0));
    for (let k = keep; k < w.lumps.length; k++) hideHayLump(w.lumps[k]);
    w.lumps = w.lumps.slice(0, keep);
    if (w.amount <= 1e-6) { w.amount = 0; w.state = 'collected'; }
    return took;
  },
  // zdejmuje z wału JEDNĄ konkretną bryłę (k = pozycja w w.lumps) — tak zbiera siano prasa kostkująca;
  // zwraca masę zebranego siana w kg
  pickLump(w, k) {
    if (w.state !== 'ready' || k < 0 || k >= w.lumps.length) return 0;
    const idx = w.lumps[k];
    const kg = Math.min(hayLumpKg[idx], w.amount);
    hideHayLump(idx);
    w.lumps.splice(k, 1);
    w.amount -= kg;
    w.initialAmount = Math.max(0, w.initialAmount - kg);   // proporcje dla take() zostają spójne
    this.totalKg -= kg;
    if (w.lumps.length === 0) { w.amount = 0; w.state = 'collected'; }
    return kg;
  }
};
window.HayStore = HayStore;

// bryła wału: nieregularna, spłaszczona kula (płaskie ściany dają „kłaczkowaty” wygląd siana)
function createHayLumpGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.16 * Math.sin(x * 5.1 + 1.3) * Math.cos(y * 4.3) + 0.14 * Math.sin(z * 6.7 + x * 2.0) + 0.07 * Math.sin(x * 13 + z * 11 + y * 9);
    p.setXYZ(i, x * n, y * n, z * n);
    // nierównomierne zabarwienie wierzchołków (ciemniejszy dół, jaśniejsze „kłaczki” na górze) — bez czerni
    const shade = 0.78 + 0.22 * Math.max(0, y) + 0.12 * Math.sin(x * 17 + z * 7 + y * 5);
    col[i * 3] = shade; col[i * 3 + 1] = shade; col[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
// tekstura „źdźbeł”: jasne i ciemniejsze zielone kreski w różnych kierunkach — bryła wygląda jak kłąb siana
function createHayStrawTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f4ffe0';
  g.fillRect(0, 0, 256, 256);
  const pal = ['#d4f09a', '#b6e068', '#8fcb45', '#fbffd0', '#a4d855', '#e6f8b0'];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 256, y = rnd() * 256, len = 26 + rnd() * 44, a = (rnd() - 0.5) * 1.5 + (rnd() < 0.3 ? 1.3 : 0);
    g.strokeStyle = pal[Math.floor(rnd() * pal.length)];
    g.globalAlpha = 0.55 + rnd() * 0.4;
    g.lineWidth = 2.2 + rnd() * 2.6;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}
const hayLumpMesh = new THREE.InstancedMesh(createHayLumpGeometry(),
  new THREE.MeshLambertMaterial({ color: 0xFFFFFF, map: createHayStrawTexture(), vertexColors: true, emissive: 0x4A7A1E, side: THREE.DoubleSide }), HAY_LUMP_CAP);
hayLumpMesh.frustumCulled = false;
hayLumpMesh.count = 0;
// jawnie zaalokowany bufor kolorów instancji (domyślnie białe, nigdy czarne)
hayLumpMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HAY_LUMP_CAP * 3).fill(1), 3);
scene.add(hayLumpMesh);
// sterczące źdźbła: kilka cienkich, pochylonych stożków na każdej bryle (siano „jeży się”, a nie jest gładką kulą)
const HAY_BLADES_PER = 5;
const hayBladeMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.02, 0.5, 3, 1),
  new THREE.MeshLambertMaterial({ color: 0xFFFFFF, emissive: 0x4A7A1E }), HAY_LUMP_CAP * HAY_BLADES_PER);
hayBladeMesh.frustumCulled = false;
hayBladeMesh.count = 0;
hayBladeMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HAY_LUMP_CAP * HAY_BLADES_PER * 3).fill(1), 3);
scene.add(hayBladeMesh);
const BLADE_COLORS = [0xD8F78E, 0xC4EE72, 0xE6FAA6, 0xB4E85E];
const _bEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _bVec = new THREE.Vector3();
function placeHayBlades(i, x, z, yaw, sx, sy, sz) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  for (let k = 0; k < HAY_BLADES_PER; k++) {
    const u = (Math.random() * 2 - 1) * 0.8, v = (Math.random() * 2 - 1) * 0.8;
    const rr = Math.min(0.95, Math.hypot(u, v));
    const h = Math.sqrt(Math.max(0, 1 - rr * rr));
    const lx = u * sx, lz = v * sz;
    const len = 0.28 + Math.random() * 0.3;
    _bEuler.set((Math.random() - 0.5) * 1.5, Math.random() * 6.28, (Math.random() - 0.5) * 1.5);
    _bVec.set(0, len / 2, 0).applyEuler(_bEuler);
    _hDummy.position.set(x + lx * cs + lz * sn + _bVec.x, sy * 0.55 + sy * h * 0.85 + _bVec.y, z - lx * sn + lz * cs + _bVec.z);
    _hDummy.rotation.copy(_bEuler);
    _hDummy.scale.set(1, len / 0.5, 1);
    _hDummy.updateMatrix();
    const idx = i * HAY_BLADES_PER + k;
    hayBladeMesh.setMatrixAt(idx, _hDummy.matrix);
    _hColor.setHex(BLADE_COLORS[Math.floor(Math.random() * BLADE_COLORS.length)]);
    hayBladeMesh.setColorAt(idx, _hColor);
  }
  hayBladeMesh.count = Math.max(hayBladeMesh.count, (i + 1) * HAY_BLADES_PER);
  hayBladeMesh.instanceMatrix.needsUpdate = true;
  hayBladeMesh.instanceColor.needsUpdate = true;
}

let hayLumpCount = 0;
const hayLumpXZ = new Float32Array(HAY_LUMP_CAP * 2);   // pozycja (x,z) każdej bryły — prasa sprawdza, które bryły leżą pod podbieraczem
const hayLumpKg = new Float32Array(HAY_LUMP_CAP);       // masa siana (kg) przypisana do każdej bryły
let hayBuild = { cur: null, refYaw: 0, lastX: 0, lastZ: 0, pending: 0 };   // stan układania wału
const _hDummy = new THREE.Object3D();
const _hColor = new THREE.Color();

function placeHayLump(x, z, yaw, sx, sy, sz, color) {
  if (hayLumpCount >= HAY_LUMP_CAP) return -1;
  const i = hayLumpCount++;
  hayLumpXZ[i * 2] = x; hayLumpXZ[i * 2 + 1] = z; hayLumpKg[i] = 0;
  _hDummy.position.set(x, sy * 0.55, z);
  _hDummy.rotation.set(0, yaw, 0);
  _hDummy.scale.set(sx, sy, sz);
  _hDummy.updateMatrix();
  hayLumpMesh.setMatrixAt(i, _hDummy.matrix);
  _hColor.setHex(color);
  hayLumpMesh.setColorAt(i, _hColor);
  hayLumpMesh.count = hayLumpCount;
  hayLumpMesh.instanceMatrix.needsUpdate = true;
  hayLumpMesh.instanceColor.needsUpdate = true;
  placeHayBlades(i, x, z, yaw, sx, sy, sz);
  return i;
}

function hideHayLump(i) {
  _hDummy.scale.set(0, 0, 0);
  _hDummy.updateMatrix();
  hayLumpMesh.setMatrixAt(i, _hDummy.matrix);
  hayLumpMesh.instanceMatrix.needsUpdate = true;
  for (let k = 0; k < HAY_BLADES_PER; k++) hayBladeMesh.setMatrixAt(i * HAY_BLADES_PER + k, _hDummy.matrix);
  hayBladeMesh.instanceMatrix.needsUpdate = true;
}

// środek pasa pracy pająka za traktorem (tu układa się oś wału)
function tedderWorkPoint() {
  const th = tractor.rotation.y;
  return { x: tractor.position.x + Math.sin(th) * TEDDER_WINDROW_Z, z: tractor.position.z + Math.cos(th) * TEDDER_WINDROW_Z, yaw: th };
}

function createWindrow(p) {
  const w = {
    id: HayStore.nextId++, state: 'ready',
    x: p.x, z: p.z, endX: p.x, endZ: p.z, centerX: p.x, centerZ: p.z, yaw: p.yaw,
    length: 1.0,                      // jedna bryła ≈ 1 m; dalej rośnie o przejechany dystans
    width: HAY_WINDROW_WIDTH,
    amount: 0, initialAmount: 0, tufts: 0,
    points: [[p.x, p.z]], lumps: []
  };
  HayStore.windrows.push(w);
  return w;
}

// przypisuje wałowi świeżo przewrócone kępki (ilość materiału = kępki × kg/kępkę)
function creditPending(w) {
  const n = hayBuild.pending;
  const kg = n * HAY_KG_PER_TUFT;
  w.tufts += n;
  w.amount += kg;
  w.initialAmount += kg;
  HayStore.totalKg += kg;
  hayBuild.pending = 0;
  return n;
}

// dokłada do wału trzy nierówne bryły (główna + dwie boczne) — razem ok. 1,1 m szerokości, szczyt ≈ 0,5 wysokości koła
function addWindrowLump(w, p) {
  const n = creditPending(w);
  const kg = n * HAY_KG_PER_TUFT;
  const f = THREE.Math.clamp(n / 22, 0.75, 1.15);     // im więcej materiału, tym wyższy wał
  const j = () => Math.random() - 0.5;
  const color = () => HAY_COLORS[Math.floor(Math.random() * HAY_COLORS.length)];
  const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
  const peak = HAY_PEAK * f * (0.9 + Math.random() * 0.2);
  // placeHayLump stawia środek na 0,55·sy, więc szczyt ≈ 1,55·sy
  const a = placeHayLump(p.x + j() * 0.12, p.z + j() * 0.12, p.yaw + j() * 0.3, 0.5 + j() * 0.1, peak / 1.55, 0.95 + j() * 0.2, color());
  const s1 = 0.3 + Math.random() * 0.08, s2 = -(0.3 + Math.random() * 0.08);
  const b = placeHayLump(p.x + cs * s1 + j() * 0.1, p.z - sn * s1 + j() * 0.1, p.yaw + j() * 0.5, 0.3 + j() * 0.08, peak * (0.45 + Math.random() * 0.2) / 1.55, 0.7 + j() * 0.2, color());
  const c = placeHayLump(p.x + cs * s2 + j() * 0.1, p.z - sn * s2 + j() * 0.1, p.yaw + j() * 0.5, 0.3 + j() * 0.08, peak * (0.4 + Math.random() * 0.2) / 1.55, 0.7 + j() * 0.2, color());
  // masa siana trafia do brył — prasa zdejmuje ją razem z bryłami (HayStore.pickLump)
  const parts = [[a, 0.5], [b, 0.25], [c, 0.25]].filter((q) => q[0] >= 0);
  const sum = parts.reduce((t, q) => t + q[1], 0) || 1;
  parts.forEach(([idx, share]) => { hayLumpKg[idx] = kg * share / sum; w.lumps.push(idx); });
}

function extendWindrow(w, p, d) {
  w.points.push([p.x, p.z]);
  w.endX = p.x; w.endZ = p.z;
  w.length += d;
  w.centerX = (w.x + w.endX) / 2; w.centerZ = (w.z + w.endZ) / 2;
  if (Math.hypot(w.endX - w.x, w.endZ - w.z) > 1.5) w.yaw = Math.atan2(w.endX - w.x, w.endZ - w.z);
  addWindrowLump(w, p);
}

// kończy bieżący wał (np. po podniesieniu pająka); force — rozlicz resztę kępek nawet bez wału
function closeWindrow(force) {
  const b = hayBuild;
  if (b.pending > 0) {
    if (!b.cur && force) { const p = tedderWorkPoint(); b.cur = createWindrow(p); addWindrowLump(b.cur, p); }
    else if (b.cur) creditPending(b.cur);
  }
  b.cur = null;
}

// wołane co klatkę przy opuszczonym pająku; newTufts — ile kępek właśnie przewrócono
function tedderBuildWindrows(newTufts) {
  const b = hayBuild, p = tedderWorkPoint();
  b.pending += newTufts;
  if (b.cur) {
    // ostry skręt lub „przeskok” kończy wał (jazda do tyłu po tej samej osi go nie kończy)
    let dy = Math.abs(Math.atan2(Math.sin(p.yaw - b.refYaw), Math.cos(p.yaw - b.refYaw)));
    dy = Math.min(dy, Math.PI - dy);
    if (dy > 0.45 || Math.hypot(p.x - b.lastX, p.z - b.lastZ) > 3) closeWindrow(false);
  }
  if (!b.cur) {
    if (b.pending < HAY_LUMP_MIN_TUFTS) return;
    b.cur = createWindrow(p);
    b.refYaw = p.yaw; b.lastX = p.x; b.lastZ = p.z;
    addWindrowLump(b.cur, p);
    return;
  }
  const d = Math.hypot(p.x - b.lastX, p.z - b.lastZ);
  if (d < HAY_LUMP_STEP) return;
  if (b.pending < HAY_LUMP_MIN_TUFTS) { closeWindrow(false); return; }   // brak materiału — wał się urywa
  extendWindrow(b.cur, p, d);
  b.lastX = p.x; b.lastZ = p.z;
}

function resetHayState() {
  HayStore.windrows.length = 0;
  HayStore.nextId = 1;
  HayStore.totalKg = 0;
  hayLumpCount = 0;
  hayLumpMesh.count = 0;
  hayBladeMesh.count = 0;
  hayBuild = { cur: null, refYaw: 0, lastX: 0, lastZ: 0, pending: 0 };
}

// Skoszona trawa (stan 1) → przewrócone siano (stan 2) w pasie pająka.
function tedUnderTedder() {
  return sweepGrassBand(TEDDER_HALF_W, TEDDER_CUT_Z1, TEDDER_CUT_Z2,
    (i) => grassCut[i] === 1 && grassHay[i] === 0,
    (i) => { grassHay[i] = 1; grassHayCount++; setGrassHay(i); });
}

// ---------- Etapy zadania ----------
function resetTedderTask() {
  clearDeviceCells('tedder');
  if (tedder.parent) tedder.parent.remove(tedder);
  scene.add(tedder);
  tedder.position.set(TEDDER_START.x, 0, TEDDER_START.z);
  tedder.rotation.set(0, TEDDER_START.yaw, 0);
  tedder.userData.stand.visible = true;
  setDeviceCells('tedder', makeDeviceCells(TEDDER_START.x, TEDDER_START.z, TEDDER_START.yaw, -2.45, 2.45, -2.3, -0.6, 0.55));
  tedderPhase = 'idle';
  tedStage = null;
  tedderRaised = true;
  tedderLift = 0;
  tedTarget = 1;
  lastTedHint = '';
  tedderField.visible = false;
  tedderArrow.visible = false;
  placeTedderArrow();
}

function startTedderPhase() {
  tedderPhase = 'awaiting';
  tedStage = 'intro';
  tedderArrow.visible = true;
  setHint('Cofnij do pająka (przy garażu) i naciśnij P', true, false, 'P');
}

// zaczep z tyłu traktora (jak kosiarka): narzędzie wisi na oczku zaczepu
function mountRearImplement(obj) {
  scene.remove(obj);
  tractor.add(obj);
  obj.position.set(0, 0, -TRACTOR_HITCH_DIST);
  obj.rotation.set(0, 0, 0);
  obj.userData.stand.visible = false;
}
function dismountRearImplement(obj, h, yaw) {
  tractor.remove(obj);
  scene.add(obj);
  obj.position.set(h.x, 0, h.z);
  obj.rotation.set(0, yaw, 0);
  obj.userData.stand.visible = true;
}

function attachTedder() {
  if (hayHitchBlocked()) return;
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - tedder.position.x, h.z - tedder.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej pająka!');
    return;
  }
  // za pierwszym razem rysowanie P / p — dopiero potem następuje podpięcie
  openLetterTask('Pająk do siana', 'P', 'p', doAttachTedder);
}

function doAttachTedder() {
  mountRearImplement(tedder);
  clearDeviceCells('tedder');
  tedderArrow.visible = false;
  tedderPhase = 'attached';
  tedderRaised = true;   // w transporcie pająk wisi ok. 1 m nad ziemią
  tedderLift = 0;
  lastTedHint = '';
  hideHint();
  tedStage = 'tedding';   // bez okienka — od razu na łąkę
  tedTarget = Math.max(1, grassCutCount);   // 100% = cała trawa skoszona do tej pory
}

function toggleTedderLift() {
  if (!gameActive || tedderPhase !== 'attached') return;
  tedderRaised = !tedderRaised;
}

// swobodne podpinanie / odpinanie (jak kosiarka) — bez ponownego rysowania liter
function freeDetachTedder() {
  closeWindrow(true);
  const h = tractorHitchPoint(), yaw = tractor.rotation.y;
  dismountRearImplement(tedder, h, yaw);
  setDeviceCells('tedder', makeDeviceCells(h.x, h.z, yaw, -2.45, 2.45, -2.3, -0.6, 0.55));
  tedderPhase = 'detached';
}

function freeHitchTedder() {
  if (hayHitchBlocked()) return;
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - tedder.position.x, h.z - tedder.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej pająka!');
    return;
  }
  mountRearImplement(tedder);
  clearDeviceCells('tedder');
  tedderPhase = 'attached';
  tedderRaised = true;
  tedderLift = 0;
}

function onTedderKey() {
  if (!gameActive) return;
  if (tedderPhase === 'awaiting') attachTedder();
  else if (tedderPhase === 'attached' && tedStage === 'return') parkTedder();
  else if (tedderPhase === 'attached' && tedStage === 'tedding') freeDetachTedder();
  else if (tedderPhase === 'detached') freeHitchTedder();
}

// Klawisz P obsługuje i przyczepkę, i pająka — pająk ma pierwszeństwo, gdy jest „w grze” i w zasięgu.
function tedderConsumesP() {
  if (tedderPhase === 'attached') return true;
  if (tedderPhase !== 'awaiting' && tedderPhase !== 'detached') return false;
  if (trailerPhase === 'hitched') return false;     // najpierw P ma odpiąć przyczepkę
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - tedder.position.x, h.z - tedder.position.z) <= HITCH_RANGE) return true;
  // poza zasięgiem: komunikat „Cofnij bliżej pająka”, chyba że gracz stoi przy odstawionej przyczepce
  const nearTrailer = trailerPhase === 'parked' && Math.hypot(h.x - trailer.position.x, h.z - trailer.position.z) <= HITCH_RANGE;
  return tedderPhase === 'awaiting' && !nearTrailer;
}
function onPKey() {
  if (!gameActive) return;
  if (hayConsumesP()) onHayKey();           // przyczepa na siano (ostatnie zadanie)
  else if (tedderConsumesP()) onTedderKey(); else onHitchKey();
}

// Czy pająk stoi na zielonym polu (zaczep w okolicach dawnego miejsca, kierunek zbliżony)?
function tedderParkOk() {
  const h = tractorHitchPoint();
  let dy = tractor.rotation.y - TEDDER_START.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return Math.abs(h.x - TEDDER_START.x) < 2.5 && Math.abs(h.z - (TEDDER_START.z + 1.2)) < 3.0 && Math.abs(dy) < 0.9;
}

function parkTedder() {
  if (!tedderParkOk()) {
    showSpeech('Agnieszka: Odstaw pająka na zielonym polu!');
    return;
  }
  closeWindrow(true);
  const h = tractorHitchPoint(), yaw = tractor.rotation.y;
  dismountRearImplement(tedder, h, yaw);
  setDeviceCells('tedder', makeDeviceCells(h.x, h.z, yaw, -2.45, 2.45, -2.3, -0.6, 0.55));
  tedderPhase = 'parked';
  tedStage = 'done';
  tedderField.visible = false;
  hideHint();
  // zadanie zaliczone → zapowiedź prasy kostkującej (ZADANIE 6); koniec gry dopiero po odstawieniu prasy
  setTimeout(() => {
    if (tedderPhase !== 'parked' || balerPhase !== 'idle') return;
    showDialogueModal(['Agnieszka: Pojedź po prasę kostkującą.'], startBalerPhase);
  }, 1200);
}

// Spacja opuszcza / podnosi pająka (tylko gdy nie trwa okienko dialogowe)
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (e.repeat || dialogueActive) return;
  if (tedderPhase === 'attached' && gameActive) {
    e.preventDefault();
    toggleTedderLift();
  }
});

function setTedHint(text, button, label, ready) {
  const key = text + '|' + button + '|' + label + '|' + ready;
  if (key === lastTedHint) return;
  lastTedHint = key;
  setHint(text, button, ready, label);
}

function updateTedder(dt) {
  if (tedderPhase === 'awaiting') {
    const h = tractorHitchPoint();
    const near = Math.hypot(h.x - tedder.position.x, h.z - tedder.position.z) <= HITCH_RANGE;
    setHint(near ? 'Naciśnij P, aby podpiąć pająka' : 'Cofnij do pająka (przy garażu) i naciśnij P', true, near, 'P');
    tedderArrow.position.y = TEDDER_ARROW_BASE_Y + 0.7 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
    return;
  }
  if (tedderPhase === 'detached') {   // odpięty w trakcie pracy — zdejmij stary pasek postępu
    if (lastTedHint) { hideHint(); lastTedHint = ''; }
    return;
  }
  if (tedderPhase !== 'attached') return;

  // płynne podnoszenie / opuszczanie pająka
  const target = tedderRaised ? TEDDER_LIFT : 0;
  tedderLift += (target - tedderLift) * Math.min(1, dt * 7);
  tedder.position.y = tedderLift;
  tedder.rotation.x = -(tedderLift / TEDDER_LIFT) * 0.1;
  const lowered = tedderLift < 0.12;
  const working = lowered && (tedStage === 'tedding' || tedStage === 'return');

  if (lowered) {   // wirniki kręcą się w przeciwne strony
    tedder.userData.rotors[0].rotation.y += dt * 14;
    tedder.userData.rotors[1].rotation.y -= dt * 14;
  }
  // praca tylko przy opuszczonym narzędziu; po podniesieniu kończymy bieżący wał
  if (working) tedderBuildWindrows(tedUnderTedder());
  else if (hayBuild.cur || hayBuild.pending) closeWindrow(true);

  if (tedStage === 'tedding') {
    const ratio = grassHayCount / tedTarget;
    const pct = Math.min(100, Math.floor(ratio * 100));
    if (tedderRaised && grassHayCount === 0) {
      setTedHint('Na łące naciśnij SPACJĘ, aby opuścić pająka', true, 'SPACJA', false);
    } else if (tedderRaised) {
      setTedHint('Przewracanie wstrzymane (' + pct + '%) — SPACJA opuszcza pająka', true, 'SPACJA', false);
    } else {
      setTedHint('Przewracanie siana: ' + pct + '%   (SPACJA podnosi pająka)', true, 'SPACJA', false);
    }
    if (ratio >= TEDDER_DONE_RATIO) {
      tedStage = 'finishing';
      closeWindrow(true);
      hideHint();
      lastTedHint = '';
      showDialogueModal(['Agnieszka: Dobra robota. Odstaw pająka.'], () => {
        tedStage = 'return';
        tedderField.visible = true;
      });
    }
    return;
  }

  if (tedStage === 'return') {
    const ok = tedderParkOk();
    if (!tedderRaised) setTedHint('Podnieś pająka SPACJĄ i odstaw go na swoje miejsce', true, 'SPACJA', false);
    else if (ok) setTedHint('Naciśnij P, aby odstawić pająka', true, 'P', true);
    else setTedHint('Odstaw pająka na zielonym polu przy garażu i naciśnij P', true, 'P', false);
    const now = performance.now() / 1000;
    tedderField.userData.fill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
    tedderField.userData.arrow.position.y = 6.0 + 0.5 * Math.abs(Math.sin(now * 3.2));
  }
}

// ============================================================================
// ZADANIE 6: prasa kostkująca (holowana na zaczepie jak przyczepka, klawisz Y)
//   1) po odstawieniu pająka Agnieszka zapowiada kostki siana,
//   2) prasa stoi obok przyczepki, po PRZECIWNEJ stronie niż bus (bus stoi na wschodzie,
//      prasa na zachodzie) — trzeba do niej wycofać i nacisnąć Y
//      (za pierwszym razem rysowanie liter Y / y, tak jak przy innych narzędziach),
//   3) po podpięciu: „Ruszajmy na łąkę.”, a po wjeździe na łąkę okno z instrukcją,
//   4) jazda po wałach siana zbiera je podbieraczem; za prasą wypadają kostki
//      (każda to osobny obiekt w BaleStore — pod przyszłe zbieranie / ładowanie / sprzedaż),
//   5) gdy ≥ 95% siana jest sprasowane → Agnieszka każe odstawić prasę,
//   6) odstawienie na zielonym polu → zadanie zaliczone → ekran końcowy gry.
// Prasa korzysta z istniejącego systemu przyczepki: ta sama geometria zaczepu i osi
// (TRAILER_AXLE_DIST), ta sama kinematyka holowania i kolizje (towImplement),
// te same pomocnicze elementy (openLetterTask, makeDeviceCells / setDeviceCells,
// createFieldMarker, tractorHitchPoint, system podpowiedzi setHint, swobodne podpinanie).
// ============================================================================
const BALER_START = { x: -137.2, z: -20.5, yaw: 0 };   // oczko zaczepu: 3,7 m na zachód od przyczepki (bus jest po jej wschodniej stronie)
const BALER_CENTER_LOCAL_Z = -2.4;     // środek korpusu na osi -Z od oczka zaczepu
const BALER_SPOT = { x: BALER_START.x, z: BALER_START.z + BALER_CENTER_LOCAL_Z };   // środek zielonego pola odstawiania
const BALER_PICKUP_Z = -1.9;           // środek podbieracza (przed osią kół)
const BALER_PICKUP_HALF_W = 0.95;      // podbieracz zbiera pas szeroki na 1,9 m
const BALER_PICKUP_HALF_D = 0.6;       // ... i głęboki na 1,2 m
const BALER_CHUTE_Z = -4.55;           // koniec rynny wyrzutu kostek
const BALER_BALE_Z = -5.3;             // tu (za rynną) ląduje środek kostki
const BALER_DONE_RATIO = 0.95;         // tyle siana musi zostać sprasowane
const BALE_TARGET_COUNT = 48;          // z całego siana powstanie ok. tylu kostek (2× więcej, mniejsze kostki w sensie masy)
const BALE_MIN_GAP = 1.2;              // minimalny odstęp między kostkami na łące (m)
const BALE_LEN = 1.0, BALE_W = 0.6, BALE_H = 0.5;   // wymiary kostki (długość wzdłuż kierunku jazdy)

const BALER_CIRCLES = [].concat(circleGrid([-0.7, 0.7], [-1.8, -2.8, -3.8], 0.55), circleGrid([0], [-2.3, -3.3, -4.3, -4.85], 0.6));
const BALER_CFG = { circles: BALER_CIRCLES };

function createBaler() {
  const g = new THREE.Group();
  const green = toonMat(0x367C2B);
  const greenDark = toonMat(0x275A1F);
  const yellow = toonMat(0xF2C300);
  const steel = toonMat(0x8A9096);
  const dark = toonMat(0x3A3F44);
  const tireMat = toonMat(0x1E1E1E);
  const tineMat = toonMat(0xE2C93C);
  const lightRed = toonMat(0xC0392B);
  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  // dyszel w kształcie litery A + oczko zaczepu (jak w przyczepce — te same wymiary zaczepu)
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 0.6, 0.66, -1.55), new THREE.Vector3(0, 0.62, -0.12), 0.045, dark));
  });
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 14), dark);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.62, -0.05);
  g.add(eye);
  // rama i komora prasowania (zielona, z żółtym pasem)
  box(1.2, 0.1, 3.0, 0, 0.62, -3.05, dark);
  box(1.4, 0.8, 1.9, 0, 1.1, -3.45, green);
  box(1.46, 0.06, 1.96, 0, 1.52, -3.45, greenDark);
  [-1, 1].forEach((sx) => box(0.03, 0.14, 1.9, sx * 0.71, 1.12, -3.45, yellow));
  // gardziel podająca + osłona podbieracza
  box(1.2, 0.5, 0.9, 0, 0.92, -2.2, green);
  box(1.5, 0.05, 0.7, 0, 0.78, -1.85, greenDark);
  // skrzynka wiązadła na górze
  box(0.5, 0.28, 0.5, 0.25, 1.69, -3.3, dark);
  box(0.3, 0.06, 0.3, 0.25, 1.85, -3.3, yellow);
  // podbieracz: obrotowy bęben z rzędami żółtych palców
  const pickup = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.7, 12), steel);
  drum.rotation.z = Math.PI / 2;
  pickup.add(drum);
  for (let row = 0; row < 5; row++) {
    const x = -0.72 + row * 0.36;
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), tineMat);
      tine.position.set(x, Math.sin(a) * 0.27, Math.cos(a) * 0.27);
      tine.rotation.x = Math.PI / 2 - a;      // palec skierowany promieniście od osi bębna
      pickup.add(tine);
    }
  }
  pickup.position.set(0, 0.4, BALER_PICKUP_Z + 0.05);
  g.add(pickup);
  [-1, 1].forEach((sx) => box(0.05, 0.4, 0.55, sx * 0.93, 0.5, BALER_PICKUP_Z, greenDark));   // płyty boczne podbieracza
  // rynna wyrzutu kostek (pochylona ku tyłowi)
  const chute = box(0.8, 0.04, 0.5, 0, 0.82, -4.65, steel);
  chute.rotation.x = -0.3;
  [-1, 1].forEach((sx) => box(0.04, 0.14, 0.5, sx * 0.4, 0.9, -4.65, dark));
  [-1, 1].forEach((sx) => box(0.14, 0.1, 0.05, sx * 0.55, 0.95, -4.42, lightRed));   // światła tylne
  // oś i koła (obracane przez towImplement — grupa userData.wheels, promień 0,5 jak w przyczepce)
  const axleZ = -TRAILER_AXLE_DIST;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), dark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 0.5, axleZ);
  g.add(axle);
  const wheels = [];
  [-1, 1].forEach((sx) => {
    const wg = new THREE.Group();
    wg.position.set(sx * 0.95, 0.5, axleZ);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.22, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.24, 10), yellow);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.08), dark);
    wg.add(bolt);
    g.add(wg);
    wheels.push(wg);
    box(0.3, 0.05, 1.15, sx * 0.95, 1.04, axleZ, dark);   // błotnik
  });
  // podpórka (kółko podporowe) — widoczna tylko gdy prasa stoi odpięta
  const stand = new THREE.Group();
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), dark);
  leg.position.set(0, 0.32, -0.85);
  stand.add(leg);
  const jockey = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), tireMat);
  jockey.rotation.z = Math.PI / 2;
  jockey.position.set(0, 0.1, -0.85);
  stand.add(jockey);
  g.add(stand);
  g.userData.wheels = wheels;
  g.userData.stand = stand;
  g.userData.pickup = pickup;
  return g;
}

const baler = createBaler();
scene.add(baler);
const balerAxle = { x: 0, z: 0 };
const balerTow = { lastDepth: 0, blockTime: 0, grace: 0 };
let balerPhase = 'idle';   // 'idle' | 'awaiting' | 'attached' | 'detached' | 'parked'
let balerStage = null;     // 'intro' | 'toMeadow' | 'baling' | 'finishing' | 'return' | 'done'
let balerTargetKg = 0;     // ile siana (kg) leżało w wałach na starcie prasowania (100%)
let balerCollectedKg = 0;  // ile już sprasowano
let balerChamberKg = 0;    // masa siana w komorze (do następnej kostki)
let balerBaleKg = 1;       // masa jednej kostki
let balerPending = 0;      // kostki gotowe, czekające na wyrzut (wypadają co BALE_MIN_GAP metrów jazdy)
let balerLastDrop = null;  // gdzie wypadła ostatnia kostka
let lastBalHint = '';

// zielone pole, na którym trzeba odstawić prasę (to samo miejsce, z którego ją zabrano)
const balerField = createFieldMarker(6.9, 10.8);   // pole powiększone o 50% (było 4,6 x 7,2)
balerField.position.set(BALER_SPOT.x, 0, BALER_SPOT.z);
balerField.visible = false;
scene.add(balerField);
const balerArrow = mowerArrow.clone();     // ta sama strzałka co przy kosiarce i pająku
balerArrow.visible = false;
scene.add(balerArrow);

// ---------- Kostki siana — każda kostka to OSOBNY obiekt (BaleStore) ----------
//   { id, state: 'ground' | 'loaded' | 'sold', kg, x, z, yaw, mesh, drop }
//   state 'ground' = leży na łące; 'loaded' / 'sold' są zarezerwowane pod przyszłe funkcje
//   (ładowanie na przyczepkę, sprzedaż). Zbieranie: BaleStore.findNear(x, z, r).
const baleGeo = new THREE.BoxGeometry(BALE_W, BALE_H, BALE_LEN);
const baleStrapGeo = new THREE.BoxGeometry(BALE_W + 0.03, BALE_H + 0.03, 0.035);
const baleMats = [0xD8B84E, 0xCDA93F, 0xE0C25A].map((c) => toonMat(c));
const baleStrapMat = toonMat(0x6B4A22);

const BaleStore = {
  bales: [],
  nextId: 1,
  // tworzy kostkę (siatka + dwa sznurki) i dodaje ją do sceny; zwraca obiekt kostki
  add(x, z, yaw, kg) {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(baleGeo, baleMats[this.nextId % baleMats.length]);
    body.castShadow = true;
    body.receiveShadow = true;
    mesh.add(body);
    [-0.25, 0.25].forEach((dz) => {
      const strap = new THREE.Mesh(baleStrapGeo, baleStrapMat);
      strap.position.z = dz;
      mesh.add(strap);
    });
    mesh.position.set(x, BALE_H / 2, z);
    mesh.rotation.y = yaw;
    scene.add(mesh);
    const bale = { id: this.nextId++, state: 'ground', kg, x, z, yaw, mesh, drop: null };
    this.bales.push(bale);
    return bale;
  },
  // kostki leżące na ziemi w promieniu radius od punktu (pod przyszłe zbieranie)
  findNear(x, z, radius) {
    return this.bales.filter((b) => b.state === 'ground' && Math.hypot(b.x - x, b.z - z) <= radius);
  },
  clear() {
    this.bales.forEach((b) => { if (b.mesh.parent) b.mesh.parent.remove(b.mesh); });
    this.bales.length = 0;
    this.nextId = 1;
  }
};
window.BaleStore = BaleStore;
let balerDrops = [];   // kostki w trakcie wypadania z rynny (animacja)

// kostka wypada z rynny i ląduje za prasą; instant — od razu leży na ziemi (bez animacji)
function dropBale(end, instant) {
  const yaw = baler.rotation.y + (Math.random() - 0.5) * 0.12;
  const bale = BaleStore.add(end.x, end.z, yaw, balerBaleKg);
  balerLastDrop = { x: end.x, z: end.z };
  if (instant) return bale;
  const s = localPointOf(baler, BALER_CHUTE_Z);
  bale.mesh.position.set(s.x, 0.85, s.z);
  bale.drop = { t: 0, x0: s.x, y0: 0.85, z0: s.z };
  balerDrops.push(bale);
  return bale;
}

function updateBaleDrops(dt) {
  for (let i = balerDrops.length - 1; i >= 0; i--) {
    const b = balerDrops[i], d = b.drop;
    d.t += dt / 0.45;
    const k = Math.min(1, d.t);
    b.mesh.position.set(d.x0 + (b.x - d.x0) * k, d.y0 + (BALE_H / 2 - d.y0) * k * k, d.z0 + (b.z - d.z0) * k);
    if (k >= 1) { b.drop = null; balerDrops.splice(i, 1); }
  }
}

// ---------- Zbieranie siana podbieraczem ----------
// Zdejmuje z wałów bryły leżące pod podbieraczem; zwraca zebraną masę (kg).
function balerPickUp() {
  const yaw = baler.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  const p = localPointOf(baler, BALER_PICKUP_Z);
  let kg = 0;
  HayStore.findNear(p.x, p.z, 2.5).forEach((w) => {
    for (let k = w.lumps.length - 1; k >= 0; k--) {
      const idx = w.lumps[k];
      const dx = hayLumpXZ[idx * 2] - p.x, dz = hayLumpXZ[idx * 2 + 1] - p.z;
      const lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;   // bryła w układzie prasy
      if (Math.abs(lx) <= BALER_PICKUP_HALF_W && Math.abs(lz) <= BALER_PICKUP_HALF_D) kg += HayStore.pickLump(w, k);
    }
  });
  return kg;
}

// ile siana (kg) leży łącznie w gotowych wałach — to jest 100% zadania
function hayKgInWindrows() {
  let kg = 0;
  HayStore.windrows.forEach((w) => {
    if (w.state === 'ready') w.lumps.forEach((idx) => { kg += hayLumpKg[idx]; });
  });
  return kg;
}

// ---------- Etapy zadania ----------
function resetBalerTask() {
  clearDeviceCells('baler');
  baler.position.set(BALER_START.x, 0, BALER_START.z);
  baler.rotation.set(0, BALER_START.yaw, 0);
  baler.userData.stand.visible = true;
  baler.userData.wheels.forEach((w) => { w.rotation.x = 0; });
  baler.userData.pickup.rotation.x = 0;
  setDeviceCells('baler', makeDeviceCells(BALER_START.x, BALER_START.z, BALER_START.yaw, -1.25, 1.25, -4.6, -0.6, 0.55));
  resetTowState(balerTow);
  balerPhase = 'idle';
  balerStage = null;
  balerTargetKg = 0; balerCollectedKg = 0; balerChamberKg = 0; balerBaleKg = 1;
  balerPending = 0; balerLastDrop = null; balerDrops = [];
  lastBalHint = '';
  BaleStore.clear();
  balerField.visible = false;
  balerArrow.visible = false;
  balerArrow.position.set(BALER_START.x, 5.6, BALER_START.z - 2.0);
}

function startBalerPhase() {
  balerPhase = 'awaiting';
  balerStage = 'intro';
  balerArrow.visible = true;
  setHint('Cofnij do prasy i naciśnij Y', true, false, 'Y');
}

// przypina prasę do zaczepu traktora: ustawia ją prosto za nim (tak jak przyczepkę)
function hitchBalerToTractor() {
  const h = tractorHitchPoint(), yaw = tractor.rotation.y;
  baler.position.set(h.x, 0, h.z);
  baler.rotation.y = yaw;
  balerAxle.x = h.x - Math.sin(yaw) * TRAILER_AXLE_DIST;
  balerAxle.z = h.z - Math.cos(yaw) * TRAILER_AXLE_DIST;
  baler.userData.stand.visible = false;
  clearDeviceCells('baler');
  resetTowState(balerTow);
  balerPhase = 'attached';
}

// false (+ komunikat) gdy zaczep zajmuje inne narzędzie albo prasa jest za daleko
function balerCanHitch() {
  if (hayHitchBlocked()) return false;
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return false; }
  if (mowerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij kosiarkę (K)!'); return false; }
  if (tedderPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij pająka (P)!'); return false; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - baler.position.x, h.z - baler.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej prasy!');
    return false;
  }
  return true;
}

function attachBaler() {
  if (!balerCanHitch()) return;
  // za pierwszym razem rysowanie Y / y — dopiero potem następuje podpięcie
  // (nazwa „prasa” nie zaczyna się na Y, więc własny tytuł zamiast „… zaczyna się na literę …”)
  openLetterTask('Prasa kostkująca', 'Y', 'y', doAttachBaler, 'Aby podpiąć prasę kostkującą, narysuj literę „Y”.');
}

function doAttachBaler() {
  hitchBalerToTractor();
  balerArrow.visible = false;
  lastBalHint = '';
  hideHint();
  balerStage = 'toMeadow';   // bez okienka — wystarczy podpowiedź „Zawieź prasę na łąkę”
}

// swobodne odpinanie / podpinanie (jak przyczepka) — bez ponownego rysowania liter
function freeDetachBaler() {
  baler.userData.stand.visible = true;
  setDeviceCells('baler', makeDeviceCells(baler.position.x, baler.position.z, baler.rotation.y, -1.25, 1.25, -4.6, -0.6, 0.55));
  balerPhase = 'detached';
}

function freeHitchBaler() {
  if (!balerCanHitch()) return;
  hitchBalerToTractor();
}

function onBalerKey() {
  if (!gameActive) return;
  if (balerPhase === 'awaiting') attachBaler();
  else if (balerPhase === 'attached' && balerStage === 'return') parkBaler();
  else if (balerPhase === 'attached' && (balerStage === 'toMeadow' || balerStage === 'baling')) freeDetachBaler();
  else if (balerPhase === 'detached') freeHitchBaler();
}

// Czy prasa stoi na zielonym polu (środek korpusu w okolicy dawnego miejsca, kierunek zbliżony)?
function balerParkOk() {
  const c = localPointOf(baler, BALER_CENTER_LOCAL_Z);
  return Math.abs(c.x - BALER_SPOT.x) < 2.85 && Math.abs(c.z - BALER_SPOT.z) < 4.2 && angDiff(baler.rotation.y, BALER_START.yaw) < 0.7;
}

function parkBaler() {
  if (!balerParkOk()) {
    showSpeech('Agnieszka: Odstaw prasę na zielonym polu, tam skąd ją zabrałeś!');
    return;
  }
  freeDetachBaler();      // prasa zostaje tam, gdzie stoi (bez teleportu), z kolizją i podpórką
  balerPhase = 'parked';
  balerStage = 'done';
  balerField.visible = false;
  lastBalHint = '';
  hideHint();
  // zadanie zaliczone → pojawia się dziadek przy przyczepie na siano i zaczyna się zbieranie kostek
  spawnGrandpa();
  setTimeout(() => {
    if (balerPhase !== 'parked') return;
    showDialogueModal(['Agnieszka: Kostki leżą na łące. Podepnij przyczepę na siano, a pomocnik rolniczy pomoże je pozbierać.'], startHayPhase);
  }, 900);
}

function setBalHint(text, button, label, ready) {
  const key = text + '|' + button + '|' + label + '|' + ready;
  if (key === lastBalHint) return;
  lastBalHint = key;
  setHint(text, button, ready, label);
}

// łąka: pole z trawą pomniejszone o 2 m marginesu — tu zaczyna się prasowanie
function tractorInMeadow() {
  const x = tractor.position.x, z = tractor.position.z;
  return x > MEADOW_GRASS.x1 + 2 && x < MEADOW_GRASS.x2 - 2 && z > MEADOW_GRASS.z1 + 2 && z < MEADOW_GRASS.z2 - 2;
}

function beginBaling() {
  balerStage = 'baling';
  balerTargetKg = hayKgInWindrows();                       // 100% = całe siano leżące w wałach
  balerBaleKg = Math.max(0.05, balerTargetKg / BALE_TARGET_COUNT);
  balerCollectedKg = 0; balerChamberKg = 0; balerPending = 0; balerLastDrop = null;
  lastBalHint = '';
}

// wypuszcza oczekującą kostkę, jeśli od poprzedniej prasa przejechała dość daleko (rozsądne odstępy)
function tryDropBale() {
  const end = localPointOf(baler, BALER_BALE_Z);
  if (balerLastDrop && Math.hypot(end.x - balerLastDrop.x, end.z - balerLastDrop.z) < BALE_MIN_GAP) return;
  dropBale(end, false);
  balerPending--;
}

// wolne miejsce za prasą: najpierw wzdłuż osi (co 0,7 m), potem obok niej (co 1 m w bok) —
// co najmniej 1,3 m od innych kostek; gdy wszystko zajęte, bierze miejsce najdalsze od innych
function freeSpotBehindBaler() {
  const yaw = baler.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  let best = null, bestD = -1;
  for (const lx of [0, 1, -1, 2, -2]) {
    for (let k = 0; k < 14; k++) {
      const lz = BALER_BALE_Z - k * 0.7;
      const p = { x: baler.position.x + lx * cs + lz * sn, z: baler.position.z - lx * sn + lz * cs };
      const d = BaleStore.bales.reduce((m, b) => Math.min(m, Math.hypot(b.x - p.x, b.z - p.z)), 99);
      if (d >= 1.3) return p;
      if (d > bestD) { bestD = d; best = p; }
    }
  }
  return best;
}

// ≥ 95% siana sprasowane: reszta z komory też zamienia się w kostki, które od razu lądują w odstępach
function finishBaling() {
  balerStage = 'finishing';
  if (balerChamberKg > balerBaleKg * 0.25) { balerPending++; balerChamberKg = 0; }   // niepełna, ostatnia kostka
  while (balerPending > 0) {
    dropBale(freeSpotBehindBaler(), true);
    balerPending--;
  }
  lastBalHint = '';
  hideHint();
  showDialogueModal(['Agnieszka: Świetna robota! Odstaw prasę na miejsce.'], () => {
    balerStage = 'return';
    balerField.visible = true;
  });
}

// zbieranie siana podbieraczem + wypadanie kostek (działa w trakcie prasowania i po osiągnięciu 95%)
function balerPressStep() {
  const picked = balerPickUp();
  if (picked > 0) {
    balerCollectedKg += picked;
    balerChamberKg += picked;
    while (balerChamberKg >= balerBaleKg) { balerChamberKg -= balerBaleKg; balerPending++; }
  }
  if (balerPending > 0) tryDropBale();
}

function updateBaler(dt, prev) {
  updateBaleDrops(dt);
  if (balerPhase === 'awaiting') {
    const h = tractorHitchPoint();
    const near = Math.hypot(h.x - baler.position.x, h.z - baler.position.z) <= HITCH_RANGE;
    setHint(near ? 'Naciśnij Y, aby podpiąć prasę' : 'Cofnij do prasy i naciśnij Y', true, near, 'Y');
    balerArrow.position.y = 5.6 + 0.5 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
    return;
  }
  if (balerPhase === 'detached') {   // odpięta w trakcie pracy — zdejmij stary pasek postępu
    if (lastBalHint) { hideHint(); lastBalHint = ''; }
    return;
  }
  if (balerPhase !== 'attached') return;

  // ruch prasy: wspólna kinematyka holowania z przyczepką
  towImplement(baler, balerAxle, balerTow, dt, prev, BALER_CFG);
  baler.userData.pickup.rotation.x += speed * dt * 2.5;   // podbieracz kręci się razem z jazdą

  if (balerStage === 'toMeadow') {
    setBalHint('Zawieź prasę na łąkę', false, '', false);
    if (tractorInMeadow()) {
      lastBalHint = '';
      hideHint();
      beginBaling();   // bez okienka — gracz sam domyśla się, że ma najeżdżać na wały siana
    }
    return;
  }

  if (balerStage === 'baling') {
    balerPressStep();
    const ratio = balerTargetKg > 1e-6 ? balerCollectedKg / balerTargetKg : 1;
    const pct = Math.min(100, Math.floor(ratio * 100));
    setBalHint('Prasowanie siana: ' + pct + '%   (kostki: ' + BaleStore.bales.length + ')', false, '', false);
    if (ratio >= BALER_DONE_RATIO) finishBaling();
    return;
  }

  if (balerStage === 'return') {
    balerPressStep();   // po 95% widok jest już normalny, ale prasowanie siana nadal działa
    const ok = balerParkOk();
    setBalHint(ok ? 'Naciśnij Y, aby odstawić prasę' : 'Odstaw prasę na zielonym polu obok przyczepki i naciśnij Y', true, 'Y', ok);
    const now = performance.now() / 1000;
    balerField.userData.fill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
    balerField.userData.arrow.position.y = 6.0 + 0.5 * Math.abs(Math.sin(now * 3.2));
  }
}

// ============================================================================
// ZADANIE 7: ZBIERANIE SIANA (przyczepa na siano + dziadek z widłami)
//   1) po odstawieniu prasy przy przyczepie na siano pojawia się dziadek,
//   2) gracz cofa do przyczepy (stoi obok kosiarki, po przeciwnej stronie niż garaż 1)
//      i podpina ją klawiszem P — bez rysowania liter,
//   3) z przyczepą traktor jedzie wolno (limit prędkości), a dziadek idzie obok niej,
//   4) na łące gracz podjeżdża pod kostki, a dziadek (bez żadnej „sztucznej inteligencji”)
//      podchodzi do najbliższej kostki w zasięgu, nabija ją na widły i przerzuca na przyczepę,
//      gdzie kostki same układają się równo, warstwa po warstwie,
//   5) gdy wszystkie kostki są na przyczepie → odstawienie jej na zielonym polu (P) → koniec gry.
// ============================================================================
const HAY_START = { x: -143.3, z: 20.6, yaw: Math.PI };   // oczko zaczepu; korpus ciągnie się na północ, w stronę żywopłotu
const HAY_AXLE_DIST = 3.05;                  // zaczep → środek zestawu osi (tandem)
const HAY_CENTER_LOCAL_Z = -3.3;             // środek skrzyni na osi -Z od oczka
const HAY_SPOT = {
  x: HAY_START.x + Math.sin(HAY_START.yaw) * HAY_CENTER_LOCAL_Z,
  z: HAY_START.z + Math.cos(HAY_START.yaw) * HAY_CENTER_LOCAL_Z
};
const HAY_CIRCLES = [].concat(circleGrid([-1.0, 1.0], [-1.1, -2.2, -3.3, -4.4, -5.4], 0.62), circleGrid([0], [-1.7, -2.8, -3.9, -5.0], 0.7));
const HAY_CFG = { axleDist: HAY_AXLE_DIST, circles: HAY_CIRCLES };
const HAY_MAX_SPEED = 3.6;                   // maks. prędkość do przodu z przyczepą (m/s) — dziadek idzie pieszo
const HAY_MAX_REVERSE = 2.0;                 // maks. prędkość cofania
const HAY_BED_TOP = 0.95;                    // wysokość podłogi skrzyni
const HAY_PER_LAYER = 12;                    // 3 kostki w poprzek × 4 wzdłuż
const GRANDPA_SCALE = 1.15;                  // wielkość dziadka (1,15 = +15%)
const GRANDPA_WALK = 6.5;                    // maks. prędkość marszu dziadka (m/s) — z zapasem względem traktora
const GRANDPA_REACH = 10.5;                  // do tylu metrów od środka przyczepy dziadek sięga po kostkę

function createHayTrailer() {
  const g = new THREE.Group();
  const green = toonMat(0x367C2B);       // zieleń John Deere
  const greenDark = toonMat(0x275A20);
  const yellow = toonMat(0xFFDE00);      // żółć John Deere
  const yellowDark = toonMat(0xD9B800);
  const tireMat = toonMat(0x1E1E1E);
  const steel = toonMat(0x5E6469);
  const lightRed = toonMat(0xC0392B);
  function box(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  const bedW = 2.2, bedLen = 4.8, bedZ = -3.3;   // skrzynia: z = -0.9 … -5.7

  // rama: dwie podłużnice i poprzeczki
  [-0.75, 0.75].forEach((sx) => box(0.12, 0.16, 5.0, sx, 0.72, bedZ, yellowDark));
  [-1.2, -2.4, -3.6, -4.8].forEach((z) => box(1.7, 0.1, 0.12, 0, 0.76, z, yellowDark));
  // podłoga
  box(bedW, 0.08, bedLen, 0, 0.91, bedZ, greenDark);
  // niskie burty boczne + żółta listwa + słupki
  [-1, 1].forEach((sx) => {
    box(0.06, 0.42, bedLen, sx * (bedW / 2), 1.16, bedZ, green);
    box(0.1, 0.06, bedLen + 0.06, sx * (bedW / 2), 1.4, bedZ, yellow);
    [-0.95, -2.1, -3.3, -4.5, -5.65].forEach((z) => box(0.09, 0.5, 0.08, sx * (bedW / 2 + 0.03), 1.18, z, yellowDark));
  });
  // wyższa ścianka przednia (zatrzymuje kostki) i niska klapa tylna
  box(bedW, 0.9, 0.06, 0, 1.4, -0.9, green);
  box(bedW + 0.06, 0.07, 0.1, 0, 1.88, -0.9, yellow);
  box(bedW, 0.42, 0.06, 0, 1.16, -5.7, green);
  box(bedW + 0.06, 0.06, 0.1, 0, 1.4, -5.7, yellow);

  // dyszel w kształcie litery A + oczko zaczepu
  [-1, 1].forEach((sx) => {
    g.add(strutBetween(new THREE.Vector3(sx * 0.55, 0.72, -0.95), new THREE.Vector3(0, 0.64, -0.08), 0.05, yellowDark));
  });
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 14), steel);
  eye.rotation.x = Math.PI / 2;
  eye.position.set(0, 0.62, -0.05);
  g.add(eye);

  // dwie osie (tandem) i cztery koła — grupy obracane wokół osi X przy jeździe
  const wheels = [];
  [-2.4, -3.7].forEach((az) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 8), steel);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.55, az);
    g.add(axle);
    [-1, 1].forEach((sx) => {
      const wg = new THREE.Group();
      wg.position.set(sx * 1.35, 0.55, az);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 20), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wg.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.32, 14), yellow);
      rim.rotation.z = Math.PI / 2;
      wg.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 8), steel);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.07), steel);
      wg.add(bolt);
      g.add(wg);
      wheels.push(wg);
    });
  });
  // błotniki nad kołami (po jednym na burtę)
  [-1, 1].forEach((sx) => {
    box(0.44, 0.06, 2.7, sx * 1.35, 1.22, -3.05, green);
    box(0.46, 0.04, 2.72, sx * 1.35, 1.26, -3.05, yellow);
  });
  // światła tylne
  [-1, 1].forEach((sx) => box(0.14, 0.1, 0.05, sx * 0.9, 1.0, -5.74, lightRed));

  // podpórka — widoczna tylko gdy przyczepa jest odpięta
  const stand = new THREE.Group();
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8), steel);
  leg.position.set(0, 0.34, -0.85);
  stand.add(leg);
  const jockey = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10), tireMat);
  jockey.rotation.z = Math.PI / 2;
  jockey.position.set(0, 0.11, -0.85);
  stand.add(jockey);
  g.add(stand);

  g.userData.wheels = wheels;
  g.userData.wheelR = 0.55;
  g.userData.stand = stand;
  return g;
}

// ---------- Dziadek: dorosły, zielone ubranie, gumofilce, czapka z daszkiem, siwe włosy, widły ----------
function createGrandpa() {
  const g = new THREE.Group();
  const skin = toonMat(0xE8B792);
  const greyHair = toonMat(0x6B4A2B);   // brązowe włosy (pomocnik rolniczy, nie dziadek)
  const jacket = toonMat(0x3F7F3B);
  const trousers = toonMat(0x2F6B33);
  const bootMat = toonMat(0x1C1C1C);
  const capMat = toonMat(0x2E9E3F);
  const wood = toonMat(0x8A6A3A);
  const steel = toonMat(0x9AA0A5);
  function part(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    (parent || g).add(m);
    return m;
  }

  // nogi (obracane w biodrach) — spodnie wpuszczone w gumofilce
  const legs = [];
  [-1, 1].forEach((sx) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.12, 0.84, 0);
    part(new THREE.BoxGeometry(0.17, 0.52, 0.2), trousers, 0, -0.26, 0, leg);
    part(new THREE.BoxGeometry(0.2, 0.4, 0.31), bootMat, 0, -0.64, 0.04, leg);
    g.add(leg);
    legs.push(leg);
  });

  // górna część ciała (pochyla się w biodrach)
  const upper = new THREE.Group();
  upper.position.y = 0.84;
  g.add(upper);
  part(new THREE.BoxGeometry(0.48, 0.6, 0.27), jacket, 0, 0.31, 0, upper);
  part(new THREE.BoxGeometry(0.5, 0.08, 0.29), trousers, 0, 0.04, 0, upper);   // pas
  part(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skin, 0, 0.66, 0, upper);
  const headY = 0.79;
  part(new THREE.SphereGeometry(0.15, 20, 20), skin, 0, headY, 0, upper);
  [-1, 1].forEach((sx) => part(new THREE.SphereGeometry(0.03, 8, 8), skin, sx * 0.148, headY - 0.01, 0, upper));
  // krótkie siwe włosy spod czapki (boki i tył głowy, nie twarz)
  part(new THREE.SphereGeometry(0.16, 20, 20, Math.PI / 2 + 0.9, Math.PI * 2 - 1.8, Math.PI * 0.4, Math.PI * 0.26), greyHair, 0, headY, 0, upper);
  // czapka z daszkiem
  part(new THREE.SphereGeometry(0.165, 20, 20, 0, Math.PI * 2, 0, Math.PI * 0.45), capMat, 0, headY, 0, upper);
  const brim = part(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 20), capMat, 0, headY + 0.035, 0.17, upper);
  brim.scale.set(1, 1, 0.9);

  // ręce (obracane w ramionach); prawa trzyma widły
  function makeArm(sx) {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.29, 0.56, 0);
    part(new THREE.BoxGeometry(0.1, 0.55, 0.1), jacket, 0, -0.27, 0, arm);
    part(new THREE.SphereGeometry(0.06, 10, 10), skin, 0, -0.58, 0, arm);
    upper.add(arm);
    return arm;
  }
  const armL = makeArm(-1), armR = makeArm(1);

  // widły: drewniany trzonek, poprzeczka i trzy zęby
  const fork = new THREE.Group();
  fork.position.set(0, -0.58, 0);
  part(new THREE.CylinderGeometry(0.022, 0.022, 1.1, 8), wood, 0, 0.25, 0, fork);
  part(new THREE.BoxGeometry(0.22, 0.03, 0.03), steel, 0, 0.8, 0, fork);
  [-0.09, 0, 0.09].forEach((x) => part(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 6), steel, x, 0.98, 0, fork));
  armR.add(fork);

  g.scale.setScalar(GRANDPA_SCALE);   // dziadek o 15% większy
  g.userData = { legs, upper, armL, armR, fork };
  return g;
}

const hayTrailer = createHayTrailer();
scene.add(hayTrailer);
const hayAxle = { x: 0, z: 0 };
const hayTow = { lastDepth: 0, blockTime: 0, grace: 0 };
let hayPhase = 'idle';   // 'idle' | 'awaiting' | 'attached' | 'detached' | 'parked'
let hayStage = null;     // 'intro' | 'toMeadow' | 'loading' | 'finishing' | 'return' | 'done'
let lastHayHint = '';
let hayLoaded = 0;       // kostki, które już leżą na przyczepie
let hayNextSlot = 0;     // następne wolne miejsce na przyczepie (rezerwowane przy rzucie)
let hayTotal = 0;        // tyle kostek było do zebrania na starcie etapu
const hayFlights = [];   // kostki w locie z wideł na przyczepę

const hayField = createFieldMarker(3.8, 6.8);
hayField.position.set(HAY_SPOT.x, 0, HAY_SPOT.z);
hayField.visible = false;
scene.add(hayField);
const hayArrow = mowerArrow.clone();
hayArrow.visible = false;
scene.add(hayArrow);

const grandpa = createGrandpa();
grandpa.visible = false;
scene.add(grandpa);
const gp = { phase: 0, walkAmt: 0, yaw: 0, side: 1, task: null, bend: 0, armR: -0.35, fork: 0.25 };

function hayHitchBlocked() {
  if (hayPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij przyczepę na siano (P)!'); return true; }
  return false;
}

// punkt w układzie przyczepy (lx w bok, lz wzdłuż; 0 = oczko zaczepu) → współrzędne świata
function hayLocal(lx, lz) {
  const yaw = hayTrailer.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  return { x: hayTrailer.position.x + lx * cs + lz * sn, z: hayTrailer.position.z - lx * sn + lz * cs };
}

// miejsce nr i na przyczepie: warstwami, 3 w poprzek × 4 wzdłuż; co drugą warstwę przesunięte (równy „mur”)
function haySlotPos(i) {
  const layer = Math.floor(i / HAY_PER_LAYER), k = i % HAY_PER_LAYER;
  const col = k % 3, row = Math.floor(k / 3);
  return new THREE.Vector3(
    (col - 1) * 0.7,
    HAY_BED_TOP + BALE_H / 2 + layer * BALE_H,
    -1.45 - row * 1.1 - (layer % 2 ? 0.25 : 0)
  );
}

function resetHayTask() {
  clearDeviceCells('hay');
  hayTrailer.position.set(HAY_START.x, 0, HAY_START.z);
  hayTrailer.rotation.set(0, HAY_START.yaw, 0);
  hayTrailer.userData.stand.visible = true;
  hayTrailer.userData.wheels.forEach((w) => { w.rotation.x = 0; });
  resetTowState(hayTow);
  setDeviceCells('hay', makeDeviceCells(HAY_START.x, HAY_START.z, HAY_START.yaw, -1.5, 1.5, -5.8, -0.9, 0.55));
  hayPhase = 'idle'; hayStage = null; lastHayHint = '';
  hayLoaded = 0; hayNextSlot = 0; hayTotal = 0;
  hayFlights.length = 0;
  hayField.visible = false;
  hayArrow.visible = false;
  hayArrow.position.set(HAY_START.x, 5.8, HAY_START.z + 3.3);
  grandpa.visible = false;
  gp.task = null; gp.side = 1; gp.walkAmt = 0; gp.phase = 0; gp.bend = 0; gp.armR = -0.35; gp.fork = 0.25;
  grandpa.userData.fork.children.slice().forEach((c) => { if (c.userData && c.userData.isBale) grandpa.userData.fork.remove(c); });
}

// dziadek pojawia się przy przyczepie (po odstawieniu prasy)
function spawnGrandpa() {
  const s = hayLocal(gp.side * GP_STAND_SIDE, -3.3);
  grandpa.position.set(s.x, 0, s.z);
  gp.yaw = hayTrailer.rotation.y - gp.side * Math.PI / 2;
  gp.task = null;
  grandpa.visible = true;
}

function startHayPhase() {
  hayPhase = 'awaiting';
  hayStage = 'intro';
  hayArrow.visible = true;
  lastHayHint = '';
  setHint('Cofnij do przyczepy na siano (obok kosiarki) i naciśnij P', true, false, 'P');
}

// P ma obsługiwać przyczepę na siano: gdy jest podpięta albo gdy stoi w zasięgu zaczepu
function hayConsumesP() {
  if (hayPhase === 'attached') return true;
  if (hayPhase !== 'awaiting' && hayPhase !== 'detached') return false;
  if (trailerPhase === 'hitched') return false;     // najpierw P ma odpiąć zwykłą przyczepkę
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - hayTrailer.position.x, h.z - hayTrailer.position.z) <= HITCH_RANGE) return true;
  const nearTrailer = trailerPhase === 'parked' && Math.hypot(h.x - trailer.position.x, h.z - trailer.position.z) <= HITCH_RANGE;
  return hayPhase === 'awaiting' && !nearTrailer;
}

function hayCanHitch() {
  if (trailerPhase === 'hitched') { showSpeech('Agnieszka: Najpierw odepnij świąteczną przyczepkę (P)!'); return false; }
  if (mowerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij kosiarkę (K)!'); return false; }
  if (tedderPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij pająka (P)!'); return false; }
  if (balerPhase === 'attached') { showSpeech('Agnieszka: Najpierw odepnij prasę (Y)!'); return false; }
  const h = tractorHitchPoint();
  if (Math.hypot(h.x - hayTrailer.position.x, h.z - hayTrailer.position.z) > HITCH_RANGE) {
    showSpeech('Agnieszka: Cofnij bliżej przyczepy na siano!');
    return false;
  }
  return true;
}

function hitchHayToTractor() {
  const h = tractorHitchPoint(), yaw = tractor.rotation.y;
  hayTrailer.position.set(h.x, 0, h.z);
  hayTrailer.rotation.y = yaw;
  hayAxle.x = h.x - Math.sin(yaw) * HAY_AXLE_DIST;
  hayAxle.z = h.z - Math.cos(yaw) * HAY_AXLE_DIST;
  hayTrailer.userData.stand.visible = false;
  clearDeviceCells('hay');
  resetTowState(hayTow);
  hayPhase = 'attached';
}

// pierwsze podpięcie: bez rysowania liter, od razu P
function attachHay() {
  if (!hayCanHitch()) return;
  hitchHayToTractor();
  hayArrow.visible = false;
  lastHayHint = '';
  hideHint();
  hayStage = 'toMeadow';
  showDialogueModal(['Agnieszka: Jedźmy powoli na łąkę, pomocnik rolniczy będzie szedł obok.']);
}

function freeHitchHay() {
  if (!hayCanHitch()) return;
  hitchHayToTractor();
}

function freeDetachHay() {
  hayTrailer.userData.stand.visible = true;
  setDeviceCells('hay', makeDeviceCells(hayTrailer.position.x, hayTrailer.position.z, hayTrailer.rotation.y, -1.5, 1.5, -5.8, -0.9, 0.55));
  hayPhase = 'detached';
}

function hayParkOk() {
  const c = localPointOf(hayTrailer, HAY_CENTER_LOCAL_Z);
  return Math.abs(c.x - HAY_SPOT.x) < 1.6 && Math.abs(c.z - HAY_SPOT.z) < 2.2 && angDiff(hayTrailer.rotation.y, HAY_START.yaw) < 0.55;
}

function parkHay() {
  if (!hayParkOk()) {
    showSpeech('Agnieszka: Odstaw przyczepę na zielonym polu, tam skąd ją zabrałeś!');
    return;
  }
  freeDetachHay();          // przyczepa zostaje tam, gdzie stoi (bez teleportu), z kolizją i podpórką
  hayPhase = 'parked';
  hayStage = 'done';
  hayField.visible = false;
  lastHayHint = '';
  hideHint();
  // dziadek sam podejdzie do przyczepy i zostanie przy niej (patrz updateGrandpa); potem ekran końcowy
  setTimeout(() => {
    if (hayPhase !== 'parked') return;
    gameActive = false;
    triggerVictory('<strong>Siano zebrane, teraz dziadek będzie mógł nakarmić nim konie!<br>Gratulacje, wszystkie prace rolnicze zostały ukończone!</strong>');
  }, 1800);
}

function onHayKey() {
  if (!gameActive) return;
  if (hayPhase === 'awaiting') attachHay();
  else if (hayPhase === 'attached' && hayStage === 'return') parkHay();
  else if (hayPhase === 'attached' && (hayStage === 'toMeadow' || hayStage === 'loading')) freeDetachHay();
  else if (hayPhase === 'detached') freeHitchHay();
}

function setHayHint(text, button, ready) {
  const key = text + '|' + button + '|' + ready;
  if (key === lastHayHint) return;
  lastHayHint = key;
  setHint(text, button, ready, 'P');
}

// ---------- Dziadek: ruch i zbieranie kostek (zero AI — chodzi za przyczepą i robi jedną rzecz) ----------
function turnToward(a, b, k) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * Math.min(1, k);
}
function smooth01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function lerpN(a, b, k) { return a + (b - a) * k; }


// ---- Unikanie kolizji dziadka: przyczepa na siano (prostokąt), traktor i stałe elementy świata ----
const GP_R = 0.45;                                   // promień „ciała” dziadka z widłami
const GP_TR_HW = 1.62, GP_TR_REAR = -6.1, GP_TR_FRONT = -0.9;   // obrys przyczepy (z kołami i błotnikami) w jej układzie
const GP_THROW_SIDE = 3.4;                           // odległość od osi przyczepy, z której dziadek rzuca kostki (widły nie sięgają burty)
const GP_STAND_SIDE = 2.5;                           // odległość od osi przyczepy, gdy idzie obok

function gpTrailerLocal(x, z) {
  const yaw = hayTrailer.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  const dx = x - hayTrailer.position.x, dz = z - hayTrailer.position.z;
  return { lx: dx * cs - dz * sn, lz: dx * sn + dz * cs, sn, cs };
}
// czy punkt (promień r) wchodzi w przyczepę lub traktor
function inVehicleZone(x, z, r) {
  const L = gpTrailerLocal(x, z);
  if (Math.abs(L.lx) < GP_TR_HW + r && L.lz > GP_TR_REAR - r && L.lz < GP_TR_FRONT + r) return true;
  const ty = tractor.rotation.y, tsn = Math.sin(ty), tcs = Math.cos(ty);
  for (const c of TRACTOR_BODY_CIRCLES) {
    const cx = tractor.position.x + c[0] * tcs + c[1] * tsn, cz = tractor.position.z - c[0] * tsn + c[1] * tcs;
    if (Math.hypot(x - cx, z - cz) < c[2] + r) return true;
  }
  return false;
}
// wypycha punkt (promień r) poza przyczepę, traktor, ogrodzenia i budynki; zwraca nową pozycję
function grandpaPushOut(x, z, r) {
  for (let it = 0; it < 4; it++) {
    let moved = false;
    // przyczepa: wypchnięcie na bok (nigdy „przez” przyczepę) albo za tył
    const L = gpTrailerLocal(x, z);
    const hw = GP_TR_HW + r, z1 = GP_TR_REAR - r, z2 = GP_TR_FRONT + r;
    if (Math.abs(L.lx) < hw && L.lz > z1 && L.lz < z2) {
      const side = L.lx >= 0 ? 1 : -1;
      const penSide = hw - Math.abs(L.lx), penRear = L.lz - z1;
      let nlx = L.lx, nlz = L.lz;
      if (penSide <= penRear) nlx = side * (hw + 0.01); else nlz = z1 - 0.01;
      x = hayTrailer.position.x + nlx * L.cs + nlz * L.sn;
      z = hayTrailer.position.z - nlx * L.sn + nlz * L.cs;
      moved = true;
    }
    // traktor
    const ty = tractor.rotation.y, tsn = Math.sin(ty), tcs = Math.cos(ty);
    for (const c of TRACTOR_BODY_CIRCLES) {
      const cx = tractor.position.x + c[0] * tcs + c[1] * tsn, cz = tractor.position.z - c[0] * tsn + c[1] * tcs;
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), need = c[2] + r;
      if (d < need) {
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        x = cx + nx * (need + 0.01); z = cz + nz * (need + 0.01);
        moved = true;
      }
    }
    // ogrodzenia, budynki, inne przeszkody
    const p = bodyCirclePush(x, z, r, tractor.position.x, tractor.position.z);
    if (p && p.depth > 0.001) { x += p.x * p.depth; z += p.z * p.depth; moved = true; }
    if (!moved) break;
  }
  return { x, z };
}
// jeśli prosta droga do celu przecina przyczepę — idzie dookoła przez tył przyczepy
function grandpaRoutePoint(tx, tz) {
  const A = gpTrailerLocal(grandpa.position.x, grandpa.position.z);
  const B = gpTrailerLocal(tx, tz);
  const hw = GP_TR_HW + GP_R + 0.05, z1 = GP_TR_REAR - GP_R, z2 = GP_TR_FRONT + GP_R;
  let crosses = false;
  for (let i = 1; i < 16; i++) {
    const k = i / 16, lx = A.lx + (B.lx - A.lx) * k, lz = A.lz + (B.lz - A.lz) * k;
    if (Math.abs(lx) < hw && lz > z1 && lz < z2) { crosses = true; break; }
  }
  if (!crosses) return null;
  const rearZ = GP_TR_REAR - 1.0, sideX = GP_STAND_SIDE + 0.1;
  const wp = (A.lz > rearZ + 0.4)
    ? { lx: (A.lx >= 0 ? 1 : -1) * sideX, lz: rearZ }     // najpierw na tył przyczepy po swojej stronie
    : { lx: (B.lx >= 0 ? 1 : -1) * sideX, lz: rearZ };    // potem na właściwą stronę
  return hayLocal(wp.lx, wp.lz);
}

// idzie w stronę punktu; zwraca pozostały dystans i prędkość chwilową
function grandpaWalkTo(tx, tz, dt, maxV) {
  const fdx = tx - grandpa.position.x, fdz = tz - grandpa.position.z, fullD = Math.hypot(fdx, fdz);
  if (fullD > 18) {   // np. po przeskoku przyczepy
    const q = grandpaPushOut(tx, tz, GP_R);
    grandpa.position.x = q.x; grandpa.position.z = q.z;
    return { d: 0, v: 0 };
  }
  if (fullD < 0.05) return { d: fullD, v: 0 };
  const route = grandpaRoutePoint(tx, tz);
  const wx = route ? route.x : tx, wz = route ? route.z : tz;
  const dx = wx - grandpa.position.x, dz = wz - grandpa.position.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return { d: fullD, v: 0 };
  const v = route ? maxV : Math.min(maxV, d * 6);
  const step = Math.min(d, v * dt);
  const ox = grandpa.position.x, oz = grandpa.position.z;
  const q = grandpaPushOut(ox + dx / d * step, oz + dz / d * step, GP_R);
  grandpa.position.x = q.x; grandpa.position.z = q.z;
  gp.yaw = turnToward(gp.yaw, Math.atan2(dx, dz), dt * 14);
  const moved = Math.hypot(q.x - ox, q.z - oz);
  return { d: route ? fullD : Math.max(0, fullD - moved), v: moved / Math.max(dt, 1e-4) };
}

function hayNearestBale() {
  const c = hayLocal(0, HAY_CENTER_LOCAL_Z);
  let best = null, bd = GRANDPA_REACH;
  for (const b of BaleStore.bales) {
    if (b.state !== 'ground') continue;
    if (inVehicleZone(b.x, b.z, 0.45)) continue;   // kostka pod przyczepą / traktorem — najpierw odjedź
    const d = Math.hypot(b.x - c.x, b.z - c.z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function grandpaStartTask() {
  const b = hayNearestBale();
  if (!b) return null;
  b.state = 'picking';
  // strona przyczepy, po której leży kostka — dziadek nie okrąża przyczepy
  const yaw = hayTrailer.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  const dx = b.x - hayTrailer.position.x, dz = b.z - hayTrailer.position.z;
  gp.side = (dx * cs - dz * sn) >= 0 ? 1 : -1;
  // z jakiego miejsca sięga: 1,3 m od kostki, od strony, z której nadchodzi
  let vx = grandpa.position.x - b.x, vz = grandpa.position.z - b.z;
  const L = Math.hypot(vx, vz) || 1;
  vx /= L; vz /= L;
  const stand = grandpaPushOut(b.x + vx * 1.3, b.z + vz * 1.3, GP_R);
  return { bale: b, stage: 'toBale', stand, t: 0, wt: 0, slot: -1, released: false, side: gp.side };
}

function grandpaReleaseBale(t) {
  const m = t.bale.mesh, fork = grandpa.userData.fork;
  grandpa.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  m.getWorldPosition(v);
  fork.remove(m);
  scene.add(m);
  m.scale.set(1, 1, 1);
  m.position.copy(v);
  m.rotation.set(0, gp.yaw, 0);
  t.bale.state = 'flying';
  hayTrailer.updateMatrixWorld(true);
  hayFlights.push({ bale: t.bale, t: 0, dur: 1.2, from: hayTrailer.worldToLocal(v.clone()), slot: haySlotPos(t.slot) });
  t.released = true;
}

function updateHayFlights(dt) {
  if (!hayFlights.length) return;
  hayTrailer.updateMatrixWorld(true);
  for (let i = hayFlights.length - 1; i >= 0; i--) {
    const f = hayFlights[i];
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    // Tor lotu liczony w układzie przyczepy (przyczepa może się poruszać):
    //  1) kostka unosi się wysoko ponad burtę i odsuwa na bezpieczną odległość od niej,
    //  2) przelatuje poziomo nad burtą, cały czas wyżej niż burta + najwyższy stos,
    //  3) opada pionowo w swoje miejsce — nie dotyka ani burt, ani sąsiednich kostek.
    const F = f.from, S = f.slot;
    const side = F.x >= 0 ? 1 : -1;
    const xA = side * Math.max(Math.abs(F.x), 2.3);                 // start poza burtą (burta ≈ 1,15 m od osi)
    const apex = Math.max(3.4, S.y + 1.5);                          // wysokość przelotu (wyżej niż burta + słupki)
    // kostka najpierw wznosi się PIONOWO poza burtą (k 0…0,35), dopiero na szczycie leci poziomo (0,35…0,65)
    const kx = smooth01((k - 0.35) / 0.3);
    const lx = k < 0.35 ? xA : lerpN(xA, S.x, kx);
    const lz = lerpN(F.z, S.z, smooth01(Math.min(1, k / 0.65)));
    let ly;
    if (k < 0.35) ly = lerpN(F.y, apex, smooth01(k / 0.35));        // w górę
    else if (k < 0.65) ly = apex;                                   // nad burtą
    else ly = lerpN(apex, S.y, smooth01((k - 0.65) / 0.35));        // pionowo w dół
    const target = hayTrailer.localToWorld(new THREE.Vector3(lx, ly, lz));
    const m = f.bale.mesh;
    m.position.copy(target);
    m.rotation.y = turnToward(m.rotation.y, hayTrailer.rotation.y, 0.25);
    if (k >= 1) {
      // lądowanie: kostka staje się częścią przyczepy i leży dokładnie w swoim miejscu
      scene.remove(m);
      hayTrailer.add(m);
      m.position.copy(f.slot);
      m.rotation.set(0, 0, 0);
      f.bale.state = 'loaded';
      hayLoaded++;
      hayFlights.splice(i, 1);
    }
  }
}

function applyGrandpaPose(v, dt) {
  const u = grandpa.userData;
  gp.walkAmt = lerpN(gp.walkAmt, Math.min(1, v / 2.5), Math.min(1, dt * 10));
  gp.phase += v * dt * 2.6;
  const sw = Math.sin(gp.phase) * 0.65 * gp.walkAmt;
  u.legs[0].rotation.x = sw;
  u.legs[1].rotation.x = -sw;
  u.armL.rotation.x = -sw * 0.9;
  u.upper.position.y = 0.84 + Math.abs(Math.sin(gp.phase)) * 0.03 * gp.walkAmt;
  u.upper.rotation.x = gp.bend;
  u.armR.rotation.x = gp.armR;
  u.fork.rotation.x = gp.fork - gp.armR;     // gp.fork = kąt wideł względem pionu (w świecie)
  grandpa.rotation.y = gp.yaw;
}

function updateGrandpa(dt) {
  if (!grandpa.visible) return;
  const attached = hayPhase === 'attached';
  let v = 0;
  // poza zadaniami: spokojna poza z widłami
  let tBend = 0, tArmR = -0.35, tFork = 0.25, snap = false;

  let t = gp.task;
  if (!t && attached && hayStage === 'loading') t = gp.task = grandpaStartTask();

  if (!t) {
    // chodzi za przyczepą (lub stoi przy niej) — wyłącznie wg jej położenia
    const s = hayLocal(gp.side * GP_STAND_SIDE, -3.3);
    const r = grandpaWalkTo(s.x, s.z, dt, GRANDPA_WALK);
    v = r.v;
    if (r.d < 0.12) {
      const tc = hayLocal(0, -3.3);
      gp.yaw = turnToward(gp.yaw, Math.atan2(tc.x - grandpa.position.x, tc.z - grandpa.position.z), dt * 8);
    }
  } else if (t.stage === 'toBale') {
    const r = grandpaWalkTo(t.stand.x, t.stand.z, dt, GRANDPA_WALK);
    v = r.v;
    t.wt += dt;
    if (r.d < 0.12 || t.wt > 4) { t.stage = 'pick'; t.t = 0; }
  } else if (t.stage === 'pick') {
    // nabija kostkę na widły
    gp.yaw = turnToward(gp.yaw, Math.atan2(t.bale.x - grandpa.position.x, t.bale.z - grandpa.position.z), dt * 14);
    t.t += dt / 0.5;
    const k = Math.min(1, t.t);
    tBend = Math.sin(k * Math.PI) * 0.9;
    tArmR = -0.35 - 0.6 * Math.sin(k * Math.PI);
    tFork = k < 0.5 ? lerpN(0.25, 2.1, smooth01(k / 0.5)) : lerpN(2.1, 1.1, smooth01((k - 0.5) / 0.5));
    snap = true;
    gp.bend = tBend; gp.armR = tArmR; gp.fork = tFork;
    applyGrandpaPose(0, dt);
    if (k >= 0.5) {
      // kostka unosi się z ziemi na zęby wideł
      grandpa.updateMatrixWorld(true);
      const tip = grandpa.userData.fork.localToWorld(new THREE.Vector3(0, 0.9, 0));
      const e = smooth01((k - 0.5) / 0.5);
      t.bale.mesh.position.set(lerpN(t.bale.x, tip.x, e), lerpN(BALE_H / 2, tip.y, e), lerpN(t.bale.z, tip.z, e));
    }
    if (k >= 1) {
      const m = t.bale.mesh;
      scene.remove(m);
      m.userData.isBale = true;
      grandpa.userData.fork.add(m);
      m.position.set(0, 0.9, 0);
      m.rotation.set(-Math.PI / 2, 0, 0);
      m.scale.setScalar(1 / GRANDPA_SCALE);
      t.bale.state = 'carried';
      t.stage = 'toThrow';
      t.wt = 0;
    }
  } else if (t.stage === 'toThrow') {
    // niesie kostkę na widłach do miejsca przy burcie, na wysokości swojego miejsca na przyczepie
    const slotZ = THREE.Math.clamp(haySlotPos(hayNextSlot).z, -5.0, -1.6);
    const s = hayLocal(t.side * GP_THROW_SIDE, slotZ);
    const r = grandpaWalkTo(s.x, s.z, dt, GRANDPA_WALK);
    v = r.v;
    t.wt = (t.wt || 0) + dt;
    tBend = 0.1; tArmR = -0.9; tFork = 1.1;
    if (r.d < 0.25 || t.wt > 6) { t.stage = 'throw'; t.t = 0; t.slot = hayNextSlot++; }
  } else if (t.stage === 'throw') {
    const tc = hayLocal(0, -3.3);
    gp.yaw = turnToward(gp.yaw, Math.atan2(tc.x - grandpa.position.x, tc.z - grandpa.position.z), dt * 14);
    t.t += dt / 0.65;
    const k = Math.min(1, t.t);
    if (k < 0.35) {            // zamach
      const e = smooth01(k / 0.35);
      tBend = lerpN(0.1, 0.7, e); tArmR = lerpN(-0.9, -0.5, e); tFork = lerpN(1.1, 1.9, e);
    } else if (k < 0.65) {     // rzut do góry i do przodu
      const e = smooth01((k - 0.35) / 0.3);
      tBend = lerpN(0.7, -0.1, e); tArmR = lerpN(-0.5, -2.2, e); tFork = lerpN(1.9, -0.1, e);
    } else {                   // powrót do pozy spoczynkowej
      const e = smooth01((k - 0.65) / 0.35);
      tBend = lerpN(-0.1, 0, e); tArmR = lerpN(-2.2, -0.35, e); tFork = lerpN(-0.1, 0.25, e);
    }
    snap = true;
    gp.bend = tBend; gp.armR = tArmR; gp.fork = tFork;
    if (k >= 0.55 && !t.released) { applyGrandpaPose(0, dt); grandpaReleaseBale(t); }
    if (k >= 1) gp.task = null;
  }

  if (!snap) {
    const kk = Math.min(1, dt * 12);
    gp.bend = lerpN(gp.bend, tBend, kk);
    gp.armR = lerpN(gp.armR, tArmR, kk);
    gp.fork = lerpN(gp.fork, tFork, kk);
  }
  applyGrandpaPose(v, dt);
}

function updateHay(dt, prev) {
  updateHayFlights(dt);
  if (hayPhase === 'awaiting') {
    const h = tractorHitchPoint();
    const near = Math.hypot(h.x - hayTrailer.position.x, h.z - hayTrailer.position.z) <= HITCH_RANGE;
    setHayHint(near ? 'Naciśnij P, aby podpiąć przyczepę na siano' : 'Cofnij do przyczepy na siano (obok kosiarki) i naciśnij P', true, near);
    hayArrow.position.y = 5.8 + 0.5 * Math.abs(Math.sin(performance.now() / 1000 * 3.2));
  } else if (hayPhase === 'detached') {
    if (lastHayHint) { hideHint(); lastHayHint = ''; }
  } else if (hayPhase === 'attached') {
    // ruch przyczepy: wspólna kinematyka holowania, ale z własnym rozstawem osi i obrysem
    towImplement(hayTrailer, hayAxle, hayTow, dt, prev, HAY_CFG);

    if (hayStage === 'toMeadow') {
      setHayHint('Zawieź przyczepę na łąkę (pomocnik rolniczy idzie obok)', false, false);
      if (tractorInMeadow()) {
        hayStage = 'intro';
        lastHayHint = '';
        hideHint();
        showDialogueModal(['Agnieszka: Podjeżdżaj pod kostki. Pomocnik rolniczy będzie je zbierał i rzucał na przyczepę.'], () => {
          hayTotal = BaleStore.bales.filter((b) => b.state === 'ground').length;
          hayStage = 'loading';
        });
      }
    } else if (hayStage === 'loading') {
      if (hayLoaded >= hayTotal) {
        hayStage = 'finishing';
        lastHayHint = '';
        hideHint();
        showDialogueModal(['Agnieszka: Wszystkie kostki są na przyczepie. Odstaw ją na miejsce razem z pomocnikiem rolniczym.'], () => {
          hayStage = 'return';
          hayField.visible = true;
        });
      } else {
        const idle = !gp.task && !hayNearestBale() && hayFlights.length === 0;
        setHayHint(idle
          ? 'Podjedź przyczepą bliżej kostek   (' + hayLoaded + '/' + hayTotal + ')'
          : 'Zbieranie siana: ' + hayLoaded + ' / ' + hayTotal + ' kostek', false, false);
      }
    } else if (hayStage === 'return') {
      const ok = hayParkOk();
      setHayHint(ok ? 'Naciśnij P, aby odstawić przyczepę' : 'Odstaw przyczepę na zielonym polu obok kosiarki i naciśnij P', true, ok);
      const now = performance.now() / 1000;
      hayField.userData.fill.material.opacity = 0.3 + 0.12 * Math.sin(now * 3);
      hayField.userData.arrow.position.y = 6.0 + 0.5 * Math.abs(Math.sin(now * 3.2));
    }
  }
  updateGrandpa(dt);
}

// Sekretny kod „kostki”: od razu zbieranie siana — łąka skoszona, na łące leży 48 kostek,
// kosiarka, pająk i prasa stoją odstawione, a Agnieszka każe podpiąć przyczepę na siano.
function triggerSecretSkipToHay() {
  if (!gameActive || dialogueActive || letterTask) return;
  prepareSkipToMowing();   // czyści też kosiarkę, pająka, prasę, przyczepę na siano, trawę i kostki
  for (let i = 0; i < grassCount; i++) {
    if (!grassCut[i]) { grassCut[i] = 1; grassCutCount++; setGrassLying(i); }
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 12; c++) {
      BaleStore.add(-22 + c * 4 + (r % 2) * 1.5, -21 + r * 9 + (c % 2) * 1.6, (Math.random() - 0.5) * 0.2, 1);
    }
  }
  mowerPhase = 'parked'; mowStage = 'done';
  mowerField.visible = false; mowerArrow.visible = false;
  tedderPhase = 'parked'; tedStage = 'done';
  tedderField.visible = false; tedderArrow.visible = false;
  balerPhase = 'parked'; balerStage = 'done';
  balerField.visible = false; balerArrow.visible = false;
  hideHint();
  spawnGrandpa();
  showDialogueModal(['Agnieszka: Kostki leżą na łące. Podepnij przyczepę na siano, a pomocnik rolniczy pomoże je pozbierać.'], startHayPhase);
}

resetBladeTask();

// ---------- Camera follow ----------
let camBaleView = 0;   // 0 = zwykły widok, 1 = widok prasowania (płynne przejście)
let camHayView = 0;    // 1 = z przyczepą na siano kamera cofa się odrobinę (długi zestaw)
function updateCamera() {
  if (giftCamActive) return;   // finał poziomu 5 sam ustawia kamerę
  const dir = new THREE.Vector3(Math.sin(tractor.rotation.y), 0, Math.cos(tractor.rotation.y));
  // podczas prasowania kamera cofa się i unosi, żeby gracz widział rynnę prasy i wypadające kostki
  const baling = balerPhase === 'attached' && balerStage === 'baling';
  camBaleView += ((baling ? 1 : 0) - camBaleView) * 0.04;
  camHayView += ((hayPhase === 'attached' ? 1 : 0) - camHayView) * 0.04;
  const dist = 7.6 + 6.4 * camBaleView + 2.2 * camHayView, height = 4.4 + 4.6 * camBaleView + 1.2 * camHayView;
  const behind = tractor.position.clone()
    .sub(dir.clone().multiplyScalar(dist))
    .add(new THREE.Vector3(0, height, 0));
  camera.position.lerp(behind, 0.09);
  // punkt patrzenia: z przodu traktora → w stronę prasy (między traktorem a miejscem upadku kostek)
  const lookAhead = 3 - 6.5 * camBaleView;
  const lookTarget = tractor.position.clone()
    .add(dir.clone().multiplyScalar(lookAhead))
    .add(new THREE.Vector3(0, 1.3 * (1 - camBaleView), 0));
  camera.lookAt(lookTarget);
}

// ---------- Items ----------
// Poziom 1 (świąteczny): kot w czapce mikołajowej + nowe dobre przedmioty.
// Własne ikony rysowane na canvasie (przed funkcjami drawX — są hoistowane).
const SPEECH_MS_L1 = 4000;   // czas wyświetlania kwestii, żeby dało się spokojnie przeczytać
const ITEM_TYPES = [
  { id: 'cat', bad: true, emoji: '🐱', draw: drawSantaCat, text: 'O nie! Nie możemy pozwolić na przejechanie kota!' },
  { id: 'wine', bad: false, emoji: '🍷', duration: SPEECH_MS_L1, text: 'Agnieszka: Winko na Święta, ale wypijemy mało' },
  { id: 'metalbox', bad: false, emoji: '🧰', draw: drawMetalBox, duration: SPEECH_MS_L1, text: 'Agnieszka: Paka jeździecka? Ten prezent już kiedyś dostałam...' },
  { id: 'calendar', bad: false, emoji: '📅', duration: SPEECH_MS_L1, text: 'Agnieszka: Psi kalendarz adwentowy? Trzeba dać Madzi' },
  { id: 'gingerbread', bad: false, emoji: '🍪', draw: drawGingerbread, duration: SPEECH_MS_L1, text: 'Agnieszka: Oo piernik... Już nadchodzi czas...' },
  { id: 'meat', bad: false, emoji: '🥩', duration: SPEECH_MS_L1, text: 'Agnieszka: Mięsko? Hmm, trzeba będzie upiec w Szczepana!' },
  { id: 'notebook', bad: false, emoji: '📓', duration: SPEECH_MS_L1, text: 'Agnieszka: Czy to wiercański minisłowniczek obraźliwych słów wobec sióstr przy wigilijnym stole?' }
];
const GOOD_TYPES = ITEM_TYPES.filter(t => !t.bad);
const BAD_TYPES = ITEM_TYPES.filter(t => t.bad);
const WIN_TARGET_PER_ITEM = 2;

// Plansza ma zawsze tyle samo miejsc na dobre, co na złe przedmioty —
// dzięki temu nigdy nie zdarzy się plansza "same koty".
const GOOD_SLOTS = 3;
const BAD_SLOTS = 3;
const MAX_ITEMS = GOOD_SLOTS + BAD_SLOTS;

// ---------- Poziom 2 (ujeżdżalnia) — świąteczne dobre przedmioty ----------
// Złe przedmioty to te same koty w czapkach mikołajowych co na planszy 1 (BAD_TYPES).
const ARENA_GOOD_TYPES = [
  { id: 'ring', bad: false, emoji: '💍', duration: SPEECH_MS_L1, text: 'Agnieszka: Biżuteria będzie znowu dla mamy' },
  { id: 'wishlist', bad: false, emoji: '📄', duration: SPEECH_MS_L1, text: 'Agnieszka: Czy to lista życzeń Olka? Cyk do kosza!' },
  { id: 'lego', bad: false, emoji: '🧱', draw: drawLego, duration: SPEECH_MS_L1, text: 'Agnieszka: Lego? Wyrzucam do kosza i czekam na RYYYK!' },
  { id: 'dvd', bad: false, emoji: '📀', duration: SPEECH_MS_L1, text: 'Agnieszka: Czy to świąteczna wersja gry Siostrobicie?' },
  { id: 'vhs', bad: false, emoji: '📼', duration: SPEECH_MS_L1, text: 'Agnieszka: Kevin sam w domu? Nigdy tego nie oglądałam!' },
  { id: 'tie', bad: false, emoji: '👔', draw: drawTie, duration: SPEECH_MS_L1, text: 'Agnieszka: A krawacik dla taty na Święta' },
  { id: 'pass', bad: false, emoji: '🎫', duration: SPEECH_MS_L1, text: 'Agnieszka: Oo przepustka do kuchni przed Świętami. Tylko ja mogę ją mieć!' },
  { id: 'bauble', bad: false, emoji: '🔴', draw: drawButtBauble, duration: SPEECH_MS_L1, text: 'Agnieszka: Bombka w kształcie dupki? Hmm...' },
  { id: 'chair', bad: false, emoji: '🪑', draw: drawChair, duration: SPEECH_MS_L1, text: 'Agnieszka: Krzesło elektryczne? W tym roku to ja posadzę na nim niemiłe siostry!' },
  { id: 'treebun', bad: false, emoji: '🎄', draw: drawTreeBun, duration: SPEECH_MS_L1, text: 'Agnieszka: Drożdżówka choinka cynamonowa od razu do buzi!' }
];
const ARENA_GOOD_SLOTS = 3;
const ARENA_BAD_SLOTS = 3;
const ARENA_MAX_ITEMS = ARENA_GOOD_SLOTS + ARENA_BAD_SLOTS;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Kolejka dobrych przedmiotów na całą grę: DOKŁADNIE po 2 sztuki z każdego
// typu (tyle, ile trzeba do wygranej) — żaden dobry przedmiot nie pojawi
// się więcej razy niż gracz faktycznie potrzebuje.
let goodQueue = [];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Własna ikona: bela sianokiszonki owinięta białą folią
function drawSilageBale(ctx, size) {
  const cx = size / 2, cy = size / 2 + 2, r = 38;
  const grad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, r);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(1, '#D3DAE0');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,135,150,0.45)';
  ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r - 5, (r - 5) * 0.4, i * 0.55, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8C99A6';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

// Własna ikona: grabie (brak takiego emoji w Unicode)
function drawRake(ctx, size) {
  ctx.save();
  ctx.translate(size / 2, size / 2 + 2);
  ctx.rotate(0.55);
  // drewniany trzonek
  ctx.fillStyle = '#9A6A35';
  roundRect(ctx, -4, -48, 8, 66, 3); ctx.fill();
  ctx.strokeStyle = '#6B4423'; ctx.lineWidth = 2;
  roundRect(ctx, -4, -48, 8, 66, 3); ctx.stroke();
  // belka (głowica)
  ctx.fillStyle = '#7C858E';
  roundRect(ctx, -33, 16, 66, 9, 3); ctx.fill();
  ctx.strokeStyle = '#4F565D'; ctx.lineWidth = 2;
  roundRect(ctx, -33, 16, 66, 9, 3); ctx.stroke();
  // zęby
  for (let i = 0; i < 7; i++) {
    const x = -31 + i * 10.3;
    ctx.fillStyle = '#7C858E';
    ctx.fillRect(x, 24, 4, 22);
    ctx.fillStyle = '#4F565D';
    ctx.fillRect(x + 3, 24, 1, 22);
  }
  ctx.restore();
}

// Własna ikona: dwa złożone kłody drewna (emoji 🪵 nie działa na starszych systemach)
function drawWood(ctx, size) {
  const log = (cx, cy, len, ang) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    // korpus kłody
    ctx.fillStyle = '#8B5A2B';
    roundRect(ctx, -len / 2, -13, len, 26, 6); ctx.fill();
    ctx.strokeStyle = '#5A3A1A'; ctx.lineWidth = 2.5;
    roundRect(ctx, -len / 2, -13, len, 26, 6); ctx.stroke();
    // słoje kory
    ctx.strokeStyle = '#6B4423'; ctx.lineWidth = 2;
    [-6, 0, 6].forEach((y) => { ctx.beginPath(); ctx.moveTo(-len / 2 + 6, y); ctx.lineTo(len / 2 - 14, y); ctx.stroke(); });
    // przekrój na końcu
    ctx.fillStyle = '#E2B56F';
    ctx.beginPath(); ctx.ellipse(len / 2, 0, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5A3A1A'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = '#B98A4A'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(len / 2, 0, 5, 8, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(len / 2, 0, 1.8, 3, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };
  log(size / 2 - 6, size / 2 + 16, 68, -0.12);
  log(size / 2 - 4, size / 2 - 8, 68, 0.1);
}

// Kot w czapce mikołajowej (poziom 1)
function drawSantaCat(ctx, size) {
  ctx.font = '66px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🐱', size / 2, size / 2 + 12);
  ctx.save();
  ctx.translate(size / 2 + 2, 40);
  ctx.rotate(-0.18);
  // czerwony stożek
  ctx.fillStyle = '#D32F2F';
  ctx.beginPath();
  ctx.moveTo(-26, 4); ctx.quadraticCurveTo(-18, -26, 14, -30); ctx.quadraticCurveTo(24, -20, 26, 4); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8E1B1B'; ctx.lineWidth = 2; ctx.stroke();
  // biały obszycie
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, -30, -2, 60, 12, 6); ctx.fill();
  ctx.strokeStyle = '#C9C9C9'; ctx.lineWidth = 1.5;
  roundRect(ctx, -30, -2, 60, 12, 6); ctx.stroke();
  // pompon
  ctx.beginPath(); ctx.arc(16, -31, 7, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Metalowa skrzynka (paka jeździecka)
function drawMetalBox(ctx, size) {
  const x = 22, y = 40, w = 84, h = 56;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#B8C0C8'); g.addColorStop(1, '#7C858E');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 6); ctx.fill();
  ctx.strokeStyle = '#3F464D'; ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 6); ctx.stroke();
  // pokrywa
  ctx.fillStyle = '#9AA3AB';
  roundRect(ctx, x - 3, y - 10, w + 6, 18, 5); ctx.fill();
  ctx.stroke();
  // żebra
  ctx.strokeStyle = '#5E666E'; ctx.lineWidth = 2;
  [x + 22, x + 42, x + 62].forEach((vx) => { ctx.beginPath(); ctx.moveTo(vx, y + 12); ctx.lineTo(vx, y + h - 6); ctx.stroke(); });
  // zameczek
  ctx.fillStyle = '#E8C547';
  roundRect(ctx, size / 2 - 7, y + 2, 14, 14, 3); ctx.fill();
  ctx.strokeStyle = '#8A6D12'; ctx.lineWidth = 2;
  roundRect(ctx, size / 2 - 7, y + 2, 14, 14, 3); ctx.stroke();
}

// Pierniczek (ludzik z lukrem)
function drawGingerbread(ctx, size) {
  const cx = size / 2;
  ctx.fillStyle = '#B5693A';
  ctx.strokeStyle = '#7A4220'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, 38, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  roundRect(ctx, cx - 14, 50, 28, 38, 9); ctx.fill(); ctx.stroke();
  roundRect(ctx, cx - 40, 52, 30, 12, 6); ctx.fill(); ctx.stroke();
  roundRect(ctx, cx + 10, 52, 30, 12, 6); ctx.fill(); ctx.stroke();
  roundRect(ctx, cx - 17, 78, 14, 24, 6); ctx.fill(); ctx.stroke();
  roundRect(ctx, cx + 3, 78, 14, 24, 6); ctx.fill(); ctx.stroke();
  // zakrywamy szwy tułowia
  ctx.fillRect(cx - 12, 52, 24, 34);
  // lukier
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(cx - 5, 36, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 5, 36, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, 41, 6, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.fillStyle = '#E53935';
  [60, 72].forEach((by) => { ctx.beginPath(); ctx.arc(cx, by, 3, 0, Math.PI * 2); ctx.fill(); });
  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath(); ctx.moveTo(cx - 36, 58); ctx.lineTo(cx - 16, 58); ctx.moveTo(cx + 16, 58); ctx.lineTo(cx + 36, 58); ctx.stroke();
}

// ---- Ikony poziomu 2 ----
function drawLego(ctx, size) {
  const brick = (x, y, w, color, dark) => {
    ctx.fillStyle = color; ctx.strokeStyle = dark; ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, 30, 4); ctx.fill(); ctx.stroke();
    const n = Math.round(w / 22);
    for (let i = 0; i < n; i++) {
      const sx = x + (w / n) * (i + 0.5);
      roundRect(ctx, sx - 7, y - 8, 14, 9, 3); ctx.fill(); ctx.stroke();
    }
  };
  brick(24, 70, 80, '#E53935', '#8E1B1B');
  brick(34, 38, 44, '#1E88E5', '#0D47A1');
}

function drawTie(ctx, size) {
  const cx = size / 2;
  ctx.lineWidth = 3; ctx.strokeStyle = '#7A1212';
  ctx.fillStyle = '#C62828';
  ctx.beginPath(); ctx.moveTo(cx - 12, 24); ctx.lineTo(cx + 12, 24); ctx.lineTo(cx + 8, 42); ctx.lineTo(cx - 8, 42); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - 8, 42); ctx.lineTo(cx + 8, 42); ctx.lineTo(cx + 20, 98); ctx.lineTo(cx, 108); ctx.lineTo(cx - 20, 98); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4;
  [58, 74, 90].forEach((y, i) => { ctx.beginPath(); ctx.moveTo(cx - 9 - i * 2, y + 6); ctx.lineTo(cx + 9 + i * 2, y - 6); ctx.stroke(); });
}

function drawButtBauble(ctx, size) {
  const cx = size / 2;
  ctx.fillStyle = '#E53935'; ctx.strokeStyle = '#8E1B1B'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx - 17, 74, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + 17, 74, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx - 17, 74, 22, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 17, 74, 22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8E1B1B';
  ctx.beginPath(); ctx.moveTo(cx, 54); ctx.quadraticCurveTo(cx + 3, 76, cx, 98); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(cx - 26, 64, 5, 8, -0.5, 0, Math.PI * 2); ctx.fill();
  // nasadka i zawieszka
  ctx.fillStyle = '#FFC145'; ctx.strokeStyle = '#8A6D12'; ctx.lineWidth = 2.5;
  roundRect(ctx, cx - 8, 38, 16, 11, 3); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, 32, 7, Math.PI, 0); ctx.stroke();
}

function drawChair(ctx, size) {
  ctx.fillStyle = '#A9743F'; ctx.strokeStyle = '#5A3A1A'; ctx.lineWidth = 3;
  roundRect(ctx, 36, 22, 12, 52, 3); ctx.fill(); ctx.stroke();         // lewy słupek oparcia
  roundRect(ctx, 80, 22, 12, 52, 3); ctx.fill(); ctx.stroke();         // prawy słupek
  roundRect(ctx, 36, 30, 56, 9, 3); ctx.fill(); ctx.stroke();          // szczebel
  roundRect(ctx, 36, 46, 56, 9, 3); ctx.fill(); ctx.stroke();
  roundRect(ctx, 30, 70, 68, 14, 4); ctx.fill(); ctx.stroke();         // siedzisko
  roundRect(ctx, 34, 84, 11, 28, 3); ctx.fill(); ctx.stroke();         // nogi
  roundRect(ctx, 83, 84, 11, 28, 3); ctx.fill(); ctx.stroke();
}

function drawTreeBun(ctx, size) {
  const cx = size / 2;
  ctx.fillStyle = '#D9A15B'; ctx.strokeStyle = '#8A5A25'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, 20); ctx.lineTo(cx + 22, 52); ctx.lineTo(cx + 12, 52); ctx.lineTo(cx + 32, 82); ctx.lineTo(cx + 16, 82); ctx.lineTo(cx + 40, 104); ctx.lineTo(cx - 40, 104); ctx.lineTo(cx - 16, 82); ctx.lineTo(cx - 32, 82); ctx.lineTo(cx - 12, 52); ctx.lineTo(cx - 22, 52); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // cynamonowe zawijasy
  ctx.strokeStyle = '#6B3A16'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  [[cx - 6, 44, cx + 6, 40], [cx - 14, 66, cx + 12, 62], [cx - 24, 92, cx + 22, 88]].forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo((x1 + x2) / 2, y1 + 8, x2, y2); ctx.stroke();
  });
  // lukier
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3;
  [[cx - 10, 56, cx + 10, 56], [cx - 18, 78, cx + 18, 78]].forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  });
  // gwiazdka
  ctx.fillStyle = '#FFD54F'; ctx.strokeStyle = '#B58900'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 9, an = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(cx + Math.cos(an) * r, 17 + Math.sin(an) * r); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function makeItemSprite(type) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  // Celowo TAKIE SAME tło i obramowanie dla dobrych i złych przedmiotów —
  // gracz musi rozpoznać ikonę, a nie kolor karty, żeby zwiększyć ryzyko pomyłki.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(ctx, 8, 8, size - 16, size - 16, 26); ctx.fill();
  ctx.strokeStyle = '#FFC145';
  ctx.lineWidth = 7;
  roundRect(ctx, 8, 8, size - 16, size - 16, 26); ctx.stroke();
  if (type.draw) {
    type.draw(ctx, size);
  } else {
    ctx.font = '66px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(type.emoji, size / 2, size / 2 + 6);
  }

  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 2.3, 1);
  return sprite;
}

const activeItems = [];

function randomFieldPos() {
  const margin = 4;
  return new THREE.Vector3(
    (Math.random() * 2 - 1) * (FIELD - margin),
    1.3,
    PLAY_Z_CENTER + (Math.random() * 2 - 1) * (PLAY_Z_HALF - margin)
  );
}

function pickNextType() {
  const activeGood = activeItems.filter((it) => !it.userData.type.bad).length;
  const activeBad = activeItems.length - activeGood;

  // Utrzymuj równowagę: jeśli dobrych na planszy nie jest więcej niż
  // złych i w kolejce zostały jeszcze jakieś dobre przedmioty — dawaj dobry.
  if (activeGood <= activeBad && goodQueue.length > 0) {
    return goodQueue.shift();
  }
  // W przeciwnym razie zły (kot) — utrzymuje parytet dobre/złe.
  return BAD_TYPES[Math.floor(Math.random() * BAD_TYPES.length)];
}

function spawnItem() {
  if (plot2Unlocked) return;   // łąka posprzątana — nic (w tym koty) już się nie pojawia
  if (!gameActive || activeItems.length >= MAX_ITEMS) return;
  const type = pickNextType();
  if (!type) return;

  const sprite = makeItemSprite(type);

  let pos, tries = 0;
  do { pos = randomFieldPos(); tries++; } while (pos.distanceTo(tractor.position) < 6 && tries < 12);

  sprite.position.copy(pos);
  sprite.userData = { type, baseY: pos.y };
  scene.add(sprite);
  activeItems.push(sprite);
}

function clearItems() {
  activeItems.forEach((it) => scene.remove(it));
  activeItems.length = 0;
}

function updateItems(dt, t) {
  for (let i = activeItems.length - 1; i >= 0; i--) {
    const it = activeItems[i];
    it.position.y = it.userData.baseY + Math.sin(t * 2 + i * 1.3) * 0.15;
    it.material.rotation += dt * 0.4;

    const dist = it.position.distanceTo(tractor.position);
    if (dist < 2.3) {
      handleCollect(it.userData.type);
      scene.remove(it);
      activeItems.splice(i, 1);
      setTimeout(spawnItem, 500 + Math.random() * 1300);
    }
  }
}

// ---------- Plansza 3 (ujeżdżalnia) — osobna pula aktywnych przedmiotów ----------
const arenaActiveItems = [];
let arenaGoodQueue = [];
let arenaStarted = false; // czy gracz już wjechał na planszę 3 i przedmioty zaczęły się pojawiać

function randomArenaPos() {
  const margin = 4;
  let pos, tries = 0;
  do {
    pos = new THREE.Vector3(
      PLOT2_X_MIN + margin + Math.random() * (PLOT2_DIVIDER_X - PLOT2_X_MIN - margin * 2),
      1.3,
      PLOT2_Z_MIN + margin + Math.random() * (PLOT2_Z_MAX - PLOT2_Z_MIN - margin * 2)
    );
    tries++;
  } while (
    tries < 20 &&
    obstacles.some((o) => Math.abs(pos.x - o.x) < o.halfW + 2 && Math.abs(pos.z - o.z) < o.halfD + 2)
  );
  return pos;
}

function pickNextArenaType() {
  const activeGood = arenaActiveItems.filter((it) => !it.userData.type.bad).length;
  const activeBad = arenaActiveItems.length - activeGood;
  if (activeGood <= activeBad && arenaGoodQueue.length > 0) {
    return arenaGoodQueue.shift();
  }
  return BAD_TYPES[Math.floor(Math.random() * BAD_TYPES.length)];
}

function spawnArenaItem() {
  if (arenaCompleted) return;  // ujeżdżalnia posprzątana — koty już się nie pojawiają
  if (!gameActive || arenaActiveItems.length >= ARENA_MAX_ITEMS) return;
  const type = pickNextArenaType();
  if (!type) return;

  const sprite = makeItemSprite(type);

  let pos, tries = 0;
  do { pos = randomArenaPos(); tries++; } while (pos.distanceTo(tractor.position) < 6 && tries < 12);

  sprite.position.copy(pos);
  sprite.userData = { type, baseY: pos.y };
  scene.add(sprite);
  arenaActiveItems.push(sprite);
}

function clearArenaItems() {
  arenaActiveItems.forEach((it) => scene.remove(it));
  arenaActiveItems.length = 0;
}

function startArenaItems() {
  arenaStarted = true;
  arenaGoodQueue = shuffle(ARENA_GOOD_TYPES.flatMap((t) => [t, t]));
  for (let i = 0; i < ARENA_MAX_ITEMS; i++) spawnArenaItem();
}

function updateArenaItems(dt, t) {
  for (let i = arenaActiveItems.length - 1; i >= 0; i--) {
    const it = arenaActiveItems[i];
    it.position.y = it.userData.baseY + Math.sin(t * 2 + i * 1.3) * 0.15;
    it.material.rotation += dt * 0.4;

    const dist = it.position.distanceTo(tractor.position);
    if (dist < 2.3) {
      handleCollect(it.userData.type);
      scene.remove(it);
      arenaActiveItems.splice(i, 1);
      setTimeout(spawnArenaItem, 500 + Math.random() * 1300);
    }
  }
}

function checkArenaEntry() {
  if (!gameActive || arenaStarted) return;
  // "Pełne" wjechanie na planszę 3 — kawałek za wewnętrzną bramą, żeby
  // przedmioty nie zaczęły się pojawiać dosłownie w progu bramy.
  if (tractor.position.x < PLOT2_DIVIDER_X - 3) {
    startArenaItems();
  }
}

function checkArenaWin() {
  return ARENA_GOOD_TYPES.every((t) => (itemCounts[t.id] || 0) >= WIN_TARGET_PER_ITEM);
}

// ---------- Poziom 3: renifer w hali 2 ----------
// (nazwy martenXxx w kodzie zostały — to po prostu „uciekające zwierzę” poziomu 3)
function createMarten() {
  const g = new THREE.Group();
  const furMat = toonMat(0x9A6A3E);
  const darkFurMat = toonMat(0x5E3F24);
  const bellyMat = toonMat(0xF1E3C8);
  const antlerMat = toonMat(0xD8C39A);
  const eyeMat = toonMat(0x0A0A0A);
  const noseMat = toonMat(0xE53935);   // czerwony nos jak u Rudolfa
  const bellMat = toonMat(0xFFC145);
  const ribbonMat = toonMat(0xC62828);

  // tułów (głowa w stronę +Z)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), furMat);
  body.scale.set(1, 0.9, 2.0);
  body.position.set(0, 0.74, 0);
  body.castShadow = true;
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), bellyMat);
  belly.scale.set(0.95, 0.55, 1.8);
  belly.position.set(0, 0.55, 0.02);
  g.add(belly);

  // szyja i głowa
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.5, 8), furMat);
  neck.position.set(0, 0.98, 0.55);
  neck.rotation.x = 0.7;
  neck.castShadow = true;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), furMat);
  head.scale.set(0.9, 0.9, 1.15);
  head.position.set(0, 1.18, 0.78);
  head.castShadow = true;
  g.add(head);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.28, 8), bellyMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 1.12, 0.98);
  g.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), noseMat);
  nose.position.set(0, 1.13, 1.13);
  g.add(nose);

  // oczy i uszy
  const eyeGeo = new THREE.SphereGeometry(0.035, 8, 8);
  const earGeo = new THREE.ConeGeometry(0.07, 0.2, 6);
  [-1, 1].forEach((sx) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.12, 1.23, 0.9);
    g.add(eye);
    const ear = new THREE.Mesh(earGeo, furMat);
    ear.position.set(sx * 0.2, 1.3, 0.7);
    ear.rotation.z = -sx * 1.0;
    g.add(ear);
  });

  // poroże: pień + trzy odnogi z każdej strony
  const stemGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.36, 5);
  const tineGeo = new THREE.CylinderGeometry(0.012, 0.02, 0.2, 5);
  [-1, 1].forEach((sx) => {
    const stem = new THREE.Mesh(stemGeo, antlerMat);
    stem.position.set(sx * 0.2, 1.48, 0.68);
    stem.rotation.z = -sx * 0.4;
    g.add(stem);
    [[0.13, 1.42, 0.7, 0.2], [0.24, 1.55, 0.64, 0.5], [0.26, 1.64, 0.76, 0.1]].forEach(([x, y, z, tilt], i) => {
      const t = new THREE.Mesh(tineGeo, antlerMat);
      t.position.set(sx * (x + 0.06), y + 0.02, z);
      t.rotation.z = -sx * (0.4 + tilt);
      t.rotation.x = i === 2 ? -0.5 : 0;
      g.add(t);
    });
  });

  // wstążka z dzwoneczkiem na szyi
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 14), ribbonMat);
  ribbon.position.set(0, 0.99, 0.52);
  ribbon.rotation.x = Math.PI / 2 - 0.7;
  g.add(ribbon);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), bellMat);
  bell.position.set(0, 0.78, 0.66);
  g.add(bell);

  // 4 nogi z ciemnymi kopytkami
  const legGeo = new THREE.CylinderGeometry(0.05, 0.04, 0.55, 6);
  const hoofGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.07, 6);
  [[-0.17, 0.45], [0.17, 0.45], [-0.17, -0.45], [0.17, -0.45]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x, 0.3, z);
    leg.castShadow = true;
    g.add(leg);
    const hoof = new THREE.Mesh(hoofGeo, darkFurMat);
    hoof.position.set(x, 0.035, z);
    g.add(hoof);
  });

  // krótki, biały ogonek
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bellyMat);
  tail.position.set(0, 0.82, -0.66);
  g.add(tail);

  return g;
}

let martenActive = false;
let martenMesh = null;
let martenCage = null;
let martenWanderAngle = 0;
let martenWanderTimer = 0;
let martenState = 'hala'; // 'hala' | 'escaping' | 'parking'
let martenEscapeWaypoints = [];
let martenEscapeIndex = 0;
let martenHallPhase = false;   // ucieczka w obrębie hali (sterowanie z omijaniem traktora)
const MARTEN_MARGIN = 1.3;
const MARTEN_HALL_MARGIN = 1.9;   // w hali: głowa (1,1 m) i poroże nie dotykają ścian
let martenDirX = 0, martenDirZ = 1;   // wygładzony kierunek ruchu (bez migania przy ścianach)

function martenBoundsFor(state) {
  if (state === 'parking') {
    return {
      xMin: PLOT5_X_MIN + MARTEN_MARGIN,
      xMax: PLOT4_X_MIN - MARTEN_MARGIN,
      zMin: PLAY_Z_MIN + MARTEN_MARGIN,
      zMax: PLAY_Z_MAX - MARTEN_MARGIN
    };
  }
  return {
    xMin: HALA2_BOUNDS.xMin + MARTEN_HALL_MARGIN,
    xMax: HALA2_BOUNDS.xMax - MARTEN_HALL_MARGIN,
    zMin: HALA2_BOUNDS.zMin + MARTEN_HALL_MARGIN,
    zMax: HALA2_BOUNDS.zMax - MARTEN_HALL_MARGIN
  };
}

function spawnMarten() {
  martenMesh = createMarten();
  martenState = 'hala';
  const cx = (HALA2_BOUNDS.xMin + HALA2_BOUNDS.xMax) / 2;
  const cz = (HALA2_BOUNDS.zMin + HALA2_BOUNDS.zMax) / 2;
  martenMesh.position.set(cx, 0, cz);
  scene.add(martenMesh);
  martenActive = true;
  martenWanderTimer = 0;
}

function removeMarten() {
  if (typeof setChaseBanner === 'function') setChaseBanner(false);
  if (martenMesh && martenMesh.parent) martenMesh.parent.remove(martenMesh);
  martenMesh = null;
  if (martenCage && martenCage.parent) martenCage.parent.remove(martenCage);
  martenCage = null;
  martenActive = false;
  martenState = 'hala';
  martenEscapeWaypoints = [];
  martenEscapeIndex = 0;
  martenHallPhase = false;
  martenFallVy = 0;
  martenLadderY = 0;
  martenShoutDone = false;
}

// Rozpoczyna widoczny, ciągły sprint przez otwór wyjściowy hali, aż na
// otwarty parking — kuna NIGDY nie znika/teleportuje się, gracz cały czas
// ją widzi i może za nią jechać.
// Prostokąt okrążenia: zachód / wschód / południe / północ (środki toru kuny).
const MARTEN_LAP = { xW: -166.5, xE: -130.1, zS: -19.8, zF: -20.4, zN: 2.5 }; // zF = południowy odcinek końcowy (dalej od tarasu)

// ---- Gładka trasa kuny: łamana z zaokrąglonymi narożnikami (łuki o promieniu R) ----
let martenPath = null, martenPathS = 0, martenPathIdx = 0;

function buildSmoothPath(P, R) {
  const out = [{ x: P[0].x, z: P[0].z }];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1];
    let d1x = b.x - a.x, d1z = b.z - a.z; const l1 = Math.hypot(d1x, d1z) || 1; d1x /= l1; d1z /= l1;
    let d2x = c.x - b.x, d2z = c.z - b.z; const l2 = Math.hypot(d2x, d2z) || 1; d2x /= l2; d2z /= l2;
    const cross = d1x * d2z - d1z * d2x, dot = d1x * d2x + d1z * d2z;
    const phi = Math.atan2(Math.abs(cross), dot); // kąt skrętu
    if (phi < 0.02) { out.push({ x: b.x, z: b.z }); continue; }
    let t = R * Math.tan(phi / 2);
    t = Math.min(t, 0.5 * Math.min(l1, l2));       // łuk musi się zmieścić na sąsiednich odcinkach
    const r = t / Math.tan(phi / 2);
    const sx = b.x - d1x * t, sz = b.z - d1z * t;   // początek łuku
    const sgn = cross > 0 ? 1 : -1;
    const cx = sx + (-d1z) * sgn * r, cz = sz + d1x * sgn * r; // środek łuku
    const a0 = Math.atan2(sz - cz, sx - cx);
    const steps = Math.max(3, Math.ceil((phi * r) / 0.3));
    for (let k = 0; k <= steps; k++) {
      const ang = a0 + sgn * phi * (k / steps);
      out.push({ x: cx + r * Math.cos(ang), z: cz + r * Math.sin(ang) });
    }
  }
  out.push({ x: P[P.length - 1].x, z: P[P.length - 1].z });
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
  return { pts: out, cum, total: cum[cum.length - 1] };
}

function pathPointAt(path, sDist) {
  let i = martenPathIdx;
  while (i < path.pts.length - 2 && path.cum[i + 1] < sDist) i++;
  martenPathIdx = i;
  const seg = (path.cum[i + 1] - path.cum[i]) || 1e-6;
  const u = THREE.Math.clamp((sDist - path.cum[i]) / seg, 0, 1);
  const p0 = path.pts[i], p1 = path.pts[i + 1];
  const tx = (p1.x - p0.x) / seg, tz = (p1.z - p0.z) / seg;
  return { x: p0.x + (p1.x - p0.x) * u, z: p0.z + (p1.z - p0.z) * u, tx, tz };
}

function beginMartenEscape() {
  martenState = 'escaping';
  // Trasa omija budynki: przez otwór hali na parking, potem północną stroną
  // i ZACHODNIM skrajem domu (od wschodu blokuje go garaż), a dopiero od
  // południa, wzdłuż ściany domu, podchodzi pod drabinę.
  martenEscapeWaypoints = [
    { x: PLOT4_CENTER_X, z: HALA2_BOUNDS.zMax - 1 },   // w hali: ustawienie się na osi otworu
    { x: PLOT4_CENTER_X, z: HALA2_BOUNDS.zMax + 4 },   // prosto przez otwór wyjściowy hali
    { x: PLOT4_X_MIN - 3, z: PLAY_Z_MAX - 5 },         // przez parking
    { x: PLOT6_GROUND_X_MAX - 4, z: PLAY_Z_MAX - 5 },  // wjazd na planszę z domem (północ)
    { x: MARTEN_LAP.xW, z: PLAY_Z_MAX - 5 }            // zachodni skraj domu
  ];
  // JEDNO okrążenie domu (razem z garażem, bo od wschodu między domem a
  // garażem nie da się przejść), potem podejście pod drabinę.
  martenEscapeWaypoints.push(
    { x: MARTEN_LAP.xW, z: MARTEN_LAP.zS },            // SW: w dół zachodnią stroną
    { x: MARTEN_LAP.xE, z: MARTEN_LAP.zS },            // SE: wzdłuż południowej ściany i tarasu
    { x: MARTEN_LAP.xE, z: MARTEN_LAP.zN },            // NE: wschodnia strona garażu
    { x: MARTEN_LAP.xW, z: MARTEN_LAP.zN },            // NW: północna strona domu
    { x: MARTEN_LAP.xW, z: MARTEN_LAP.zF },            // SW: koniec okrążenia
    { x: LADDER_BASE.x, z: MARTEN_LAP.zF },            // pod drabinę (omijając taras)
    { x: LADDER_BASE.x, z: LADDER_BASE.z }             // drabina
  );
  martenHallPhase = true;   // w hali kuna sama omija traktor; stała trasa startuje za drzwiami
  martenEscapeIndex = 0;
}

// Za drzwiami hali: gładka trasa przez parking i dookoła domu do drabiny.
function startMartenOutsidePath() {
  martenHallPhase = false;
  martenPath = buildSmoothPath(
    [{ x: martenMesh.position.x, z: martenMesh.position.z }].concat(martenEscapeWaypoints.slice(2)), 3.4);
  martenPathS = 0;
  martenPathIdx = 0;
}

// Ucieczka z hali po ziemi: kuna kieruje się do drzwi, ale okrąża traktor bokiem
// (nie przenika, nie wpada w narożnik). Gdy traktor stoi w drzwiach — wraca do uników w hali.
// odległość punktu od odcinka (do oceny, czy droga do wyjścia jest wolna od traktora)
function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = THREE.Math.clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function updateMartenHallEscape(dt) {
  const p = martenMesh.position;
  const cx = PLOT4_CENTER_X, zDoor = HALA2_BOUNDS.zMax;
  const doorHalf = HALA2_BOUNDS.doorHalfW || 2;
  if (p.z > zDoor + 1.5) { startMartenOutsidePath(); return; }
  if (p.z < zDoor && Math.hypot(tractor.position.x - cx, tractor.position.z - zDoor) < 4.2) {
    martenState = 'hala'; martenHallPhase = false; return;   // wyjście zablokowane
  }
  const aligned = Math.abs(p.x - cx) < doorHalf * 0.45 || p.z > zDoor - 0.3;
  const tx = cx, tz = aligned ? zDoor + 4 : zDoor - 2.2;
  let gx = tx - p.x, gz = tz - p.z;
  const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
  // Przewidywanie: gdzie traktor będzie za ~1 s. Renifer rusza do drzwi tylko wtedy, gdy
  // cała droga (teraz i po ruchu traktora) jest odpowiednio daleko od traktora — w przeciwnym
  // razie zwalnia cel i okrąża traktor, czekając na wolne przejście.
  const lx = tractor.position.x + Math.sin(tractor.rotation.y) * speed * 1.0;
  const lz = tractor.position.z + Math.cos(tractor.rotation.y) * speed * 1.0;
  let blocked = false;
  if (p.z < zDoor + 0.5) {
    const ex = tx, ez = zDoor + 4;
    const clr = Math.min(
      distToSegment(tractor.position.x, tractor.position.z, p.x, p.z, ex, ez),
      distToSegment(lx, lz, p.x, p.z, ex, ez)
    );
    blocked = clr < 3.6;
  }
  if (blocked) { gx *= 0.15; gz *= 0.15; }
  // unik: odpychanie od traktora (rzeczywistego i przewidywanego) + ruch bokiem
  let dx = gx, dz = gz;
  [[tractor.position.x, tractor.position.z, 1], [lx, lz, 0.8]].forEach(([ox, oz, k]) => {
    const ax0 = p.x - ox, az0 = p.z - oz;
    const dT = Math.hypot(ax0, az0) || 0.001;
    const R = 8;
    if (dT < R) {
      const ax = ax0 / dT, az = az0 / dT, w = ((R - dT) / R) * k;
      let tgx = -az, tgz = ax;
      if (tgx * (tx - p.x) + tgz * (tz - p.z) < 0) { tgx = -tgx; tgz = -tgz; }
      dx += ax * w * 2.2 + tgx * w * 2.4;
      dz += az * w * 2.2 + tgz * w * 2.4;
    }
  });
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  // płynny skręt (bez teleportowania kierunku)
  let want = Math.atan2(dx, dz), cur = martenMesh.rotation.y;
  let da = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
  cur += THREE.Math.clamp(da, -16 * dt, 16 * dt);
  martenMesh.rotation.y = cur;
  const sp = 12 * dt;
  p.x += Math.sin(cur) * sp;
  p.z += Math.cos(cur) * sp;
  // ściany hali (poza otworem drzwiowym)
  const b = martenBoundsFor('hala');
  if (p.z < zDoor + 0.2) {
    p.x = THREE.Math.clamp(p.x, b.xMin, b.xMax);
    p.z = Math.max(p.z, b.zMin);
    if (Math.abs(p.x - cx) > doorHalf - 0.5) p.z = Math.min(p.z, b.zMax);
  }
  applyMartenNoTouchGuard();
  pushMartenOutOfSolids();
}

// Kuna nie przechodzi przez budynki ani inne stałe przeszkody: po każdym ruchu
// jest wypychana z prostokątów kolizji (FARM_BLOCKERS + obstacles).
const MARTEN_RADIUS = 0.7;

// Czy gracz widzi kunę? Musi być w polu widzenia kamery, niezbyt daleko i nie
// zasłonięta przez budynek. Gdy jej nie widać, kuna czeka na gracza.
const _viewFrustum = new THREE.Frustum();
const _viewMatrix = new THREE.Matrix4();
const _viewSphere = new THREE.Sphere();
function segmentHitsRect(x0, z0, x1, z1, r) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const p = [-dx, dx, -dz, dz];
  const q = [x0 - r.x1, r.x2 - x0, z0 - r.z1, r.z2 - z0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; }
    else {
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return true;
}
function playerCanSeeMarten(ignoreOcclusion) {
  if (!martenMesh) return false;
  const p = martenMesh.position;
  if (Math.hypot(p.x - tractor.position.x, p.z - tractor.position.z) > 40) return false;
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  _viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _viewFrustum.setFromProjectionMatrix(_viewMatrix);
  _viewSphere.set(new THREE.Vector3(p.x, p.y + 0.7, p.z), 1.0);
  if (!_viewFrustum.intersectsSphere(_viewSphere)) return false;
  if (ignoreOcclusion) return true; // na drabinie (przy ścianie domu) liczy się tylko pole widzenia
  // zasłonięcie przez duże, wysokie bryły (dom, hale, garaż, bus...)
  for (const b of FARM_BLOCKERS) {
    if (b.low) continue;
    const w = b.x2 - b.x1, d = b.z2 - b.z1;
    if (Math.max(w, d) < 4) continue;
    const sh = Math.min(w, d) > 1.2 ? 0.4 : 0;
    const r = { x1: b.x1 + sh, x2: b.x2 - sh, z1: b.z1 + sh, z2: b.z2 - sh };
    if (segmentHitsRect(tractor.position.x, tractor.position.z, p.x, p.z, r)) return false;
  }
  return true;
}
function pushMartenOutOfSolids() {
  if (!martenMesh) return;
  const rects = FARM_BLOCKERS.map((b) => [b.x1, b.x2, b.z1, b.z2])
    .concat(obstacles.map((o) => [o.x - o.halfW, o.x + o.halfW, o.z - o.halfD, o.z + o.halfD]));
  for (let it = 0; it < 2; it++) {
    for (const [x1, x2, z1, z2] of rects) {
      const p = martenMesh.position;
      const px = THREE.Math.clamp(p.x, x1, x2), pz = THREE.Math.clamp(p.z, z1, z2);
      const dx = p.x - px, dz = p.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= MARTEN_RADIUS * MARTEN_RADIUS) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (MARTEN_RADIUS - d) / d;
        p.x += dx * k; p.z += dz * k;
      } else {
        // środek w środku prostokąta — wypchnij najkrótszą drogą
        const opts = [
          [p.x - x1, -1, 0], [x2 - p.x, 1, 0], [p.z - z1, 0, -1], [z2 - p.z, 0, 1]
        ].sort((a, b) => a[0] - b[0]);
        p.x += opts[0][1] * (opts[0][0] + MARTEN_RADIUS);
        p.z += opts[0][2] * (opts[0][0] + MARTEN_RADIUS);
      }
    }
  }
}

// Pozycja i poza kuny na drabinie. Ciało kuny (lokalne +Z = głowa) układa się
// wzdłuż drabiny, grzbietem na zewnątrz; headUp = głową do góry / do dołu.
let martenLadderY = 0;
const _lpLocal = [
  [0, 1.13, 1.15], [0, 1.0, 0.8], [0.17, 0, 0.45], [-0.17, 0, 0.45],
  [0.17, 0, -0.45], [-0.17, 0, -0.45], [0, 0.8, -0.75]
].map((p) => new THREE.Vector3(p[0], p[1], p[2]));
const _lpGroundUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
const _lpGroundDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
function applyLadderPose(y, headUp) {
  const t = THREE.Math.clamp(y / LADDER_TOP_Y, 0, 1);
  const u = new THREE.Vector3(0, LADDER_TOP_Y, LADDER_TOP.z - LADDER_BASE.z).normalize(); // w górę drabiny
  const n = new THREE.Vector3(0, u.z, -u.y);                                               // na zewnątrz od drabiny
  const zAxis = headUp ? u.clone() : u.clone().negate();
  const xAxis = new THREE.Vector3().crossVectors(n, zAxis).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, n, zAxis));
  // tuż nad ziemią kuna płynnie wychodzi z pozy drabinowej do poziomej (nie zanurza głowy w trawie)
  const k = THREE.Math.clamp(1 - y / 1.2, 0, 1);
  if (k > 0) q.slerp(headUp ? _lpGroundUp : _lpGroundDown, k);
  martenMesh.quaternion.copy(q);
  martenMesh.position.set(
    LADDER_BASE.x,
    y + n.y * 0.14,
    LADDER_BASE.z + (LADDER_TOP.z - LADDER_BASE.z) * t + n.z * 0.14
  );
  // żadna część ciała (nos, łapy, ogon) nie może wejść pod ziemię
  martenMesh.updateMatrixWorld(true);
  let minY = Infinity;
  _lpLocal.forEach((p) => {
    const wy = p.clone().applyMatrix4(martenMesh.matrixWorld).y;
    if (wy < minY) minY = wy;
  });
  if (minY < 0.03) martenMesh.position.y += 0.03 - minY;
}

function setChaseBanner(on) {
  const el = document.getElementById('chase-banner');
  if (el) el.classList.toggle('hidden', !on);
}

function updateMarten(dt) {
  // migające okienko na dole ekranu — tylko gdy Aga naprawdę goni renifera
  setChaseBanner(!!(martenActive && martenMesh && gameActive &&
    (martenState === 'hala' || martenState === 'escaping' || martenState === 'climbing')));
  if (!martenActive || !martenMesh) return;

  // --- Wspinaczka po istniejącej drabinie do jej szczytu (głową do góry) ---
  if (martenState === 'climbing') {
    if (!playerCanSeeMarten(true)) return; // czeka, aż gracz ją zobaczy
    martenLadderY += 2.6 * dt;
    if (martenLadderY >= MARTEN_TOP_Y) {
      martenLadderY = MARTEN_TOP_Y;
      martenState = 'roof';
      martenWanderTimer = 0;
    }
    applyLadderPose(martenLadderY, true);
    return;
  }

  // --- Na szczycie drabiny: czeka. Gdy Agnieszka podjedzie pod drabinę, mówi, że
  //     trzeba ją zwabić i że postawi klatkę. ---
  if (martenState === 'roof') {
    martenWanderTimer += dt;
    applyLadderPose(MARTEN_TOP_Y + Math.sin(martenWanderTimer * 3) * 0.04, true);
    const dxl = tractor.position.x - LADDER_BASE.x;
    const dzl = tractor.position.z - LADDER_BASE.z;
    if (Math.hypot(dxl, dzl) < 6.5) startMartenTrapSequence();
    return;
  }

  // --- Klatka już stoi, a kuna 4 sekundy w ogóle nie reaguje ---
  if (martenState === 'cageWait') {
    martenWanderTimer += dt;
    applyLadderPose(MARTEN_TOP_Y + Math.sin(martenWanderTimer * 3) * 0.04, true);
    if (martenWanderTimer >= 4) {
      martenState = 'choosing';
      showBaitChoice();
    }
    return;
  }
  if (martenState === 'choosing') return;

  // --- Powoli schodzi po drabinie głową do przodu (w dół) ---
  if (martenState === 'descending') {
    martenLadderY -= 1.2 * dt;
    if (martenLadderY <= 0) {
      martenMesh.position.set(LADDER_BASE.x, 0, LADDER_BASE.z);
      martenMesh.rotation.set(0, Math.PI, 0);
      martenState = 'toCage';
    } else {
      applyLadderPose(martenLadderY, false);
    }
    return;
  }

  // --- Idzie do klatki po jagody; gdy dojdzie, klatka się zamyka ---
  if (martenState === 'toCage') {
    const cdx = MARTEN_CAGE_POS.x - martenMesh.position.x;
    const cdz = MARTEN_CAGE_POS.z - martenMesh.position.z;
    const cdist = Math.hypot(cdx, cdz);
    if (cdist < 0.06) {
      martenState = 'caged';
      if (martenCage) martenCage.userData.door.visible = true;
      setTimeout(finishMartenTrap, 800);
    } else {
      const step = Math.min(cdist, 1.6 * dt);
      martenMesh.position.x += (cdx / cdist) * step;
      martenMesh.position.z += (cdz / cdist) * step;
      martenMesh.rotation.y = Math.atan2(cdx, cdz);
    }
    return;
  }

  if (martenState === 'caged') return; // siedzi w klatce

  if (martenState === 'escaping') {
    if (!playerCanSeeMarten()) return; // gracz jej nie widzi — kuna czeka na niego
    if (martenHallPhase) { updateMartenHallEscape(dt); return; }
    const escapeSpeed = 12.5; // bardzo szybki, ale w pełni widoczny sprint (traktor max 9,5)
    martenPathS += escapeSpeed * dt;
    if (martenPathS >= martenPath.total) {
      const end = martenPath.pts[martenPath.pts.length - 1];
      martenMesh.position.set(end.x, 0, end.z);
      martenState = 'climbing'; // wchodzi po drabinie na dach
      martenLadderY = 0;
      return;
    }
    const q = pathPointAt(martenPath, martenPathS);
    martenMesh.position.x = q.x;
    martenMesh.position.z = q.z;
    martenMesh.rotation.y = Math.atan2(q.tx, q.tz);
    applyMartenNoTouchGuard();
    pushMartenOutOfSolids();
    return;
  }

  const dx0 = martenMesh.position.x - tractor.position.x;
  const dz0 = martenMesh.position.z - tractor.position.z;
  const distToTractor = Math.hypot(dx0, dz0);

  const catchRadius = 2.2;
  const nearMissRadius = 5.2; // próg, przy którym kuna zaczyna sprintem uciekać zamiast dać się złapać

  if (martenState === 'hala') {
    // W hali złapanie jest fizycznie niemożliwe — gdy traktor się zbliży
    // na tyle, że złapanie byłoby możliwe, kuna zawsze zdąży wybiec na
    // otwarty parking widocznym sprintem (bez znikania/teleportacji).
    if (distToTractor < nearMissRadius) {
      const dDoor = Math.hypot(tractor.position.x - PLOT4_CENTER_X, tractor.position.z - HALA2_BOUNDS.zMax);
      if (dDoor > 6) {   // traktor nie blokuje wyjścia — kuna rusza do drzwi (omijając traktor)
        beginMartenEscape();
        return;
      }
    }
  } else if (martenState === 'parking' && distToTractor < catchRadius) {
    catchMarten();
    return;
  }

  const bounds = martenBoundsFor(martenState);
  const fleeRadius = 10;
  // w ucieczce szybszy niż traktor (max 9,5); gdy nic mu nie grozi, spaceruje spokojniej
  const martenSpeed = distToTractor < fleeRadius ? 10 : 6;
  let dirX, dirZ;
  if (distToTractor < fleeRadius) {
    // ucieka od traktora
    dirX = dx0 / distToTractor;
    dirZ = dz0 / distToTractor;
    if (martenState === 'hala') {
      const e = 0.6, pp = martenMesh.position;
      const bx = (pp.x <= bounds.xMin + e && dirX < 0) || (pp.x >= bounds.xMax - e && dirX > 0);
      const bz = (pp.z <= bounds.zMin + e && dirZ < 0) || (pp.z >= bounds.zMax - e && dirZ > 0);
      if (bx && bz) { dirZ = 0; dirX = -Math.sign(dirX) || 1; }            // narożnik: wzdłuż ściany
      else if (bx) { dirZ = Math.sign(dirZ) || 1; dirX = 0; }              // ślizg wzdłuż ściany
      else if (bz) { dirX = Math.sign(dirX) || 1; dirZ = 0; }
    }
  } else {
    // losowe błądzenie, ze zmianą kierunku co jakiś czas
    martenWanderTimer -= dt;   // (w trybie błądzenia idzie wolniej niż w ucieczce)
    if (martenWanderTimer <= 0) {
      martenWanderAngle = Math.random() * Math.PI * 2;
      martenWanderTimer = 1.5 + Math.random() * 2;
    }
    dirX = Math.sin(martenWanderAngle);
    dirZ = Math.cos(martenWanderAngle);
  }

  // wygładzenie kierunku: przy ścianach znak kierunku przeskakiwał z klatki na klatkę (miganie)
  const dk = Math.min(1, dt * 9);
  martenDirX += (dirX - martenDirX) * dk;
  martenDirZ += (dirZ - martenDirZ) * dk;
  let sl = Math.hypot(martenDirX, martenDirZ);
  if (sl < 0.05) { martenDirX = dirX; martenDirZ = dirZ; sl = Math.hypot(dirX, dirZ) || 1; }
  dirX = martenDirX / sl; dirZ = martenDirZ / sl;
  let nx = martenMesh.position.x + dirX * martenSpeed * dt;
  let nz = martenMesh.position.z + dirZ * martenSpeed * dt;
  nx = THREE.Math.clamp(nx, bounds.xMin, bounds.xMax);
  nz = THREE.Math.clamp(nz, bounds.zMin, bounds.zMax);
  martenMesh.position.x = nx;
  martenMesh.position.z = nz;
  martenMesh.rotation.y = Math.atan2(dirX, dirZ);

  if (martenState === 'hala') {
    applyMartenNoTouchGuard();
    martenMesh.position.x = THREE.Math.clamp(martenMesh.position.x, bounds.xMin, bounds.xMax);
    martenMesh.position.z = THREE.Math.clamp(martenMesh.position.z, bounds.zMin, bounds.zMax);
  }
  pushMartenOutOfSolids();
}

// Twarda gwarancja: poza parkingiem traktor NIGDY nie może faktycznie
// dotknąć kuny — jeśli mimo unikania i sprintu dystans spadnie za nisko,
// kuna zostaje natychmiast odepchnięta na bezpieczną odległość.
function applyMartenNoTouchGuard() {
  if (martenState === 'parking' || !martenMesh) return;
  const gdx = martenMesh.position.x - tractor.position.x;
  const gdz = martenMesh.position.z - tractor.position.z;
  const gdist = Math.hypot(gdx, gdz);
  const hardMin = 2.8;
  if (gdist < hardMin && gdist > 0.001) {
    const push = hardMin - gdist;
    martenMesh.position.x += (gdx / gdist) * push;
    martenMesh.position.z += (gdz / gdist) * push;
  }
}

let martenFallVy = 0;
let martenShoutDone = false;

const MARTEN_TRAP_LINE = ['Agnieszka: Muszę ustawić świąteczną pułapkę i zwabić do niej reniferka.'];
const BAIT_CORRECT_LINE = ['Agnieszka: Dobra robota! Renifery uwielbiają świąteczny chleb ze smalcem!'];

// Klatka stoi na ziemi tuż przy drabinie (otwarta od strony drabiny).
const MARTEN_CAGE_POS = { x: LADDER_BASE.x, z: LADDER_BASE.z - 1.8 };

// tekstura laski cukrowej: ukośne czerwono-białe pasy (powtarzane wzdłuż słupka)
function makeCandyCaneMat(height) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#C62828';
  [-64, 0, 64].forEach((off) => {
    ctx.beginPath();
    ctx.moveTo(0, off); ctx.lineTo(64, off + 32); ctx.lineTo(64, off + 64); ctx.lineTo(0, off + 32);
    ctx.closePath();
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, height / 0.25);
  return new THREE.MeshToonMaterial({ map: tex, gradientMap: toonGradient });
}

function createMartenCage() {
  const g = new THREE.Group();
  const width = 1.4, length = 2.2, height = 1.85;   // wyższa (było 1,4 m) — poroże renifera nie przenika sufitu
  const metal = makeCandyCaneMat(height);           // słupki biało-czerwone jak laski świąteczne
  const dark = toonMat(0x4A4F55);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, length), dark);
  floor.position.y = 0.03;
  floor.receiveShadow = true;
  g.add(floor);
  const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, length), dark);
  top.position.y = height;
  top.castShadow = true;
  g.add(top);

  const barGeo = new THREE.CylinderGeometry(0.028, 0.028, height, 8);
  function addBar(parent, x, z) {
    const bar = new THREE.Mesh(barGeo, metal);
    bar.position.set(x, height / 2, z);
    parent.add(bar);
  }
  for (let i = 0; i <= 10; i++) {
    const z = -length / 2 + (length / 10) * i;
    addBar(g, -width / 2, z);
    addBar(g, width / 2, z);
  }
  for (let i = 0; i <= 6; i++) addBar(g, -width / 2 + (width / 6) * i, -length / 2); // tył

  // drzwi od strony drabiny — pojawiają się dopiero po zatrzaśnięciu
  const door = new THREE.Group();
  for (let i = 0; i <= 6; i++) addBar(door, -width / 2 + (width / 6) * i, length / 2);
  door.visible = false;
  g.add(door);
  g.userData.door = door;

  // przynęta: świąteczny chleb ze smalcem z tyłu klatki (pojawia się po dobrym wyborze)
  const bait = new THREE.Group();
  const breadMat = toonMat(0xC98B45);
  const lardMat = toonMat(0xFFF6E0);
  const breadSlice = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.4), breadMat);
  breadSlice.position.set(0, 0.1, -0.85);
  bait.add(breadSlice);
  const lard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.3), lardMat);
  lard.position.set(0, 0.16, -0.85);
  bait.add(lard);
  bait.visible = false;
  g.add(bait);
  g.userData.berries = bait;

  g.position.set(MARTEN_CAGE_POS.x, 0, MARTEN_CAGE_POS.z);
  return g;
}

function startMartenTrapSequence() {
  if (martenShoutDone) return;
  martenShoutDone = true;
  showDialogueModal(MARTEN_TRAP_LINE, placeMartenCage);
}

// ---------- Wybór przynęty (2. okienko) ----------
const baitModalEl = document.getElementById('bait-modal');
const baitOptionsEl = document.getElementById('bait-options');
const baitButtons = document.querySelectorAll('.bait-btn');
let baitLocked = false;

function showBaitChoice() {
  gameActive = false; // pauza, dopóki gracz nie wybierze
  baitLocked = false;
  baitOptionsEl.classList.remove('locked');
  baitButtons.forEach((b) => b.classList.remove('wrong', 'correct'));
  baitModalEl.classList.remove('hidden');
}

// Klatka staje przy drabinie; kuna przez 4 s nie reaguje, potem pojawia się wybór przynęty.
function placeMartenCage() {
  if (!martenMesh) return;
  martenCage = createMartenCage();
  scene.add(martenCage);
  martenState = 'cageWait';
  martenWanderTimer = 0;
}

function startMartenDescent() {
  if (!martenMesh) return;
  martenLadderY = MARTEN_TOP_Y;
  martenState = 'descending';
}

baitButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (baitLocked) return;
    if (btn.dataset.bait === 'bread') {
      baitLocked = true;
      baitOptionsEl.classList.add('locked');
      btn.classList.add('correct');
      if (martenCage) martenCage.userData.berries.visible = true; // chleb ze smalcem widać w klatce
      setTimeout(() => {
        baitModalEl.classList.add('hidden');
        showDialogueModal(BAIT_CORRECT_LINE, startMartenDescent);
      }, 700);
    } else {
      // zły wybór — przycisk mruga na czerwono
      btn.classList.remove('wrong');
      void btn.offsetWidth;
      btn.classList.add('wrong');
    }
  });
  btn.addEventListener('animationend', () => btn.classList.remove('wrong'));
});

function finishMartenTrap() {
  if (martenState !== 'caged') return; // gra zrestartowana w międzyczasie
  showDialogueModal(['Agnieszka: Teraz podczep świąteczną przyczepkę.'], startHitchPhase);
}

const MARTEN_INTRO_LINE = ['Agnieszka: Czy ja dobrze słyszę dźwięk dzwoneczka dobiegający z hali? To pewnie reniferek, który uciekł Mikołajowi! Muszę go złapać, żeby Mikołaj mógł go sobie odebrać! Ruszam na halę!'];
const MARTEN_CAUGHT_LINE = ['Agnieszka: Świetnie! Renifer dał się złapać na świąteczny chleb ze smalcem!'];
const TRAILER_NEEDED_LINE = ['Agnieszka: Musimy teraz go wywieźć. Potrzebna będzie świąteczna przyczepka.'];

function catchMarten() {
  removeMarten();
  gameActive = false;
  showDialogueModal(MARTEN_CAUGHT_LINE, () => {
    setTimeout(triggerVictory, 600);
  });
}

// ---------- Game state ----------
let score = 0;
let lives = 3;
let gameActive = false;
let speechTimer = null;
let itemCounts = {};
let plot2Unlocked = false;
let arenaCompleted = false;
let awaitingSlab1 = false;
let awaitingSlab2 = false;
let spawnedBigBags = [];

const livesIcons = document.querySelectorAll('#lives .life-icon');
const scoreValueEl = document.getElementById('score-value');
const speechEl = document.getElementById('speech-bubble');
const dangerFlashEl = document.getElementById('danger-flash');
const hudEl = document.getElementById('hud');

function updateLivesUI() {
  livesIcons.forEach((icon, idx) => icon.classList.toggle('lost', idx >= lives));
}
function updateScoreUI() {
  scoreValueEl.textContent = score;
}
function showSpeech(text, duration) {
  if (madziaActive && !madziaAllow) return;   // w trakcie „wściekłej Madzi” mówi tylko Madzia
  speechEl.textContent = text;
  speechEl.classList.add('visible');
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => speechEl.classList.remove('visible'), duration || 3600);
}
function flashDanger() {
  dangerFlashEl.classList.add('active');
  setTimeout(() => dangerFlashEl.classList.remove('active'), 350);
}

const INTRO_LINES = [
  'Najpierw posprzątaj łąkę, żeby św. Mikołaj miał gdzie lądować. Już nadchodzi czas.'
];

function playIntro() {
  showDialogueModal(INTRO_LINES);
}

function checkWin() {
  return GOOD_TYPES.every((t) => (itemCounts[t.id] || 0) >= WIN_TARGET_PER_ITEM);
}

function openGate() {
  gateGroup.visible = false;
  gateOpen = true;
}

// ---------- Mechanika "wywózki na płytę obornikową" ----------
const MEADOW_DONE_LINE = ['Agnieszka: Czas wywieźć te śmieci na płytę obornikową.'];
const ARENA_TASK_LINE = ['Agnieszka: Teraz czas na posprzątanie ujeżdżalni.'];
const SLAB2_LINE = ['Agnieszka: Dobra robota! Posprzątaliśmy gospodarstwo!'];
const ARENA_DONE_LINE = ['Agnieszka: To też wywieź na płytę.'];
const MANURE_SLAB_HALF = 3.5; // płyta jest kwadratem 7x7

function isTractorOnManureSlab() {
  return Math.abs(tractor.position.x - MANURE_SLAB_CENTER.x) < MANURE_SLAB_HALF &&
         Math.abs(tractor.position.z - MANURE_SLAB_CENTER.z) < MANURE_SLAB_HALF;
}

function spawnBigGarbageBag(index) {
  const bag = createBigGarbageBag();
  // worki lądują na płycie obornikowej, po jej zachodniej stronie
  const offsetZ = index === 1 ? 1.0 : -1.0;
  bag.position.set(MANURE_SLAB_CENTER.x - 1.9, 0.55, MANURE_SLAB_CENTER.z + offsetZ);
  bag.rotation.y = index === 1 ? 0.3 : -0.5;
  scene.add(bag);
  spawnedBigBags.push(bag);
}

function playMeadowDoneDialogue() {
  showDialogueModal(MEADOW_DONE_LINE, () => {
    openGate();
    awaitingSlab1 = true;
  });
}

function playArenaDoneDialogue() {
  showDialogueModal(ARENA_DONE_LINE, () => {
    awaitingSlab2 = true;
  });
}

function checkSlabDelivery() {
  if (!gameActive) return;
  if (awaitingSlab1 && isTractorOnManureSlab()) {
    awaitingSlab1 = false;
    spawnBigGarbageBag(1);
    // worek stoi na płycie — POZIOM 1 ukończony -> ekran końca dnia
    setTimeout(() => showDayDone(1), 900);
  } else if (awaitingSlab2 && isTractorOnManureSlab()) {
    awaitingSlab2 = false;
    spawnBigGarbageBag(2);
    setTimeout(() => showDayDone(2), 1000);   // POZIOM 2 ukończony -> ekran końca dnia
  }
}

// ---------- Big centered dialogue modal (pauses the game) ----------
let dialogueQueue = [];
let dialogueActive = false;
let dialogueOnComplete = null;
const dialogueModalEl = document.getElementById('dialogue-modal');
const dialogueTextEl = document.getElementById('dialogue-text');

function advanceDialogue() {
  if (!dialogueActive) return;
  if (dialogueQueue.length === 0) {
    dialogueModalEl.classList.add('hidden');
    dialogueActive = false;
    gameActive = true;
    const cb = dialogueOnComplete;
    dialogueOnComplete = null;
    if (cb) cb();
    return;
  }
  dialogueTextEl.textContent = dialogueQueue.shift();
  dialogueModalEl.classList.remove('hidden');
}

// Okienko o radyjku — doklejane na końcu pierwszego dialogu każdego uruchomionego poziomu.
// Poziom 1: „zaczynamy”, poziomy 2-5: „kontynuujmy”. Ustawiane w startRun(), zużywane tu jednorazowo.
const RADIO_LINE_START = 'Włącz radyjko i zaczynamy świąteczną przygodę!';
const RADIO_LINE_CONTINUE = 'Włącz radyjko i kontynuujmy świąteczną przygodę!';
let pendingRadioLine = null;

function showDialogueModal(lines, onComplete) {
  if (madziaActive && !madziaAllow) return;
  dialogueQueue = lines.slice();
  if (pendingRadioLine) { dialogueQueue.push(pendingRadioLine); pendingRadioLine = null; }
  dialogueOnComplete = onComplete || null;
  dialogueActive = true;
  gameActive = false; // pauza — traktor i przedmioty zamrożone, dopóki gracz nie przeklika
  advanceDialogue();
}

window.addEventListener('keydown', (e) => {
  if (dialogueActive && (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar')) {
    e.preventDefault();
    advanceDialogue();
  }
});
dialogueModalEl.addEventListener('click', () => { if (dialogueActive) advanceDialogue(); });
dialogueModalEl.addEventListener('touchstart', (e) => {
  if (dialogueActive) { e.preventDefault(); advanceDialogue(); }
}, { passive: false });

const SECOND_CAT_LINE = 'To już drugi zebrany kot! Uważaj, bo złapanie trzeciego zakończy grę!';

function handleCollect(type) {
  if (type.bad) {
    lives = Math.max(0, lives - 1);
    updateLivesUI();
    flashDanger();
  } else {
    score++;
    itemCounts[type.id] = (itemCounts[type.id] || 0) + 1;
    updateScoreUI();
  }
  // drugi przejechany kot (zostało jedno życie) — ostrzeżenie zamiast zwykłej kwestii
  if (type.bad && lives === 1) showSpeech(SECOND_CAT_LINE, 5500);
  else showSpeech(type.text, type.duration);

  if (lives <= 0 && gameActive) {
    gameActive = false;
    setTimeout(triggerGameOver, 1500);
  } else if (!type.bad && !plot2Unlocked && checkWin() && gameActive) {
    plot2Unlocked = true;
    setTimeout(clearItems, 0);   // znikają wszystkie pozostałe koty z łąki (po zakończeniu pętli kolizji)
    // poczekaj aż dymek zebranego przedmiotu zniknie, dopiero potem kwestia Agnieszki
    setTimeout(playMeadowDoneDialogue, 1800);
  } else if (!type.bad && arenaStarted && !arenaCompleted && checkArenaWin() && gameActive) {
    arenaCompleted = true;
    setTimeout(clearArenaItems, 0);   // znikają wszystkie pozostałe koty z ujeżdżalni
    setTimeout(playArenaDoneDialogue, 1800);
  }
}

function triggerGameOver() {
  if (madziaActive) return;
  document.getElementById('gameover-screen').classList.remove('hidden');
  hudEl.classList.add('hidden');
}

// domyślny tekst ekranu końcowego; triggerVictory(html) może go podmienić (prasa kostkująca)
const victoryDescEl = document.getElementById('victory-desc');
const victoryDescDefault = victoryDescEl.innerHTML;
function triggerVictory(descHtml) {
  if (madziaActive) return;
  victoryDescEl.innerHTML = descHtml || victoryDescDefault;
  document.getElementById('victory-screen').classList.remove('hidden');
  hudEl.classList.add('hidden');
}

// Zaczyna rozgrywkę od wskazanego poziomu (1 = normalny start od początku, z intro).
// Wszystko, co robi dawny startGame(), dzieje się tu — dla poziomów > 1 dodatkowo
// ustawiamy świat tak, jakby poprzednie zadania były już wykonane (applyLevelStart).
let cheatStartLevel = false;   // true tylko na czas startu z cheatu planszaN (omija blokadę datą)
function startRun(levelId) {
  levelId = Math.min(levelId || 1, MAX_PLAYABLE_LEVEL);
  if (!cheatStartLevel && !isLevelUnlocked(levelId)) return;   // zablokowany datą — nie startujemy (cheat plansza2-5 to omija)
  currentRunLevel = levelId;
  closePause();   // start/restart poziomu zawsze zdejmuje pauzę i chowa menu pauzy
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('gameover-screen').classList.add('hidden');
  document.getElementById('victory-screen').classList.add('hidden');
  document.getElementById('dayend-screen').classList.add('hidden');
  document.getElementById('madzia-screen').classList.add('hidden');
  resetMadzia();
  hudEl.classList.remove('hidden');

  score = 0;
  lives = 3;
  itemCounts = {};
  plot2Unlocked = false;
  arenaStarted = false;
  arenaCompleted = false;
  arenaGoodQueue = [];
  awaitingSlab1 = false;
  awaitingSlab2 = false;
  spawnedBigBags.forEach((b) => scene.remove(b));
  spawnedBigBags = [];
  removeMarten();
  resetTrailer();
  resetBladeTask();
  gateOpen = false;
  gateGroup.visible = true;
  dialogueActive = false;
  dialogueQueue = [];
  dialogueOnComplete = null;
  dialogueModalEl.classList.add('hidden');
  baitModalEl.classList.add('hidden');
  toolsModalEl.classList.add('hidden');
  demolitionEl.classList.add('hidden');
  cancelLetterTask();
  updateScoreUI();
  updateLivesUI();

  tractor.position.set(0, 0, 10);
  tractor.rotation.y = 0;
  speed = 0;

  clearItems();
  clearArenaItems();
  goodQueue = shuffle(
    GOOD_TYPES.flatMap((t) => [t, t])
  );
  gameActive = true;
  pendingRadioLine = (levelId === 1) ? RADIO_LINE_START : RADIO_LINE_CONTINUE;
  if (levelId === 1) {
    for (let i = 0; i < MAX_ITEMS; i++) spawnItem();
    playIntro();
  } else {
    applyLevelStart(levelId);
  }
  pendingRadioLine = null;   // gdyby żaden dialog się nie pokazał, nie przenosimy okienka na później
}
function startGame() { startRun(1); }   // przycisk START: zawsze od poziomu 1, poziomy po kolei

document.getElementById('restart-btn').addEventListener('click', () => startRun(currentRunLevel));   // game over: powtórz ten sam poziom
document.getElementById('madzia-restart-btn').addEventListener('click', () => startRun(currentRunLevel));

// ---------- Sekretny kod: wpisanie "janusz" w dowolnym momencie przenosi
// natychmiast na ujeżdżalnię (drugi poziom sprzątania) ----------
let secretBuffer = '';
window.addEventListener('keydown', (e) => {
  if (e.key.length !== 1) return;
  secretBuffer = (secretBuffer + e.key.toLowerCase()).slice(-24);
  const normBuf = secretBuffer.replace(/\s+/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  const planszaMatch = /plansza([2-5])$/.exec(secretBuffer);
  if (planszaMatch) {
    // CHEAT (test): w poziomie 1 wpisz plansza2 … plansza5, aby od razu odpalić dany poziom
    secretBuffer = '';
    if (gameActive && currentRunLevel === 1 && !madziaActive) {
      cheatStartLevel = true;
      try { startRun(Number(planszaMatch[1])); } finally { cheatStartLevel = false; }
    }
  } else if (normBuf.endsWith('wscieklamadzia')) {
    secretBuffer = '';
    triggerMadzia();
  } else if (secretBuffer.endsWith('janusz')) {
    secretBuffer = '';
    triggerSecretSkipToArena();
  } else if (secretBuffer.endsWith('puma')) {
    secretBuffer = '';
    triggerSecretSkipToMarten();
  } else if (secretBuffer.endsWith('koszenie')) {
    secretBuffer = '';
    triggerSecretSkipToMowing();
  } else if (secretBuffer.endsWith('prasowanie')) {
    secretBuffer = '';
    if (MAX_PLAYABLE_LEVEL >= 7) triggerSecretSkipToBaling();   // poziomy 6+ wyłączone
  } else if ((secretBuffer.endsWith('kostki') || secretBuffer.endsWith('dziadek'))) {
    secretBuffer = '';
    if (MAX_PLAYABLE_LEVEL >= 8) triggerSecretSkipToHay();      // poziomy 6+ wyłączone
  }
});

function triggerSecretSkipToArena() {
  if (!gameActive) return;
  plot2Unlocked = true;
  gateOpen = true;
  gateGroup.visible = false;
  tractor.position.set(PLOT3_CENTER_X, 0, PLAY_Z_MIN + 4);
  tractor.rotation.y = 0;
  speed = 0;
  if (!arenaStarted) startArenaItems();
}


// Sekretny kod "puma": przenosi na płytę obornikową w chwili, gdy zaczyna się
// wątek kuny (tuż po wywiezieniu śmieci z ujeżdżalni).
function triggerSecretSkipToMarten() {
  if (!gameActive || dialogueActive) return;
  plot2Unlocked = true;
  arenaStarted = true;
  arenaCompleted = true;
  awaitingSlab1 = false;
  awaitingSlab2 = false;
  gateOpen = true;
  gateGroup.visible = false;
  clearItems();
  clearArenaItems();
  while (spawnedBigBags.length < 2) spawnBigGarbageBag(spawnedBigBags.length + 1);
  removeMarten();
  resetTrailer();
  tractor.position.set(MANURE_SLAB_CENTER.x + 1.5, 0, MANURE_SLAB_CENTER.z);
  tractor.rotation.y = 0;
  speed = 0;
  showDialogueModal(MARTEN_INTRO_LINE, spawnMarten);
}

// Sekretny kod "koszenie": przenosi do chwili, gdy deski z placu zabaw leżą już
// na płycie obornikowej i Agnieszka zapowiada koszenie łąki.
function triggerSecretSkipToMowing() {
  if (!gameActive || dialogueActive || letterTask) return;
  startSnowLevel();   // poziom 5: odśnieżanie łąki lemieszem (zamiast koszenia)
}

// Wspólny stan świata dla kodów „koszenie” i „prasowanie”: plac zabaw rozebrany,
// deski na płycie obornikowej, lemiesz podpięty, przyczepka odstawiona.
function prepareSkipToMowing() {
  plot2Unlocked = true;
  arenaStarted = true;
  arenaCompleted = true;
  awaitingSlab1 = false;
  awaitingSlab2 = false;
  gateOpen = true;
  gateGroup.visible = false;
  clearItems();
  clearArenaItems();
  while (spawnedBigBags.length < 2) spawnBigGarbageBag(spawnedBigBags.length + 1);
  removeMarten();
  resetTrailer();
  resetBladeTask();       // czyści też zadanie kosiarki i trawę
  // lemiesz jest już podpięty z przodu traktora
  scene.remove(blade);
  tractor.add(blade);
  blade.position.set(0, 0, BLADE_FRONT_DIST);
  blade.rotation.set(0, 0, 0);
  blade.userData.stand.visible = false;
  const bi = FARM_BLOCKERS.indexOf(BLADE_BLOCKER);
  if (bi >= 0) FARM_BLOCKERS.splice(bi, 1);
  bladeBlockerActive = false;
  bladeArrow.visible = false;
  bladePhase = 'attached';
  bladeTaskStage = 'done';
  // plac zabaw jest już rozebrany
  PLAYGROUND.groups.forEach((gr) => scene.remove(gr));
  PLAYGROUND.blockers.forEach((b) => {
    const i = FARM_BLOCKERS.indexOf(b);
    if (i >= 0) FARM_BLOCKERS.splice(i, 1);
  });
  playgroundRemoved = true;
  // bałwan już stoi na zielonym polu, przyczepka stoi odpięta
  secondHitch = true;
  removeDebris();
  buildSnowmanInstant();
  const cx = MANURE_SLAB_CENTER.x, cz = MANURE_SLAB_CENTER.z;
  debrisField.visible = false;
  trailerPhase = 'parked';
  hitchStage = null;
  hideHint();
  tractor.position.set(cx + 1.5, 0, cz);
  tractor.rotation.y = 0;
  speed = 0;
}

// Sekretny kod "prasowanie": przenosi do chwili, gdy łąka jest skoszona, siano przewrócone
// i ułożone w wały, kosiarka i pająk stoją odstawione, a Agnieszka każe jechać po prasę kostkującą.
function triggerSecretSkipToBaling() {
  if (!gameActive || dialogueActive || letterTask) return;
  prepareSkipToMowing();   // czyści też kosiarkę, pająka, prasę, trawę i wały siana

  // łąka skoszona (stan 1) → cała skoszona trawa przewrócona i ułożona w wały (stan 2),
  // dokładnie tą samą drogą co w grze: pająk jedzie pasami po łące
  for (let i = 0; i < grassCount; i++) {
    if (!grassCut[i]) { grassCut[i] = 1; grassCutCount++; setGrassLying(i); }
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
  const keepX = tractor.position.x, keepZ = tractor.position.z;
  tractor.rotation.y = 0;
  const zStart = MEADOW_GRASS.z1 - TEDDER_CUT_Z1, zEnd = MEADOW_GRASS.z2 - TEDDER_CUT_Z2;
  // oś wału musi zostać wewnątrz łąki (2 m od ogrodzenia), a przejazdy są rozłożone równomiernie
  const pxMin = MEADOW_GRASS.x1 + TEDDER_HALF_W - 0.2;
  const pxMax = MEADOW_GRASS.x2 - 2.0;
  const passes = Math.ceil((pxMax - pxMin) / (TEDDER_HALF_W * 1.9)) + 1;
  for (let n = 0; n < passes; n++) {
    const px = pxMin + (pxMax - pxMin) * n / (passes - 1);
    for (let pz = zStart; pz <= zEnd + 0.7; pz += 0.7) {
      tractor.position.set(px, 0, pz);
      tedderBuildWindrows(tedUnderTedder());
    }
  }
  closeWindrow(true);
  tractor.position.set(keepX, 0, keepZ);

  // kosiarka i pająk stoją odstawione na swoich miejscach
  mowerPhase = 'parked'; mowStage = 'done';
  mowerField.visible = false; mowerArrow.visible = false;
  tedderPhase = 'parked'; tedStage = 'done';
  tedderField.visible = false; tedderArrow.visible = false;
  hideHint();
  showDialogueModal(['Agnieszka: Pojedź po prasę kostkującą.'], startBalerPhase);
}

// ============================================================================
// SYSTEM POZIOMÓW I TRWAŁEGO ODBLOKOWYWANIA (localStorage)
//   - lista poziomów:      LEVELS (niżej)
//   - zapis postępu:       saveProgress()   -> localStorage
//   - odczyt postępu:      loadProgress()   -> localStorage
//   - odblokowanie kolejnego poziomu: completeLevel(n), wołane w miejscach,
//     gdzie kończy się dane zadanie (playMeadowDoneDialogue, playArenaDoneDialogue,
//     parkTrailer, unloadDebrisOnSlab, parkMower, parkTedder, parkBaler, parkHay)
//   - start wybranego poziomu: startRun(id) -> applyLevelStart(id)
// Brak kont, serwera i zewnętrznych usług — postęp żyje tylko w tej przeglądarce.
// ============================================================================

// ---------- LISTA POZIOMÓW (tu definiujemy poziomy) ----------
// Każdy poziom odpowiada jednemu zadaniu z gry. Kolejność = kolejność odblokowywania.
const MAX_PLAYABLE_LEVEL = 5;   // gra kończy się na poziomie 5; poziomy 6+ są ukryte i niedostępne (kod zostaje)
const LEVELS = [
  { id: 1, name: 'Sprzątanie łąki',        icon: '<svg class="lvl-svg" viewBox="0 0 64 64" aria-hidden="true"><rect x="30" y="24" width="4" height="22" fill="#8A5A25"/><path d="M22 46 H42 L48 61 H16 Z" fill="#E0B34A" stroke="#8A6A1C" stroke-width="1.5" stroke-linejoin="round"/><path d="M24 50 L22 60 M30 50 L29 60 M36 50 L36 60 M42 50 L44 60" stroke="#8A6A1C" stroke-width="1.2"/><rect x="22" y="43" width="20" height="5" rx="1.5" fill="#B3352A"/><g stroke="#C9A56B" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M22 12 Q16 7 15 1"/><path d="M19.5 8.5 Q14 8 11 4"/><path d="M42 12 Q48 7 49 1"/><path d="M44.5 8.5 Q50 8 53 4"/></g><path d="M12 28 C12 14 20 9 32 9 C44 9 52 14 52 28 Z" fill="#8B5A2B"/><rect x="10" y="23" width="44" height="8" rx="3.5" fill="#5C3A1A"/><circle cx="32" cy="9" r="3.6" fill="#D62828"/></svg>' },
  { id: 2, name: 'Sprzątanie ujeżdżalni',  icon: '<span class="lvl-hat-wrap">🐴<svg class="lvl-hat" viewBox="0 0 40 32" aria-hidden="true"><path d="M5 26 C6 12 16 4 28 6 C32 7 35 10 36 16 C32 14 29 15 27 18 L36 26 Z" fill="#D62828"/><rect x="2" y="23" width="36" height="8" rx="4" fill="#fff"/><circle cx="35" cy="16" r="4.5" fill="#fff"/></svg></span>' },
  { id: 3, name: 'Łapanie renifera',       icon: '🦌' },
  { id: 4, name: 'Lepienie bałwana',        icon: '⛄' },
  { id: 5, name: 'Odśnieżanie łąki',       icon: '❄️' },
  { id: 6, name: 'Przewracanie siana',     icon: '🔄' },
  { id: 7, name: 'Prasowanie siana',       icon: '📦' },
  { id: 8, name: 'Zebranie siana',         icon: '🚛' }
];

// ---------- DATY ODBLOKOWANIA (czas z zegara urządzenia, lokalna północ) ----------
// [rok, miesiąc, dzień]. Poziom jest dostępny od północy podanego dnia — i już zawsze potem.
const LEVEL_UNLOCK_DATES = {
  1: [2026, 12, 2],
  2: [2026, 12, 3],
  3: [2026, 12, 4],
  4: [2026, 12, 5],
  5: [2026, 12, 6]
};
function levelUnlockTime(id) { const d = LEVEL_UNLOCK_DATES[id]; return new Date(d[0], d[1] - 1, d[2]).getTime(); }
function levelDateLabel(id) {
  const d = LEVEL_UNLOCK_DATES[id];
  return String(d[2]).padStart(2, '0') + '.' + String(d[1]).padStart(2, '0') + '.' + d[0];
}
function isLevelUnlocked(id) { return !!LEVEL_UNLOCK_DATES[id] && id <= MAX_PLAYABLE_LEVEL && Date.now() >= levelUnlockTime(id); }

// ---------- ZAPIS / ODCZYT postępu (zbiór ukończonych poziomów, localStorage) ----------
const PROGRESS_KEY = 'wiercanskaGra.completedLevels';
let progressMemory = [];     // kopia w pamięci — gdyby localStorage był zablokowany (tryb prywatny itp.)
let currentRunLevel = 1;     // który poziom jest aktualnie rozgrywany (do „Zagraj ponownie”)

function loadCompleted() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.map(Number).filter((n) => n >= 1 && n <= MAX_PLAYABLE_LEVEL);
    }
  } catch (e) { /* localStorage niedostępny — użyjemy pamięci */ }
  return progressMemory.slice();
}
function markLevelDone(id) {
  if (id < 1 || id > MAX_PLAYABLE_LEVEL) return;
  const done = loadCompleted();
  if (done.indexOf(id) === -1) done.push(id);
  progressMemory = done;
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(done)); } catch (e) { /* ignoruj */ }
}
function completeLevel() { /* stare wywołania wyłączone — ukończenie zapisuje markLevelDone (showDayDone / finał 5) */ }

// ---------- KONIEC DNIA (poziomy 1-4) ----------
const dayendScreenEl = document.getElementById('dayend-screen');
function showDayDone(id) {
  if (madziaActive || currentRunLevel !== id) return;     // gra zrestartowana / inny poziom w międzyczasie
  markLevelDone(id);
  gameActive = false;
  hideHint();
  hudEl.classList.add('hidden');
  dayendScreenEl.classList.remove('hidden');
}

// ---------- LISTA POZIOMÓW NA EKRANIE STARTOWYM ----------
const startScreenEl = document.getElementById('start-screen');
const levelsListEl = document.getElementById('levels-list');
const levelsProgressEl = document.getElementById('levels-progress');
const startBackBtn = document.getElementById('start-back-btn');

function renderLevelsScreen() {
  const done = loadCompleted();
  levelsListEl.innerHTML = '';
  LEVELS.filter((lv) => lv.id <= MAX_PLAYABLE_LEVEL).forEach((lv) => {
    const unlocked = isLevelUnlocked(lv.id);
    const isDone = done.indexOf(lv.id) !== -1;
    const row = document.createElement(unlocked ? 'button' : 'div');
    row.className = 'lvl-row' + (unlocked ? '' : ' locked') + (isDone ? ' done' : '');
    row.dataset.level = String(lv.id);
    if (unlocked) row.type = 'button';
    else row.setAttribute('aria-disabled', 'true');
    row.innerHTML =
      '<span class="lvl-row-icon">' + lv.icon + '</span>' +
      '<span class="lvl-row-text"><span class="lvl-row-num">Poziom ' + lv.id + '</span><span class="lvl-row-name">' + lv.name + '</span></span>' +
      '<span class="lvl-row-date">' + (isDone ? '✓ ' : (unlocked ? '' : '🔒 ')) + levelDateLabel(lv.id) + '</span>';
    levelsListEl.appendChild(row);
  });
  levelsProgressEl.textContent = 'Ukończono: ' + done.length + ' / ' + MAX_PLAYABLE_LEVEL;
}

let levelsFromPause = false;   // true, gdy lista została otwarta z menu pauzy (Wróć -> menu pauzy)
function openLevelsScreen(fromPause) {
  levelsFromPause = fromPause === true;
  ['gameover-screen', 'victory-screen', 'dayend-screen', 'madzia-screen', 'tickets-screen', 'pause-menu'].forEach((id) => document.getElementById(id).classList.add('hidden'));
  renderLevelsScreen();
  startBackBtn.classList.toggle('hidden', !levelsFromPause);
  startScreenEl.classList.remove('hidden');
}
function closeLevelsScreen() {   // tylko gdy otwarte z pauzy: wracamy do menu pauzy
  startScreenEl.classList.add('hidden');
  if (levelsFromPause) document.getElementById('pause-menu').classList.remove('hidden');
  levelsFromPause = false;
}

// Kliknięcie w wiersz: zablokowane (div) nic nie robią. Odblokowany -> od razu start gry.
levelsListEl.addEventListener('click', (e) => {
  const row = e.target.closest('.lvl-row');
  if (!row || row.classList.contains('locked')) return;
  const id = Number(row.dataset.level);
  if (!isLevelUnlocked(id)) return;
  startRun(id);
});
startBackBtn.addEventListener('click', closeLevelsScreen);
document.getElementById('victory-levels-btn').addEventListener('click', () => openLevelsScreen(false));
document.getElementById('gameover-levels-btn').addEventListener('click', () => openLevelsScreen(false));
document.getElementById('madzia-levels-btn').addEventListener('click', () => openLevelsScreen(false));
document.getElementById('dayend-levels-btn').addEventListener('click', () => openLevelsScreen(false));
document.getElementById('tickets-levels-btn').addEventListener('click', () => openLevelsScreen(false));
renderLevelsScreen();
// odświeżanie listy (np. strona otwarta przez północ albo karta wraca z tła)
setInterval(() => { if (!startScreenEl.classList.contains('hidden')) renderLevelsScreen(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !startScreenEl.classList.contains('hidden')) renderLevelsScreen(); });

// ---------- MENU PAUZY (Esc w trakcie gry) ----------
// Esc zatrzymuje grę (flaga paused — pętla animate() przestaje aktualizować świat)
// i pokazuje menu: Powrót do gry / Poziomy / Zacznij grę od początku.
// Powrót do gry odtwarza dokładnie ten sam stan (np. dialog czy mini-grę, które były otwarte).
let paused = false;
const pauseMenuEl = document.getElementById('pause-menu');
function isRunActive() {
  return ['start-screen', 'gameover-screen', 'victory-screen', 'dayend-screen', 'madzia-screen', 'tickets-screen']
    .every((id) => document.getElementById(id).classList.contains('hidden'));
}
function openPause() { paused = true; pauseMenuEl.classList.remove('hidden'); }
function closePause() { paused = false; pauseMenuEl.classList.add('hidden'); }
document.getElementById('pause-resume-btn').addEventListener('click', closePause);
document.getElementById('pause-levels-btn').addEventListener('click', () => openLevelsScreen(true));
document.getElementById('pause-restart-btn').addEventListener('click', () => startRun(currentRunLevel));   // ten poziom od początku (startRun zdejmuje pauzę)

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat) return;
  if (!startScreenEl.classList.contains('hidden')) { if (levelsFromPause) closeLevelsScreen(); }
  else if (paused) closePause();
  else if (isRunActive()) openPause();
});
// Na czas pauzy blokujemy wszystkie klawisze gry (WASD, P/L/K/Y, spacja w dialogach...).
// Listener w fazie przechwytywania odpala się przed pozostałymi; Esc i puszczanie klawiszy przechodzą.
window.addEventListener('keydown', (e) => {
  if (paused && e.key !== 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); }
}, true);

// ---------- Start wybranego poziomu (poziom > 1) ----------
// Wywoływane z startRun() po standardowym resecie świata. Ustawia świat tak, jakby
// wcześniejsze zadania były wykonane, i uruchamia dokładnie wybrane zadanie.
// Wykorzystuje te same funkcje co sekretne kody (trigger/prepareSkipTo...).
function applyLevelStart(id) {
  if (id === 2) {
    // stan po wywózce śmieci z łąki: brama otwarta, worek na płycie, Agnieszka zapowiada ujeżdżalnię
    plot2Unlocked = true;
    gateOpen = true;
    gateGroup.visible = false;
    clearItems();
    spawnBigGarbageBag(1);
    tractor.position.set(MANURE_SLAB_CENTER.x + 1.5, 0, MANURE_SLAB_CENTER.z);
    tractor.rotation.y = 0;
    speed = 0;
    showDialogueModal(ARENA_TASK_LINE);          // przedmioty na ujeżdżalni pojawią się po wjeździe (checkArenaEntry)
  } else if (id === 3) {
    triggerSecretSkipToMarten();                 // kuna w hali 2
  } else if (id === 4) {
    // sprzątanie i kuna zrobione, przyczepka stoi zaparkowana na parkingu
    plot2Unlocked = true; arenaStarted = true; arenaCompleted = true;
    awaitingSlab1 = false; awaitingSlab2 = false;
    gateOpen = true; gateGroup.visible = false;
    clearItems(); clearArenaItems();
    while (spawnedBigBags.length < 2) spawnBigGarbageBag(spawnedBigBags.length + 1);
    removeMarten();
    trailerPhase = 'parked';
    hitchStage = null;
    tractor.position.set(-125, 0, -8);
    tractor.rotation.y = Math.PI;                // przodem w stronę przyczepki / lemiesza
    speed = 0;
    showDialogueModal(['Agnieszka: Czas ulepić bałwana! Najpierw pojedź po lemiesz.'], startBladePhase);
  } else if (id === 5) {
    triggerSecretSkipToMowing();                 // odśnieżanie łąki (poziom 5)
  } else if (id === 6) {
    // łąka skoszona, kosiarka odstawiona — zadanie przewracania siana pająkiem
    prepareSkipToMowing();
    for (let i = 0; i < grassCount; i++) {
      if (!grassCut[i]) { grassCut[i] = 1; grassCutCount++; setGrassLying(i); }
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    grassMesh.instanceColor.needsUpdate = true;
    mowerPhase = 'parked'; mowStage = 'done';
    mowerField.visible = false; mowerArrow.visible = false;
    hideHint();
    showDialogueModal(['Agnieszka: Teraz czas na pająka!'], startTedderPhase);
  } else if (id === 7) {
    triggerSecretSkipToBaling();                 // prasowanie siana
  } else if (id === 8) {
    triggerSecretSkipToHay();                    // zbieranie kostek
  }
}

// ============================================================================
// AUDIO: tło (traktor + łąka) oraz radio samochodowe z jedną stacją (Merry Christmas Everyone)
// ============================================================================
const AMBIENT_VOL = 0.55;          // normalna głośność tła
const AMBIENT_VOL_RADIO_ON = 0.08; // znacznie ściszone, gdy gra radio
const RADIO_VOL = 0.75;

const RADIO_STATIONS = [
  { name: 'MERRY CHRISTMAS EVERYONE', file: 'audio/Merry_Christmas_Everyone.mp3' }
];

const radioErrors = {}; // idx/'ambient' -> komunikat błędu (diagnostyka na wyświetlaczu)

function makeLoopAudio(src, vol, errorKey) {
  const a = new Audio(src);
  a.loop = true;
  a.volume = vol;
  a.preload = 'auto';
  a.addEventListener('error', () => {
    const code = a.error ? a.error.code : '?';
    radioErrors[errorKey] = `BŁĄD PLIKU (${code}): ${src}`;
    console.error('Audio error', src, a.error);
    updateRadioUI();
  });
  return a;
}

const ambientTractor = makeLoopAudio('audio/Traktor.mp3', AMBIENT_VOL, 'ambientTractor');
const ambientMeadow = makeLoopAudio('audio/Laka.mp3', AMBIENT_VOL, 'ambientMeadow');
const radioAudios = RADIO_STATIONS.map((st, i) => makeLoopAudio(st.file, RADIO_VOL, i));

let soundMuted = false;   // przycisk głośnika: wycisza całe audio w grze
let radioOn = false;
let radioStation = 0;
let audioStarted = false;

const radioTextEl = document.getElementById('radio-text');
const radioPowerEl = document.getElementById('radio-power');
const presetEls = Array.from(document.querySelectorAll('.preset'));

function applyMute() {
  [ambientTractor, ambientMeadow, ...radioAudios].forEach((a) => { a.muted = soundMuted; });
  const btn = document.getElementById('sound-btn');
  if (btn) {
    btn.classList.toggle('muted', soundMuted);
    btn.setAttribute('aria-pressed', String(soundMuted));
    btn.title = soundMuted ? 'Włącz dźwięk' : 'Wyłącz dźwięk';
  }
}

function setAmbientVolume() {
  const v = radioOn ? AMBIENT_VOL_RADIO_ON : AMBIENT_VOL;
  ambientTractor.volume = v;
  ambientMeadow.volume = v;
}

function stopAllRadio() {
  radioAudios.forEach((a) => { a.pause(); a.currentTime = 0; });
}

function updateRadioUI() {
  if (radioTextEl) {
    if (radioOn && radioErrors[radioStation]) {
      radioTextEl.textContent = radioErrors[radioStation];
    } else {
      radioTextEl.textContent = radioOn ? RADIO_STATIONS[radioStation].name : '-- OFF --';
    }
    // długie nazwy stacji przewijają się na małym wyświetlaczu
    radioTextEl.classList.toggle('scroll', radioTextEl.textContent.length > 12);
  }
  if (radioPowerEl) radioPowerEl.classList.toggle('on', radioOn);
  presetEls.forEach((el, i) => el.classList.toggle('active', radioOn && i === radioStation));
}

function startAmbientIfNeeded() {
  if (audioStarted) return;
  audioStarted = true;
  ambientTractor.play().catch((err) => console.warn('Ambient (Traktor) play blocked:', err));
  ambientMeadow.play().catch((err) => console.warn('Ambient (Łąka) play blocked:', err));
}

function playRadioStation(idx) {
  startAmbientIfNeeded();
  radioStation = idx;
  radioOn = true;
  stopAllRadio();
  radioAudios[idx].play().catch((err) => {
    radioErrors[idx] = 'BŁĄD ODTWARZANIA: ' + (err && err.message ? err.message : err);
    console.error('Radio play() rejected for', RADIO_STATIONS[idx].file, err);
    updateRadioUI();
  });
  setAmbientVolume();
  updateRadioUI();
}

function toggleRadioPower() {
  startAmbientIfNeeded();
  radioOn = !radioOn;
  if (radioOn) {
    stopAllRadio();
    radioAudios[radioStation].play().catch((err) => {
      radioErrors[radioStation] = 'BŁĄD ODTWARZANIA: ' + (err && err.message ? err.message : err);
      console.error('Radio play() rejected for', RADIO_STATIONS[radioStation].file, err);
      updateRadioUI();
    });
  } else {
    stopAllRadio();
  }
  setAmbientVolume();
  updateRadioUI();
}

if (radioPowerEl) radioPowerEl.addEventListener('click', toggleRadioPower);
const soundBtnEl = document.getElementById('sound-btn');
if (soundBtnEl) soundBtnEl.addEventListener('click', () => { soundMuted = !soundMuted; applyMute(); });
applyMute();
presetEls.forEach((el, i) => el.addEventListener('click', () => playRadioStation(i)));
updateRadioUI();

// przeglądarki wymagają interakcji użytkownika, żeby puścić dźwięk
['click', 'keydown', 'touchstart'].forEach((ev) => {
  window.addEventListener(ev, startAmbientIfNeeded, { once: true });
});

// ============================================================================
// SEKRETNY KOD „wściekła madzia”
// Po wpisaniu kodu (w dowolnym momencie gry) przy traktorze pojawia się chuda
// dziewczyna na rowerze kolarskim. Jedzie od budynku do budynku i po kolei
// je podpala; budynki płoną, czernieją i zapadają się w zwęglone ruiny.
// Gdy wszystko dopali się do końca — ekran „Madzia wygrała”.
// ============================================================================
let madziaActive = false;
let madziaAllow = false;     // przepuszcza własne okna/dymki Madzi przez blokady
const MADZIA_SPEED = 11;     // m/s (traktor ma maks. 9,5 — Madzia czeka, gdy gracz zostaje z tyłu)
const MADZIA_BURN_TIME = 16; // s — tyle płonie jeden budynek, zanim zamieni się w ruinę
const MADZIA_WALL_GAP = 0.75;                    // m — odległość osi roweru od ściany podczas podpalania
const MADZIA_TORCH_TILT = 50 * Math.PI / 180;     // o tyle przechyla pochodnię w stronę ściany
const madzia = {
  girl: null, targets: [], order: [], idx: 0, path: [], pi: 0, plan: null, nav: null,
  state: 'idle', timer: 0, crank: 0, waitMsg: 0, endTimer: 0
};

let _madziaFireTex = null, _madziaSmokeTex = null;
function madziaGlowTexture(inner, mid) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, mid);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function madziaTextures() {
  if (!_madziaFireTex) {
    _madziaFireTex = madziaGlowTexture('rgba(255,245,180,1)', 'rgba(255,120,20,0.85)');
    _madziaSmokeTex = madziaGlowTexture('rgba(80,80,80,0.9)', 'rgba(55,55,55,0.5)');
  }
}
function madziaSay(text, ms) {
  madziaAllow = true;
  showSpeech(text, ms);
  madziaAllow = false;
}
const _mUp = new THREE.Vector3(0, 1, 0), _mDir = new THREE.Vector3();
// ustawia walec o wysokości 1 między punktami a i b
function madziaPlaceBar(mesh, a, b) {
  _mDir.subVectors(b, a);
  const len = _mDir.length() || 0.001;
  mesh.position.copy(a).addScaledVector(_mDir, 0.5);
  mesh.scale.y = len;
  mesh.quaternion.setFromUnitVectors(_mUp, _mDir.multiplyScalar(1 / len));
}

// ---------- Model: chuda dziewczyna na rowerze kolarskim (+Z = przód) ----------
function createMadzia() {
  madziaTextures();
  const g = new THREE.Group();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const frameMat = toonMat(0xD81B3C), blackMat = toonMat(0x1A1A1A), skinMat = toonMat(0xF0C2A0);
  const kitMat = toonMat(0xFF4FA3), hairMat = toonMat(0x2B1B12), shoeMat = toonMat(0x222222);
  const bar = (r, mat, a, b) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 6), mat);
    if (a && b) madziaPlaceBar(m, a, b);
    g.add(m);
    return m;
  };

  // rama
  const BB = V(0, 0.30, -0.10), R = V(0, 0.34, -0.52), F = V(0, 0.34, 0.52);
  const S = V(0, 0.86, -0.22), H = V(0, 0.80, 0.36);
  bar(0.018, frameMat, BB, S);
  bar(0.018, frameMat, V(0, 0.80, -0.20), H);
  bar(0.022, frameMat, BB, H);
  bar(0.014, frameMat, BB, R);
  bar(0.014, frameMat, S, R);
  bar(0.016, frameMat, H, F);
  bar(0.014, blackMat, H, V(0, 0.90, 0.42));
  bar(0.014, blackMat, V(-0.21, 0.90, 0.42), V(0.21, 0.90, 0.42));
  [-1, 1].forEach((sx) => bar(0.013, blackMat, V(sx * 0.21, 0.90, 0.42), V(sx * 0.21, 0.80, 0.50)));
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.22), blackMat);
  saddle.position.set(0, 0.89, -0.22);
  g.add(saddle);

  // koła (oś wzdłuż X) z szprychami
  const wheels = [];
  [R, F].forEach((hub) => {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 6, 24).rotateY(Math.PI / 2), blackMat);
    w.add(tire);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.64, 0.01), toonMat(0xCFCFCF));
      sp.rotation.x = (i * Math.PI) / 3;
      w.add(sp);
    }
    w.position.copy(hub);
    g.add(w);
    wheels.push(w);
  });

  // kierownica-ramiona, tułów, głowa
  const pelvis = V(0, 0.95, -0.24), shoulders = V(0, 1.30, 0.10);
  bar(0.085, kitMat, pelvis, shoulders);
  const headC = V(0, 1.45, 0.19);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), skinMat);
  head.position.copy(headC);
  g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 1.47, 0.17);
  g.add(hair);
  bar(0.035, hairMat, V(0, 1.47, 0.08), V(0, 1.30, -0.20));   // kitka
  [-1, 1].forEach((sx) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), blackMat);
    eye.position.set(sx * 0.04, headC.y + 0.015, headC.z + 0.098);
    g.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.013, 0.012), blackMat);   // zmarszczone, złe brwi
    brow.position.set(sx * 0.045, headC.y + 0.05, headC.z + 0.100);
    brow.rotation.z = sx * 0.5;
    g.add(brow);
  });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.025, 0.01), toonMat(0x7A1010));
  mouth.position.set(0, headC.y - 0.045, headC.z + 0.103);
  g.add(mouth);

  // ręce: lewa na kierownicy, prawa z pochodnią w górze
  bar(0.03, skinMat, V(-0.13, 1.28, 0.10), V(-0.21, 0.90, 0.42));
  const torchHand = V(0.30, 1.42, 0.30);
  bar(0.03, skinMat, V(0.13, 1.28, 0.10), torchHand);
  const torchG = new THREE.Group();            // pochodnia obraca się wokół dłoni (przechył do ściany)
  torchG.position.set(0.30, 1.42, 0.30);
  g.add(torchG);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), toonMat(0x6B4423));
  stick.position.y = 0.3;
  torchG.add(stick);
  const torchFlame = new THREE.Sprite(new THREE.SpriteMaterial({ map: _madziaFireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  torchFlame.position.set(0, 0.72, 0);
  torchFlame.scale.setScalar(0.8);
  torchG.add(torchFlame);

  // nogi (2-segmentowe IK w płaszczyźnie Z–Y) + korby i pedały
  const L1 = 0.42, L2 = 0.44;
  const legs = [-1, 1].map((sx) => ({
    sx,
    hip: V(sx * 0.08, 0.93, -0.24),
    thigh: bar(0.05, blackMat, null, null),
    shin: bar(0.04, skinMat, null, null),
    crank: bar(0.012, blackMat, null, null),
    shoe: (() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.16), shoeMat); g.add(m); return m; })(),
    knee: V(0, 0, 0), foot: V(0, 0, 0)
  }));
  function updateLegs(crank) {
    legs.forEach((lg, i) => {
      const ph = crank + (i === 0 ? 0 : Math.PI);
      lg.foot.set(lg.sx * 0.11, 0.30 + 0.17 * Math.cos(ph), -0.10 + 0.17 * Math.sin(ph));
      const dz = lg.foot.z - lg.hip.z, dy = lg.foot.y - lg.hip.y;
      const d = Math.hypot(dz, dy) || 0.001;
      const dd = Math.min(d, L1 + L2 - 0.005);
      const a = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd);
      const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const uz = dz / d, uy = dy / d;
      lg.knee.set(lg.hip.x, lg.hip.y + a * uy + h * uz, lg.hip.z + a * uz - h * uy);
      madziaPlaceBar(lg.thigh, lg.hip, lg.knee);
      madziaPlaceBar(lg.shin, lg.knee, lg.foot);
      madziaPlaceBar(lg.crank, V(lg.sx * 0.07, 0.30, -0.10), lg.foot);
      lg.shoe.position.set(lg.foot.x, lg.foot.y - 0.02, lg.foot.z + 0.04);
    });
  }
  updateLegs(0);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { wheels, updateLegs, torchFlame, torchG };
  return g;
}

// ---------- Cele: budynki, które Madzia podpala ----------
function madziaMakeTarget(objs) {
  const box = new THREE.Box3();
  objs.forEach((o) => { o.updateMatrixWorld(true); box.expandByObject(o); });
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  return {
    objs, cx: c.x, cz: c.z, hx: size.x / 2, hz: size.z / 2, h: Math.max(2.5, size.y),
    state: 'pending', t: 0, sy0: objs.map((o) => o.scale.y),
    cloned: [], mats: [], fire: [], smoke: [], ash: null, rubble: [], rubbleDone: false, finalDone: false,
    // kolizje należące do tego budynku — przy dokowaniu do ściany są pomijane (bywają większe niż sam budynek)
    skip: FARM_BLOCKERS.filter((b) => b.x2 > box.min.x - 3 && b.x1 < box.max.x + 3 && b.z2 > box.min.z - 3 && b.z1 < box.max.z + 3)
      .concat(HALL_BOUNDS.xMax > HALL_BOUNDS.xMin && HALL_BOUNDS.xMax > box.min.x - 3 && HALL_BOUNDS.xMin < box.max.x + 3 &&
              HALL_BOUNDS.zMax > box.min.z - 3 && HALL_BOUNDS.zMin < box.max.z + 3 ? [HALL_BOUNDS] : [])
  };
}

const _mGlow = new THREE.Color(0xFF7A22), _mChar = new THREE.Color(0x17120F);
function madziaIgnite(tg) {
  // własne kopie materiałów — inaczej pociemniałyby też inne obiekty ze wspólnymi materiałami
  tg.objs.forEach((o) => o.traverse((m) => {
    if (!m.isMesh) return;
    const orig = m.material;
    const clone = Array.isArray(orig) ? orig.map((x) => x.clone()) : orig.clone();
    m.material = clone;
    tg.cloned.push({ mesh: m, orig, clone });
    (Array.isArray(clone) ? clone : [clone]).forEach((cm) => { if (cm.color) tg.mats.push({ cm, base: cm.color.clone() }); });
  }));
  const area = 4 * tg.hx * tg.hz;
  const nf = Math.max(16, Math.min(56, Math.round(area / 7)));
  const ns = Math.round(nf * 0.45);
  for (let i = 0; i < nf; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: _madziaFireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(s);
    tg.fire.push({ s, ox: Math.random() * 2 - 1, oz: Math.random() * 2 - 1, u: Math.random(), speed: 0.5 + Math.random() * 0.7, size: 2.4 + Math.random() * 2.6, w: 2 + Math.random() * 3, ph: Math.random() * 6.28 });
  }
  for (let i = 0; i < ns; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: _madziaSmokeTex, transparent: true, depthWrite: false }));
    scene.add(s);
    tg.smoke.push({ s, ox: Math.random() * 2 - 1, oz: Math.random() * 2 - 1, u: Math.random(), speed: 0.12 + Math.random() * 0.12, size: 3 + Math.random() * 3 });
  }
  const ash = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * tg.hx + 3, 2 * tg.hz + 3),
    new THREE.MeshBasicMaterial({ color: 0x120E0B, transparent: true, opacity: 0, depthWrite: false })
  );
  ash.rotation.x = -Math.PI / 2;
  ash.position.set(tg.cx, 0.06, tg.cz);
  scene.add(ash);
  tg.ash = ash;
  tg.state = 'burning';
  tg.t = 0;
}

function madziaSmooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function madziaUpdateTarget(tg, dt, time) {
  if (tg.state === 'pending') return;
  tg.t += dt;
  const p = Math.min(1, tg.t / MADZIA_BURN_TIME);
  if (tg.state === 'burning' && tg.t >= MADZIA_BURN_TIME) tg.state = 'ruin';
  const ramp = Math.min(1, tg.t / 3);
  const fireI = tg.state === 'burning' ? ramp * Math.min(1, Math.max(0, (MADZIA_BURN_TIME + 1 - tg.t) / 4)) : 0;
  const smokeI = tg.state === 'burning' ? ramp : 0.22;

  // zwęglanie kolorów + zapadanie się budynku
  if (!tg.finalDone) {
    const c = madziaSmooth(0.05, 0.75, p);
    const g = Math.min(1, p * 5) * (1 - c) * 0.6;
    tg.mats.forEach((m) => { m.cm.color.copy(m.base).lerp(_mGlow, g).lerp(_mChar, c); });
    const sc = 1 - 0.86 * madziaSmooth(0.4, 1, p);
    tg.objs.forEach((o, i) => { o.scale.y = tg.sy0[i] * sc; });
    if (p >= 1) tg.finalDone = true;
  }
  const curH = Math.max(0.6, tg.h * (1 - 0.86 * madziaSmooth(0.4, 1, p)));
  tg.ash.material.opacity = 0.78 * madziaSmooth(0.1, 0.6, p);

  // zwęglone belki w ruinach
  if (p > 0.6 && !tg.rubbleDone) {
    tg.rubbleDone = true;
    const n = Math.max(6, Math.min(16, Math.round(tg.hx * tg.hz / 6)));
    for (let i = 0; i < n; i++) {
      const len = 0.6 + Math.random() * 1.8;
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14 + Math.random() * 0.2, 0.18 + Math.random() * 0.2), toonMat(i % 2 ? 0x1D1814 : 0x2A211B));
      b.position.set(tg.cx + (Math.random() * 2 - 1) * tg.hx * 0.9, 0.15 + Math.random() * 0.15, tg.cz + (Math.random() * 2 - 1) * tg.hz * 0.9);
      b.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
      scene.add(b);
      tg.rubble.push(b);
    }
  }

  tg.fire.forEach((f) => {
    f.u = (f.u + dt * f.speed) % 1;
    f.s.position.set(
      tg.cx + f.ox * tg.hx * 0.95 + Math.sin(time * f.w + f.ph) * 0.3,
      0.2 + f.u * (curH * 0.85 + 1.2),
      tg.cz + f.oz * tg.hz * 0.95 + Math.cos(time * f.w + f.ph) * 0.3
    );
    f.s.scale.setScalar(f.size * (1.1 - 0.7 * f.u) * (0.35 + 0.65 * fireI));
    f.s.material.opacity = fireI * Math.min(1, f.u * 10) * (1 - f.u * 0.85);
    f.s.visible = fireI > 0.01;
  });
  tg.smoke.forEach((f) => {
    f.u = (f.u + dt * f.speed) % 1;
    f.s.position.set(
      tg.cx + f.ox * tg.hx * 0.8 + f.u * 5,
      curH * 0.7 + f.u * (7 + curH * 0.5),
      tg.cz + f.oz * tg.hz * 0.8 + f.u * 2
    );
    f.s.scale.setScalar(f.size * (1 + f.u * 2.5));
    f.s.material.opacity = smokeI * 0.5 * Math.min(1, f.u * 10) * (1 - f.u);
  });
}

// ---------- Nawigacja Madzi: omija ogrodzenia, budynki i inne stałe przeszkody ----------
// Te same przeszkody, które blokują traktor (płoty między planszami, płot przy drodze
// z bramami, drzewa, hala, okólnik, FARM_BLOCKERS) + obrysy wszystkich płonących budynków.
// Siatka co 1 m + A* (z karą za jazdę tuż przy przeszkodach), potem wygładzenie trasy.
function madziaStaticBlocked(x, z, r, skip) {
  if (x < WORLD_X_MIN + r || x > FIELD - r || z < PLAY_Z_MIN + r || z > ROAD_Z_MAX - r) return true;
  const c = r + 0.15;
  if (z <= PLAY_Z_MAX + c && z >= PLAY_Z_MIN - c) {
    for (const wx of [PLOT2_X_MAX, PLOT2_DIVIDER_X, PLOT4_X_MAX]) if (Math.abs(x - wx) < c) return true;
  }
  if (Math.abs(z - PLAY_Z_MAX) < c && !getGateWindows().some((w) => x >= w.from + r && x <= w.to - r)) return true;
  for (const o of obstacles) if (circleHitsRect(x, z, r + 0.2, o.x - o.halfW, o.x + o.halfW, o.z - o.halfD, o.z + o.halfD)) return true;
  if (HALL_BOUNDS.xMax > HALL_BOUNDS.xMin && !(skip && skip.indexOf(HALL_BOUNDS) >= 0) &&
      circleHitsRect(x, z, r, HALL_BOUNDS.xMin, HALL_BOUNDS.xMax, HALL_BOUNDS.zMin, HALL_BOUNDS.zMax)) return true;
  if (OKOLNIK_BOUNDS.r > 0 && Math.hypot(x - OKOLNIK_BOUNDS.cx, z - OKOLNIK_BOUNDS.cz) < OKOLNIK_BOUNDS.r + r) return true;
  for (const b of FARM_BLOCKERS) {
    if (skip && skip.indexOf(b) >= 0) continue;
    if (circleHitsRect(x, z, r, b.x1, b.x2, b.z1, b.z2)) return true;
  }
  return false;
}

// obrysy budynków: cudzy budynek jest całkiem zamknięty; własny — tylko jego środek
// (żeby Madzia nigdy nie wjechała do wnętrza hali, ale mogła stanąć przy samej ścianie)
function madziaTargetBlocked(x, z, r, own) {
  for (const tg of madzia.targets) {
    if (tg === own) {
      const k = 3.5;
      if (tg.hx > k && tg.hz > k && circleHitsRect(x, z, r, tg.cx - tg.hx + k, tg.cx + tg.hx - k, tg.cz - tg.hz + k, tg.cz + tg.hz - k)) return true;
    } else if (circleHitsRect(x, z, r, tg.cx - tg.hx, tg.cx + tg.hx, tg.cz - tg.hz, tg.cz + tg.hz)) return true;
  }
  return false;
}

function madziaCellStatic(ix, iz, soft) {
  const nav = madzia.nav, arr = soft ? nav.soft : nav.hard, i = ix + iz * nav.nx;
  let v = arr[i];
  if (v === 0) {
    v = madziaStaticBlocked(nav.x0 + ix + 0.5, nav.z0 + iz + 0.5, soft ? 1.7 : 0.65, null) ? 2 : 1;
    arr[i] = v;
  }
  return v === 2;
}

function madziaLOS(a, b, own, r) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (madziaStaticBlocked(x, z, r, null) || madziaTargetBlocked(x, z, r, own)) return false;
  }
  return true;
}

function madziaSmoothPath(pts, own) {
  const keep = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    if ((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x) !== 0) keep.push(b);   // zmiana kierunku
  }
  keep.push(pts[pts.length - 1]);
  const out = [keep[0]];
  let i = 0;
  while (i < keep.length - 1) {
    let j = keep.length - 1;
    while (j > i + 1 && !madziaLOS(keep[i], keep[j], own, 0.85)) j--;
    out.push(keep[j]);
    i = j;
  }
  return out;
}

function madziaAStar(sx, sz, gx, gz, own) {
  const nav = madzia.nav, nx = nav.nx, nz = nav.nz;
  const clampI = (v, m) => Math.min(m - 1, Math.max(0, v));
  const wx = (ix) => nav.x0 + ix + 0.5, wz = (iz) => nav.z0 + iz + 0.5;
  const blocked = (ix, iz) => madziaCellStatic(ix, iz, false) || madziaTargetBlocked(wx(ix), wz(iz), 0.65, own);
  let six = clampI(Math.floor(sx - nav.x0), nx), siz = clampI(Math.floor(sz - nav.z0), nz);
  const gix = clampI(Math.floor(gx - nav.x0), nx), giz = clampI(Math.floor(gz - nav.z0), nz);
  if (blocked(gix, giz)) return null;
  if (blocked(six, siz)) {   // start w przeszkodzie → najbliższa wolna komórka
    let found = false;
    for (let rr = 1; rr <= 12 && !found; rr++) {
      for (let dz = -rr; dz <= rr && !found; dz++) {
        for (let dx = -rr; dx <= rr; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rr) continue;
          const ax = six + dx, az = siz + dz;
          if (ax < 0 || az < 0 || ax >= nx || az >= nz || blocked(ax, az)) continue;
          six = ax; siz = az; found = true; break;
        }
      }
    }
    if (!found) return null;
  }
  const N = nx * nz;
  const g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [];
  const hpush = (f, idx) => {
    heap.push([f, idx]);
    let n = heap.length - 1;
    while (n > 0) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; const t = heap[p]; heap[p] = heap[n]; heap[n] = t; n = p; }
  };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1, r = l + 1;
        let m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === n) break;
        const t = heap[m]; heap[m] = heap[n]; heap[n] = t; n = m;
      }
    }
    return top;
  };
  const start = six + siz * nx, goal = gix + giz * nx;
  g[start] = 0;
  hpush(Math.hypot(six - gix, siz - giz), start);
  while (heap.length) {
    const idx = hpop()[1];
    if (closed[idx]) continue;
    closed[idx] = 1;
    if (idx === goal) break;
    const ix = idx % nx, iz = (idx / nx) | 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const ax = ix + dx, az = iz + dz;
        if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
        const ni = ax + az * nx;
        if (closed[ni] || blocked(ax, az)) continue;
        if (dx && dz && (blocked(ix + dx, iz) || blocked(ix, iz + dz))) continue;   // bez ścinania rogów
        const cost = (dx && dz ? 1.414 : 1) * (madziaCellStatic(ax, az, true) ? 2.5 : 1);
        const ng = g[idx] + cost;
        if (ng < g[ni]) { g[ni] = ng; came[ni] = idx; hpush(ng + Math.hypot(ax - gix, az - giz), ni); }
      }
    }
  }
  if (!closed[goal]) return null;
  const cells = [];
  for (let c = goal; c !== -1; c = came[c]) cells.push({ x: wx(c % nx), z: wz((c / nx) | 0) });
  cells.reverse();
  cells[0] = { x: sx, z: sz };
  cells[cells.length - 1] = { x: gx, z: gz };
  return cells;
}

// Plan podjazdu: Madzia staje BOKIEM do ściany (ściana po jej prawej stronie, tam gdzie pochodnia),
// ~0,75 m od niej. Miejsce przy ścianie wyznacza promień rzucony w budynek — dzięki temu
// pochodnia dotyka prawdziwej ściany (a nie obrysu), a otwarte drzwi hali są pomijane.
const _mRay = new THREE.Raycaster();
function madziaPlan(tg, from) {
  tg.objs.forEach((o) => o.updateMatrixWorld(true));
  _mRay.camera = camera;
  const cands = [];
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([ox, oz]) => {
    const ext = Math.abs(ox) * tg.hx + Math.abs(oz) * tg.hz;
    const halfT = Math.abs(ox) * tg.hz + Math.abs(oz) * tg.hx;
    [0.5, 0.3, 0.7].forEach((f) => {
      const tp = (f - 0.5) * 2 * halfT * 0.85;
      const ex = tg.cx + ox * ext - oz * tp, ez = tg.cz + oz * ext + ox * tp;
      const sx = ex + ox * 3, sz = ez + oz * 3;
      _mRay.set(new THREE.Vector3(sx, 1.2, sz), new THREE.Vector3(-ox, 0, -oz));
      _mRay.far = 6.5;
      const hit = _mRay.intersectObjects(tg.objs, true)[0];
      if (!hit) return;
      const px = sx - ox * hit.distance + ox * MADZIA_WALL_GAP, pz = sz - oz * hit.distance + oz * MADZIA_WALL_GAP;
      const theta = Math.atan2(oz, -ox);                 // ściana (−o) ma być po prawej stronie roweru
      const fx = Math.sin(theta), fz = Math.cos(theta);
      const bx = px - fx * 5 + ox * 1.2, bz = pz - fz * 5 + oz * 1.2;   // łagodny najazd równolegle do ściany
      const bad = (x, z, r) => madziaStaticBlocked(x, z, r, tg.skip) || madziaTargetBlocked(x, z, r, tg);
      if (bad(px, pz, 0.35) || bad(bx, bz, 0.65)) return;
      for (let k = 1; k < 10; k++) if (bad(bx + (px - bx) * k / 10, bz + (pz - bz) * k / 10, 0.4)) return;
      cands.push({ px, pz, bx, bz, theta, d: Math.hypot(bx - from.x, bz - from.z) });
    });
  });
  cands.sort((a, b) => a.d - b.d);
  let best = null;
  cands.slice(0, 4).forEach((c) => {
    const pts = madziaAStar(from.x, from.z, c.bx, c.bz, tg);
    if (!pts) return;
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (!best || len < best.len) best = { len, pts, c };
  });
  if (best) {
    const path = madziaSmoothPath(best.pts, tg);
    path.push({ x: best.c.px, z: best.c.pz });
    return { path, P: { x: best.c.px, z: best.c.pz }, theta: best.c.theta };
  }
  // awaryjnie (np. budynek bez wykrytej ściany): podjedź do najbliższego boku prosto
  let o = [1, 0], bd = Infinity;
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([ox, oz]) => {
    const ext = Math.abs(ox) * tg.hx + Math.abs(oz) * tg.hz;
    const d = Math.hypot(tg.cx + ox * (ext + MADZIA_WALL_GAP) - from.x, tg.cz + oz * (ext + MADZIA_WALL_GAP) - from.z);
    if (d < bd) { bd = d; o = [ox, oz]; }
  });
  const ext = Math.abs(o[0]) * tg.hx + Math.abs(o[1]) * tg.hz;
  const P = { x: tg.cx + o[0] * (ext + MADZIA_WALL_GAP), z: tg.cz + o[1] * (ext + MADZIA_WALL_GAP) };
  return { path: [P], P, theta: Math.atan2(o[1], -o[0]) };
}

function madziaStartNext() {
  const girl = madzia.girl;
  if (madzia.idx >= madzia.order.length) { madzia.state = 'watching'; madzia.endTimer = 0; return; }
  const plan = madziaPlan(madzia.order[madzia.idx], girl.position);
  madzia.plan = plan;
  madzia.path = plan.path;
  madzia.pi = 0;
  madzia.state = 'riding';
}

function triggerMadzia() {
  if (madziaActive || !gameActive || paused || dialogueActive) return;
  madziaActive = true;
  document.body.classList.add('madzia-mode');
  clearItems();
  clearArenaItems();
  removeMarten();

  // lista budynków: najpierw najbliższy traktorowi, potem zawsze najbliższy kolejny
  const lists = ARSON_TARGETS.map((t) => t.objs.slice());
  if (!playgroundRemoved && PLAYGROUND.groups.length) lists.push(PLAYGROUND.groups.slice());
  madzia.targets = lists.map(madziaMakeTarget);
  const left = madzia.targets.slice(), order = [];
  let cur = { x: tractor.position.x, z: tractor.position.z };
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((tg, i) => { const d = Math.hypot(tg.cx - cur.x, tg.cz - cur.z); if (d < bd) { bd = d; bi = i; } });
    const tg = left.splice(bi, 1)[0];
    order.push(tg);
    cur = { x: tg.cx, z: tg.cz };
  }
  madzia.order = order;
  madzia.idx = 0;
  madzia.state = 'intro';
  madzia.crank = 0;
  if (!gateOpen) openGate();   // Madzia ma przejechać przez bramy (jak traktor, tylko otwarte)
  const nx0 = Math.floor(WORLD_X_MIN), nz0 = Math.floor(PLAY_Z_MIN);
  const nnx = Math.ceil(FIELD - nx0) + 1, nnz = Math.ceil(ROAD_Z_MAX - nz0) + 1;
  madzia.nav = { x0: nx0, z0: nz0, nx: nnx, nz: nnz, hard: new Int8Array(nnx * nnz), soft: new Int8Array(nnx * nnz) };

  // Madzia pojawia się tuż przed traktorem, z boku, i patrzy na gracza
  const th = tractor.rotation.y;
  const girl = createMadzia();
  let spawn = { x: tractor.position.x + Math.sin(th) * 7 + Math.cos(th) * 2.5, z: tractor.position.z + Math.cos(th) * 7 - Math.sin(th) * 2.5 };
  const spawnBad = (p) => madziaStaticBlocked(p.x, p.z, 1.0, null) || madziaTargetBlocked(p.x, p.z, 1.0, null);
  if (spawnBad(spawn)) {   // nie w płocie ani w budynku: szukamy wolnego miejsca wokół traktora
    outer: for (const rad of [5, 8, 11, 14]) {
      for (let a = 0; a < 12; a++) {
        const p = { x: tractor.position.x + Math.cos(a * Math.PI / 6) * rad, z: tractor.position.z + Math.sin(a * Math.PI / 6) * rad };
        if (!spawnBad(p)) { spawn = p; break outer; }
      }
    }
  }
  girl.position.set(spawn.x, 0, spawn.z);
  girl.rotation.y = Math.atan2(tractor.position.x - girl.position.x, tractor.position.z - girl.position.z);
  scene.add(girl);
  madzia.girl = girl;

  madziaAllow = true;
  showDialogueModal(['Madzia: Mam tego dość! Dajcie wreszcie spokój rodzicom! Zrobię z wami porządek i skończy się wasze przesiadywanie w Wiercanach!!!'], madziaStartNext);
  madziaAllow = false;
}

function madziaFinish() {
  madzia.state = 'finished';
  gameActive = false;
  hudEl.classList.add('hidden');
  madziaAllow = true;
  document.getElementById('madzia-screen').classList.remove('hidden');
  madziaAllow = false;
}

function updateMadzia(dt, time) {
  madzia.targets.forEach((tg) => madziaUpdateTarget(tg, dt, time));
  const girl = madzia.girl;
  if (!girl) return;
  // płomień pochodni
  const tf = girl.userData.torchFlame;
  const flare = (madzia.state === 'igniting' && madzia.timer > 0.6 && madzia.timer < 1.7) ? 1.5 : 1;
  tf.scale.setScalar((0.7 + 0.15 * Math.sin(time * 25)) * flare);
  if (!gameActive) return;   // dialogi/ekran końcowy: ogień płonie dalej, Madzia stoi

  const dTr = Math.hypot(tractor.position.x - girl.position.x, tractor.position.z - girl.position.z);
  const angTo = (want) => Math.atan2(Math.sin(want - girl.rotation.y), Math.cos(want - girl.rotation.y));
  const turnTo = (x, z, k) => { girl.rotation.y += angTo(Math.atan2(x - girl.position.x, z - girl.position.z)) * Math.min(1, dt * k); };
  const torchG = girl.userData.torchG;

  if (madzia.state === 'riding') {
    if (dTr > 26) { madzia.state = 'waiting'; madzia.waitMsg = 0; return; }
    const wp = madzia.path[madzia.pi];
    const dx = wp.x - girl.position.x, dz = wp.z - girl.position.z;
    const dist = Math.hypot(dx, dz);
    const last = madzia.pi === madzia.path.length - 1;
    if (dist < (last ? 0.1 : 0.9)) {
      if (last) {   // dojechała: staje bokiem do ściany
        girl.position.x = wp.x; girl.position.z = wp.z;
        madzia.state = 'igniting'; madzia.timer = 0;
      } else madzia.pi++;
      return;
    }
    const d = angTo(Math.atan2(dx, dz));
    let sp = MADZIA_SPEED * Math.max(0.35, 1 - Math.abs(d) / 1.6);   // zwalnia na zakrętach
    if (last) sp = Math.min(sp, Math.max(1.2, dist * 2.2));          // hamuje przed ścianą
    const step = Math.min(dist, sp * dt);
    girl.position.x += (dx / dist) * step;
    girl.position.z += (dz / dist) * step;
    girl.rotation.y += d * Math.min(1, dt * 9);
    madzia.crank += step * 2.2;
    girl.userData.wheels.forEach((w) => { w.rotation.x += step / 0.33; });
    girl.userData.updateLegs(madzia.crank);
  } else if (madzia.state === 'waiting') {
    turnTo(tractor.position.x, tractor.position.z, 4);
    madzia.waitMsg -= dt;
    if (madzia.waitMsg <= 0) { madziaSay('Madzia: Jedź za mną! Nie ociągaj się!', 3000); madzia.waitMsg = 5; }
    if (dTr < 14) madzia.state = 'riding';
  } else if (madzia.state === 'igniting') {
    // 0–0,6 s przechyla pochodnię do ściany · 0,75 s dotyka i podpala · do 1,5 s trzyma ·
    // 1,5–2,1 s prostuje pochodnię · do 3,6 s chwila czekania · potem jedzie dalej
    const tg = madzia.order[madzia.idx];
    const t = (madzia.timer += dt);
    girl.rotation.y += angTo(madzia.plan.theta) * Math.min(1, dt * 8);   // równolegle do ściany
    let tilt = 0;
    if (t < 0.6) tilt = madziaSmooth(0, 0.6, t);
    else if (t < 1.5) tilt = 1;
    else if (t < 2.1) tilt = 1 - madziaSmooth(1.5, 2.1, t);
    torchG.rotation.z = -tilt * MADZIA_TORCH_TILT;
    if (t > 0.75 && tg.state === 'pending') madziaIgnite(tg);
    if (t > 3.6) {
      torchG.rotation.z = 0;
      madzia.idx++;
      madziaStartNext();
    }
  } else if (madzia.state === 'watching') {
    turnTo(tractor.position.x, tractor.position.z, 3);
    if (madzia.order.every((tg) => tg.state === 'ruin')) {
      madzia.endTimer += dt;
      if (madzia.endTimer > 3) madziaFinish();
    }
  }
}

// przywraca świat po „wściekłej Madzi” (nowa gra / restart poziomu)
function resetMadzia() {
  if (!madziaActive && !madzia.girl && !madzia.targets.length) return;
  madzia.targets.forEach((tg) => {
    tg.cloned.forEach((c) => {
      c.mesh.material = c.orig;
      (Array.isArray(c.clone) ? c.clone : [c.clone]).forEach((m) => m.dispose());
    });
    tg.objs.forEach((o, i) => { o.scale.y = tg.sy0[i]; });
    tg.fire.concat(tg.smoke).forEach((f) => { scene.remove(f.s); f.s.material.dispose(); });
    if (tg.ash) { scene.remove(tg.ash); tg.ash.geometry.dispose(); tg.ash.material.dispose(); }
    tg.rubble.forEach((b) => { scene.remove(b); b.geometry.dispose(); });
  });
  if (madzia.girl) scene.remove(madzia.girl);
  madzia.girl = null;
  madzia.targets = [];
  madzia.order = [];
  madzia.state = 'idle';
  madziaActive = false;
  madziaAllow = false;
  document.body.classList.remove('madzia-mode');
  document.getElementById('madzia-screen').classList.add('hidden');
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  updateTreeLights(t);

  if (gameActive && !paused) {
    const prevPose = { x: tractor.position.x, z: tractor.position.z, r: tractor.rotation.y };
    updateTractor(dt);
    updateTrailer(dt, prevPose);
    updateBlade(dt);
    updateSnow(dt);
    updateGift(dt);
    updateMower(dt);
    updateTedder(dt);
    updateBaler(dt, prevPose);
    updateHay(dt, prevPose);
    updateFreeHints(dt);
    if (!madziaActive) {
      updateItems(dt, t);
      checkArenaEntry();
      updateArenaItems(dt, t);
      checkSlabDelivery();
      updateMarten(dt);
    }
  }
  else if (freeHintShown) hideFreeHint();
  if (!paused) updateGiftReveal(dt);   // animacja kartki z biletami działa przy gameActive = false
  if (madziaActive && !paused) updateMadzia(dt, t);
  updateCamera();
  updateSnowfall(dt, t);
  updateXmasLights(t);
  renderer.render(scene, camera);
}
animate();
