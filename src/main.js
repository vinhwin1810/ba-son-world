import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { AerialPerspectiveEffect, PrecomputedTexturesLoader, SkyMaterial, SunDirectionalLight, getMoonDirectionECEF, getSunDirectionECEF } from '@takram/three-atmosphere'
import { CloudsEffect, CLOUD_SHAPE_DETAIL_TEXTURE_SIZE, CLOUD_SHAPE_TEXTURE_SIZE } from '@takram/three-clouds'
import { DataTextureLoader, Ellipsoid, Geodetic, STBNLoader, parseUint8Array } from '@takram/three-geospatial'
import { GROUND, U } from './common.js'
import { buildCity } from './buildings.js'
import { Mirror, buildGround, buildRoads, buildWater } from './ground.js'
import { TP, alignRoads, at, buildBridge, deckH, onDeck } from './bridge.js'
import { buildLandmarks } from './landmarks.js'
import { buildTrees } from './nature.js'
import { buildLamps, buildRiver, buildStreet, buildTraffic } from './life.js'

const $ = id => document.getElementById(id), qs = new URLSearchParams(location.search), tick = () => new Promise(r => setTimeout(r))
const prog = (m, v) => { $('msg').textContent = m; $('bar').style.width = v + '%'; return tick() }
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: qs.has('shot') })
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 1, 60000), ctl = new OrbitControls(camera, renderer.domElement)
ctl.enableDamping = true; ctl.dampingFactor = .06; ctl.maxPolarAngle = 2.6; ctl.minDistance = 8; ctl.maxDistance = 6000

const [city, blds] = await Promise.all(['city', 'buildings'].map(n => fetch(`./data/${n}.json`).then(r => r.json())))
alignRoads(city.roads)
await prog('Dựng 37.000 công trình…', 15); const built = buildCity(blds, city); scene.add(built.group, built.clutter)
await prog('Vẽ mặt đất, sông và đường…', 45); const ground = buildGround(city, blds), roads = buildRoads(city, onDeck), water = buildWater(city); scene.add(ground, roads, water.mesh)
await prog('Căng dây văng cầu Ba Son…', 60); const bridge = buildBridge(), marks = buildLandmarks(city.custom, built.mat); scene.add(bridge, marks)
await prog('Trồng cây, thả xe và thuyền…', 70); const trees = buildTrees(city.trees), traffic = buildTraffic(city.roads), lamps = buildLamps(city.roads), river = buildRiver(city.rivers), street = buildStreet(city.roads); scene.add(trees.group, traffic.group, lamps.lamps, lamps.night, river.group, street.group)

