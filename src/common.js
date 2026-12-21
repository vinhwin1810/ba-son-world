import * as THREE from 'three'
export const GROUND = 2
export const U = { // uniforms shared by every material
  uTime: { value: 0 }, uNight: { value: 0 }, uDeep: { value: 0 }, uInvExp: { value: .1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(.1, .12, .16) }, uPx: { value: .001 } }
export const rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.03+7.1)*.27+vn(p*4.1+3.7)*.15+vn(p*8.3)*.08;}
`
// Patch a MeshStandardMaterial: vertex + fragment hooks, shared uniforms.
export function patch(mat, key, o) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, U, o.uniforms || {})
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (o.vHead || '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vMain || ''))
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uTime,uNight,uInvExp,uPx;uniform vec3 uSunDir,uSunCol,uAmb;\n` + NOISE + (o.fHead || ''))
    for (const k in o.f || {}) f = f.replace(`#include <${k}>`, o.f[k].includes('@') ? o.f[k].replace('@', `#include <${k}>`) : o.f[k] + (k === 'aomap_fragment' ? `\n#include <${k}>` : ''))
    // cheap bounce light: sky-only ambient is too blue inside a city, so pull it toward the neutral walls around it
    f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{float l_=dot(reflectedLight.indirectDiffuse,vec3(.3,.5,.2));reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,l_*vec3(1.08,1.,.92),.55)*1.2;float ls_=dot(reflectedLight.indirectSpecular,vec3(.3,.5,.2));reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,ls_*vec3(1.05,1.,.94),.7*smoothstep(.3,.7,material.roughness));}')
    s.fragmentShader = f }
  mat.customProgramCacheKey = () => key
  return mat }
export function mergeInto(list) { // [{pos,nor,...attrs,idx}] of plain arrays -> BufferGeometry
  const g = new THREE.BufferGeometry(); return g }
