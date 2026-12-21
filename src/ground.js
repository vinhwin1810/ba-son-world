import * as THREE from 'three'
import earcut from 'earcut'
import { GROUND, U, patch, rng } from './common.js'
const S = 5200, TEX = 4096

function maskTexture(city, buildings) { // R green, G paved, B bare soil / sand. 1.27 m per texel, edges sharpened in the shader
  const c = document.createElement('canvas'); c.width = c.height = TEX; const x = c.getContext('2d', { willReadFrequently: false }); x.fillStyle = '#c00020'; x.fillRect(0, 0, TEX, TEX)
  x.setTransform(TEX / S, 0, 0, TEX / S, TEX / 2, TEX / 2); const path = p => { x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); x.closePath() }
  // unmapped land defaults to scrub (Thu Thiem is mostly reeds); ground near buildings becomes urban
  x.strokeStyle = '#000'; x.lineJoin = 'round'; x.lineWidth = 26; for (const b of buildings) { path(b.p); x.stroke() } x.fillStyle = '#000'; for (const b of buildings) { path(b.p); x.fill() }
  for (const k of [2, 4, 1, 3, 5, 6]) for (const g of city.green) if (g.k === k) { x.fillStyle = { 1: '#f00', 2: '#b00030', 3: '#f00', 4: '#0000ff', 5: '#d00000', 6: '#0f0' }[k]; path(g.p); x.fill() }
  x.strokeStyle = '#0f0'; x.lineJoin = x.lineCap = 'round'
  for (const r of city.roads) { if (/service|rail/.test(r.c)) continue; x.lineWidth = r.w + (r.c === 'residential' ? 3.4 : 8.5); x.beginPath(); let on = false; for (let i = 0; i < r.p.length; i += 3) { if (r.p[i + 1] > .8) { on = false; continue } x[on ? 'lineTo' : 'moveTo'](r.p[i], r.p[i + 2]); on = true } x.stroke() }
  x.lineWidth = 2.4; for (const p of city.paths) { x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); x.stroke() }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t }

