// Overture Maps GeoJSON -> compact local-metre data for the renderer.
// Local frame: x = east, z = south, origin = 10.7812N 106.7081E, y up. Ground y = GROUND, river y = 0.
import fs from 'node:fs'
import pc from 'polygon-clipping'
const R = new URL('../data-raw/', import.meta.url), OUT = new URL('../public/data/', import.meta.url)
const load = n => JSON.parse(fs.readFileSync(new URL(n + '.geojson', R))).features
const LON = 106.7081, LAT = 10.7812, KX = 111320 * Math.cos(LAT * Math.PI / 180), KY = 110574
const P = ([a, b]) => [(a - LON) * KX, -(b - LAT) * KY]
const r1 = v => Math.round(v * 10) / 10
let sd = 1; const rnd = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2 }
const cen = r => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1] } return [x / r.length, z / r.length] }
const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const open = r => { const q = r.slice(); const a = q[0], b = q.at(-1); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .05) q.pop(); return q }
const simp = r => { // drop near-collinear points
  const o = []; const n = r.length
  for (let i = 0; i < n; i++) { const a = o.length ? o.at(-1) : r[n - 1], b = r[i], c = r[(i + 1) % n]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; const d = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l; if (d > .15) o.push(b) } return o }
const polys = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
const name = f => f.properties.names?.primary || ''

// ---------- raster occupancy (1 m) for tree / prop placement ----------
const N = 5200, H0 = N / 2, occ = new Uint8Array(N * N) // 1 building 2 road 4 water 8 green
const fill = (ring, bit) => { let z0 = 1e9, z1 = -1e9; for (const p of ring) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]) }
  for (let j = Math.max(0, Math.ceil(z0 + H0)); j < Math.min(N, z1 + H0); j++) { const z = j - H0 + .001, xs = []
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) if ((ring[i][1] > z) !== (ring[k][1] > z)) xs.push((ring[k][0] - ring[i][0]) * (z - ring[i][1]) / (ring[k][1] - ring[i][1]) + ring[i][0])
    xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] + H0)); x < Math.min(N, xs[i + 1] + H0); x++) occ[j * N + x] |= bit } }
const disc = (x, z, r, bit) => { for (let j = Math.floor(z - r + H0); j <= z + r + H0; j++) for (let i = Math.floor(x - r + H0); i <= x + r + H0; i++) if (i >= 0 && j >= 0 && i < N && j < N && (i - H0 - x) ** 2 + (j - H0 - z) ** 2 <= r * r) occ[j * N + i] |= bit }
const at = (x, z) => { const i = Math.round(x + H0), j = Math.round(z + H0); return i < 0 || j < 0 || i >= N || j >= N ? 255 : occ[j * N + i] }

// ---------- water + land ----------
const B = 9000, rect = [[[-B, -B], [B, -B], [B, B], [-B, B], [-B, -B]]]
const waterP = [], pools = []
for (const f of load('water')) for (const poly of polys(f.geometry)) {
  const rs = poly.map(r => r.map(P)); const c = f.properties.class
  if (/pool/.test(c)) { pools.push(open(rs[0]).flat().map(r1)); continue }
  if (Math.abs(area(rs[0])) < 150) continue
  waterP.push(rs); fill(rs[0], 4) }
const water = pc.intersection(pc.union(...waterP), rect)
const land = pc.difference(rect, water)
const ringsOut = mp => mp.map(p => p.map(r => open(r).flat().map(r1)))
console.log('water polys', water.length, 'land polys', land.length)