// urban sky glow + street bounce, the part of a city night that the physical sky model does not know about
const glow = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 24), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}', fragmentShader: 'uniform float uDeep,uInvExp;varying vec3 d;void main(){float y=max(normalize(d).y,0.);gl_FragColor=vec4((vec3(.175,.098,.070)*exp(-y*6.)+vec3(.018,.026,.056)*exp(-y*1.1))*.9*mix(.12,1.,uDeep)*uInvExp,1.);}' })); glow.renderOrder = -90; glow.frustumCulled = false; scene.add(glow)
const hemi = new THREE.HemisphereLight(0x9a8fb8, 0xd58a4a, 0); scene.add(hemi)
// ---------- physically based sky (Bruneton LUTs via takram) ----------
await prog('Tính bầu khí quyển…', 82)
const ecef = new THREE.Vector3(), w2e = new THREE.Matrix4(); { new Geodetic(city.lon * Math.PI / 180, city.lat * Math.PI / 180, 0).toECEF(ecef); const E = new THREE.Vector3(), N = new THREE.Vector3(), Up = new THREE.Vector3(); Ellipsoid.WGS84.getEastNorthUpVectors(ecef, E, N, Up); w2e.makeBasis(E, Up, N.negate()).setPosition(ecef) }
const e2w = new THREE.Matrix4().extractRotation(w2e).transpose()
const tex = await new Promise((ok, no) => new PrecomputedTexturesLoader({ format: 'binary', type: THREE.HalfFloatType }).load('./lib', ok, undefined, no))
const sky = new SkyMaterial({ ground: false }); Object.assign(sky, tex); sky.worldToECEFMatrix.copy(w2e); const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sky); skyMesh.frustumCulled = false; skyMesh.renderOrder = -100; scene.add(skyMesh)
const sun = new SunDirectionalLight({ distance: 4000 }); sun.transmittanceTexture = tex.transmittanceTexture; sun.worldToECEFMatrix.copy(w2e); sun.castShadow = true; scene.add(sun, sun.target)
const aerial = new AerialPerspectiveEffect(camera, { sky: false, sunLight: false, skyLight: false, correctGeometricError: false }); Object.assign(aerial, tex); aerial.worldToECEFMatrix.copy(w2e)
const stbn = new STBNLoader().load('./lib/stbn.bin'); aerial.stbnTexture = stbn
const clouds = new CloudsEffect(camera); Object.assign(clouds, tex); clouds.worldToECEFMatrix.copy(w2e); clouds.stbnTexture = stbn
{ const v = (u, s) => new DataTextureLoader(THREE.Data3DTexture, parseUint8Array, { width: s, height: s, depth: s, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, colorSpace: THREE.NoColorSpace }).load(u)
  const t2 = u => { const t = new THREE.TextureLoader().load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipMapLinearFilter; return t }
  clouds.shapeTexture = v('./lib/shape.bin', CLOUD_SHAPE_TEXTURE_SIZE); clouds.shapeDetailTexture = v('./lib/shape_detail.bin', CLOUD_SHAPE_DETAIL_TEXTURE_SIZE); clouds.localWeatherTexture = t2('./lib/local_weather.png'); clouds.turbulenceTexture = t2('./lib/turbulence.png') }
clouds.coverage = .32; clouds.localWeatherVelocity.set(.0008, 0); clouds.events.addEventListener('change', sync); function sync() { aerial.overlay = state.clouds ? clouds.atmosphereOverlay : null; aerial.shadow = state.clouds ? clouds.atmosphereShadow : null; aerial.shadowLength = state.clouds ? clouds.atmosphereShadowLength : null }

// ---------- pipeline ----------
// film-like grade on top of AgX: AgX keeps highlights honest but is flat and desaturated by design
class Grade extends Effect { constructor() { super('Grade', `void mainImage(const in vec4 i,const in vec2 uv,out vec4 o){vec3 c=pow(max(i.rgb,0.),vec3(1./2.2));float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,mix(.86,1.28,smoothstep(.12,.6,l)));c=mix(c,c*c*(3.-2.*c),.72);c=mix(c*vec3(1.,.995,.985),c*vec3(1.035,1.,.955),smoothstep(.15,.8,l));o=vec4(pow(max(c,0.),vec3(2.2)),i.a);}`, { blendFunction: BlendFunction.SRC }) } }
const state = { min: +(qs.get('t') ?? 1018), q: +(qs.get('q') ?? 1), clouds: qs.get('clouds') !== '0', play: false, mode: 'orbit', last: -1 }
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 4 }); composer.addPass(new RenderPass(scene, camera))
const ao = new N8AOPostPass(scene, camera, 2, 2); Object.assign(ao.configuration, { aoRadius: 9, distanceFalloff: 1, intensity: 2.6, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true, color: new THREE.Color(0, 0, 0) }); ao.setQualityMode('Medium'); composer.addPass(ao)
const cloudPass = new EffectPass(camera, clouds, aerial), plainPass = new EffectPass(camera, new AerialPerspectiveEffect(camera, { sky: false, correctGeometricError: false })); { const a = plainPass.effects[0]; Object.assign(a, tex); a.worldToECEFMatrix.copy(w2e); plainPass.a = a }
composer.addPass(cloudPass); composer.addPass(plainPass)
const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: .3, intensity: .55, radius: .72 }), tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX })
composer.addPass(new EffectPass(camera, bloom, tone, new Grade(), new VignetteEffect({ offset: .32, darkness: .42 }))); composer.addPass(new EffectPass(camera, new SMAAEffect()))
const mirror = new Mirror(2, 2), cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(1, 60000, cubeRT), pm = new THREE.PMREMGenerator(renderer); cube.position.set(150, 46, 60); scene.add(cube); let env = null

