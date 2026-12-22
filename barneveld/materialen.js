import * as THREE from './lib/three.module.min.js';

const RUIS = `
float h21(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ruis(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vak(float a,float b,float x,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}`;

export function maakLucht(zon) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { zon: { value: zon } },
    vertexShader: 'varying vec3 r;void main(){r=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 r;uniform vec3 zon;${RUIS}
    float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*ruis(p);p=p*2.07+7.3;a*=.5;}return s;}
    void main(){vec3 d=normalize(r);float h=max(d.y,0.);
      vec3 c=mix(vec3(.75,.84,.9),vec3(.25,.47,.76),pow(h,.55));
      float z=max(dot(d,zon),0.);c+=vec3(1.,.85,.6)*(pow(z,12.)*.14+pow(z,900.)*3.);
      if(d.y>.02){vec2 p=d.xz/(d.y+.12)*1.5;float w=fb(p),q=smoothstep(.48,.74,w);float licht=smoothstep(.0,.25,w-fb(p+zon.xz*.22)+.12);
        c=mix(c,mix(vec3(.74,.79,.86),vec3(1.),licht),q*smoothstep(.02,.22,d.y)*.9);}
      gl_FragColor=vec4(c,1.);}`
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), m); o.renderOrder = -1; o.frustumCulled = false; return o;
}

function canvasTextuur(n, teken, renderer) {
  const c = document.createElement('canvas'); c.width = c.height = n; teken(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}
let zaad = 7; const toeval = () => (zaad = (zaad * 16807) % 2147483647) / 2147483647;
const korrel = (g, n, aantal, r, kleuren) => { for (let i = 0; i < aantal; i++) { g.fillStyle = kleuren[Math.floor(toeval() * kleuren.length)]; const s = r * (.4 + toeval()), x = toeval() * n, y = toeval() * n; g.fillRect(x, y, s, s); if (x + s > n) g.fillRect(x - n, y, s, s); if (y + s > n) g.fillRect(x, y - n, s, s); } };
const TEX = {
  gras: [3, (g, n) => { g.fillStyle = '#707f4c'; g.fillRect(0, 0, n, n); korrel(g, n, 9000, 5, ['#657344', '#7a8855', '#87945f', '#5a683e', '#74824f']); }, '.17'],
  asfalt: [2.5, (g, n) => { g.fillStyle = '#6d6f70'; g.fillRect(0, 0, n, n); korrel(g, n, 9000, 3, ['#626465', '#777979', '#828383', '#5b5d5e']); }],
  fietspad: [2.5, (g, n) => { g.fillStyle = '#9b5145'; g.fillRect(0, 0, n, n); korrel(g, n, 8000, 3, ['#8e473c', '#a85c4f', '#a5614f', '#84443a']); }],
  klinker: [1.6, (g, n) => {                 // keperverband van gebakken klinkers
    g.fillStyle = '#5c4a42'; g.fillRect(0, 0, n, n); const u = n / 16, k = ['#8a6154', '#94695a', '#7f5a50', '#9b7262', '#866760', '#8f6a5f'];
    for (let y = -2; y < 18; y++) for (let x = -4; x < 20; x++) { const f = ((x - y) % 4 + 4) % 4; if (f === 0 || f === 3) { const h = ((((x % 16) + 16) % 16) * 31 + (((y % 16) + 16) % 16) * 17 + f) % k.length; g.fillStyle = k[h]; f === 0 ? g.fillRect(x * u + 1, y * u + 1, u * 2 - 2, u - 2) : g.fillRect(x * u + 1, y * u + 1, u - 2, u * 2 - 2); } }
  }],
  stoep: [2.4, (g, n) => { const u = n / 8; for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { const v = x < 0 ? 160 : 150 + Math.floor(toeval() * 22); g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect((x + (y % 2) / 2) * u, y * u, u, u); } g.fillStyle = '#7d7a74'; for (let y = 0; y < 8; y++) { g.fillRect(0, y * u, n, 1.5); for (let x = 0; x < 8; x++) g.fillRect((x + (y % 2) / 2) * u, y * u, 1.5, u); } }],
  beton: [1.6, (g, n) => { const u = n / 8; g.fillStyle = '#6f6c69'; g.fillRect(0, 0, n, n); for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) { const v = x < 0 ? 138 : 128 + Math.floor(toeval() * 24); g.fillStyle = `rgb(${v},${v - 5},${v - 9})`; g.fillRect((x + (y % 2) / 2) * u + .8, y * u / 2 + .8, u - 1.6, u / 2 - 1.6); } }],
  hout: [2, (g, n) => { g.fillStyle = '#4b4036'; g.fillRect(0, 0, n, n); for (let y = 0; y < 14; y++) { const v = 100 + Math.floor(toeval() * 30); g.fillStyle = `rgb(${v + 12},${v},${v - 16})`; g.fillRect(0, y * n / 14 + 1.5, n, n / 14 - 3); } }],
  aarde: [4, (g, n) => { g.fillStyle = '#a08a66'; g.fillRect(0, 0, n, n); korrel(g, n, 7000, 5, ['#96805c', '#ab9672', '#8c7653', '#b19d7a']); }, '.26']
};
const VLAK = {                               // laag: [textuur, tint, grove variatie, aandeel luchtfoto]
  basis: ['gras', 0xd8d4c0, .28, 1], gras: ['gras', 0xffffff, .25, .75], oever: ['gras', 0xc2cc9a, .3, .75], speel: ['aarde', 0xe9d9bd, .1, .7], dek: ['hout', 0xffffff, .1, 0],
  zandpad: ['aarde', 0xf0e6d2, .15, .6], stoep: ['stoep', 0xffffff, .1, .22], beton: ['beton', 0xffffff, .12, .22], parkeer: ['beton', 0xb9b6b4, .12, .15],
  klinker: ['klinker', 0xffffff, .14, .15], fietspad: ['fietspad', 0xffffff, .1, .2], asfalt: ['asfalt', 0xffffff, .14, .2]
};
const FOTO = 'vec3 ftk(vec3 p){return texture2D(ft,vec2((p.x-fo.x)/fo.z+.5,.5-(p.z-fo.y)/fo.z)).rgb;}';

export function maakMaterialen(renderer) {
  const texs = {}, vlakken = {}, tijd = { value: 0 };
  const tex = n => texs[n] ??= canvasTextuur(512, TEX[n][1], renderer);
  // vlakken liggen exact op y=0; de tekenvolgorde (renderOrder) bepaalt wat boven ligt
  const plat = p => new THREE.MeshLambertMaterial({ depthWrite: false, depthTest: false, ...p });
  const wereldpos = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float tijd;${RUIS}`); sh.uniforms.tijd = tijd;
  };

  const lader = new THREE.TextureLoader();
  const leeg = new THREE.DataTexture(new Uint8Array([150, 150, 135, 255]), 1, 1); leeg.colorSpace = THREE.SRGBColorSpace; leeg.needsUpdate = true;
  const fotos = {};                          // per blok een luchtfoto; geladen als je in de buurt komt
  const foto = b => fotos[b.foto] ??= { waarde: { value: leeg }, plek: { value: new THREE.Vector3(b.x, b.z, 200) }, status: 0 };
  function laadFoto(b, dichtbij) {
    const f = foto(b);
    if (dichtbij && !f.status) {
      f.status = 1;
      fetch(b.foto).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(async d => {
        const url = URL.createObjectURL(d);          // via fetch en blob: werkt ook in een afgeschermd venster
        try { const t = await lader.loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; f.waarde.value = t; f.status = 2; } finally { URL.revokeObjectURL(url); }
      }).catch(e => { console.warn(b.foto, e); setTimeout(() => { f.status = 0; }, 5000); });
    } else if (!dichtbij && f.status === 2) { f.waarde.value.dispose(); f.waarde.value = leeg; f.status = 0; }
  }
  const metFoto = (sh, b) => {
    sh.uniforms.ft = foto(b).waarde; sh.uniforms.fo = foto(b).plek;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D ft;uniform vec3 fo;\n${FOTO}\nvoid main() {`);
  };

  function vlak(naam, b) {
    const id = b && VLAK[naam]?.[3] ? naam + b.foto : naam;
    if (vlakken[id]) return vlakken[id];
    let m;
    if (naam === 'streep') m = plat({ color: 0xe8e8e2 });
    else if (naam === 'water') {
      m = plat({ color: 0x4d6a70 });
      m.onBeforeCompile = sh => { wereldpos(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 kijk=normalize(cameraPosition-vW);vec2 q=vW.xz;float g1=ruis(q*1.3+tijd*.5)-ruis(q*1.7-tijd*.4),g2=ruis(q*5.+tijd)-.5;
        vec3 nn=normalize(vec3(g1*.07+g2*.03,1.,g2*.06-g1*.05));float f=.04+.96*pow(1.-max(dot(kijk,nn),0.),4.);
        outgoingLight=mix(outgoingLight*.45+vec3(.012,.022,.014),vec3(.5,.63,.74),clamp(f,0.,.85));
        #include <opaque_fragment>`); };
    } else {
      const [t, tint, var_, deel] = VLAK[naam], f = id !== naam; m = plat({ color: tint, ...(naam === 'basis' && { depthWrite: true, depthTest: true }) });   // alleen de bodem telt mee in de diepte
      m.onBeforeCompile = sh => {
        wereldpos(sh); sh.uniforms.tx = { value: tex(t) };
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tx;\nvoid main() {').replace('#include <map_fragment>', `
        diffuseColor.rgb*=texture2D(tx,vW.xz/${TEX[t][0].toFixed(2)}).rgb*(1.+${var_.toFixed(2)}*(ruis(vW.xz*.09)+ruis(vW.xz*.6)*.6-.8));${f ? `
        {vec3 fk=ftk(vW);float kr=dot(texture2D(tx,vW.xz/1.9).rgb,vec3(.33))/${TEX[t][2] ?? '.3'};float db=1.-smoothstep(6.,40.,distance(cameraPosition,vW));
        diffuseColor.rgb=mix(diffuseColor.rgb,fk*.92*mix(1.,clamp(kr,.5,1.6),db*${deel > .5 ? '.7' : '0.'}),mix(${Math.max(deel, .3).toFixed(2)},${deel.toFixed(2)},db));}` : ''}`);
        if (f) metFoto(sh, b);
      };
      m.customProgramCacheKey = () => 'vlak' + naam + f;
    }
    return vlakken[id] = m;
  }
  vlak('gras');

  const gebouw = frag => {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = sh => {
      wereldpos(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 maat,soort;varying vec4 vM;varying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=maat;vS=soort;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vM;varying vec4 vS;').replace('#include <map_fragment>', frag);
    };
    m.customProgramCacheKey = () => frag; return m;
  };
  // gevels: baksteen, kozijnen, deur en ramen worden berekend uit de maten van de muur
  const muur = gebouw(`
    float u=vM.x,v=vM.y,L=vM.z,E=vM.w;int fc=int(vS.x+.5),ty=int(vS.y+.5),era=fc/4,fl=fc-era*4;float vb=vS.w*.1;float sd=vS.z;
    float w=max(fwidth(u),fwidth(v))*.7+.002;float r=fract(sd*.6180),r2=fract(sd*.3247);
    vec3 sa=era==0?vec3(.36,.18,.13):era==1?vec3(.45,.25,.17):era==2?vec3(.4,.25,.17):era==3?vec3(.45,.23,.15):vec3(.33,.22,.17);
    vec3 sb=era==0?vec3(.42,.24,.17):era==1?vec3(.52,.36,.24):era==2?vec3(.5,.37,.24):era==3?vec3(.47,.33,.22):vec3(.46,.38,.3);
    vec3 steen=mix(sa,sb,r<.5?r*.5:r);
    float rij=floor(v/.066),kop=u/.22+mod(rij,2.)*.5;float na=1.-smoothstep(.015,.05,w);
    vec3 c=steen*(.88+.24*h21(vec2(floor(kop),rij))*na+.12*(1.-na));
    float voeg=max(1.-smoothstep(.07,.16,fract(v/.066)),1.-smoothstep(.02,.05,fract(kop)));c=mix(c,vec3(.5,.46,.4),voeg*na*.55);
    c*=.9+.16*ruis(vec2(u*.5,v*.7)+sd);c*=.72+.28*smoothstep(0.,.5,v);
    if(ty==1&&r2>.45){c=mix(vec3(.2,.15,.11),vec3(.34,.25,.17),r)*(.85+.2*h21(vec2(floor(u/.14),sd)));c*=1.-.45*na*(1.-smoothstep(.05,.12,fract(u/.14)));}
    if(ty==3){c=mix(vec3(.5,.53,.56),vec3(.3,.34,.4),r)*(.9+.1*sin(u*12.)*na);}
    if(ty==2){c=mix(c,vec3(.62,.58,.52),r2*.5);}
    if(fl>0){
      float fh=ty==3?3.4:2.75,vd=floor(v/fh),vv=v-vd*fh;float n=max(1.,floor(L/(ty==3?4.:2.5))),cw=L/n,ci=floor(u/cw),uu=u-ci*cw;
      bool bg=vd<.5;float ww=min(cw-.5,ty==0?1.75:2.),lo=.85,hi=2.25;if(bg&&ty==0){lo=.45;hi=2.3;ww=min(cw-.35,2.1);}
      bool deur=fl==2&&bg&&ci==(r2>.5?0.:n-1.)&&n>1.5;if(deur){ww=.98;lo=.06;hi=2.3;}
      if(E-vd*fh>2.3&&v<E&&vd*fh>vb-.45){
        float a=(cw-ww)*.5,k=vak(a,a+ww,uu,w)*vak(lo,hi,vv,w);
        float gl=vak(a+.08,a+ww-.08,uu,w)*vak(lo+.08,hi-.08,vv,w);
        if(!deur&&ww>1.3)gl*=1.-vak(a+ww*.5-.035,a+ww*.5+.035,uu,w);
        vec3 lijst=r2<.75?vec3(.86,.86,.82):vec3(.2,.24,.27);
        vec3 glas=mix(vec3(.05,.07,.09),vec3(.3,.4,.48),smoothstep(lo,hi,vv)*.55+.25*h21(vec2(ci,vd)+sd));
        if(h21(vec2(ci+3.,vd)+sd)>.55)glas=mix(glas,vec3(.62,.6,.55),(1.-smoothstep(.22,.28,abs(fract((uu-a)/ww*1.)-.5)*-1.+.5))*.7);
        if(deur){vec3 dk=r<.3?vec3(.09,.2,.16):r<.6?vec3(.1,.15,.27):r<.8?vec3(.35,.08,.07):vec3(.2,.2,.21);glas=mix(dk,glas,vak(1.35,1.95,vv,w)*vak(a+.25,a+ww-.25,uu,w));}
        c=mix(c,lijst,k);c=mix(c,glas,gl);
        c=mix(c,vec3(.6,.58,.54),vak(a-.05,a+ww+.05,uu,w)*vak(lo-.08,lo,vv,w)*(deur?0.:1.));
      }
      if(ty==0||ty==2)c=mix(c,vec3(.84,.84,.8),vak(E-.2,E+.02,v,w));
    }
    diffuseColor.rgb=c;`);
  const dakCode = `
    float sd=vS.z,r=fract(sd*.6180);bool pan=vS.x>.5;float w=fwidth(vM.y)+fwidth(vM.x)+.002,na=1.-smoothstep(.06,.25,w);
    vec3 c;if(pan){c=r<.45?vec3(.15,.15,.16):r<.75?vec3(.4,.19,.12):vec3(.26,.18,.14);
      float rij=vM.y/.3;c*=1.-.45*na*smoothstep(.78,1.,fract(rij))+.12*na*sin(vM.x/.24*6.283);c*=.88+.2*h21(vec2(floor(vM.x/.24),floor(rij))+sd)*na;c=mix(c,c*1.5,1.-smoothstep(.06,.14,vM.y));}
    else c=mix(vec3(.3,.3,.3),vec3(.45,.44,.42),r)*(.85+.25*ruis(vW.xz*.8));
    c*=.86+.22*ruis(vW.xz*.45+sd);`;

  const daken = {};
  const dakVan = b => daken[b.foto] ??= (() => {
    const m = gebouw(`${dakCode}{vec3 fk=ftk(vW);float g=dot(fk,vec3(.33));diffuseColor.rgb=mix(mix(c,vec3(g)*1.1,.25),fk*(.75+.5*dot(c,vec3(.33))/.25*.5),.78);}`), oud = m.onBeforeCompile;
    m.onBeforeCompile = sh => { oud(sh); metFoto(sh, b); }; m.customProgramCacheKey = () => 'dakfoto'; return m;
  })();

  // boomkroon: gebutste bollen in elkaar, straal ongeveer 1; ver weg en voor struiken een enkele bol
  const bollen = lijst => {
    const pos = [], nor = [];
    for (const [x, y, z, r] of lijst) {
      const p = new THREE.IcosahedronGeometry(r, 1).attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + .16 * Math.sin(a * 9 + x * 20) * Math.cos(b * 8 + c * 7), q = [a * k + x, b * k + y, c * k + z], l = Math.hypot(q[0], q[1] + .4, q[2]);
        pos.push(...q); nor.push(q[0] / l, (q[1] + .4) / l, q[2] / l);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
  };
  const kroon = bollen([[0, .1, 0, .8], [.4, -.25, .15, .58], [-.35, -.2, .3, .58], [-.05, -.3, -.42, .6], [.1, .5, .05, .5]]), kroonVer = bollen([[0, 0, 0, .95]]);
  const blad = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  blad.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;varying float vH;').replace('#include <project_vertex>', '#include <project_vertex>\nvB=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vH=position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB;varying float vH;${RUIS}
float r3(vec3 p){float z=floor(p.z);return mix(ruis(p.xy+z*17.3),ruis(p.xy+(z+1.)*17.3),smoothstep(0.,1.,p.z-z));}`).replace('#include <map_fragment>', `
      float af=distance(cameraPosition,vB),fijn=1.-smoothstep(14.,60.,af);float bl=r3(vB*2.2)*.5+mix(.25,r3(vB*13.)*.5,fijn);if(mix(r3(vB*3.4),r3(vB*15.),fijn*.75)<.33)discard;diffuseColor.rgb*=(.35+bl*1.3)*(.8+.32*vH);`);
  };
  const L = c => new THREE.MeshLambertMaterial({ color: c });
  const vk = new THREE.MeshLambertMaterial({ vertexColors: true });
  return { vlak, muur, dak: dakVan, laadFoto, blad, bont: vk, hout: L(0x5d4a38), heg: L(0x46572f), leuning: L(0x59616a), hek: L(0x6a6257),
    boom: { kroon, kroonVer, stam: new THREE.CylinderGeometry(.7, 1, 1, 7).translate(0, .5, 0) }, tijd: t => { tijd.value = t; } };
}