export function buildGround(city, buildings) {
  const P = [], I = [], QP = [], QN = [], QI = []
  for (const poly of city.land) { const flat = [], holes = []; poly.forEach((r, k) => { if (k) holes.push(flat.length / 2); for (const v of r) flat.push(v) })
    const o = P.length / 3; for (let i = 0; i < flat.length; i += 2) P.push(flat[i], GROUND, flat[i + 1]); const t = earcut(flat, holes); for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]]; const cr = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]); cr < 0 ? I.push(o + a, o + b, o + c) : I.push(o + a, o + c, o + b) }
    for (const r of poly) { const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], L = Math.hypot(bx - ax, bz - az) || 1; if (Math.max(Math.abs(ax), Math.abs(az)) > 8900) continue; const k = QP.length / 3, nx = (bz - az) / L, nz = -(bx - ax) / L
      QP.push(ax, GROUND + .75, az, bx, GROUND + .75, bz, ax, -3, az, bx, -3, bz); for (let m = 0; m < 4; m++) QN.push(nx, 0, nz); QI.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I)
  const mask = maskTexture(city, buildings)
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: .95 }), 'ground5', { uniforms: { uMask: { value: mask } }, vHead: 'varying vec3 vW;', vMain: 'vW=position;',
    fHead: `varying vec3 vW;uniform sampler2D uMask;float gLit=0.,gFar=0.;`,
    f: { color_fragment: `vec2 p=vW.xz;vec2 muv=p/${S.toFixed(1)}+.5;float far=smoothstep(2400.,2600.,max(abs(p.x),abs(p.y)));float px=length(fwidth(p));
      vec3 m=texture2D(uMask,muv+(vec2(vn(p*.9),vn(p*.9+31.))-.5)*.00028*(1.-smoothstep(.3,2.,px))).rgb;float wild=smoothstep(.42,.5,fbm(p*.0011+4.)+smoothstep(-1000.,5000.,p.x)*.22-.12);m=mix(m,vec3(wild,0.,0.),far);m=smoothstep(.3,.7,m);
      float n=fbm(p*.11),n2=vn(p*2.7),big=fbm(p*.012);float fine=1.-smoothstep(.15,.8,px);
      vec3 urban=mix(vec3(.20,.19,.175),vec3(.30,.28,.25),n)*(.82+.3*n2*fine);urban=mix(urban,vec3(.12,.115,.105),smoothstep(.5,.75,big)*.5);
      vec2 tl=p/.4;float jt=1.-(1.-smoothstep(.0,.06,abs(fract(tl.x)-.5)*-1.+.5))*0.;float line=max(smoothstep(.44,.5,abs(fract(tl.x)-.5)),smoothstep(.44,.5,abs(fract(tl.y)-.5)));
      vec3 pave=mix(vec3(.34,.31,.27),vec3(.36,.22,.17),step(.62,vn(p*.006+9.)))*(.8+.35*n);pave*=1.-.35*line*(1.-smoothstep(.05,.2,px));pave*=.93+.14*h21(floor(tl))*(1.-smoothstep(.1,.5,px))*jt;
      vec3 grass=mix(vec3(.055,.085,.022),vec3(.13,.145,.045),fbm(p*.05+3.))*(.7+.6*mix(.5,vn(p*9.),fine));grass=mix(grass,vec3(.21,.165,.095),smoothstep(.55,.78,fbm(p*.03+20.))*.6);
      vec3 soil=mix(vec3(.30,.22,.14),vec3(.42,.34,.24),n)*(.85+.3*n2);
      if(far>0.){vec2 q=mat2(.87,.5,-.5,.87)*p;vec2 c=floor(q/vec2(9.,17.));float h=h21(c),av=smoothstep(8.,40.,px);vec3 rf=h<.3?vec3(.34,.16,.11):h<.55?vec3(.40,.40,.39):h<.7?vec3(.20,.26,.32):vec3(.46,.42,.36);rf*=.6+.6*h21(c+7.);vec2 e=abs(fract(q/vec2(9.,17.))-.5);rf*=mix(1.,.35,max(step(.44,e.x)*.6,step(.45,e.y)));float tr=step(.80,vn(q*.03+3.));rf=mix(rf,vec3(.07,.10,.035),tr);urban=mix(urban,mix(rf,vec3(.25,.225,.19)*(.75+.5*vn(q*.012)),av),far);}
      vec3 col=urban;col=mix(col,soil,m.b);col=mix(col,grass,m.r);col=mix(col,pave,m.g);diffuseColor.rgb=col;gLit=mix(.10+.25*(1.-m.r)*(1.-m.b),.95,m.g)*(1.-.75*far);gFar=far;`, emissivemap_fragment: 'totalEmissiveRadiance+=gFar*vec3(.075,.043,.026)*uNight*uInvExp;totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.60,.29)*gLit*uNight*uInvExp;' } })
  const base = new THREE.Mesh(new THREE.PlaneGeometry(160000, 160000).rotateX(-Math.PI / 2).translate(0, -40, 0), mat); base.renderOrder = -11; const land = new THREE.Mesh(g, mat); land.receiveShadow = true; land.renderOrder = -10
  const qg = new THREE.BufferGeometry(); qg.setAttribute('position', new THREE.Float32BufferAttribute(QP, 3)); qg.setAttribute('normal', new THREE.Float32BufferAttribute(QN, 3)); qg.setIndex(QI)
  const quay = new THREE.Mesh(qg, patch(new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide }), 'quay1', { vHead: 'varying vec3 vW;', vMain: 'vW=position;', fHead: 'varying vec3 vW;',
    f: { color_fragment: `float s=vW.x+vW.z;vec3 c=vec3(.36,.34,.30)*(.65+.6*fbm(vec2(s*.5,vW.y*1.4)));float wet=smoothstep(1.3,.2,vW.y+.5*vn(vec2(s*.4,1.)));c=mix(c,vec3(.055,.06,.035),wet*.85);diffuseColor.rgb=c;` } }))
  quay.castShadow = quay.receiveShadow = true; const out = new THREE.Group(); out.add(base, land, quay)
  // pools
  const pp = [], pi = []; for (const p of city.pools) { const o = pp.length / 3; for (let i = 0; i < p.length; i += 2) pp.push(p[i], GROUND + .12, p[i + 1]); for (const t of earcut(p)) pi.push(o + t) }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setIndex(pi); pg.setAttribute('normal', new THREE.Float32BufferAttribute(pp.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
  out.add(new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x2a8ea6, roughness: .08, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }))); return out }