const Q = [{ dpr: 1, sh: 2048, rf: .35, near: 110, c: 'low' }, { dpr: 1.35, sh: 4096, rf: .5, near: 190, c: 'medium' }, { dpr: 2, sh: 8192, rf: .75, near: 300, c: 'high' }]
function size() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, Q[state.q].dpr); renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); mirror.rt.setSize(Math.max(2, w * d * Q[state.q].rf | 0), Math.max(2, h * d * Q[state.q].rf | 0)); U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (h * d) }
function quality() { clouds.qualityPreset = Q[state.q].c; const s = sun.shadow; s.mapSize.set(Q[state.q].sh, Q[state.q].sh); s.map?.dispose(); s.map = null; sh.r = 0; size() }
addEventListener('resize', size)

// ---------- sun, exposure, shadow, environment ----------
let baseEx = 13, meter = 1, meterGoal = 1
const applyEx = n => { const ex = baseEx * meter; renderer.toneMappingExposure = ex; U.uInvExp.value = 1 / ex; hemi.intensity = .15 * n / ex }
// auto exposure: log-average of a tiny render, so shaded alleys open up like a real camera
const mRT = new THREE.WebGLRenderTarget(48, 32, { type: THREE.FloatType }), mBuf = new Float32Array(48 * 32 * 4); let mBusy = false, mT = -1e9; const mPos = new THREE.Vector3(1e9), mDir = new THREE.Vector3()
function measure(now, force) { const d = camera.getWorldDirection(new THREE.Vector3()); if (!force && (mBusy || now - mT < 350 || (mPos.distanceTo(camera.position) < 2 && mDir.dot(d) > .995 && state.mMin === state.min))) return; mT = now; mPos.copy(camera.position); mDir.copy(d); state.mMin = state.min; const lv = water.mesh.visible; water.mesh.visible = lv; renderer.setRenderTarget(mRT); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null)
  const done = () => { let s = 0, w = 0; const hi = []; for (let j = 0; j < 32; j++) for (let i = 0; i < 48; i++) { const k = (j * 48 + i) * 4, l = mBuf[k] * .21 + mBuf[k + 1] * .72 + mBuf[k + 2] * .07, g = j < 22 ? 1 : .35; if (l >= 0 && l < 1e3) { hi.push(l * baseEx); s += Math.log(l * baseEx + 1e-3) * g; w += g } } const avg = Math.exp(s / w); hi.sort((a, b) => a - b); const top = hi[hi.length * .93 | 0] || 1 // protect sunlit walls: the brightest 7 % may only just reach white
    state.top = top; meterGoal = THREE.MathUtils.lerp(THREE.MathUtils.clamp(Math.min(Math.pow(.36 / avg, .62), .95 * (1 + 9 * (state.night || 0)) / top), .82, 2.4), 1, state.night || 0); mBusy = false }
  if (force) { renderer.readRenderTargetPixels(mRT, 0, 0, 48, 32, mBuf); done(); meter = meterGoal } else { mBusy = true; renderer.readRenderTargetPixelsAsync(mRT, 0, 0, 48, 32, mBuf).then(done, () => mBusy = false) } }
