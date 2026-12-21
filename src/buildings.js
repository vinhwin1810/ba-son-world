import * as THREE from 'three'
import earcut from 'earcut'
import { GROUND, NOISE, patch, rng } from './common.js'

/* Vertex layout: aF = (u metres along wall, v metres above base, wall length, building height)
                  aS = (seed 0..1, style, kind 0 wall / 1 roof, wall hash)
   Styles: 0 tube house, 1 apartment tower, 2 glass office, 3 concrete mid-rise, 4 colonial. */
export class Builder {
  constructor(front) { this.front = front; this.aw = []; this.p = []; this.n = []; this.f = []; this.s = []; this.i = [] }
  v(x, y, z, nx, ny, nz, f, s) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.f.push(...f); this.s.push(...s); return this.p.length / 3 - 1 }
  wall(ax, az, bx, bz, y0, y1, H, seed, style, wh, base = 0, inset = null) { // rings have positive area in (x,z): outward normal is (dz,-dx); u grows to the viewer's right
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < .05) return; const nx = dz / L, nz = -dx / L
    if (this.front && style !== 1 && L > 3) { if (this.front(ax, az, bx, bz, nx, nz)) { wh = .5 + wh * .499; if (style === 0 && base && L < 40) this.aw.push(ax, az, bx, bz, nx, nz, seed) } else if (L > 6) wh *= .75 }
    const S = [seed, style, 0, wh], v0 = y0 - base, v1 = y1 - base
    const a = this.v(ax, y0, az, nx, 0, nz, [L, v0, L, H], S), b = this.v(bx, y0, bz, nx, 0, nz, [0, v0, L, H], S)
    const c = this.v(bx, y1, bz, nx, 0, nz, [0, v1, L, H], S), d = this.v(ax, y1, az, nx, 0, nz, [L, v1, L, H], S)
    this.i.push(b, a, d, b, d, c) }
  prism(ring, y0, h, seed, style, opt = {}) {
    const n = ring.length / 2, top = y0 + h, par = opt.parapet ?? (h > 9 ? (h > 40 ? 2.6 : 1.1) : .35)
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.wall(ring[i * 2], ring[i * 2 + 1], ring[j * 2], ring[j * 2 + 1], y0, top, h, seed, style, (seed * 91.7 + i * .618) % 1, opt.base ?? y0) }
    const o = this.p.length / 3, S = [seed, style, 1, 0]; for (let i = 0; i < n; i++) this.v(ring[i * 2], top - par, ring[i * 2 + 1], 0, 1, 0, [ring[i * 2], ring[i * 2 + 1], 0, h], S)
    const t = earcut(ring); for (let k = 0; k < t.length; k += 3) { const [a, b, c] = [t[k], t[k + 1], t[k + 2]]; const cr = (ring[b * 2] - ring[a * 2]) * (ring[c * 2 + 1] - ring[a * 2 + 1]) - (ring[b * 2 + 1] - ring[a * 2 + 1]) * (ring[c * 2] - ring[a * 2]); cr < 0 ? this.i.push(o + a, o + b, o + c) : this.i.push(o + a, o + c, o + b) } }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, v => Math.round(v * 127)), 3, true))
    g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 4)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.s, 4)); g.setIndex(this.i.length > 65535 * 3 || this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g }
}