// ---------- buildings ----------
const OV = { 'The Lake': 182, 'Aqua 1': 184.5, 'Aqua 2': 184.5, 'Lux 6': 184.5, 'Bitexco Financial Tower': 262.5, 'Tòa nhà Lim Tower': 126 }
const CUSTOM = /^(Bitexco Financial Tower|Nhà thờ Đức Bà Sài Gòn|Trụ sở Ủy ban nhân dân Thành phố Hồ Chí Minh|Chợ Bến Thành|Saigon Marina IFC)$/
const custom = {}, feats = load('building'), parts = load('building_part'), byParent = new Map()
for (const p of parts) { const k = p.properties.building_id; byParent.has(k) || byParent.set(k, []); byParent.get(k).push(p) }
const out = []; let real = 0, est = 0
const push = (f, h, m, style, nm) => { for (const poly of polys(f.geometry)) { let r = simp(open(poly[0].map(P))); if (r.length < 3) continue; if (area(r) < 0) r.reverse(); if (Math.abs(area(r)) < 9) continue; fill(r, 1); out.push({ p: r.flat().map(r1), h: r1(h), m: r1(m || 0), s: style, ...(nm ? { n: nm } : {}) }) } }
for (const f of feats) {
  const q = f.properties, nm = name(f), poly = polys(f.geometry)[0]; if (!poly) continue
  const ring = open(poly[0].map(P)), A = Math.abs(area(ring)), [x, z] = cen(ring)
  if (Math.abs(x) > 2550 || Math.abs(z) > 2550) continue
  if (CUSTOM.test(nm)) { custom[nm] = { p: ring.flat().map(r1), c: [r1(x), r1(z)] }; fill(ring, 1); if (nm !== 'Saigon Marina IFC') continue }
  if (nm === 'Vincom Center' || (nm === '' && Math.hypot(x - 1499, z + 1522) < 25)) { fill(ring, 1); continue } // Landmark 81 is modelled by hand
  const core = x > -1500 && x < 60 && z > -250 && z < 1450, u = rnd()
  let h = OV[nm] ?? (q.height > 2.5 ? q.height : q.num_floors ? q.num_floors * 3.5 + 1 : 0)
  if (h) real++; else { est++
    let fl = q.subtype === 'outbuilding' ? 1 : A < 35 ? 1 + (u * 2.2 | 0) : A < 150 ? (core ? 3 + (u * 5 | 0) : 2 + (u * 3.6 | 0)) : A < 450 ? (core ? 4 + (u * u * 8 | 0) : 2 + (u * 4.4 | 0)) : A < 2500 ? (core ? 4 + (u * u * 9 | 0) : 2 + (u * 3 | 0)) : 2 + (u * 3 | 0)
    if (/religious/.test(q.subtype)) fl = 2; h = fl * 3.5 + .8 }
  const colonial = /Bưu điện Trung tâm|Nhà hát Thành phố|Dinh|Bảo tàng|Tòa án/.test(nm)
  // 0 tube house 1 apartment tower 2 glass office 3 concrete mid-rise 4 colonial
  const style = colonial ? 4 : h > 45 ? (/Aqua|Lux|Park|Central|Landmark|Pearl|Residen|City Garden|Chung|Căn|Horizon|Sadora|Lake|Riverside/.test(nm) || q.subtype === 'residential' || (!nm && u < .5) ? 1 : 2) : h > 22 && A > 220 ? (u < .4 ? 2 : u < .72 ? 1 : 3) : A > 600 || /education|medical|civic|commercial/.test(q.subtype) ? (u < .22 ? 2 : 3) : 0
  const ps = byParent.get(f.id ?? f.properties.id)?.filter(p => p.properties.height > 2 || p.properties.num_floors).filter((p, i, a) => !(nm === 'Saigon Marina IFC' && p.properties.height === 236))
  if (ps?.length && !OV[nm]) { for (const p of ps) { const a = p.properties; push(p, a.height || a.num_floors * 3.6, a.min_height || (a.min_floor || 0) * 3.6, style, nm) } if (ps.some(p => !(p.properties.min_height > 0))) continue }
  push(f, h, 0, style, h > 90 ? nm : '') }
console.log('buildings', out.length, 'with source height/floors', real, 'estimated', est, 'custom', Object.keys(custom))

