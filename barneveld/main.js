import * as THREE from './lib/three.module.min.js';
import { maakMaterialen, maakLucht, maakAuto, maakMast } from './materialen.js';
import { maakFiets } from './fiets.js';

const $ = id => document.getElementById(id);
const ZICHT = 460, DICHTBIJ = 230;       // meters; klein spul tekenen we alleen dichtbij
const ZON = new THREE.Vector3(-.55, .74, .5).normalize();
const touch = matchMedia('(pointer:coarse)').matches;
$('uitleg').textContent = touch
  ? 'Stuur met je linkerduim en houd Trappen ingedrukt. Sleep over het beeld om rond te kijken.'
  : 'Fiets met de pijltjes of WASD. Shift geeft trapondersteuning, spatie remt, C wisselt het beeld en B is de bel. Sleep om rond te kijken.';

// ------------------------------------------------------------- laden
async function laden() {
  const haal = async url => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const w = await (await haal('data/wereld.json')).json();
  // data.json: gzip in base64, want niet elke host geeft losse binaire bestanden door
  const lezer = (await haal('data/data.json')).body.getReader(), delen = [];
  for (let n = 0; ;) {
    const { done, value } = await lezer.read();
    if (done) break;
    delen.push(value); n += value.length;
    $('stap').textContent = `Kaart laden ${Math.min(99, Math.round(n / w.pakket * 100))}%`;
  }
  const [tekst] = JSON.parse(await new Blob(delen).text()), ruw = atob(tekst), gz = new Uint8Array(ruw.length);
  for (let i = 0; i < ruw.length; i++) gz[i] = ruw.charCodeAt(i);
  const buf = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (buf.length !== w.bytes) throw new Error('data.json is onvolledig');
  const lees = T => ([o, n]) => new T(buf.buffer, o, n);
  return { w, i16: lees(Int16Array), u16: lees(Uint16Array), u8: lees(Uint8Array), u32: lees(Uint32Array) };
}