const HEAD = NOISE && /* glsl */`
varying vec4 vF;flat varying vec4 vS;varying vec3 vW;varying vec3 vNw;
vec3 gEm=vec3(0.),gDay=vec3(0.);float gGlass=0.,gRough=.85,gMetal=0.,gAO=1.;vec3 gN=vec3(0.);
// box-filtered pulse train: coverage of [a,b] in every unit period, so windows never alias into moire
float I1(float t,float a,float b){return floor(t)*(b-a)+clamp(fract(t)-a,0.,b-a);}
float pulse(float x,float a,float b,float w){w=max(w,1e-3);return (I1(x+w*.5,a,b)-I1(x-w*.5,a,b))/w;}
float rect(vec2 p,vec4 r,vec2 w){vec2 e=max(w,vec2(1e-3));vec2 q=smoothstep(r.xz-e*.5,r.xz+e*.5,p)*(1.-smoothstep(r.yw-e*.5,r.yw+e*.5,p));return q.x*q.y;}
vec3 paint(float h){ // Saigon stucco palette
 float k=h*12.;vec3 c=k<2.?vec3(.78,.74,.65):k<3.5?vec3(.80,.79,.76):k<4.5?vec3(.79,.69,.46):k<5.5?vec3(.55,.66,.70):k<6.3?vec3(.60,.70,.60):k<7.2?vec3(.74,.60,.52):k<8.4?vec3(.62,.61,.59):k<9.2?vec3(.69,.52,.33):k<10.4?vec3(.80,.77,.70):k<11.2?vec3(.46,.44,.42):vec3(.70,.72,.73);
 return c*c*1.06;}
// interior mapping (van Dongen 2008): intersect the view ray with a virtual room behind the pane
vec3 room(vec2 p,vec3 d,float h,out float lum){d.xy=mix(d.xy,vec2(1e-4),step(abs(d.xy),vec2(1e-4)));d.z=max(d.z,.02);
 vec2 t2=(step(vec2(0.),d.xy)-p)/d.xy;float tz=1./d.z;float t=min(min(t2.x,t2.y),tz);vec3 q=vec3(p,0.)+d*t;
 vec3 wc=mix(vec3(.62,.57,.5),vec3(.5,.55,.58),h11(h*91.));vec3 c;
 if(t==tz){c=wc*.9;c=mix(c,wc*vec3(.35,.3,.28),step(.2,q.x)*step(q.x,.2+.5*h11(h*17.))*step(q.y,.42));}
 else if(t==t2.y)c=d.y>0.?vec3(.8):vec3(.26,.19,.14);else c=wc*.75;
 lum=exp(-q.z*1.1)*.55+.45*exp(-4.*length(q-vec3(.5,.95,.5)))*1.6;return c;}
void facade(inout vec3 col,vec3 N,vec3 V,float dist){
 float u=vF.x,v=vF.y,L=vF.z,H=vF.w,seed=vS.x,wh=vS.w;int st=int(vS.y+.5);
 vec2 fw=fwidth(vF.xy);
 if(vS.z>.5){ // roofs
  vec2 q=vF.xy;float hs=h11(seed*313.7);vec3 c;
  if(st==0&&hs<.58){ // corrugated metal, rusting
   float k=h11(seed*71.3);vec3 t=k<.38?vec3(.40,.42,.43):k<.62?vec3(.33,.13,.08):k<.78?vec3(.13,.24,.36):k<.88?vec3(.16,.30,.22):vec3(.55,.53,.49);
   float a=floor(seed*4.)*1.5708+.6;float s=dot(q,vec2(cos(a),sin(a)));float w=fwidth(s*5.);float rib=mix(sin(s*31.4)*.5+.5,.5,smoothstep(.1,.5,w));
   c=t*(.72+.4*rib)*(.65+.6*fbm(q*.35));c=mix(c,vec3(.22,.10,.05),smoothstep(.52,.78,fbm(q*.22+seed*50.))*.75);gRough=.55;gMetal=.25;
  }else if(st==4||(st==0&&hs<.68)){float r=mix(sin(q.x*20.)*.5+.5,.5,smoothstep(.05,.2,fw.x));c=vec3(.36,.14,.075)*(.6+.5*r)*(.6+.7*fbm(q*.5));}
  else{c=mix(vec3(.34,.33,.31),vec3(.50,.48,.44),h11(seed*9.1))*(.55+.75*fbm(q*.28));c=mix(c,vec3(.10,.10,.085),smoothstep(.5,.75,fbm(q*.12+seed*20.))*.55);}
  col=c;gAO=.9;return;}
 float stain=fbm(vec2(u*.9+seed*99.,v*.07));float grime=smoothstep(.46,.8,stain)*.5+smoothstep(3.5,0.,v)*.22+smoothstep(2.2,0.,H-v)*.18*vn(vec2(u*2.,v*.4));
 gAO=mix(.5,1.,smoothstep(0.,min(H*1.2,22.),v));
 vec3 T=normalize(cross(vec3(0.,1.,0.),N));vec3 d3=vec3(-dot(V,T),-V.y,dot(V,N)); // into-the-wall view ray
 float sn=max(dot(uSunDir,N),.04);vec2 sunT=vec2(dot(uSunDir,T),uSunDir.y)/sn;
 float bw,fh,rec;vec4 r;vec3 wall;vec3 glass=vec3(.03,.04,.05);float litP=.35,blank=0.,refl=.0;float floorOff=0.;float hs=seed;
 if(st==0){float w0=L>7.?L/max(1.,floor(L/4.4+.5)):L;float id=L>7.?floor(u/w0):0.;hs=fract(seed+id*.377);
  bw=w0/(h11(hs*37.)<.5||w0<3.?1.:2.);fh=3.25+.5*h11(hs*5.3);wall=paint(h11(hs*77.1+.3));r=vec4(.16,.84,.22,.82);if(h11(hs*23.)<.35)r=vec4(.08,.92,.06,.84);rec=.22;
  blank=step(wh,.5)*step(8.5,L);if(blank>.5)wall=mix(vec3(.36,.34,.31),wall,.35);litP=.42;}
 else if(st==1){bw=L/max(1.,floor(L/3.3+.5));fh=H/max(1.,floor(H/3.35));float k=h11(seed*41.);wall=k<.45?vec3(.50,.52,.54):k<.75?vec3(.66,.64,.59):vec3(.36,.39,.43);r=vec4(.07,.93,.30,.97);rec=1.1;litP=.5;refl=.25;if(H>105.){wall=mix(vec3(.13,.17,.21),vec3(.24,.27,.29),k);refl=.34;glass=vec3(.012,.03,.05);r=vec4(.04,.96,.12,.98);rec=.25;}}
 else if(st==2){bw=L/max(1.,floor(L/1.6+.5));fh=H/max(1.,floor(H/3.9));float k=h11(seed*53.);wall=mix(vec3(.16,.19,.22),vec3(.34,.37,.40),k);r=vec4(.035,.965,.20,.985);rec=.06;litP=.30;refl=.40+.22*h11(seed*3.3);glass=mix(vec3(.02,.045,.07),vec3(.035,.06,.06),k);}
 else if(st==3){bw=L/max(1.,floor(L/3.6+.5));fh=H/max(1.,floor(H/3.6));wall=paint(h11(seed*61.));r=vec4(.14,.86,.30,.80);rec=.3;litP=.3;if(h11(seed*19.)<.4)r=vec4(.0,1.,.38,.82);}
 else{bw=L/max(1.,floor(L/3.4+.5));fh=H/max(1.,floor(H/5.2+.3));wall=vec3(.66,.47,.17);r=vec4(.26,.74,.14,.78);rec=.35;litP=.3;}
 vec2 c=vec2(u/bw,v/fh),w=fw/vec2(bw,fh);vec2 id=floor(c),p=fract(c);float foot=max(w.x,w.y);float lod=1.-smoothstep(.22,.75,foot);
 float win=pulse(c.x,r.x,r.y,w.x)*pulse(c.y,r.z,r.w,w.y)*(1.-blank);
 if(v>floor(H/fh)*fh-.02)win=0.;
 float hc=h21(id+vec2(hs*517.,wh*191.));
 // recessed glass: shift the window by the reveal depth along the sun direction to get a moving shadow
 vec2 sh=p+sunT*rec/vec2(bw,fh);float shade=mix(.55,rect(sh,r,w),lod);shade=mix(shade,1.,step(dot(uSunDir,N),0.));
 wall*=.86+.28*vn(vF.xy*3.1)*lod+.0;wall=mix(wall,wall*vec3(.42,.40,.36),clamp(grime*(st==2?.25:1.),0.,.8));
 // sills, slab lines, sun-catching ledges
 float slab=pulse(c.y,0.,st==1?.085:.045,w.y);wall=mix(wall,st==1?(H>105.?vec3(.34,.36,.37):vec3(.70,.69,.66)):wall*1.22,slab*(st==2?.2:.75));
 if(st==1){float rail=pulse(c.y,.085,.30,w.y);float piers=pulse(c.x/3.,0.,H>105.?.06:.10,w.x/3.);wall=mix(wall,vec3(.10,.14,.17),rail*.72*(1.-piers));gGlass=rail*.4*(1.-piers);wall=mix(wall,vec3(.62,.61,.58),piers);win*=1.-piers;}
 if(st==4){float cor=pulse(c.y,.9,1.,w.y);wall=mix(wall,vec3(.80,.77,.69),max(cor,pulse(c.x,.0,.07,w.x)));float shut=pulse(c.x,.17,.26,w.x)+pulse(c.x,.74,.83,w.x);wall=mix(wall,vec3(.05,.17,.11),clamp(shut,0.,1.)*pulse(c.y,.14,.78,w.y));}
 if(st==0&&blank<.5){float bal=pulse(c.y,.0,.24,w.y)*step(fh,v)*step(.45,h11(hs*11.7));float bars=mix(pulse(u*7.,0.,.35,fw.x*7.),.35,smoothstep(.3,1.,fw.x*7.));wall=mix(wall,mix(wall*.35,vec3(.09),bars),bal*.8);
  float ac=step(.62,hc)*rect(p,vec4(.02,.2,.5,.66),w)*lod*step(fh,v);wall=mix(wall,vec3(.62),ac);}
 // ground floor shops
 float shop=(st==0||st==3)&&blank<.5?step(v,3.9)*step(.25,h11(hs*7.9)):0.;float ww=st==0?bw:bw*2.;vec3 sign=.5+.5*cos(6.283*(h11(hs*131.+floor(u/ww))+vec3(0.,.33,.67)));sign=mix(sign,vec3(.8,.78,.74),step(.55,h11(hs*47.+floor(u/ww)))*.85);sign*=sign*.62;
 if(shop>.5){float s=smoothstep(2.85,2.9+fw.y,v)*(1.-smoothstep(3.75,3.8+fw.y,v));float k=h11(hs*3.1+floor(u/ww)*.37);vec3 inside=k<.6?mix(vec3(.30,.31,.32),paint(h11(hs*9.+floor(u/ww))),.35)*(.75+.25*sin(v*40.)*(1.-smoothstep(.02,.08,fw.y))):vec3(.07,.06,.05)+vec3(.20,.16,.11)*smoothstep(1.6,2.8,v)*(.4+.6*h11(hs*19.+floor(u/ww)));
  wall=mix(inside,sign,s);win=0.;float on=step(.22,h11(hs*29.+floor(u/ww)));gEm+=(sign*s*1.5+step(v,2.85)*step(.6,k)*vec3(1.,.82,.55)*(.35+.5*vn(vF.xy*2.)))*on*uNight*.8;}
 // the pane itself
 vec2 tilt=(vec2(h21(id+seed*77.),h21(id+seed*33.+4.))-.5)*(st==2?.016:.022)+ (vec2(vn(vF.xy*.55+seed*9.),vn(vF.xy*.55+40.))-.5)*.012;
 float lum;vec3 rd=vec3(d3.x/bw,d3.y/fh,d3.z/(st==2?6.:4.2));vec3 ro=room(clamp((p-r.xz)/(r.yw-r.xz),0.,1.),rd,hc+seed,lum);
 float curt=step(.55,h11(hc*57.))*step(p.x,r.x+(r.y-r.x)*h11(hc*13.)) ;vec3 cloth=mix(vec3(.6,.57,.5),vec3(.45,.5,.55),h11(hc*5.));
 vec3 day=mix(glass,ro*lum*.26+glass*.4,lod*(st==2?.35:.8));day=mix(day,cloth*.13,curt*lod*(st==2?.2:.7));
 float deep=uNight>.0?smoothstep(.0,1.,uNight):0.;float tw=h21(floor(id/vec2(st==2?5.:1.,1.))+seed*211.);float on=step(1.-litP*mix(.55,1.,deep),tw);on=mix(litP*.7,on,lod*.85+.15);
 vec3 lamp=h11(hc*71.)<(st==2?.55:.74)?vec3(1.,.66,.34):vec3(.78,.9,1.);gEm+=win*on*lamp*mix(vec3(.55),mix(ro*lum,cloth*.8,curt)*1.15,lod)*uNight*(st==2?1.05:1.35);
 col=mix(wall,day,win);col*=mix(1.,mix(.5,1.,shade),win*(st==2?.2:1.));
 gGlass=max(gGlass,win);gRough=mix(.86,st==2?.06:.10,win);
 if(refl>0.){gMetal=win;col=mix(wall,vec3(.50,.57,.62)*refl*.62,win);gDay=win*day*1.5*(st==2?.8:1.);} // coated glass: tinted mirror + room seen behind it
 gEm+=wall*(1.-win)*vec3(1.,.60,.28)*(.5*exp(-v*.2)+.018)*uNight; // street light washing up the walls
 gN=(T*tilt.x+vec3(0.,1.,0.)*tilt.y)*win;gAO*=mix(1.,.8,win*(st==2?0.:1.));
}
`
export function facadeMaterial() {
  return patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 1 }), 'facade8', {
    vHead: 'attribute vec4 aF;attribute vec4 aS;varying vec4 vF;flat varying vec4 vS;varying vec3 vW;varying vec3 vNw;',
    vMain: 'vF=aF;vS=aS;vW=(modelMatrix*vec4(position,1.)).xyz;vNw=normal;',
    fHead: HEAD,
    f: { color_fragment: `vec3 nW=normalize(vNw);vec3 Vv=normalize(cameraPosition-vW);if(dot(nW,Vv)<0.&&vS.z<.5){diffuseColor.rgb=vec3(.42,.40,.37);}else{facade(diffuseColor.rgb,nW,Vv,distance(cameraPosition,vW));}`,
      roughnessmap_fragment: 'float roughnessFactor=gRough;', metalnessmap_fragment: 'float metalnessFactor=gMetal;',
      normal_fragment_maps: 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);',
      emissivemap_fragment: 'totalEmissiveRadiance+=gEm*uInvExp+gDay*uAmb*3.14;',
      aomap_fragment: 'reflectedLight.directSpecular=min(reflectedLight.directSpecular*mix(1.,.22,gGlass),uSunCol*mix(.6,.16,gGlass));reflectedLight.indirectDiffuse*=gAO;reflectedLight.indirectSpecular*=mix(gAO,1.,gGlass);' } }) }