const sh = { r: 0, x: 0, z: 0 }, sd = new THREE.Vector3(), md = new THREE.Vector3(), lin = new THREE.Color()
function setTime() {
  const d = new Date(Date.UTC(2026, 11, 21, 0, 0) + (state.min - 420) * 6e4); getSunDirectionECEF(d, sd); getMoonDirectionECEF(d, md)
  for (const a of [sky, aerial, plainPass.a]) { a.sunDirection.copy(sd); a.moonDirection.copy(md) } clouds.sunDirection.copy(sd); sun.sunDirection.copy(sd); sun.target.position.set(0, 0, 0); sun.update()
  const dir = sd.clone().transformDirection(e2w), el = Math.asin(dir.y) * 57.3, n = 1 - THREE.MathUtils.smoothstep(el, -5, 3.5); U.uSunDir.value.copy(dir); U.uNight.value = n
  // twilight gets dimmer by orders of magnitude, so open the "aperture" on a log curve: this is what makes blue hour blue
  baseEx = (el > 0 ? THREE.MathUtils.lerp(13, 8.4, Math.min(1, el / 35)) : 13) * Math.pow(10, 1.95 * THREE.MathUtils.smoothstep(-el, -1.5, 7.5)); applyEx(n); U.uDeep.value = THREE.MathUtils.smoothstep(-el, 4.5, 12)
  clouds.coverage = .32 * (1 - THREE.MathUtils.smoothstep(n, .25, .85)); state.night = n; passes()
  U.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity * THREE.MathUtils.smoothstep(el, -.6, .8)); sun.visible = el > -.6; lamps.night.visible = glow.visible = n > .02; sky.lunarRadianceScale = .15; 
  sh.r = 0; state.last = state.min; $('clock').textContent = `${String(state.min / 60 | 0).padStart(2, '0')}:${String(Math.floor(state.min % 60)).padStart(2, '0')}`; $('time').value = state.min; dirtyEnv = true }
let dirtyEnv = true, envMin = 1e9
function updateEnv() { dirtyEnv = false; const hid = [water.mesh, trees.group, lamps.night, traffic.group, street.group]; hid.forEach(o => o.visible = false); if (Math.abs(state.min - envMin) > 12) { scene.environment = null; cube.update(renderer, scene); env?.dispose(); env = pm.fromCubemap(cubeRT.texture); scene.environment = env.texture } envMin = state.min; cube.update(renderer, scene); // big time jumps start from black so daylight never leaks into night
  mPos.set(1e9, 0, 0); scene.environmentIntensity = THREE.MathUtils.lerp(1, .3, U.uNight.value) // surroundings changed: meter again
  hid.forEach(o => o.visible = true); lamps.night.visible = U.uNight.value > .02
  const rt = pm.fromCubemap(cubeRT.texture); env?.dispose(); env = rt; scene.environment = rt.texture
  const e = THREE.MathUtils.clamp(U.uSunDir.value.y, 0, 1), k = .012 + .075 * Math.pow(e, .6); U.uAmb.value.setRGB(k * .85, k * .95, k * 1.15).multiplyScalar(1 - U.uNight.value); U.uAmb.value.r += .012 * U.uNight.value * U.uInvExp.value; U.uAmb.value.g += .011 * U.uNight.value * U.uInvExp.value; U.uAmb.value.b += .014 * U.uNight.value * U.uInvExp.value }
function updateShadow() { const alt = Math.max(0, camera.position.y), r = THREE.MathUtils.clamp(alt * 4.2 + 420, 480, 2600), f = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(r * .55), x = camera.position.x + f.x, z = camera.position.z + f.z
  if (sh.r && Math.hypot(x - sh.x, z - sh.z) < sh.r * .16 && r / sh.r < 1.3 && r / sh.r > .7) return; sh.r = r; const tx = 2 * r / Q[state.q].sh; sh.x = x; sh.z = z
  const c = sun.shadow.camera; Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 9000 }); c.updateProjectionMatrix(); sun.target.position.set(x, 0, z); sun.position.copy(U.uSunDir.value).multiplyScalar(4500).add(sun.target.position); sun.target.updateMatrixWorld(); sun.shadow.bias = -.00012; sun.shadow.normalBias = tx * 1.4; sun.shadow.radius = 1.6; renderer.shadowMap.needsUpdate = true }