// ---------- roads ----------
const ORDER = { service: 0, pedestrian: 0, unknown: 0, living_street: 1, residential: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5, motorway: 5, rail: 6 }
export function buildRoads(city, skipDeck) {
  const G = [0, 1, 2, 3, 4, 5, 6].map(() => ({ p: [], a: [], i: [] })), D = { p: [], i: [] }, piers = []
  const quad = (A, a, b, c, d) => { const o = A.p.length / 3; A.p.push(...a, ...b, ...c, ...d); A.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
  // elevated segments, hashed: a parapet that would stand inside another carriageway (ramp merges) is left out
  const C = 24, hash = new Map(); for (const r of city.roads) for (let i = 3; i < r.p.length; i += 3) { if (r.p[i + 1] < .5 && r.p[i - 2] < .5) continue; const s = [r, r.p[i - 3], r.p[i - 2], r.p[i - 1], r.p[i], r.p[i + 1], r.p[i + 2]]; for (let x = Math.floor((Math.min(s[1], s[4]) - 12) / C); x <= Math.floor((Math.max(s[1], s[4]) + 12) / C); x++) for (let z = Math.floor((Math.min(s[3], s[6]) - 12) / C); z <= Math.floor((Math.max(s[3], s[6]) + 12) / C); z++) { const k = x * 4096 + z; hash.has(k) ? hash.get(k).push(s) : hash.set(k, [s]) } }
  const inside = (me, x, h, z) => { if (skipDeck(x, z) && h > 5) return true; for (const [r, x0, h0, z0, x1, h1, z1] of hash.get(Math.floor(x / C) * 4096 + Math.floor(z / C)) || []) { if (r === me) continue; const dx = x1 - x0, dz = z1 - z0, t = ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1); if (t < -.02 || t > 1.02) continue; if (Math.hypot(x - x0 - dx * t, z - z0 - dz * t) < r.w / 2 + .3 && Math.abs(h0 + (h1 - h0) * t - h) < 1.6) return true } return false }
  for (const r of city.roads) { const n = r.p.length / 3, o = ORDER[r.c] ?? 1, A = G[o]; let s = 0; const cum = [0]; for (let i = 1; i < n; i++) cum.push(s += Math.hypot(r.p[i * 3] - r.p[i * 3 - 3], r.p[i * 3 + 2] - r.p[i * 3 - 1]))
    const L = []; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = r.p[b * 3] - r.p[a * 3], dz = r.p[b * 3 + 2] - r.p[a * 3 + 2]; const l = Math.hypot(dx, dz) || 1; L.push([r.p[i * 3], r.p[i * 3 + 1], r.p[i * 3 + 2], -dz / l, dx / l]) }
    let prev = -1, sp = 12; for (let i = 0; i < n; i++) { const [x, h, z, nx, nz] = L[i], y = GROUND + h + .05 + o * .012, w = r.w / 2, k = A.p.length / 3
      A.p.push(x + nx * w, y, z + nz * w, x - nx * w, y, z - nz * w); const e0 = r.j[0] ? cum[i] : 99, e1 = r.j[1] ? s - cum[i] : 99; A.a.push(w, cum[i], r.w, Math.min(e0, e1) + (r.o ? 1000 : 0), -w, cum[i], r.w, Math.min(e0, e1) + (r.o ? 1000 : 0))
      if (prev >= 0) { A.i.push(prev, prev + 1, k, prev + 1, k + 1, k)
        const [px, ph, pz, pnx, pnz] = L[i - 1]; if ((h > .5 || ph > .5) && !(skipDeck(x, z) && skipDeck(px, pz))) { const W = w + .55, y0 = GROUND + ph, th = r.c === 'rail' ? 2 : 1.5; for (const e of [1, -1]) { if (inside(r, (px + pnx * W * e + x + nx * W * e) / 2, (h + ph) / 2, (pz + pnz * W * e + z + nz * W * e) / 2)) continue; const a = [px + pnx * W * e, y0 + 1.05, pz + pnz * W * e], b = [x + nx * W * e, y + 1, z + nz * W * e], a2 = [a[0], y0 - Math.min(th, ph), a[2]], b2 = [b[0], y - Math.min(th, h), b[2]], iw = w * e; quad(D, a, b, a2, b2); quad(D, [px + pnx * iw, y0 + 1.05, pz + pnz * iw], [x + nx * iw, y + 1, z + nz * iw], [px + pnx * iw, y0, pz + pnz * iw], [x + nx * iw, y, z + nz * iw]); quad(D, a, b, [px + pnx * iw, a[1], pz + pnz * iw], [x + nx * iw, b[1], z + nz * iw]) }
          quad(D, [px + pnx * W, y0 - Math.min(th, ph), pz + pnz * W], [x + nx * W, y - Math.min(th, h), z + nz * W], [px - pnx * W, y0 - Math.min(th, ph), pz - pnz * W], [x - nx * W, y - Math.min(th, h), z - nz * W])
          sp += cum[i] - cum[i - 1]; if (sp > 30 && h > 3.5) { sp = 0; piers.push([x, h - 1.4, z, Math.atan2(nx, nz), r.w]) } } }
      prev = k } }
  const out = new THREE.Group()
  const mat = k => patch(new THREE.MeshStandardMaterial({ roughness: .85, polygonOffset: true, polygonOffsetFactor: -1 - k * .3, polygonOffsetUnits: -10 - k * 12 }), 'road2' + (k ? 'm' : 's'), { vHead: 'attribute vec4 aR;varying vec4 vR;varying vec3 vW;', vMain: 'vR=aR;vW=position;', fHead: 'varying vec4 vR;varying vec3 vW;',
    f: { color_fragment: `float one=step(500.,vR.w);float e=vR.w-one*1000.;vec2 fw=fwidth(vR.xy);float n=fbm(vW.xz*.16),n2=vn(vW.xz*6.);float fine=1.-smoothstep(.1,.5,fw.y);
      vec3 c=mix(vec3(.075,.075,.077),vec3(.125,.122,.118),n)*(.88+.24*n2*fine);float lw=${k ? '3.4' : '3.'};float lanes=max(1.,floor(vR.z/lw+.3));float u=(vR.x/vR.z+.5)*lanes;
      c*=1.-.22*exp(-pow((abs(fract(u)-.5)-.22)*7.,2.));c=mix(c,vec3(.05),smoothstep(.66,.8,fbm(vW.xz*.05+9.))*.5);
      ${k ? `float q=(.15+fw.x)/lw;float ln=1.-smoothstep(.075/lw,.075/lw+fw.x/lw+.004,abs(fract(u+.5)-.5));ln*=step(.5,u)*step(u,lanes-.5);float dash=smoothstep(0.,.1,sin(vR.y*.9));
      float ctr=(1.-one)*step(abs(u-lanes*.5),.5);dash=mix(dash,1.,ctr);float ed=1.-smoothstep(.07,.1+fw.x,abs(abs(vR.x)-vR.z*.5+.35));float keep=smoothstep(9.,11.,e);
      float zb=smoothstep(3.5,3.8,e)*(1.-smoothstep(7.2,7.5,e))*step(.45,fract(vR.x/1.05))*step(6.5,vR.z);float stop=smoothstep(8.5,8.7,e)*(1.-smoothstep(9.1,9.3,e))*step(6.5,vR.z);
      float wear=.45+.5*vn(vW.xz*1.6);float mk=max(max(ln*dash,ed)*keep,max(zb,stop));mk*=wear*(1.-smoothstep(1.,4.,fw.x)*.7);c=mix(c,mix(vec3(.62,.61,.57),vec3(.62,.45,.10),ctr*ln*keep),mk);` : ''}
      diffuseColor.rgb=c;`, emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.60,.29)*1.5*uNight*uInvExp;' } })
  G.forEach((A, k) => { if (!A.i.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(A.p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(A.a, 4)); g.setIndex(A.i.length > 0 ? fixWinding(A) : A.i); const m = new THREE.Mesh(g, mat(k > 1 ? k : 0)); m.receiveShadow = true; m.renderOrder = -9 + k; out.add(m) })
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(D.p, 3)); dg.setIndex(D.i); dg.computeVertexNormals(); const dm = concrete('deck1'); const dk = new THREE.Mesh(dg, dm); dk.castShadow = dk.receiveShadow = true; out.add(dk)
  const pr = new THREE.CylinderGeometry(1.5, .95, 1, 14), im = new THREE.InstancedMesh(pr, dm, piers.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); piers.forEach((p, i) => im.setMatrixAt(i, M.compose(new THREE.Vector3(p[0], GROUND - 4 + (p[1] + 4) / 2, p[2]), Q.setFromAxisAngle(Y, p[3]), new THREE.Vector3(1, p[1] + 4, Math.max(1, p[4] / 5))))); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; out.add(im)
  return out }
function fixWinding(A) { const I = A.i.slice(), p = A.p; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3]; if ((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[c] - p[a]) > 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t } } return I }
export const concrete = (key, tint = 'vec3(.52,.50,.46)', extra = '', amp = 1) => patch(new THREE.MeshStandardMaterial({ roughness: .82, side: THREE.DoubleSide }), key, { vHead: 'varying vec3 vW;', vMain: '#ifdef USE_INSTANCING\nvW=(instanceMatrix*vec4(position,1.)).xyz;\n#else\nvW=position;\n#endif\n', fHead: 'varying vec3 vW;',
  f: { color_fragment: `float s=vW.x*.7+vW.z*.7;diffuseColor.rgb=${tint}*mix(1.,(.78+.4*fbm(vec2(s*.35,vW.y*.5))),${amp.toFixed(2)})*(1.-${(.3*amp).toFixed(3)}*smoothstep(.5,.8,fbm(vec2(s*1.3,vW.y*.12))));`, emissivemap_fragment: extra } })

