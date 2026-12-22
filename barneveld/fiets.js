import * as THREE from './lib/three.module.min.js';

// Stadsfiets met fietser. Vooruit is -z, het nulpunt ligt op de grond onder de trapas.
export function maakFiets() {
  const m = c => new THREE.MeshLambertMaterial({ color: c });
  const zwart = m(0x16181a), chroom = m(0xb9bec4), leer = m(0x5a3a22), jas = m(0x7d3a33), broek = m(0x26344f), huid = m(0xd9a583), haar = m(0x4a3120), schoen = m(0xe9e6df), rood = m(0xd01818);
  const groep = new THREE.Group(), leun = new THREE.Group(); groep.add(leun);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10), bol = new THREE.SphereGeometry(1, 16, 12);
  const Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tussen = (o, a, b, r) => { d.subVectors(b, a); const L = d.length(); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(Y, d.divideScalar(L)); o.scale.set(r, L, r); };
  const buis = (ouder, a, b, r, mt) => { const o = new THREE.Mesh(cyl, mt); tussen(o, a, b, r); ouder.add(o); return o; };
  const bal = (ouder, p, sx, sy, sz, mt) => { const o = new THREE.Mesh(bol, mt); o.position.copy(p); o.scale.set(sx, sy, sz); ouder.add(o); return o; };

  const wiel = () => {
    const g = new THREE.Group();
    const band = new THREE.Mesh(new THREE.TorusGeometry(.335, .02, 8, 36), zwart), velg = new THREE.Mesh(new THREE.TorusGeometry(.31, .009, 6, 36), chroom);
    band.rotation.y = velg.rotation.y = Math.PI / 2; g.add(band, velg);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; buis(g, V(i % 2 ? .02 : -.02, 0, 0), V(0, Math.sin(a) * .31, Math.cos(a) * .31), .0022, chroom); }
    buis(g, V(-.05, 0, 0), V(.05, 0, 0), .025, chroom); return g;
  };
  const R = .355, trapas = V(0, .3, 0), zadelP = V(0, .93, .2);
  const achter = wiel(); achter.position.set(0, R, .47); leun.add(achter);
  // frame
  buis(leun, trapas, zadelP, .017, zwart); buis(leun, trapas, V(0, .72, -.43), .019, zwart); buis(leun, V(0, .5, .07), V(0, .83, -.4), .016, zwart);
  for (const x of [-.06, .06]) { buis(leun, V(x * .4, .3, 0), V(x, R, .47), .009, zwart); buis(leun, V(x * .3, .78, .15), V(x, R, .47), .008, zwart); buis(leun, V(x, .76, .75), V(x, R, .47), .005, zwart); buis(leun, V(x, .76, .2), V(x, .76, .78), .007, zwart); }
  for (let i = 0; i < 4; i++) buis(leun, V(-.06, .76, .3 + i * .14), V(.06, .76, .3 + i * .14), .005, zwart);
  bal(leun, V(0, .97, .22), .1, .035, .14, leer); bal(leun, V(0, .7, .8), .03, .025, .012, rood);
  const kast = new THREE.Mesh(new THREE.BoxGeometry(.03, .1, .5), zwart); kast.position.set(.05, .32, .22); leun.add(kast);
  const spat = (z, o, a, b) => { const x = new THREE.Mesh(new THREE.TorusGeometry(.375, .017, 6, 20, b), zwart); x.rotation.set(0, Math.PI / 2, 0); const h = new THREE.Group(); h.add(x); h.rotation.x = a; h.position.set(0, R, z); o.add(h); };
  spat(.47, leun, .15, 2.6);
  // voorvork draait mee met het stuur
  const vork = new THREE.Group(); vork.position.set(0, 0, -.45); leun.add(vork);
  const voor = wiel(); voor.position.set(0, R, -.17); vork.add(voor); spat(-.17, vork, .5, 2.1);
  for (const x of [-.05, .05]) buis(vork, V(x, R, -.17), V(x * .6, .72, -.01), .009, zwart);
  buis(vork, V(0, .7, 0), V(0, 1.08, .09), .015, chroom);
  for (const x of [-1, 1]) { buis(vork, V(0, 1.08, .09), V(x * .22, 1.12, .07), .011, chroom); buis(vork, V(x * .22, 1.12, .07), V(x * .29, 1.09, .27), .011, chroom); buis(vork, V(x * .285, 1.095, .2), V(x * .295, 1.085, .33), .017, leer); }
  const lamp = bal(vork, V(0, .9, -.03), .035, .035, .045, chroom); lamp.material = m(0xfff6d8);
  bal(vork, V(-.13, 1.13, .1), .025, .018, .025, chroom);
  // cranks
  const been = [0, 1].map(i => ({ x: i ? .1 : -.1, crank: buis(leun, trapas, V(0, .1, 0), .01, chroom), pedaal: (() => { const o = new THREE.Mesh(new THREE.BoxGeometry(.09, .02, .08), zwart); leun.add(o); return o; })(), dij: buis(leun, V(0, 0, 0), V(0, 1, 0), .07, broek), scheen: buis(leun, V(0, 0, 0), V(0, 1, 0), .05, broek), knie: bal(leun, V(0, 0, 0), .068, .068, .068, broek), voet: bal(leun, V(0, 0, 0), .045, .04, .13, schoen) }));
  // fietser
  const lijf = new THREE.Group(); leun.add(lijf);
  bal(lijf, V(0, 1.03, .2), .165, .13, .16, broek); const heup = V(0, 1.02, .17), schouder = V(0, 1.52, .06);
  const romp = new THREE.Mesh(new THREE.CapsuleGeometry(.15, .34, 6, 14), jas); romp.scale.set(1.12, 1, .78); romp.position.set(0, 1.3, .13); romp.rotation.x = -.2; lijf.add(romp);
  buis(lijf, V(0, 1.5, .07), V(0, 1.64, .04), .05, huid);
  const hoofd = new THREE.Group(); hoofd.position.set(0, 1.74, .02); lijf.add(hoofd);
  bal(hoofd, V(0, 0, 0), .09, .118, .1, huid); bal(hoofd, V(0, .035, .022), .1, .105, .102, haar); bal(hoofd, V(0, -.01, -.1), .013, .02, .018, huid);
  const arm = [-1, 1].map(x => ({ x, op: buis(lijf, V(0, 0, 0), V(0, 1, 0), .048, jas), on: buis(lijf, V(0, 0, 0), V(0, 1, 0), .04, jas), el: bal(lijf, V(0, 0, 0), .047, .047, .047, jas), hand: bal(lijf, V(0, 0, 0), .042, .035, .05, huid) }));
  for (const x of [-1, 1]) bal(lijf, V(x * .165, 1.48, .07), .06, .06, .06, jas);

  let rol = 0, helling = 0;
  const H = V(0, 0, 0), K = V(0, 0, 0), P = V(0, 0, 0), as = V(0, 0, 0);
  function gewricht(a, b, l1, l2, naar, uit) {         // punt op afstand l1 van a en l2 van b
    d.subVectors(b, a); const D = Math.min(d.length(), l1 + l2 - .001); d.normalize();
    const k = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    const n = naar.clone().addScaledVector(d, -naar.dot(d)).normalize(); return uit.copy(a).addScaledVector(d, k).addScaledVector(n, h);
  }
  function zet(s, dt) {
    groep.position.set(s.x, 0, s.z); groep.rotation.y = -s.h;
    rol -= s.v * dt / R; achter.rotation.x = voor.rotation.x = rol;
    const draai = -s.stuur * .5 / (1 + Math.abs(s.v) * .25); vork.rotation.y = draai;
    helling += (-s.stuur * Math.min(1, Math.abs(s.v) / 6) * .2 - helling) * Math.min(1, dt * 6); leun.rotation.z = helling;
    lijf.visible = !s.eerste; const q = s.trap;
    been.forEach((b, i) => {
      const a = q + i * Math.PI; P.set(b.x, .3 + Math.cos(a) * .165, -Math.sin(a) * .165); as.set(b.x * .55, .3, 0);
      tussen(b.crank, as, d.clone().set(b.x * .6, P.y, P.z), .01); b.pedaal.position.copy(P); H.set(b.x * .85, heup.y, heup.z);
      const enkel = V(b.x, P.y + .09, P.z + .05); gewricht(H, enkel, .44, .46, V(0, .2, -1), K);
      tussen(b.dij, H, K, .068); tussen(b.scheen, K, enkel, .047); b.knie.position.copy(K); b.voet.position.set(b.x, P.y + .055, P.z - .01);
      b.dij.visible = b.knie.visible = b.scheen.visible = b.voet.visible = true;
    });
    const c = Math.cos(draai), z = Math.sin(draai);
    for (const a of arm) {
      const hx = a.x * .29, hz = .25; P.set(hx * c + hz * z, 1.12, -.45 - hx * z + hz * c); H.set(a.x * .19, schouder.y - .04, schouder.z);
      gewricht(H, P, .29, .28, V(a.x * .7, -1, .3), K); tussen(a.op, H, K, .046); tussen(a.on, K, P, .038); a.el.position.copy(K); a.hand.position.copy(P);
    }
    hoofd.rotation.y = -s.stuur * .35;
  }
  return { groep, zet };
}