// ---------- roads with bridge elevation ----------
const W = { motorway: 12, trunk: 11, primary: 11, secondary: 10, tertiary: 8, residential: 6, living_street: 5.5, unclassified: 6, unknown: 5, service: 4, pedestrian: 5 }
const nodes = [], nid = new Map(), segs = [], paths = []
const node = (k, p, br) => { let i = nid.get(k); if (i === undefined) { i = nodes.length; nid.set(k, i); nodes.push({ p, e: [], br }) } else if (!br) nodes[i].br = false; return i }
for (const f of load('segment')) {
  const q = f.properties, L = f.geometry.coordinates?.map(P); if (!L || f.geometry.type !== 'LineString') continue
  if (/footway|path|steps/.test(q.class)) { if (!(q.road_flags || []).some(x => /tunnel|bridge/.test(x.values))) paths.push(L.flat().map(r1)); continue }
  const rail = q.subtype === 'rail'; if (q.subtype === 'water' || (!rail && !W[q.class])) continue
  const cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]))
  const T = cum.at(-1); if (T < 1) continue
  const flag = (list, re) => (list || []).filter(x => re.test(String(x.values ?? x.value))).map(x => x.between || [0, 1])
  const br = [...flag(q.road_flags, /is_bridge/), ...flag(q.rail_flags, /is_bridge/)], tu = [...flag(q.road_flags, /is_tunnel/), ...flag(q.rail_flags, /is_tunnel/)]
  if (rail && !br.length) continue
  const under = (q.level_rules || []).some(l => l.value < 0); const isIn = (a, t) => a.some(b => t > b[0] - 1e-6 && t < b[1] + 1e-6)
  const IN = p => Math.abs(p[0]) < 2650 && Math.abs(p[1]) < 2650
  // Breakpoints: source vertices + connectors + ~10 m resampling, limited to the map window (rail lines run for hundreds of km).
  let base = L.map((p, i) => [cum[i] / T, null]); for (const c of q.connectors || []) { const h = base.find(b => Math.abs(b[0] - c.at) * T < .3); if (h) h[1] = c.connector_id; else base.push([c.at, c.connector_id]) }
  base.sort((u, v) => u[0] - v[0])
  const st = new Map(), posAt = t => { const d = t * T; let lo = 1, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m } const u = Math.min(1, Math.max(0, (d - cum[lo - 1]) / ((cum[lo] - cum[lo - 1]) || 1))); return [L[lo - 1][0] + (L[lo][0] - L[lo - 1][0]) * u, L[lo - 1][1] + (L[lo][1] - L[lo - 1][1]) * u] }
  base.forEach(([t, c], i) => { st.set(t, c); const nx = base[i + 1]; if (!nx) return; if (!IN(posAt(t)) && !IN(posAt(nx[0])) && (nx[0] - t) * T < 3000) return; const n = Math.min(600, Math.floor((nx[0] - t) * T / 10)); for (let k = 1; k < n; k++) st.set(t + (nx[0] - t) * k / n, null) })
  const ts = [...st.keys()].sort((a, b) => a - b), pos = posAt
  const one = (q.access_restrictions || []).some(a => a.access_type === 'denied' && a.when?.heading === 'backward')
  let cur = null
  for (const t of ts) { if (under || !IN(pos(t)) || isIn(tu, t)) { cur = null; continue } const b = isIn(br, t), i = node(st.get(t) || (f.id ?? f.properties.id) + "@" + t, pos(t), b)
    if (!cur) { cur = { c: rail ? 'rail' : q.class, w: rail ? 9 : (W[q.class] + (one ? 0 : q.class === 'primary' ? 5 : 0)), o: one ? 1 : 0, n: name(f), i: [] }; segs.push(cur) } cur.i.push(i) } }