// ---------- cameras ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z), boatEye = at(120, 190, 5)
const VIEWS = { 'Cầu Ba Son': [at(60, 330, 34), at(170, 0, 46), 44], 'Trên mặt cầu': [at(42, -2.2, deckH(42) + 2.3), at(220, 0, 48), 58], 'Mặt sông': [at(150, 205, 3.4), at(185, 0, 44), 52], 'Trung tâm Quận 1': [V(330, 190, 900), V(-420, 70, 760), 46], 'Landmark 81': [V(880, 120, -420), V(1480, 170, -1500), 48], 'Nhà thờ Đức Bà': [V(-880, 26, 268), V(-1000, 22, 150), 55], 'Toàn cảnh 2 km': [V(1350, 780, 1750), V(-150, 0, -50), 42], 'Hẻm Phan Văn Hân': [V(58, 4.4, -1207.5), V(-60, 8, -1268), 58] }
let anim = null
function go(name, instant) { const [p, t, f] = VIEWS[name]; setMode('orbit'); [...$('views').children].forEach(b => b.classList.toggle('on', b.textContent === name)); camera.fov = f; size(); if (instant) { mT = -1e9; camera.position.copy(p); ctl.target.copy(t); ctl.update(); anim = null } else anim = { p0: camera.position.clone(), t0: ctl.target.clone(), p, t, k: 0 } }
for (const n in VIEWS) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => go(n); $('views').append(b) }
const keys = {}, look = { yaw: 0, pitch: 0, v: V(0, 0, 0) }; let hintT
const hint = m => { $('hint').textContent = m; $('hint').classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => $('hint').classList.remove('on'), 5000) }
function setMode(m) { state.mode = m; ctl.enabled = m === 'orbit'; $('fly').setAttribute('aria-pressed', m === 'fly'); $('walk').setAttribute('aria-pressed', m === 'walk'); if (m !== 'orbit') { const d = camera.getWorldDirection(V(0, 0, 0)); look.yaw = Math.atan2(-d.x, -d.z); look.pitch = Math.asin(d.y); anim = null; if (matchMedia('(pointer:fine)').matches) hint(m === 'fly' ? 'WASD để bay, Q/E xuống/lên, Shift tăng tốc, kéo chuột để nhìn' : 'WASD để đi, Shift chạy, kéo chuột để nhìn') } else { const d = camera.getWorldDirection(V(0, 0, 0)); ctl.target.copy(camera.position).addScaledVector(d, 300) } }
$('fly').onclick = () => setMode(state.mode === 'fly' ? 'orbit' : 'fly'); $('walk').onclick = () => { if (state.mode === 'walk') return setMode('orbit'); setMode('walk'); if (camera.position.y > 40) { const r = at(-200, 5, 0); camera.position.set(r.x, 4, r.z) } }
addEventListener('keydown', e => { if (e.target.matches?.('input,select')) return; keys[e.code] = 1; if (e.code === 'KeyH') panel($('ui').classList.contains('off')) }); addEventListener('keyup', e => keys[e.code] = 0); addEventListener('blur', () => { for (const k in keys) keys[k] = 0 })
renderer.domElement.addEventListener('pointermove', e => { if (state.mode === 'orbit' || !e.buttons) return; look.yaw -= e.movementX * .0028; look.pitch = THREE.MathUtils.clamp(look.pitch - e.movementY * .0028, -1.5, 1.5) })
const roadAt = (() => { const g = new Map(); for (const r of city.roads) if (r.b) for (let i = 0; i < r.p.length; i += 3) { const k = (r.p[i] / 8 | 0) + ',' + (r.p[i + 2] / 8 | 0); g.set(k, Math.max(g.get(k) || 0, r.p[i + 1])) } return (x, z) => g.get((x / 8 | 0) + ',' + (z / 8 | 0)) || 0 })()
function move(dt) { if (anim) { anim.k = Math.min(1, anim.k + dt / 2.6); const e = anim.k ** 2 * (3 - 2 * anim.k), lift = Math.sin(e * Math.PI) * Math.min(260, anim.p.distanceTo(anim.p0) * .18); camera.position.lerpVectors(anim.p0, anim.p, e); camera.position.y += lift; ctl.target.lerpVectors(anim.t0, anim.t, e); camera.lookAt(ctl.target); if (anim.k >= 1) anim = null; return }
  if (state.mode === 'orbit') { ctl.update(); if (camera.position.y < 2.8) camera.position.y = 2.8; return }
  camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ'); const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), u = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0), walk = state.mode === 'walk', sp = (walk ? 4 : 70) * (keys.ShiftLeft ? (walk ? 4 : 4.5) : 1), d = V(s, 0, -f).applyAxisAngle(V(0, 1, 0), look.yaw); if (!walk) d.y = f * Math.sin(look.pitch) + u; look.v.lerp(d.multiplyScalar(sp), 1 - Math.exp(-dt * 8)); camera.position.addScaledVector(look.v, dt)
  if (walk) { const h = roadAt(camera.position.x, camera.position.z); const y = GROUND + 1.7 + (h > 1 && camera.position.y > GROUND + h - 3 ? h : 0); camera.position.y += (y - camera.position.y) * Math.min(1, dt * 6) } else camera.position.y = Math.max(2.5, camera.position.y) }

