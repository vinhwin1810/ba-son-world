import * as THREE from 'three'
import { GROUND, U, patch } from './common.js'
import { concrete } from './ground.js'
// Axis fitted to the OSM deck outline. t runs District 1 -> Thu Thiem, l is lateral.
const A = [46.2, 84.6], D = [.8777, .4792], N = [-.4792, .8777]
export const TP = 203, T0 = 3, T1 = 318, TOP = 113, HALF = 13.9 // 200 m main span, 115 m back span
export const toTL = (x, z) => [(x - A[0]) * D[0] + (z - A[1]) * D[1], (x - A[0]) * N[0] + (z - A[1]) * N[1]]
export const at = (t, l, y) => new THREE.Vector3(A[0] + D[0] * t + N[0] * l, y, A[1] + D[1] * t + N[1] * l)
export const deckH = t => { const u = (t - 140) / 330; return 14.1 - 4.2 * u * u * (t > 140 ? 1.25 : 1) }
const onDeck = (x, z) => { const [t, l] = toTL(x, z); return t > T0 - 8 && t < T1 + 8 && Math.abs(l) < 15 }
export { onDeck }
export function alignRoads(roads) { // spread the two carriageways across the real 28 m deck
  for (const r of roads) if (r.n === 'Cầu Ba Son') for (let i = 0; i < r.p.length; i += 3) { const [t, l] = toTL(r.p[i], r.p[i + 2]); if (t < -45 || t > 370 || Math.abs(l) > 22) continue
    const k = THREE.MathUtils.smoothstep(t, -45, 12) * (1 - THREE.MathUtils.smoothstep(t, 312, 370)), v = at(t, l + (Math.sign(l || 1) * 6.7 - l) * k, 0); r.p[i] = v.x; r.p[i + 2] = v.z; r.p[i + 1] += (deckH(t) - GROUND - r.p[i + 1]) * k } }