for (const s of segs) for (let k = 1; k < s.i.length; k++) { const a = s.i[k - 1], b = s.i[k], d = Math.hypot(nodes[a].p[0] - nodes[b].p[0], nodes[a].p[1] - nodes[b].p[1]); nodes[a].e.push([b, d]); nodes[b].e.push([a, d]) }
// distance from ground along the bridge graph -> smooth ramps
const D = nodes.map(n => n.br ? Infinity : 0); let q = nodes.map((n, i) => i).filter(i => !nodes[i].br)
while (q.length) { const nx = new Set(); for (const i of q) for (const [j, d] of nodes[i].e) if (nodes[j].br && D[i] + d < D[j] - .01) { D[j] = D[i] + d; nx.add(j) } q = [...nx] }
const comp = new Int32Array(nodes.length).fill(-1), mx = []
nodes.forEach((n, i) => { if (!n.br || comp[i] >= 0) return; const id = mx.length; mx.push(0); const s = [i]; comp[i] = id; while (s.length) { const a = s.pop(); if (D[a] < 1e9) mx[id] = Math.max(mx[id], D[a]); for (const [j] of nodes[a].e) if (nodes[j].br && comp[j] < 0) { comp[j] = id; s.push(j) } } })
const railN = new Set(segs.filter(s => s.c === 'rail').flatMap(s => s.i))
nodes.forEach((n, i) => { if (!n.br) { n.h = 0; return } if (railN.has(i)) { n.h = 13; return } const m = mx[comp[i]], Hm = Math.min(13, Math.max(1.6, m * .05)), t = Math.min(1, D[i] / (Hm / .04)); n.h = Hm * t * t * (3 - 2 * t) })
for (let k = 0; k < 6; k++) { const h = nodes.map(n => n.br && n.e.length ? .5 * n.h + .5 * n.e.reduce((s, [j]) => s + nodes[j].h, 0) / n.e.length : n.h); nodes.forEach((n, i) => n.h = railN.has(i) ? n.h : h[i]) }
const roads = segs.filter(s => s.i.length > 1).map(s => ({ c: s.c, w: s.w, o: s.o, ...(s.n ? { n: s.n } : {}), b: s.i.some(i => nodes[i].h > .6) ? 1 : 0, j: [nodes[s.i[0]].e.length > 2 ? 1 : 0, nodes[s.i.at(-1)].e.length > 2 ? 1 : 0], p: s.i.flatMap(i => [r1(nodes[i].p[0]), r1(nodes[i].h), r1(nodes[i].p[1])]) }))
for (const s of roads) for (let k = 3; k < s.p.length; k += 3) { if (s.p[k + 1] > 4) continue; const a = [s.p[k - 3], s.p[k - 1]], b = [s.p[k], s.p[k + 2]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d <= l; d += 1.5) disc(a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l, s.w / 2 + .8, 2) }
console.log('roads', roads.length, 'bridged', roads.filter(r => r.b).length)

// ---------- green / paved polygons, trees ----------
const green = [], trees = []
const add = (x, z, k) => { if (!(at(x, z) & 7) && Math.abs(x) < 2500 && Math.abs(z) < 2500) trees.push(r1(x), r1(z), k) }
for (const n of ['land_use', 'land']) for (const f of load(n)) { const c = f.properties.class, s = f.properties.subtype
  const k = /forest|wood/.test(c) ? 3 : /park|garden|flowerbed|grass|golf|recreation_ground|pitch|cemetery/.test(c) ? (c === 'pitch' ? 5 : 1) : /heath|scrub|shrub|wetland|brownfield|greenfield/.test(c) ? 2 : /construction|sand/.test(c) ? 4 : /pedestrian|plaza/.test(c) ? 6 : 0
  if (k) for (const poly of polys(f.geometry)) { const r = open(poly[0].map(P)); if (Math.abs(area(r)) < 20) continue; green.push({ k, p: r.flat().map(r1) }); if (k < 4) fill(r, 8)
    const dens = { 1: 1 / 130, 2: 1 / 420, 3: 1 / 55 }[k]; if (!dens) continue; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of r) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]) }
    a0 = Math.max(a0, -2500); a1 = Math.min(a1, 2500); b0 = Math.max(b0, -2500); b1 = Math.min(b1, 2500); if (a1 < a0 || b1 < b0) continue
    const cnt = Math.min(9000, (a1 - a0) * (b1 - b0) * dens); for (let i = 0; i < cnt; i++) { const x = a0 + rnd() * (a1 - a0), z = b0 + rnd() * (b1 - b0); if (inside(r, x, z)) add(x, z, rnd() < (k === 1 ? .16 : .06) ? 1 : 0) } }
  if (c === 'tree' && f.geometry.type === 'Point') { const [x, z] = P(f.geometry.coordinates); trees.push(r1(x), r1(z), 0) } }