function bouwWereld({ w, i16, u16, u8, u32 }, scene, mat) {
  const HALF = w.grootte / 2, blokken = [];

  const vlak = d => {
    const p = i16(d.p), idx = u32(d.i).slice(), n = p.length / 2;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = p[i * 2] / 100; pos[i * 3 + 2] = p[i * 2 + 1] / 100; nor[i * 3 + 1] = 1; }
    for (let i = 0; i < idx.length; i += 3) {          // voorkant naar boven
      const [a, b, c] = [idx[i] * 2, idx[i + 1] * 2, idx[i + 2] * 2];
      if ((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]) > 0) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  };
  const gebouw = d => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(i16(d.p), v => v / 100), 3));
    g.setAttribute('maat', new THREE.BufferAttribute(Float32Array.from(i16(d.m), v => v / 100), 4));
    g.setAttribute('soort', new THREE.BufferAttribute(u8(d.k), 4));
    g.setIndex(new THREE.BufferAttribute(u32(d.i), 1));
    g.computeVertexNormals();
    return g;
  };

  for (const b of w.blokken) {
    const groep = new THREE.Group(); groep.position.set(b.x, 0, b.z);
    const bodem = new THREE.Mesh(new THREE.PlaneGeometry(w.blok, w.blok).rotateX(-Math.PI / 2), mat.vlak('basis', b));
    bodem.receiveShadow = true; bodem.renderOrder = 1; groep.add(bodem);
    w.lagen.forEach((naam, i) => {
      if (!b.vlak[naam]) return;
      const m = new THREE.Mesh(vlak(b.vlak[naam]), mat.vlak(naam, b));
      m.renderOrder = 2 + i; m.receiveShadow = true; groep.add(m);
    });
    if (b.muur) for (const [k, m] of [['muur', mat.muur], ['dak', mat.dak(b)]]) {
      const x = new THREE.Mesh(gebouw(b[k]), m);
      x.castShadow = x.receiveShadow = true; x.renderOrder = 50; groep.add(x);
    }
    scene.add(groep); blokken.push({ groep, x: b.x, z: b.z, foto: b.foto, bomen: [], struiken: [], masten: [], autos: [], dozen: new Map(), klein: [], ver: [], dicht: [] });
  }

  // losse dingen per blok bundelen, zodat ver weg niets getekend wordt
  const zijde = Math.round(w.grootte / w.blok), k = v => Math.min(zijde - 1, Math.max(0, Math.floor((v + HALF) / w.blok))), blokVan = (x, z) => blokken[k(x) * zijde + k(z)];
  const per = (d, n, f) => { const a = i16(d); for (let i = 0; i < a.length; i += n) f(a.subarray(i, i + n)); };
  per(w.bomen, 7, a => blokVan(a[0] / 10, a[1] / 10)[a[3] ? 'struiken' : 'bomen'].push(a));
  per(w.masten, 2, a => blokVan(a[0] / 10, a[1] / 10).masten.push(a));
  per(w.autos, 4, a => blokVan(a[0] / 10, a[1] / 10).autos.push(a));
  const doosjes = (l, zij, y, dik, hoog, m) => {
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az); if (L < .2) continue;
      const b = blokVan((ax + bx) / 2, (az + bz) / 2), lijst = b.dozen.get(m) ?? b.dozen.set(m, []).get(m);
      lijst.push([(ax + bx) / 2 - (bz - az) / L * zij, y, (az + bz) / 2 + (bx - ax) / L * zij, L + dik, hoog, dik, -Math.atan2(bz - az, bx - ax)]);
    }
  };
  w.heggen.forEach(l => doosjes(l, 0, .6, .7, 1.2, mat.heg));
  w.bruggen.forEach(({ l, b }) => [-1, 1].forEach(s => { for (const [y, d, h] of [[1, .08, .08], [.55, .05, .05], [.1, .25, .2]]) doosjes(l, s * (b / 2 + .1), y, d, h, mat.leuning); }));
  w.hekken.forEach(l => {
    for (const y of [.35, .95]) doosjes(l, 0, y, .05, .06, mat.hek);
    for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, z = a[1] + (b[1] - a[1]) * j / n; doosjes([[x - .11, z], [x + .11, z]], 0, .53, .09, 1.06, mat.hek); } }
  });

  const doos = new THREE.BoxGeometry(1, 1, 1), auto = maakAuto(), mast = maakMast();
  const LAK = [0x1b1d20, 0x8f959a, 0xe9eaea, 0x24344e, 0x55595d, 0x7c1f1c, 0xc3c6c8, 0x2d4438, 0x101214, 0x3d6a94];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), D = new THREE.Color();
  const hok = (x, z) => Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;
  for (const b of blokken) {
    const bundel = (geo, m, lijst, zet, soort, schaduw = true) => {
      if (!lijst.length) return null;
      const o = new THREE.InstancedMesh(geo, m, lijst.length); lijst.forEach((a, i) => zet(o, a, i));
      o.castShadow = schaduw; o.receiveShadow = true; o.renderOrder = 50; o.computeBoundingSphere(); b.groep.add(o); if (soort) b[soort].push(o); return o;
    };
    const kroonZet = (o, a, i) => {
      const x = a[0] / 10, z = a[1] / 10, h = a[2] / 10, r = hok(x, z), br = a[3] ? Math.max(.5, h * .62) : Math.min(4.6, .7 + h * (.2 + r * .07)), kh = a[3] ? h * .68 : h * .37;
      o.setMatrixAt(i, M.compose(P.set(x - b.x, h - kh, z - b.z), Q.setFromAxisAngle(Y, r * 6.28), Z.set(br, kh, br)));
      C.setRGB(a[4] / 255, a[5] / 255, a[6] / 255, THREE.SRGBColorSpace); D.setHSL(.22 + r * .07, .42, .2 + ((r * 7) % 1) * .1);
      const l = C.r * .3 + C.g * .6 + C.b * .1; C.multiplyScalar(.13 / Math.max(.03, l)); o.setColorAt(i, C.lerp(D, .65));   // tint uit de luchtfoto, zonder de schaduw
    };
    const dicht = bundel(mat.boom.kroon, mat.blad, b.bomen, kroonZet, 'dicht');
    if (dicht) {
      const ver = new THREE.InstancedMesh(mat.boom.kroonVer, mat.blad, b.bomen.length); ver.instanceMatrix = dicht.instanceMatrix; ver.instanceColor = dicht.instanceColor;
      ver.renderOrder = 50; ver.computeBoundingSphere(); b.groep.add(ver); b.ver.push(ver);
    }
    bundel(mat.boom.stam, mat.hout, b.bomen, (o, a, i) => { const h = a[2] / 10; o.setMatrixAt(i, M.compose(P.set(a[0] / 10 - b.x, 0, a[1] / 10 - b.z), Q.identity(), Z.set(h * .016 + .04, h * .6, h * .016 + .04))); });
    bundel(mat.boom.kroonVer, mat.blad, b.struiken, kroonZet, 'klein', false);
    bundel(mast, mat.bont, b.masten, (o, a, i) => o.setMatrixAt(i, M.compose(P.set(a[0] / 10 - b.x, 0, a[1] / 10 - b.z), Q.identity(), Z.set(1, 1, 1))), 'klein');
    bundel(auto, mat.bont, b.autos, (o, a, i) => { o.setMatrixAt(i, M.compose(P.set(a[0] / 10 - b.x, 0, a[1] / 10 - b.z), Q.setFromAxisAngle(Y, -a[2] / 1000), Z.set(1, .96 + (a[3] % 7) * .025, .92 + (a[3] % 5) * .035))); o.setColorAt(i, C.set(LAK[a[3] % 10])); }, 'klein');
    for (const [m, l] of b.dozen) bundel(doos, m, l, (o, a, i) => o.setMatrixAt(i, M.compose(P.set(a[0] - b.x, a[1], a[2] - b.z), Q.setFromAxisAngle(Y, a[6]), Z.set(a[3], a[4], a[5]))), 'klein');
  }

  // raster: wat ligt waar
  const { n, res, rle } = w.raster, ras = new Uint8Array(n * n), r = u16(rle);
  for (let i = 0, o = 0; i < r.length; i += 2) { ras.fill(r[i], o, o + r[i + 1]); o += r[i + 1]; }
  const grond = (x, z) => {
    const c = Math.floor((x + HALF) / res), d = Math.floor((z + HALF) / res);
    return c < 0 || d < 0 || c >= n || d >= n ? 9 : ras[d * n + c];
  };
  return { blokken, grond, ras };
}