// ---------- UI ----------
for (const [n, m] of [['Bình minh', 385], ['Trưa', 690], ['Nắng chiều', 1018], ['Chạng vạng', 1064], ['Đêm', 1200]]) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { state.min = m }; $('times').append(b) }
$('time').oninput = e => { state.min = +e.target.value }; $('play').onclick = () => { state.play = !state.play; $('play').setAttribute('aria-pressed', state.play) }; const panel = on => { $('ui').classList.toggle('off', !on); $('show').classList.toggle('off', on) }; $('hide').onclick = () => panel(false); $('show').onclick = () => panel(true)
$('q').value = state.q; $('q').onchange = e => { state.q = +e.target.value; quality() }; $('clouds').checked = state.clouds; $('clouds').onchange = e => { state.clouds = e.target.checked; passes() }
function passes() { const on = state.clouds && (state.night || 0) < .84; cloudPass.enabled = on; plainPass.enabled = !on; sync() }

let prevT = performance.now(), envT = 0
function frame(now) { const dt = Math.min(.05, (now - prevT) / 1000); prevT = now; U.uTime.value += dt; if (state.play) { state.min = (state.min + dt * 6) % 1440 } if (Math.abs(state.min - state.last) > (state.play ? .5 : 0)) setTime()
  move(dt); traffic.step(dt, camera.position); street.update(camera.position); river.step(dt, U.uTime.value); camera.updateMatrixWorld(); if (dirtyEnv && now - envT > 260) { envT = now; updateEnv() }
  if (trees.update(camera.position, Q[state.q].near, 4200)) sh.r *= 1; if (sun.visible) updateShadow(); measure(now); if (Math.abs(meter - meterGoal) > .002) { meter += (meterGoal - meter) * Math.min(1, dt * 2.2); applyEx(state.night || 0) } renderer.info.reset()
  mirror.render(renderer, scene, camera, water.u, [water.mesh, built.clutter, trees.near, lamps.lamps, traffic.group, street.group]); composer.render(dt); return dt }
await prog('Chỉnh ánh sáng…', 94); quality(); passes(); go(qs.get('v') && VIEWS[qs.get('v')] ? qs.get('v') : 'Cầu Ba Son', true); setTime(); updateEnv(); updateEnv()
if (qs.has('ui')) { $('ui').classList.add('off'); $('show').classList.add('off') } if (innerWidth < 700) panel(false)
const settle = (n = 24) => { const h = state.hold; state.hold = true; let t = performance.now(); for (let i = 0; i < n; i++) frame(t += 33); prevT = performance.now(); state.hold = h }
window.W = { street, hemi, glow, settle, THREE, traffic, scene, camera, ctl, renderer, composer, state, go, frame, VIEWS, setTime, updateEnv, U, sun, trees, built, water, bridge, marks, clouds, aerial, sh, ao, bloom, at, lamps }
const loop = t => { requestAnimationFrame(loop); if (!state.hold) frame(t) }; frame(performance.now()); await prog('Xong', 100); $('load').classList.add('off'); requestAnimationFrame(loop); window.READY = true