for (const s of roads) { if (!/trunk|primary|secondary|tertiary|residential/.test(s.c)) continue; const sp = s.c === 'residential' ? 34 : 13; let acc = rnd() * sp
  for (let k = 3; k < s.p.length; k += 3) { const ax = s.p[k - 3], az = s.p[k - 1], dx = s.p[k] - ax, dz = s.p[k + 2] - az, l = Math.hypot(dx, dz); if (l < .1) continue; const nx = -dz / l, nz = dx / l
    while (acc < l) { if (s.p[k + 1] < .5) for (const e of [-1, 1]) if (rnd() < .72) { const o = e * (s.w / 2 + 1.9); add(ax + dx * acc / l + nx * o, az + dz * acc / l + nz * o, 0) } acc += sp * (.8 + rnd() * .4) } acc -= l } }
// thin out duplicates closer than 4 m
const g = new Map(), tr = []; for (let i = 0; i < trees.length; i += 3) { const a = Math.floor(trees[i] / 4), b = Math.floor(trees[i + 1] / 4), k = a * 1e5 + b; if (g.has(k)) continue; g.set(k, 1); tr.push(trees[i], trees[i + 1], trees[i + 2]) }
console.log('green', green.length, 'trees', tr.length / 3)
// river centreline for boats + low-rise filler ring outside the mapped window (invented, only for the hazy horizon)
const rivers = load('water').filter(f => f.geometry.type === 'LineString' && f.properties.class === 'river').map(f => ({ n: name(f), p: f.geometry.coordinates.map(P).filter(p => Math.hypot(...p) < 5000).flat().map(r1) })).filter(r => r.p.length > 20)
const wr = water.map(p => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const q of p[0]) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]) } return [p, a, b, c, d] })
const wet = (x, z) => wr.some(([p, a, b, c, d]) => x > a && x < b && z > c && z < d && inside(p[0], x, z) && !p.slice(1).some(h => inside(h, x, z)))
const far = []; for (let i = 0; i < 17000; i++) { const a = rnd() * 6.2832, d = 2500 + rnd() ** 1.3 * 5200, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < 2560 && Math.abs(z) < 2560) continue; if (wet(x, z) || wet(x + 18, z) || wet(x, z + 18)) continue
  const dens = Math.sin(x * .0016 + 1) * Math.cos(z * .0013) + .5; if (x > 2000 && dens < .3 && rnd() < .85) continue; const tall = rnd() < .035, w = tall ? 22 + rnd() * 18 : 12 + rnd() * 26; far.push(r1(x), r1(z), r1(w), r1(tall ? w * .8 : 10 + rnd() * 22), r1(tall ? 45 + rnd() ** 2 * 90 : 5 + rnd() * 13), Math.round(rnd() * 314) / 100) }
console.log('rivers', rivers.map(r => r.n + ':' + r.p.length / 2).join(' '), 'far', far.length / 6)
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(new URL('buildings.json', OUT), JSON.stringify(out))
fs.writeFileSync(new URL('city.json', OUT), JSON.stringify({ lon: LON, lat: LAT, water: ringsOut(water), land: ringsOut(land), pools, green, paths, roads, trees: tr, custom, rivers, far }))
// bridge report
for (const s of roads) if (/Cầu Ba Son/.test(s.n)) console.log('BS', s.w, s.o, s.p.filter((_, i) => i % 3 !== 1).length / 2, 'h', Math.max(...s.p.filter((_, i) => i % 3 === 1)), s.p.slice(0, 3), s.p.slice(-3))


