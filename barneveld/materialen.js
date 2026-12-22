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
  gras: [3, (g, n) => { g.fillStyle = '#707f4c'; g.fillRect(0, 0, n, n); korrel(g, n, 9000, 5, ['#657344', '#7a8855', '#87945f', '#5a683e', '#74824f']); }],
  asfalt: [2.5, (g, n) => { g.fillStyle = '#6d6f70'; g.fillRect(0, 0, n, n); korrel(g, n, 9000, 3, ['#626465', '#777979', '#828383', '#5b5d5e']); }],
  fietspad: [2.5, (g, n) => { g.fillStyle = '#9b5145'; g.fillRect(0, 0, n, n); korrel(g, n, 8000, 3, ['#8e473c', '#a85c4f', '#a5614f', '#84443a']); }],
  klinker: [1.6, (g, n) => {                 // keperverband van gebakken klinkers
    g.fillStyle = '#5c4a42'; g.fillRect(0, 0, n, n); const u = n / 16, k = ['#8a6154', '#94695a', '#7f5a50', '#9b7262', '#866760', '#8f6a5f'];
    for (let y = -2; y < 18; y++) for (let x = -4; x < 20; x++) { const f = ((x - y) % 4 + 4) % 4; if (f === 0 || f === 3) { const h = ((((x % 16) + 16) % 16) * 31 + (((y % 16) + 16) % 16) * 17 + f) % k.length; g.fillStyle = k[h]; f === 0 ? g.fillRect(x * u + 1, y * u + 1, u * 2 - 2, u - 2) : g.fillRect(x * u + 1, y * u + 1, u - 2, u * 2 - 2); } }
  }],
  stoep: [2.4, (g, n) => { const u = n / 8; for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { const v = x < 0 ? 160 : 150 + Math.floor(toeval() * 22); g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect((x + (y % 2) / 2) * u, y * u, u, u); } g.fillStyle = '#7d7a74'; for (let y = 0; y < 8; y++) { g.fillRect(0, y * u, n, 1.5); for (let x = 0; x < 8; x++) g.fillRect((x + (y % 2) / 2) * u, y * u, 1.5, u); } }],
  aarde: [4, (g, n) => { g.fillStyle = '#a08a66'; g.fillRect(0, 0, n, n); korrel(g, n, 7000, 5, ['#96805c', '#ab9672', '#8c7653', '#b19d7a']); }]
};
const VLAK = {                               // laag: [textuur, tint, grove variatie]
  basis: ['gras', 0xd8d4c0, .28], wijk: ['stoep', 0xd6cfba, .22], akker: ['gras', 0xe6e0b8, .22], gras: ['gras', 0xffffff, .25], bos: ['gras', 0xb0a888, .4], sport: ['gras', 0xd8f0c8, .1],
  speel: ['aarde', 0xf2e2c4, .1], oever: ['gras', 0xc2cc9a, .3], zandpad: ['aarde', 0xf0e6d2, .15], stoep: ['stoep', 0xffffff, .1], klinker: ['klinker', 0xffffff, .14], fietspad: ['fietspad', 0xffffff, .1], asfalt: ['asfalt', 0xffffff, .14]
};