export function buildCity(list, city) {
  // cells covered by a street, so walls that face one get a shopfront and the rest can be blank party walls
  const rg = new Set(); for (const r of city.roads) if (!r.b) for (let k = 3; k < r.p.length; k += 3) { const ax = r.p[k - 3], az = r.p[k - 1], dx = r.p[k] - ax, dz = r.p[k + 2] - az, l = Math.hypot(dx, dz) || 1; for (let d = 0; d <= l; d += 2) for (const o of [-r.w / 2, 0, r.w / 2]) rg.add(Math.round((ax + dx * d / l - dz / l * o) / 3) * 4096 + Math.round((az + dz * d / l + dx / l * o) / 3)) }
  const front = (ax, az, bx, bz, nx, nz) => { let h = 0; for (const t of [.25, .5, .75]) for (const o of [2, 5, 8]) if (rg.has(Math.round((ax + (bx - ax) * t + nx * o) / 3) * 4096 + Math.round((az + (bz - az) * t + nz * o) / 3))) { h++; break } return h > 1 }
  const cells = new Map(), R = rng(7), tanks = [], tums = [], acs = []
  const cell = (x, z) => { const k = Math.floor(x / 650) + ',' + Math.floor(z / 650); cells.has(k) || cells.set(k, new Builder(front)); return cells.get(k) }
  for (const b of list) { const n = b.p.length / 2; let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += b.p[i * 2]; cz += b.p[i * 2 + 1] } cx /= n; cz /= n
    const seed = R(), y0 = GROUND + b.m, h = Math.max(1.5, b.h - b.m); cell(cx, cz).prism(b.p, y0 - (b.m ? 0 : .6), h + (b.m ? 0 : .6), seed, b.s, { base: y0 })
    const top = y0 + h, inn = (x, z) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = b.p[i * 2 + 1], zj = b.p[j * 2 + 1], xi = b.p[i * 2], xj = b.p[j * 2]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c } return c }
    if (!inn(cx, cz)) continue
    const par = h > 9 ? (h > 40 ? 2.6 : 1.1) : .35, ang = Math.atan2(b.p[3] - b.p[1], b.p[2] - b.p[0]), far = Math.hypot(cx, cz) > 2200
    let A = 0; for (let i = 0, j = n - 1; i < n; j = i++) A += b.p[j * 2] * b.p[i * 2 + 1] - b.p[i * 2] * b.p[j * 2 + 1]; A = Math.abs(A / 2)
    if (h > 40) { const s = Math.sqrt(A); for (let k = 0; k < 3; k++) { const x = cx + (R() - .5) * s * .4, z = cz + (R() - .5) * s * .4; if (inn(x, z)) tums.push([x, top - par, z, -ang, s * (.22 + R() * .2), 4 + R() * 6, s * (.2 + R() * .2), .55 + R() * .2]) } for (let k = 0; k < 10; k++) { const x = cx + (R() - .5) * s * .8, z = cz + (R() - .5) * s * .8; if (inn(x, z)) tums.push([x, top - par, z, -ang, 2 + R() * 2, 1.5 + R(), 2 + R() * 2, .6]) } }
    else if (h > 6 && !far) { if (R() < .62) tums.push([cx + (R() - .5) * 2, top - par, cz + (R() - .5) * 2, -ang, 2.4 + R() * 1.8, 2.4 + R() * .6, 2.6 + R() * 2.4, .45 + R() * .45])
      const m = Math.min(5, A / 110 | 0) + (R() < .6 ? 1 : 0); for (let k = 0; k < m; k++) { const s = Math.sqrt(A) * .7, x = cx + (R() - .5) * s, z = cz + (R() - .5) * s; if (inn(x, z)) tanks.push([x, top - par + 1.5, z, R() * 3.1, .6 + R() * .35]) } }
  }
  for (let i = 0; i < city.far.length; i += 6) { const [x, z, w, d, h, a] = city.far.slice(i, i + 6), c = Math.cos(a), s = Math.sin(a), ring = []; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ring.push(x + (u * w * c - v * d * s) / 2, z + (u * w * s + v * d * c) / 2); const k = 'f' + (Math.atan2(z, x) * 2 | 0); cells.has(k) || cells.set(k, new Builder()); cells.get(k).prism(ring, GROUND - .5, h, R(), h > 40 ? 1 : 0) }
  const g = new THREE.Group(), mat = facadeMaterial(); for (const b of cells.values()) { const m = new THREE.Mesh(b.geo(), mat); m.castShadow = m.receiveShadow = true; g.add(m) }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color()
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), im = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: .9 }), tums.length)
  tums.forEach((t, i) => { im.setMatrixAt(i, M.compose(new THREE.Vector3(t[0], t[1], t[2]), Q.setFromAxisAngle(Y, t[3]), new THREE.Vector3(t[4], t[5], t[6]))); im.setColorAt(i, col.setRGB(t[7] * .8, t[7] * .77, t[7] * .7)) })
  const legs = new THREE.CylinderGeometry(1, 1, 2.6, 10, 1).rotateZ(Math.PI / 2), tk = new THREE.InstancedMesh(legs, new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: .85, roughness: .28 }), tanks.length)
  tanks.forEach((t, i) => tk.setMatrixAt(i, M.compose(new THREE.Vector3(t[0], t[1], t[2]), Q.setFromAxisAngle(Y, t[3]), new THREE.Vector3(t[4], t[4], t[4]))))
  im.castShadow = im.receiveShadow = tk.castShadow = true; im.frustumCulled = tk.frustumCulled = false; const clutter = new THREE.Group(); clutter.add(im, tk)
  // awnings over the shopfronts
  const A = []; for (const b of cells.values()) for (let i = 0; i < b.aw.length; i += 7) { const [ax, az, bx, bz, nx, nz, sd] = b.aw.slice(i, i + 7); if (Math.hypot(ax, az) > 2100) continue; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 4.4)); for (let k = 0; k < n; k++) if (R() < .6) { const t = (k + .5) / n; A.push([ax + (bx - ax) * t + nx * .85, GROUND + 2.95 + R() * .25, az + (bz - az) * t + nz * .85, Math.atan2(nx, nz), L / n * .94, R()]) } }
  const aw = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .07, 1.9).rotateX(.24), new THREE.MeshStandardMaterial({ roughness: .75 }), A.length), tints = [0x7a1d18, 0x1f4a73, 0x2c5b3c, 0x8c8577, 0x6f6a60, 0xa8641c, 0x3a3d40]
  A.forEach((a, i) => { aw.setMatrixAt(i, M.compose(new THREE.Vector3(a[0], a[1], a[2]), Q.setFromAxisAngle(Y, a[3]), new THREE.Vector3(a[4], 1, 1))); aw.setColorAt(i, col.setHex(tints[a[5] * 7 | 0])) }); aw.castShadow = aw.receiveShadow = true; aw.frustumCulled = false; clutter.add(aw)
  return { group: g, clutter, mat } }