function straatborden(w, grond, scene, mat) {
  const borden = [], paal = new THREE.CylinderGeometry(.035, .035, 2.3, 6).translate(0, 1.15, 0), plaat = new THREE.PlaneGeometry(1, .26);
  for (const [naam, ls] of Object.entries(w.straten)) {
    const l = ls.reduce((a, b) => lengte(a) > lengte(b) ? a : b);
    for (const [p, q] of [[l[0], l[1]], [l.at(-1), l.at(-2)]]) {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
      let plek = null;
      zoek: for (const af of [4.2, 5, 6.5]) for (const s of [1, -1]) {
        const x = p[0] + dx * 5 - dz * af * s, z = p[1] + dz * 5 + dx * af * s;
        if ([0, 1, 5].includes(grond(x, z))) { plek = [x, z]; break zoek; }
      }
      if (!plek || borden.some(b => b.naam === naam && Math.hypot(b.x - plek[0], b.z - plek[1]) < 40)) continue;
      borden.push({ naam, x: plek[0], z: plek[1], hoek: Math.atan2(-dz, dx) });
    }
  }
  const bouw = b => {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.height = 64;
    const f = '600 38px Overpass,system-ui,sans-serif'; g.font = f; c.width = Math.ceil(g.measureText(b.naam).width) + 44;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, 64); g.fillStyle = '#0b4ea2'; g.fillRect(4, 4, c.width - 8, 56);
    g.font = f; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(b.naam, 22, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const o = new THREE.Group(), m = new THREE.MeshLambertMaterial({ map: t }), br = c.width / 64 * .26;
    for (const s of [0, Math.PI]) { const v = new THREE.Mesh(plaat, m); v.scale.x = br; v.position.set(0, 2.2, s ? -.045 : .045); v.rotation.y = s; v.renderOrder = 50; o.add(v); }
    const pm = new THREE.Mesh(paal, mat.leuning); pm.renderOrder = 50; pm.castShadow = true; o.add(pm);
    o.position.set(b.x, 0, b.z); o.rotation.y = b.hoek; scene.add(o); b.o = o;
  };
  return (x, z) => borden.forEach(b => { const dicht = Math.hypot(b.x - x, b.z - z) < 110; if (dicht && !b.o) bouw(b); if (b.o) b.o.visible = dicht; });
}
const lengte = l => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };

// ------------------------------------------------------------- spel
async function begin() {
  const data = await laden(), { w } = data, HALF = w.grootte / 2;
  const renderer = new THREE.WebGLRenderer({ canvas: $('beeld'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .12, 1500);
  scene.fog = new THREE.Fog(0xbfd4e4, 90, ZICHT);
  const lucht = maakLucht(ZON); scene.add(lucht);
  scene.add(new THREE.HemisphereLight(0xcfe2f5, 0x7d7a62, 1.7));
  const zon = new THREE.DirectionalLight(0xfff0d8, 3.1);
  zon.castShadow = true; zon.shadow.mapSize.set(2048, 2048); zon.shadow.bias = -.0004; zon.shadow.normalBias = .06;
  Object.assign(zon.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 320 });
  scene.add(zon, zon.target);

  const mat = maakMaterialen(renderer);
  const ver = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), mat.vlak('gras'));
  ver.renderOrder = 0; scene.add(ver);
  const { blokken, grond, ras } = bouwWereld(data, scene, mat);
  const toonBorden = straatborden(w, grond, scene, mat);
  const fiets = maakFiets(); scene.add(fiets.groep);
  fiets.groep.traverse(o => { o.renderOrder = 60; o.castShadow = true; });

  // minikaart
  const kn = w.raster.n / 2, kaart = document.createElement('canvas'); kaart.width = kaart.height = kn;
  {
    const kleur = [[226, 221, 208], [170, 199, 140], [112, 156, 96], [126, 180, 214], [214, 196, 158], [238, 234, 224], [255, 255, 255], [214, 128, 108], [255, 244, 200], [150, 128, 116], [120, 124, 130]];
    const g = kaart.getContext('2d'), im = g.createImageData(kn, kn);
    for (let y = 0; y < kn; y++) for (let x = 0; x < kn; x++) im.data.set([...kleur[ras[y * 2 * w.raster.n + x * 2]], 255], (y * kn + x) * 4);
    g.putImageData(im, 0, 0);
  }

  const s = { x: w.start[0], z: w.start[1], h: w.start[2], v: 0, stuur: 0, km: 0, trap: 0, eerste: false, kx: 0, ky: 0 };
  const bewaard = window.claude?.hot?.data; if (Number.isFinite(bewaard?.x)) Object.assign(s, bewaard);
  window.claude?.hot?.snapshot?.(() => ({ x: s.x, z: s.z, h: s.h, km: s.km, eerste: s.eerste }));
  let bezig = false;

  // besturing
  const t = {}, inv = { stuur: 0, trap: false, rem: false };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT' || !bezig) return;
    t[e.code] = true;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (e.code === 'KeyC' && !e.repeat) wissel();
    if (e.code === 'KeyB' && !e.repeat) bel();
  });
  addEventListener('keyup', e => { t[e.code] = false; });
  addEventListener('blur', () => { for (const k in t) t[k] = false; inv.trap = inv.rem = false; });
  const houd = (id, k) => {
    const e = $(id);
    e.addEventListener('pointerdown', v => { e.setPointerCapture(v.pointerId); inv[k] = true; e.classList.add('druk'); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, () => { inv[k] = false; e.classList.remove('druk'); });
    e.addEventListener('contextmenu', v => v.preventDefault());
  };
  houd('trap', 'trap'); houd('rem', 'rem');
  {
    const e = $('stuur'); let id = null;
    const zet = v => { const r = e.getBoundingClientRect(), m = r.width / 2 - 38; inv.stuur = Math.max(-1, Math.min(1, (v.clientX - r.left - r.width / 2) / m)); $('knop').style.transform = `translateX(${inv.stuur * m}px)`; };
    e.addEventListener('pointerdown', v => { id = v.pointerId; e.setPointerCapture(id); zet(v); });
    e.addEventListener('pointermove', v => { if (v.pointerId === id) zet(v); });
    for (const n of ['pointerup', 'pointercancel']) e.addEventListener(n, () => { id = null; inv.stuur = 0; $('knop').style.transform = ''; });
  }
  {
    const e = $('beeld'); let id = null, px, py;
    e.addEventListener('pointerdown', v => { if (id !== null) return; id = v.pointerId; e.setPointerCapture(id); px = v.clientX; py = v.clientY; });
    e.addEventListener('pointermove', v => {
      if (v.pointerId !== id) return;
      s.kx -= (v.clientX - px) * .006; s.ky = Math.max(-.35, Math.min(.9, s.ky + (v.clientY - py) * .004)); px = v.clientX; py = v.clientY;
    });
    for (const n of ['pointerup', 'pointercancel']) e.addEventListener(n, v => { if (v.pointerId === id) id = null; });
    s.kijkt = () => id !== null;
  }
  const wissel = () => { s.eerste = !s.eerste; s.kx = s.ky = 0; kijktekst(); };
  const kijktekst = () => { $('kijk').textContent = s.eerste ? 'Achter de fiets' : 'Vanaf zadel'; };
  $('kijk').onclick = () => { wissel(); $('kijk').blur(); }; kijktekst();
  $('naar').append(...Object.keys(w.straten).sort((a, b) => a.localeCompare(b, 'nl')).map(n => new Option(n, n)));
  $('naar').onchange = e => {
    const ls = w.straten[e.target.value]; e.target.value = ''; e.target.blur(); if (!ls) return;
    const l = ls.reduce((a, b) => lengte(a) > lengte(b) ? a : b), half = lengte(l) / 2;
    let i = 1, rest = half, L;
    while (i < l.length - 1 && rest > (L = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]))) { rest -= L; i++; }
    const [ax, az] = l[i - 1], [bx, bz] = l[i]; L = Math.hypot(bx - ax, bz - az) || 1;
    s.x = ax + (bx - ax) * rest / L; s.z = az + (bz - az) * rest / L; s.h = Math.atan2(bx - ax, -(bz - az)); s.v = 0; cam.vast = false;
  };
  $('stap').onclick = () => { bezig = true; $('start').hidden = true; for (const id of ['straat', 'meter', 'kaart', 'balk', 'stuur', 'rem', 'trap']) $(id).hidden = false; };

  // verplaatsen: gebouwen en water houden je tegen, schampen stuurt je bij
  const vrij = (x, z) => { for (const [a, b] of [[0, 0], [.35, 0], [-.35, 0], [0, .35], [0, -.35]]) { const g = grond(x + a, z + b); if (g === 9 || g === 10 || g === 3) return false; } return true; };
  const HOBBEL = [.55, .5, .4, 0, .75, .95, 1, 1, 1, 0, 0];
  function stap(dt) {
    const gas = bezig && (t.ArrowUp || t.KeyW || inv.trap), rem = t.Space || t.ArrowDown || t.KeyS || inv.rem, hulp = t.ShiftLeft || t.ShiftRight;
    const wil = (t.ArrowRight || t.KeyD ? 1 : 0) - (t.ArrowLeft || t.KeyA ? 1 : 0) || inv.stuur;
    s.stuur += (wil - s.stuur) * Math.min(1, dt * 5);
    const top = (hulp ? 11 : touch ? 7.2 : 5.8) * HOBBEL[grond(s.x, s.z)];
    if (gas && s.v < top) s.v += (hulp ? 3.4 : 1.9) * dt * (1.05 - s.v / (top + .01)) + .15 * dt;
    else s.v -= (.25 + s.v * s.v * .008 + (s.v > top ? 1.6 : 0)) * dt;
    if (rem) { if (s.v > .05) s.v -= 5 * dt; else if (t.ArrowDown || t.KeyS || inv.rem) s.v = -.9; }
    else if (s.v < 0) s.v = 0;
    if (!rem && s.v < 0) s.v = 0; if (Math.abs(s.v) < .02 && !gas) s.v = 0;
    s.h += s.stuur * dt * Math.sign(s.v) * Math.min(1.7, Math.abs(s.v) * .75) / (1 + Math.max(0, s.v) * .09);
    const d = s.v * dt; let ok = !d;
    if (d) for (const a of [0, .25, -.25, .6, -.6, 1, -1, 1.4, -1.4, 2, -2, 2.7, -2.7]) {
      const f = Math.max(.35, Math.cos(a)), x = s.x + Math.sin(s.h + a) * d * f, z = s.z - Math.cos(s.h + a) * d * f;
      if (vrij(x, z) || !vrij(s.x, s.z) && grond(x, z) !== 3 && Math.abs(x) < HALF && Math.abs(z) < HALF) {
        s.x = x; s.z = z; if (a) { s.h += a * Math.min(1, dt * 6); s.v *= 1 - Math.min(.9, dt * 2.5 * Math.abs(a)); } ok = true; break;
      }
    }
    if (!ok) s.v = 0; else s.km += Math.abs(d);
    s.trap += gas ? dt * (3 + s.v * .75) : 0;
  }

  // bezorgrit: vijf adressen tegen de klok
  const rit = { aan: false, nr: 0, tijd: 0, doel: null }, AANTAL = 5;
  const baken = new THREE.Group();
  for (const [ra, h, op] of [[1.6, 26, .22], [.35, 26, .5]]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(ra, ra, h, 24, 1, true).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, fog: false })); o.renderOrder = 90; baken.add(o); }
  baken.visible = false; scene.add(baken);
  const klok = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let meldT = 0; const meld = (tekst, sec = 3.5) => { $('melding').textContent = tekst; $('melding').hidden = false; meldT = sec; };
  function kiesDoel() {
    const opties = [];
    for (const [naam, ls] of Object.entries(w.straten)) for (const l of ls) {
      const i = Math.max(1, l.length >> 1), x = (l[i - 1][0] + l[i][0]) / 2, z = (l[i - 1][1] + l[i][1]) / 2, d = Math.hypot(x - s.x, z - s.z);
      if (d > 120 && d < 420 && naam !== rit.doel?.naam && !naam.startsWith('Rijksweg') && Math.max(Math.abs(x), Math.abs(z)) < HALF - 40 && grond(x, z) >= 5 && grond(x, z) <= 8) opties.push({ naam, x, z });
    }
    rit.doel = opties[Math.floor(Math.random() * opties.length)]; if (rit.doel) baken.position.set(rit.doel.x, 0, rit.doel.z);
    return rit.doel;
  }
  function zetRit(aan) {
    rit.aan = aan && !!kiesDoel(); rit.nr = 0; rit.tijd = 0; baken.visible = rit.aan; $('rit').textContent = rit.aan ? 'Stop rit' : 'Bezorgrit'; $('doel').hidden = !rit.aan;
    if (rit.aan) meld(`Breng ${AANTAL} pakjes rond. Eerste adres: ${rit.doel.naam}`);
  }
  $('rit').onclick = () => { zetRit(!rit.aan); $('rit').blur(); };
  function ritStap(dt) {
    if (meldT > 0 && (meldT -= dt) <= 0) $('melding').hidden = true;
    if (!rit.aan) return;
    rit.tijd += dt; baken.rotation.y += dt;
    if (Math.hypot(rit.doel.x - s.x, rit.doel.z - s.z) > 6) return;
    bel(); rit.nr++;
    if (rit.nr < AANTAL) { kiesDoel(); meld(`Bezorgd! Volgende adres: ${rit.doel.naam}`); return; }
    let beste = null; try { beste = +localStorage.getItem('barneveld-besterit') || null; if (!beste || rit.tijd < beste) localStorage.setItem('barneveld-besterit', rit.tijd); } catch { /* geen opslag */ }
    const t_ = rit.tijd; zetRit(false);
    meld(`Alles bezorgd in ${klok(t_)}. ${!beste ? 'Dat is je eerste tijd.' : t_ < beste ? `Nieuw record, was ${klok(beste)}.` : `Je record is ${klok(beste)}.`}`, 8);
  }
  let geluid = null;
  function bel() {
    try {
      geluid ??= new (window.AudioContext || window.webkitAudioContext)(); geluid.resume();
      for (const [t0, f] of [[0, 2093], [.13, 2093], [0, 5210], [.13, 5210]]) { const o = geluid.createOscillator(), g = geluid.createGain(), n = geluid.currentTime + t0; o.frequency.value = f; g.gain.setValueAtTime(f > 3000 ? .04 : .12, n); g.gain.exponentialRampToValueAtTime(.0001, n + .7); o.connect(g).connect(geluid.destination); o.start(n); o.stop(n + .75); }
    } catch { /* zonder geluid */ }
  }
  $('bel').onclick = () => { bel(); $('bel').blur(); };

  // beeld
  const cam = { h: s.h, vast: false }, doel = new THREE.Vector3(), plek = new THREE.Vector3();
  function kijk(dt) {
    if (!s.kijkt() && Math.abs(s.v) > 1) { const k = Math.min(1, dt * 1.2); s.kx -= s.kx * k; s.ky -= s.ky * k; }
    if (!cam.vast) cam.h = s.h;
    cam.h += Math.atan2(Math.sin(s.h - cam.h), Math.cos(s.h - cam.h)) * Math.min(1, dt * 3.5);
    if (s.eerste) {
      const h = s.h - s.kx;
      camera.position.set(s.x - Math.sin(s.h) * .12, 1.72, s.z + Math.cos(s.h) * .12);
      camera.lookAt(s.x + Math.sin(h) * 10, 1.35 - s.ky * 8, s.z - Math.cos(h) * 10);
    } else {
      const h = cam.h - s.kx, hoog = 2.35 + s.ky * 5; let af = 5.2;
      for (let a = 1; a <= 5.2; a += .4) if (grond(s.x - Math.sin(h) * a, s.z + Math.cos(h) * a) === 9) { af = Math.max(1.4, a - .5); break; }
      cam.af = cam.vast ? cam.af + (af - cam.af) * Math.min(1, dt * (af < cam.af ? 10 : 2)) : af;
      plek.set(s.x - Math.sin(h) * cam.af, Math.max(.5, hoog), s.z + Math.cos(h) * cam.af);
      camera.position.copy(plek);
      camera.lookAt(doel.set(s.x + Math.sin(h) * 3, 1.35, s.z - Math.cos(h) * 3));
    }
    cam.vast = true;
    lucht.position.copy(camera.position);
    // schaduwkaart schuift in hele texels mee, anders flikkert de rand
    const st = 150 / 2048 * 16, zx = Math.round((s.x + Math.sin(s.h) * 35) / st) * st, zz = Math.round((s.z - Math.cos(s.h) * 35) / st) * st;
    zon.target.position.set(zx, 0, zz); zon.position.copy(ZON).multiplyScalar(160).add(zon.target.position);
    for (const b of blokken) {
      const d = Math.hypot(Math.max(0, Math.abs(b.x - camera.position.x) - w.blok / 2), Math.max(0, Math.abs(b.z - camera.position.z) - w.blok / 2));
      b.groep.visible = d < ZICHT; mat.laadFoto(b, d < ZICHT);
      for (const o of b.klein) o.visible = d < DICHTBIJ * .6;
      for (const o of b.dicht) o.visible = d < DICHTBIJ * .5;
      for (const o of b.ver) o.visible = d >= DICHTBIJ * .5;
    }
  }

  const mk = $('kaart').getContext('2d');
  function hud() {
    let best = 14, naam = '';
    for (const [n, ls] of Object.entries(w.straten)) for (const l of ls) for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], dx = l[i][0] - ax, dz = l[i][1] - az, u = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(ax + dx * u - s.x, az + dz * u - s.z); if (d < best) { best = d; naam = n; }
    }
    if (bezig) { $('straat').hidden = !naam; if (naam && $('straat').textContent !== naam) $('straat').textContent = naam; }
    $('kmu').textContent = Math.round(Math.abs(s.v) * 3.6);
    $('afstand').textContent = s.km < 1000 ? `${Math.round(s.km)} m` : `${(s.km / 1000).toFixed(1).replace('.', ',')} km`;
    toonBorden(s.x, s.z);
    if (rit.aan) {
      const dx = rit.doel.x - s.x, dz = rit.doel.z - s.z; $('pijl').style.transform = `rotate(${Math.atan2(dx, -dz) - s.h}rad)`;
      const tekst = `${rit.doel.naam}, ${Math.round(Math.hypot(dx, dz) / 10) * 10} m`; $('doelnaam').textContent = tekst; $('doelstand').textContent = `Pakje ${rit.nr + 1} van ${AANTAL}, ${klok(rit.tijd)}`;
    }
    mk.setTransform(1, 0, 0, 1, 0, 0); mk.fillStyle = '#aac78c'; mk.fillRect(0, 0, 248, 248);
    mk.translate(124, 150); mk.rotate(-s.h); mk.scale(.95, .95); mk.drawImage(kaart, -(s.x + HALF), -(s.z + HALF), w.grootte, w.grootte);
    if (rit.aan) {
      let a = rit.doel.x - s.x, c = rit.doel.z - s.z; const q = Math.min(1, 92 / Math.hypot(a, c)); a *= q; c *= q;
      const px = 124 + (a * Math.cos(-s.h) - c * Math.sin(-s.h)) * .95, py = 150 + (a * Math.sin(-s.h) + c * Math.cos(-s.h)) * .95;
      mk.setTransform(1, 0, 0, 1, 0, 0); mk.beginPath(); mk.arc(px, Math.max(14, Math.min(234, py)), 9, 0, 7); mk.fillStyle = '#e8560c'; mk.fill(); mk.lineWidth = 3; mk.strokeStyle = '#fff'; mk.stroke();
    }
    mk.setTransform(1, 0, 0, 1, 124, 150); mk.beginPath(); mk.moveTo(0, -15); mk.lineTo(10, 11); mk.lineTo(0, 5); mk.lineTo(-10, 11); mk.closePath();
    mk.fillStyle = '#0b4ea2'; mk.fill(); mk.lineWidth = 3; mk.strokeStyle = '#fff'; mk.stroke();
  }

  let dichtheid = Math.min(devicePixelRatio, 2);
  const maat = () => { renderer.setPixelRatio(dichtheid); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 72 : 60; camera.updateProjectionMatrix(); };
  addEventListener('resize', maat); maat();

  let vorige = performance.now(), hudT = 0, som = 0, beelden = 0;
  function lus(nu) {
    requestAnimationFrame(lus);
    const ruw = (nu - vorige) / 1000, dt = Math.min(.05, Math.max(0, ruw)); vorige = nu;
    stap(dt); if (bezig) ritStap(dt); kijk(dt); fiets.zet(s, dt); mat.tijd(nu / 1000);
    renderer.render(scene, camera);
    if ((hudT -= dt) < 0) { hud(); hudT = .1; }
    if (ruw < .5) { som += ruw; if (++beelden === 90) { if (som / 90 > 1 / 38 && dichtheid > .8) { dichtheid = Math.max(.8, dichtheid * .8); maat(); } som = beelden = 0; } }
  }
  requestAnimationFrame(lus);
  $('bron').textContent = (touch && w.bronKort) || w.bron;
  $('stap').disabled = false; $('stap').textContent = 'Stap op';
  window.wereld = { s, renderer, stap, camera, grond, rit, zetRit };
}
begin().catch(e => { console.error(e); $('stap').textContent = 'Laden mislukt'; $('uitleg').textContent = `De wereld kon niet geladen worden (${e.message}). Herlaad de pagina; open je het bestand lokaal, start dan een webserver.`; });