export function maakMaterialen(renderer) {
  const texs = {}, vlakken = {}, tijd = { value: 0 };
  const tex = n => texs[n] ??= canvasTextuur(512, TEX[n][1], renderer);
  // vlakken liggen exact op y=0; de tekenvolgorde (renderOrder) bepaalt wat boven ligt
  const plat = p => new THREE.MeshLambertMaterial({ depthWrite: false, depthTest: false, ...p });
  const wereldpos = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float tijd;${RUIS}`); sh.uniforms.tijd = tijd;
  };

  function vlak(naam) {
    if (vlakken[naam]) return vlakken[naam];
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
      const [t, tint, var_] = VLAK[naam]; m = plat({ color: tint });
      m.onBeforeCompile = sh => {
        wereldpos(sh); sh.uniforms.tx = { value: tex(t) };
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tx;\nvoid main() {').replace('#include <map_fragment>', `
        diffuseColor.rgb*=texture2D(tx,vW.xz/${TEX[t][0].toFixed(2)}).rgb*(1.+${var_.toFixed(2)}*(ruis(vW.xz*.09)+ruis(vW.xz*.6)*.6-.8));`);
      };
      m.customProgramCacheKey = () => 'vlak' + naam;
    }
    return vlakken[naam] = m;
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
    float u=vM.x,v=vM.y,L=vM.z,E=vM.w;int fl=int(vS.x+.5),ty=int(vS.y+.5);float sd=vS.z;
    float w=max(fwidth(u),fwidth(v))*.7+.002;float r=fract(sd*.6180),r2=fract(sd*.3247);
    vec3 steen=r<.34?vec3(.45,.24,.16):r<.6?vec3(.52,.33,.21):r<.82?vec3(.36,.2,.15):vec3(.6,.47,.33);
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
      if(E-vd*fh>2.3&&v<E){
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
  const dak = gebouw(dakCode + 'diffuseColor.rgb=c;');

  // luchtfoto (optioneel): een foto per blok, op de bodem en op de daken
  const lader = new THREE.TextureLoader(), fotos = {};
  const foto = b => fotos[b.foto] ??= Object.assign(lader.load(b.foto), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  const zetFoto = (m, b, code) => {
    const oud = m.onBeforeCompile, sleutel = m.customProgramCacheKey?.() ?? '';
    m.onBeforeCompile = sh => {
      (code.dak ? oud : wereldpos)(sh); sh.uniforms.ft = { value: foto(b) }; sh.uniforms.fo = { value: new THREE.Vector3(b.x, b.z, 200) };
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D ft;uniform vec3 fo;\nvoid main() {');
      if (code.bodem) { sh.uniforms.tx = { value: tex('gras') }; sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tx;\nvoid main() {').replace('#include <map_fragment>', code.bodem); }
    };
    m.customProgramCacheKey = () => 'foto' + sleutel + (code.dak ? 'd' : 'b'); return m;
  };
  const UVF = 'vec2 fu=vec2((vW.x-fo.x)/fo.z+.5,.5-(vW.z-fo.y)/fo.z);vec3 f=texture2D(ft,fu).rgb;';
  const fotoM = b => zetFoto(plat({}), b, { bodem: `${UVF}float kr=dot(texture2D(tx,vW.xz/1.7).rgb,vec3(.33))/.19;diffuseColor.rgb=f*mix(1.,kr,.55*(1.-smoothstep(8.,45.,distance(cameraPosition,vW))));` });
  const dakFoto = b => zetFoto(gebouw(`${dakCode}${UVF}diffuseColor.rgb=mix(c,f*1.05,.8);`), b, { dak: true });

  // boomkroon: paar gebutste bollen in elkaar, straal ongeveer 1
  const delen = []; for (const [x, y, z, r] of [[0, .1, 0, .8], [.4, -.25, .15, .58], [-.35, -.2, .3, .58], [-.05, -.3, -.42, .6], [.1, .5, .05, .5]]) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + .16 * Math.sin(a * 9 + x * 20) * Math.cos(b * 8 + c * 7); p.setXYZ(i, a * k + x, b * k + y, c * k + z); }
    delen.push(g);
  }
  const pos = [], nor = []; for (const g of delen) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); const l = Math.hypot(p.getX(i), p.getY(i) + .4, p.getZ(i)); nor.push(p.getX(i) / l, (p.getY(i) + .4) / l, p.getZ(i) / l); } }
  const kroon = new THREE.BufferGeometry(); kroon.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); kroon.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const blad = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  blad.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;varying float vH;').replace('#include <project_vertex>', '#include <project_vertex>\nvB=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vH=position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB;varying float vH;${RUIS}
float r3(vec3 p){float z=floor(p.z);return mix(ruis(p.xy+z*17.3),ruis(p.xy+(z+1.)*17.3),smoothstep(0.,1.,p.z-z));}`).replace('#include <map_fragment>', `
      vec3 q=vB*5.;float bl=r3(q)*.55+r3(q*2.3)*.45;if(r3(vB*8.)<.24)discard;diffuseColor.rgb*=(.55+bl*.95)*(.78+.3*vH);`);
  };
  const L = c => new THREE.MeshLambertMaterial({ color: c });
  return { vlak, muur, dak, foto: fotoM, dakFoto, blad, hout: L(0x5d4a38), heg: L(0x3f5a2c), leuning: L(0x59616a), boom: { kroon, stam: new THREE.CylinderGeometry(.7, 1, 1, 7).translate(0, .5, 0) }, tijd: t => { tijd.value = t; } };
}