// voegt geometrieen samen tot een geheel met kleur per hoekpunt
function samen(delen) {
  const pos = [], nor = [], kl = [], c = new THREE.Color();
  for (const [g0, kleur] of delen) {
    const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); c.set(kleur);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) kl.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a] of [['position', pos], ['normal', nor], ['color', kl]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

export function maakAuto() {                   // 4,2 m lang, neus naar -z
  const uit = (punten, breed) => { const s = new THREE.Shape(punten.map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ExtrudeGeometry(s, { depth: breed, bevelEnabled: true, bevelSize: .05, bevelThickness: .06, bevelSegments: 1 }).translate(0, 0, -breed / 2).rotateY(-Math.PI / 2); };
  const wiel = (x, z) => new THREE.CylinderGeometry(.31, .31, .2, 14).rotateZ(Math.PI / 2).translate(x, .31, z), dop = (x, z) => new THREE.CylinderGeometry(.18, .18, .22, 10).rotateZ(Math.PI / 2).translate(x, .31, z);
  const B = (b, h, d, x, y, z) => new THREE.BoxGeometry(b, h, d).translate(x, y, z), d = [];
  const romp = uit([[-2.05, .3], [2, .3], [2.05, .62], [1.95, .8], [1, .93], [-1.95, .95], [-2.08, .7]], 1.56);
  d.push([romp, 0xffffff], [uit([[-1.85, .93], [1.02, .93], [.32, 1.42], [-1.35, 1.44]], 1.36), 0x2c3740], [uit([[-1.3, 1.43], [.3, 1.41], [.12, 1.47], [-1.15, 1.49]], 1.3), 0xffffff]);
  for (const x of [-.72, .72]) for (const z of [-1.28, 1.25]) d.push([wiel(x, z), 0x101113], [dop(x, z), 0x8d9296]);
  for (const x of [-.73, .73]) d.push([B(.05, .5, .09, x, 1.17, .05), 0xffffff], [B(.05, .5, .12, x, 1.17, .95), 0xffffff], [B(.06, .12, 2.1, x * 1.17, .33, 0), 0x202225], [B(.16, .1, .1, x * 1.24, .98, -.62), 0xffffff]);
  for (const x of [-.62, .62]) d.push([B(.32, .12, .06, x, .7, -2.07), 0xf4f6f0], [B(.3, .14, .06, x, .78, 2.09), 0xa01410]);
  d.push([B(.52, .11, .03, 0, .46, -2.11), 0xf0c020], [B(.52, .11, .03, 0, .55, 2.14), 0xf0c020]);
  return samen(d);
}

export function maakMast() {
  const C = (a, b, h, y) => new THREE.CylinderGeometry(a, b, h, 8).translate(0, y, 0);
  return samen([[C(.075, .085, 1, .5), 0x6f767b], [C(.04, .055, 3.6, 2.8), 0x878e93], [C(.2, .06, .1, 4.62), 0x4a5054], [C(.17, .13, .24, 4.78), 0xf3f1e2], [C(.05, .25, .1, 4.95), 0x4a5054]]);
}