// ---------- river ----------
function waveNormals(N = 256) { const R = rng(99), w = []; for (let i = 0; i < 54; i++) { const a = R() * 6.283, k = 1 + R() ** 1.7 * 22; w.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k * .8), R() * 6.283, 1 / (k ** 1.15)]) }
  const d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let x = 0, y = 0; for (const [a, b, p, m] of w) { const c = Math.cos((a * i + b * j) / N * 6.28318 + p) * m; x += c * a; y += c * b } const o = (j * N + i) * 4; d[o] = 127.5 + Math.max(-127, Math.min(127, x * 9)); d[o + 1] = 127.5 + Math.max(-127, Math.min(127, y * 9)); d[o + 2] = 255; d[o + 3] = 255 }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t }
export function buildWater(city) {
  const P = [], I = []; for (const poly of city.water) { const flat = [], holes = []; poly.forEach((r, k) => { if (k) holes.push(flat.length / 2); for (const v of r) flat.push(v) }); const o = P.length / 3; for (let i = 0; i < flat.length; i += 2) P.push(flat[i], 0, flat[i + 1]); const t = earcut(flat, holes); for (const k of t) I.push(o + k) }
  const A = { p: P, i: I }, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(fixWinding(A))
  const u = { uRef: { value: null }, uRefM: { value: new THREE.Matrix4() }, uWN: { value: waveNormals() } }
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .16, envMapIntensity: 1 }), 'water2', { uniforms: u, vHead: 'varying vec3 vW;varying vec4 vRef;uniform mat4 uRefM;', vMain: 'vW=position;vRef=uRefM*vec4(position,1.);',
    fHead: 'varying vec3 vW;varying vec4 vRef;uniform sampler2D uRef,uWN;vec2 wn(vec2 p){return texture2D(uWN,p).xy*2.-1.;}vec2 gW;',
    f: { color_fragment: `vec2 p=vW.xz;float t=uTime;float gust=.45+.9*smoothstep(.3,.7,fbm(p*.006+t*.006));
       gW=(wn(p/61.+vec2(t*.011,t*.004))*.9+wn(p/23.+vec2(-t*.018,t*.013)).yx*.8+wn(p/7.3+vec2(t*.05,-t*.031))*.6+wn(p/2.3+vec2(-t*.11,t*.07))*.35)*gust*.055;
       float silt=fbm(p*.004+vec2(t*.002,0.));diffuseColor.rgb=mix(vec3(.105,.088,.048),vec3(.170,.132,.072),silt);`,
      normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(normalize(vec3(-gW.x,1.,-gW.y)),0.)).xyz);',
      opaque_fragment: `vec3 Vw=normalize(cameraPosition-vW);vec3 Nw=normalize(vec3(-gW.x,1.,-gW.y));float c0=clamp(dot(Nw,Vw),.02,1.);float F=.02+.98*pow(1.-c0,5.);F=mix(F,.6,smoothstep(.75,1.,F));
       vec2 ruv=vRef.xy/vRef.w;vec2 off=gW*vec2(.35,.9);vec3 rc=vec3(0.);float ws=0.;for(int i=0;i<6;i++){float k=float(i)/5.-.5;float w=1.-abs(k);vec2 q=ruv+off+vec2(gW.x*.12*k,k*.028*(.35+length(gW)*9.));rc+=texture2D(uRef,clamp(q,.002,.998)).rgb*w;ws+=w;}rc/=ws;
       rc=mix(rc,vec3(dot(rc,vec3(.3,.5,.2)))*vec3(1.04,1.,.90),.38)*.9;outgoingLight=(reflectedLight.directDiffuse*.75+reflectedLight.indirectDiffuse)*(1.-F)+reflectedLight.directSpecular*1.1+rc*F;\n@` } })
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return { mesh: m, u } }
// planar mirror across y = 0, rendered at reduced size
export class Mirror {
  constructor(w, h) { this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 }); this.rt.texture.generateMipmaps = false; this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false }
  render(r, scene, cam, u, hide) {
    const c = this.cam, S = new THREE.Matrix4().makeScale(1, -1, 1); c.matrixWorld.multiplyMatrices(S, cam.matrixWorld); // mirrored basis
    c.matrixWorld.multiply(new THREE.Matrix4().makeScale(1, -1, 1)); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.matrix.copy(c.matrixWorld); c.matrix.decompose(c.position, c.quaternion, c.scale)
    c.projectionMatrix.copy(cam.projectionMatrix); c.near = cam.near; c.far = cam.far
    u.uRefM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse)
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), .05).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = c.projectionMatrix, q = new THREE.Vector4((Math.sign(cp.x) + P.elements[8]) / P.elements[0], (Math.sign(cp.y) + P.elements[9]) / P.elements[5], -1, (1 + P.elements[10]) / P.elements[14])
    cp.multiplyScalar(2 / cp.dot(q)); this.full = this.full || new THREE.Matrix4(); this.full.copy(P); P.elements[2] = cp.x; P.elements[6] = cp.y; P.elements[10] = cp.z + 1; P.elements[14] = cp.w; c.projectionMatrixInverse.copy(this.full).invert()
    const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const old = r.getRenderTarget(), au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; hide.forEach((o, i) => o.visible = vis[i]); u.uRef.value = this.rt.texture } }