const lean = k => 32 * k * k, hw = k => 16.4 * Math.pow(Math.max(0, 1 - Math.pow(k, 2.2)), .6)
export function buildBridge() {
  const G = new THREE.Group(), P = [], I = [], SEG = 96
  // pylon: one continuous box section swept up one leg, over the apex and down the other
  const pts = [], K = Array.from({ length: SEG + 1 }, (_, i) => i / SEG * 2 - 1)
  for (const a of K) { const s = a < 0 ? -1 : 1, b = Math.abs(a), k = 1 - b ** 1.75; pts.push(at(TP + lean(k), s * hw(k), -3 + k * (TOP + 3))) }
  const dir = new THREE.Vector3(D[0], 0, D[1])
  pts.forEach((p, i) => { const T = pts[Math.min(SEG, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), a = dir.clone().addScaledVector(T, -dir.dot(T)).normalize(), b = T.clone().cross(a), k = p.y / TOP, w = THREE.MathUtils.lerp(3.6, 2.1, k), q = THREE.MathUtils.lerp(2.0, 1.45, k)
    const c = .28; for (const [u, v] of [[-1, -1 + c], [-1, 1 - c], [-1 + c, 1], [1 - c, 1], [1, 1 - c], [1, -1 + c], [1 - c, -1], [-1 + c, -1]]) { const r = p.clone().addScaledVector(a, u * w).addScaledVector(b, v * q); P.push(r.x, r.y, r.z) } })
  for (let i = 0; i < SEG; i++) for (let j = 0; j < 8; j++) { const a = i * 8 + j, b = i * 8 + (j + 1) % 8; I.push(a, b, a + 8, b, b + 8, a + 8) }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setIndex(I); const flat = pg.toNonIndexed(); flat.computeVertexNormals()
  const conc = concrete('pylon', 'vec3(.70,.66,.57)', 'totalEmissiveRadiance+=diffuseColor.rgb*mix(vec3(1.,.62,.30),vec3(1.,.80,.55),smoothstep(10.,113.,vW.y))*(.35+.9*exp(-abs(vW.y-18.)*.035))*uNight*uInvExp*smoothstep(8.,16.,vW.y);', .3)
  const pylon = new THREE.Mesh(flat, conc); pylon.castShadow = pylon.receiveShadow = true; G.add(pylon)
  // deck: faired box girder, white fascia, red steel underside like the real bridge
  const prof = [[-HALF, 1.05], [-HALF, -.35], [-HALF + 2.2, -1.9], [HALF - 2.2, -1.9], [HALF, -.35], [HALF, 1.05], [HALF - .35, 1.05], [HALF - .35, -.02], [-HALF + .35, -.02], [-HALF + .35, 1.05]], n = 90, dp = [], dc = [], di = []
  for (let j = 0; j < prof.length; j++) { const a = prof[j], b = prof[(j + 1) % prof.length], o = dp.length / 3, c = j === 2 ? [.33, .035, .03] : j === 7 ? [.1, .1, .1] : [.66, .65, .62]; for (let i = 0; i <= n; i++) { const t = T0 - 6 + (T1 - T0 + 12) * i / n, y = deckH(t); for (const q of [a, b]) { const v = at(t, q[0], y + q[1]); dp.push(v.x, v.y, v.z); dc.push(...c) } } for (let i = 0; i < n; i++) { const k = o + i * 2; di.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3)); dg.setIndex(di); dg.computeVertexNormals()
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, side: THREE.DoubleSide }), deck = new THREE.Mesh(dg, steel); deck.castShadow = deck.receiveShadow = true; G.add(deck)
  const red = new THREE.MeshStandardMaterial({ color: 0x8e1f18, roughness: .6 }), rib = new THREE.InstancedMesh(new THREE.BoxGeometry(.35, .9, HALF * 2 - 5), red, 78), M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir), one = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < 78; i++) { const t = T0 + 4 * i + 2; rib.setMatrixAt(i, M.compose(at(t, 0, deckH(t) - 2.2), Q, one)) } rib.frustumCulled = false; G.add(rib)
  const bx = (t, l, y, a, b, c, m = conc) => { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), m); q.position.copy(at(t, l, y)); q.quaternion.copy(Q); q.castShadow = q.receiveShadow = true; G.add(q) }
  const cc = concrete('cap', 'vec3(.45,.43,.39)'); for (const s of [-1, 1]) bx(TP, s * 16.4, .9, 13, 3.2, 11, cc); bx(TP, 0, .5, 7, 2.2, 24, cc)
  bx(TP, 0, deckH(TP) - 3.2, 3.2, 2.2, 31, cc); for (const t of [T0, T1]) { for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.5, deckH(t) - .5, 18), cc); q.position.copy(at(t, s * 7, (deckH(t) - 2) / 2 - .9)); q.castShadow = true; G.add(q) } bx(t, 0, deckH(t) - 2.7, 3, 1.5, 22, cc) }
  // 56 stays in two planes, drawn as camera-facing strips that never get thinner than ~0.8 px
  const a0 = [], a1 = [], sd = [], ci = [], cable = (p, q) => { const o = a0.length / 3; for (const [e, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { a0.push(p.x, p.y, p.z); a1.push(q.x, q.y, q.z); sd.push(e, s) } ci.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
  const anchors = []; for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const k = .50 + .46 * Math.pow(i / 13, .9), top = at(TP + lean(k), s * hw(k), -3 + k * (TOP + 3)); for (const t of [TP - 20 - i * 12.7, TP + 17 + i * 7.2]) { const b = at(t, s * 13.1, deckH(t) + 1); cable(b, top); anchors.push(b) } }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(a0, 3)); cg.setAttribute('aB', new THREE.Float32BufferAttribute(a1, 3)); cg.setAttribute('aE', new THREE.Float32BufferAttribute(sd, 2)); cg.setIndex(ci)
  const cm = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute vec3 aB;attribute vec2 aE;uniform float uPx;varying float vA;varying vec3 vN;varying float vY;void main(){vec3 p=mix(position,aB,aE.x);vec3 V=cameraPosition-p;float d=length(V);vec3 s=normalize(cross(aB-position,V));float r=.095,m=d*uPx*.5;float w=max(r,m);vA=clamp(r/m*1.15,.3,1.);p+=s*aE.y*w;vN=normalize(cross(s,aB-position));vN*=sign(dot(vN,V));vY=p.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform vec3 uSunDir,uSunCol,uAmb;uniform float uNight,uInvExp;varying float vA;varying vec3 vN;varying float vY;void main(){vec3 c=vec3(.80,.79,.75);vec3 l=c*(uSunCol*(.25+.6*max(dot(vN,uSunDir),0.))/3.14159+uAmb);l+=vec3(1.,.75,.45)*uNight*uInvExp*.30;gl_FragColor=vec4(l,vA);}` })
  const cab = new THREE.Mesh(cg, cm); cab.frustumCulled = false; cab.renderOrder = 5; G.add(cab)
  const hs = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 1.3, .9), steel, anchors.length); anchors.forEach((p, i) => hs.setMatrixAt(i, M.compose(p.clone().setY(p.y - .3), Q, one))); hs.frustumCulled = false; G.add(hs)
  const led = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: 'varying float vT;attribute float aT;void main(){vT=aT;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float uNight,uInvExp,uTime;varying float vT;void main(){vec3 c=.5+.5*cos(6.283*(vT*.0022-uTime*.015+vec3(0.,.2,.45)));gl_FragColor=vec4(mix(vec3(.55,.54,.50)*.02,mix(c,vec3(1.,.8,.5),.35)*1.9,uNight)*uInvExp,1.);}' }))
  { const p = [], T = [], ix = []; for (const s of [-1, 1]) { const o = p.length / 3; for (let i = 0; i <= 80; i++) { const t = T0 + (T1 - T0) * i / 80; for (const y of [.15, .5]) { const v = at(t, s * (HALF + .04), deckH(t) + y); p.push(v.x, v.y, v.z); T.push(t) } } for (let i = 0; i < 80; i++) { const k = o + i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } } led.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); led.geometry.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); led.geometry.setIndex(ix) } G.add(led)
  return G }
