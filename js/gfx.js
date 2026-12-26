// Rendering core: shared uniforms, material patching (cascaded sun shadows, clustered street lights, aerial fog),
// atmosphere, planar road reflections, local car reflections and the post chain.
import * as THREE from 'three';
const V3 = THREE.Vector3, V2 = THREE.Vector2;
export const GRID = 64, CELL = 8, MAXL = 1024;
const nearest = (t) => { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
const SLOT = 12, score = new Float32Array(GRID * GRID * SLOT), gridArr = new Float32Array(GRID * 3 * GRID * 4).fill(-1), dataArr = new Float32Array(MAXL * 3 * 4);
export const gridTex = nearest(new THREE.DataTexture(gridArr, GRID * 3, GRID, THREE.RGBAFormat, THREE.FloatType));
export const lightTex = nearest(new THREE.DataTexture(dataArr, MAXL, 3, THREE.RGBAFormat, THREE.FloatType));
const v = (x) => ({ value: x });
export const U = {
  uTime: v(0), uWet: v(0), uRain: v(0), uNight: v(0), uSunDir: v(new V3(0, 1, 0)), uSunCol: v(new V3(1, 1, 1)), uFogCol: v(new V3(.6, .7, .8)), uFogSun: v(new V3(1, .8, .6)), uFogDen: v(.0009),
  uGridTex: v(gridTex), uLightTex: v(lightTex), uGridO: v(new V2()), uReflTex: v(null), uReflMat: v(new THREE.Matrix4()), uReflOn: v(0), uCube: v(null), uCubePos: v(new V3()), uCubeOn: v(0), uWind: v(1), uLamp: v(0), uAmb: v(1), uFadeA: v(new V3()), uFadeB: v(new V3()), uFadeK: v(0),
};
export const NOISE = /* glsl */`
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h32(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
`;
const FOG = /* glsl */`
uniform vec3 uFogCol,uFogSun,uSunDir;uniform float uFogDen;
vec3 aerial(vec3 c,vec3 w){vec3 d=w-cameraPosition;float l=length(d);d/=max(l,.001);float hf=exp(-max(w.y+cameraPosition.y,0.)*.004);
 float f=1.-exp(-pow(l*uFogDen*mix(.45,1.,hf),1.25));vec3 fc=mix(uFogCol,uFogSun,pow(max(dot(d,uSunDir),0.),6.)*.75);return mix(c,fc,f);}
`;
export const FOG_GLSL = FOG;
const lfb = THREE.ShaderChunk.lights_fragment_begin;
const a = lfb.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = lfb.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
if (a < 0 || b < 0) throw new Error('three.js lighting chunk changed');
const LIGHTS = lfb.slice(0, a) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
 { DirectionalLight dl=directionalLights[0]; getDirectionalLightInfo(dl,directLight);
 #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 2
  if(receiveShadow&&dot(directLight.color,vec3(1.))>.001){ float sh=1.; vec3 c0=vDirectionalShadowCoord[0].xyz,c1=vDirectionalShadowCoord[1].xyz,c2=vDirectionalShadowCoord[2].xyz;
   #define INB(c) (max(abs(c.x-.5),abs(c.y-.5))<.485&&c.z<1.)
   #define SHD(i,r) getShadow(directionalShadowMap[i],directionalLightShadows[i].shadowMapSize,1.,directionalLightShadows[i].shadowBias,r,vDirectionalShadowCoord[i])
   if(INB(c0))sh=SHD(0,1.8); else if(INB(c1))sh=SHD(1,1.3); else if(INB(c2)){float e=max(abs(c2.x-.5),abs(c2.y-.5));sh=mix(SHD(2,1.),1.,smoothstep(.4,.485,e));}
   directLight.color*=sh; }
 #endif
 RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); }
#endif
#if defined( RE_Direct ) && !defined( NO_CLUSTER )
 { vec2 gc=(vWPos.xz-uGridO)/${CELL}.; if(gc.x>0.&&gc.y>0.&&gc.x<${GRID}.&&gc.y<${GRID}.){ ivec2 ic=ivec2(gc);
  for(int k=0;k<12;k++){ float id=texelFetch(uGridTex,ivec2(ic.x*3+(k>>2),ic.y),0)[k&3]; if(id<0.)break; int li=int(id);
   vec4 la=texelFetch(uLightTex,ivec2(li,0),0); vec3 L=la.xyz-vWPos; float d2=dot(L,L); if(d2<la.w*la.w){ vec4 lb=texelFetch(uLightTex,ivec2(li,1),0),lc=texelFetch(uLightTex,ivec2(li,2),0);
    float d=sqrt(d2); vec3 l=L/max(d,.001); float q=d/la.w; q=1.-q*q*q*q; float at=q*q/(d2+(lc.w>-1.?16.:.6)); if(lc.w>-1.)at*=smoothstep(lc.w,mix(lc.w,1.,.45),dot(-l,lc.xyz));
    if(at>.00002){ directLight.color=lb.rgb*at; directLight.direction=normalize((viewMatrix*vec4(l,0.)).xyz); directLight.visible=true; RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } } } } }
#endif
` + lfb.slice(b);
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
// p: { uniforms, defines, vHead, vBegin, vEnd, fHead, fColor, fRough, fNormal, fEmis, fRadiance, fEnd, mask, cube }
export function patch(mat, p = {}) {
  // materials with the same shader text share one compiled program
  const key = 'p' + hash([p.vHead, p.vBegin, p.vNormal, p.vEnd, p.fHead, p.fColor, p.fRough, p.fNormal, p.fEmis, p.fRadiance, p.fOut, p.fEnd, p.mask ? 1 : 0, p.cube ? 1 : 0, p.fade ? 1 : 0, p.key].join('|'));
  if (p.defines) mat.defines = { ...mat.defines, ...p.defines };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, p.uniforms);
    s.vertexShader = 'varying vec3 vWPos;uniform float uTime,uWind;\n' + (p.vHead || '') + '\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (p.vNormal || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (p.vBegin || ''))
      .replace('#include <project_vertex>', `{vec4 w_=vec4(transformed,1.);
#ifdef USE_INSTANCING
 w_=instanceMatrix*w_;
#endif
 vWPos=(modelMatrix*w_).xyz;}
${p.vEnd || ''}
#include <project_vertex>`);
    let f = s.fragmentShader;
    const r = (k, x) => { if (!f.includes(k)) console.warn('chunk missing', k); f = f.replace(k, x); };
    if (p.fColor) r('#include <color_fragment>', '#include <color_fragment>\n' + p.fColor);
    if (p.fRough) r('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + p.fRough);
    if (p.fNormal) r('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + p.fNormal);
    if (p.fEmis) r('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + p.fEmis);
    if (f.includes('#include <lights_fragment_begin>')) r('#include <lights_fragment_begin>', LIGHTS);
    if (p.cube) r('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
{ vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz),wv=normalize(vWPos-cameraPosition),rr=reflect(wv,wn);
  vec3 cx=textureLod(uCube,rr,material.roughness*6.).rgb; radiance=mix(radiance,cx,uCubeOn);
  #ifdef USE_CLEARCOAT
  vec3 cn=normalize((vec4(clearcoatNormal,0.)*viewMatrix).xyz); vec3 cr=reflect(wv,cn); clearcoatRadiance=mix(clearcoatRadiance,textureLod(uCube,cr,.4).rgb,uCubeOn);
  #endif
}` + (p.fRadiance || ''));
    else if (p.fRadiance) r('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + p.fRadiance);
    if (p.fade) r('#include <map_fragment>', '#include <map_fragment>\n{ if(uFadeK>.5&&distance(cameraPosition,uFadeA)<.05){vec3 ab=uFadeB-uFadeA,ap=vWPos-uFadeA;float L=length(ab),t=dot(ap,ab)/L,nr=smoothstep(L*.92,L*.70,t),d=length(ap-ab/L*max(t,0.)),k=max((1.-smoothstep(.45,1.15,d))*nr,1.-smoothstep(.5,1.3,length(ap)));if(k>.01&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<k*.94)discard;} }');
    r('#include <opaque_fragment>', (p.fOut || '') + '\n#include <opaque_fragment>\n' + (mat.blending === THREE.AdditiveBlending ? '' : 'gl_FragColor.rgb=aerial(gl_FragColor.rgb,vWPos);') + (p.fEnd || '') + (p.mask ? 'gl_FragColor.a=min(gl_FragColor.a,.004);' : ''));
    s.fragmentShader = `varying vec3 vWPos;uniform sampler2D uGridTex,uLightTex;uniform vec2 uGridO;uniform float uTime,uWet,uRain,uNight,uReflOn,uCubeOn,uLamp;uniform samplerCube uCube;uniform sampler2D uReflTex;uniform mat4 uReflMat;uniform vec3 uFadeA,uFadeB;uniform float uFadeK;\n${NOISE}${FOG}${p.fHead || ''}\n` + f;
  };
  mat.customProgramCacheKey = () => key + (mat.blending || 0);
  return mat;
}
// ------------------------------------------------------------------ clustered lights
export class Lights {
  constructor() { this.stat = []; this.cells = new Map(); this.dyn = []; this.cnt = new Uint8Array(GRID * GRID); }
  add(l) { this.stat.push(l); const k = (l.x >> 6) + ',' + (l.z >> 6); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(l); return l; }
  push(x, y, z, r, cr, cg, cb, dx = 0, dy = 0, dz = 0, cos = -2) { this.dyn.push(x, y, z, r, cr, cg, cb, dx, dy, dz, cos); }
  update(px, pz, on) {
    const ox = Math.floor(px / CELL - GRID / 2) * CELL, oz = Math.floor(pz / CELL - GRID / 2) * CELL; U.uGridO.value.set(ox, oz);
    gridArr.fill(-1); this.cnt.fill(0); let n = 0; const W = GRID * CELL;
    const put = (x, y, z, r, cr, cg, cb, dx, dy, dz, cos) => {
      if (n >= MAXL || x + r < ox || z + r < oz || x - r > ox + W || z - r > oz + W) return;
      const q = n * 4, q1 = q + MAXL * 4, q2 = q1 + MAXL * 4; dataArr[q] = x; dataArr[q + 1] = y; dataArr[q + 2] = z; dataArr[q + 3] = r; dataArr[q1] = cr; dataArr[q1 + 1] = cg; dataArr[q1 + 2] = cb; dataArr[q2] = dx; dataArr[q2 + 1] = dy; dataArr[q2 + 2] = dz; dataArr[q2 + 3] = cos;
      const nar = cos > .867, cx = nar ? x + dx * r * .5 : x, cz = nar ? z + dz * r * .5 : z, rr = nar ? r * .62 : r, lum = cr + cg + cb;
      const x0 = Math.max(0, Math.floor((cx - rr - ox) / CELL)), x1 = Math.min(GRID - 1, Math.floor((cx + rr - ox) / CELL)), z0 = Math.max(0, Math.floor((cz - rr - oz) / CELL)), z1 = Math.min(GRID - 1, Math.floor((cz + rr - oz) / CELL));
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const nx = Math.max(ox + i * CELL, Math.min(cx, ox + (i + 1) * CELL)) - cx, nz = Math.max(oz + j * CELL, Math.min(cz, oz + (j + 1) * CELL)) - cz; const d2 = nx * nx + nz * nz; if (d2 > rr * rr) continue;
        const c = j * GRID + i, f = 1 - d2 / (rr * rr), sc = lum * f * f / (d2 + y * y * .5 + 2); let k = this.cnt[c];
        if (k < SLOT) this.cnt[c] = k + 1; else { k = 0; for (let m = 1; m < SLOT; m++) if (score[c * SLOT + m] < score[c * SLOT + k]) k = m; if (score[c * SLOT + k] >= sc) continue; }
        score[c * SLOT + k] = sc; gridArr[c * SLOT + k] = n;
      } n++;
    };
    const d = this.dyn; for (let i = 0; i < d.length; i += 11) put(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], d[i + 6], d[i + 7], d[i + 8], d[i + 9], d[i + 10]); d.length = 0;
    if (on > .01) { const R = 4, cx = px >> 6, cz = pz >> 6; const near = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const c = this.cells.get((cx + i) + ',' + (cz + j)); if (c) for (const l of c) if (!l.off) near.push(l); }
      for (const l of near) { const f = l.flick ? (Math.sin(performance.now() * .02 + l.x) > -.6 ? 1 : .2) : 1; const e = on * f * (l.day ? 1 : 1); put(l.x, l.y, l.z, l.r, l.c[0] * e, l.c[1] * e, l.c[2] * e, l.d ? l.d[0] : 0, l.d ? l.d[1] : 0, l.d ? l.d[2] : 0, l.d ? l.d[3] : -2); } }
    gridTex.needsUpdate = true; lightTex.needsUpdate = true; this.n = n;
  }
}
// ------------------------------------------------------------------ cascaded sun
export class Sun {
  constructor(scene, size) {
    this.splits = [0, 16, 62, 300]; this.l = [0, 1, 2].map((i) => { const l = new THREE.DirectionalLight(0xffffff, i ? 1e-6 : 1); l.castShadow = true; const s = l.shadow; s.mapSize.set(size, size); s.bias = [-.0002, -.0005, -.0014][i]; s.normalBias = [.03, .10, .55][i]; s.autoUpdate = false; l.layers.enableAll(); scene.add(l, l.target); return l; }); this.f = 0; this.dir = new V3(0, 1, 0);
  }
  set(dir, col, k) { this.dir.copy(dir); this.l[0].color.copy(col); this.l[0].intensity = k; }
  update(cam) {
    const t = Math.tan(cam.fov * Math.PI / 360), as = cam.aspect, fw = cam.getWorldDirection(new V3()), rt = new V3(), up = new V3(0, 1, 0); if (Math.abs(this.dir.y) > .99) up.set(0, 0, 1); const L = this.dir; rt.crossVectors(up, L).normalize(); up.crossVectors(L, rt);
    this.f++;
    this.l.forEach((l, i) => {
      if (this.f > 8 && !this.cut) { if (i === 1 && this.f % 2) return; if (i === 2 && this.f % 6 !== 3) return; }
      const n = this.splits[i], f = this.splits[i + 1] * (i ? 1.06 : 1.1), k = t * t * (1 + as * as); let zc = Math.min(f, .5 * (f + n) * (1 + k)); let r = Math.sqrt(f * f * k + (f - zc) * (f - zc)); r = Math.ceil(r * 8) / 8; const c = cam.position.clone().addScaledVector(fw, zc);
      const tx = 2 * r / l.shadow.mapSize.x; const x = Math.round(c.dot(rt) / tx) * tx, y = Math.round(c.dot(up) / tx) * tx, z = c.dot(L); c.set(0, 0, 0).addScaledVector(rt, x).addScaledVector(up, y).addScaledVector(L, z);
      const D = 420; l.position.copy(c).addScaledVector(L, D); l.target.position.copy(c); const q = l.shadow.camera; if (q.right !== r) { q.left = -r; q.right = r; q.top = r; q.bottom = -r; q.near = 1; q.far = D + r + 60; q.updateProjectionMatrix(); } l.updateMatrixWorld(); l.target.updateMatrixWorld(); l.shadow.needsUpdate = true;
    }); this.cut = false;
  }
}
// ------------------------------------------------------------------ fullscreen helper
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms, defines) { this.m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false }); this.q = new THREE.Mesh(tri, this.m); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.u = this.m.uniforms; }
  draw(r, rt) { r.setRenderTarget(rt); r.render(this.s, fsCam); }
}
const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
// ------------------------------------------------------------------ sky
const ATM = /* glsl */`
const float RE=6371e3,RA=6471e3;const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6);const float BM=14e-6;const vec3 BO=vec3(.65e-6,1.881e-6,.085e-6);
vec2 rs(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(1e9,-1e9);h=sqrt(h);return vec2(-b-h,-b+h);}
vec3 scatter(vec3 d,vec3 s){vec3 o=vec3(0.,RE+60.,0.);float t=rs(o,d,RA).y;vec2 g=rs(o,d,RE);if(g.x>0.&&g.x<1e8)t=min(t,g.x);float mu=dot(d,s),pr=3./(16.*PI)*(1.+mu*mu),g_=.78,pm=3./(8.*PI)*((1.-g_*g_)*(1.+mu*mu))/((2.+g_*g_)*pow(1.+g_*g_-2.*g_*mu,1.5));
 vec3 R=vec3(0.),M=vec3(0.),ms=vec3(0.);float or_=0.,om=0.,oo=0.;for(int i=0;i<30;i++){float a0=float(i)/30.,a1=float(i+1)/30.;a0*=a0*a0;a1*=a1*a1;float dt=(a1-a0)*t;vec3 p=o+d*(a0+a1)*.5*t;float h=length(p)-RE;float hr=exp(-h/8e3)*dt,hm=exp(-h/1200.)*dt,ho=max(0.,1.-abs(h-25e3)/15e3)*dt;or_+=hr;om+=hm;oo+=ho;
  float lt=rs(p,s,RA).y/6.,lr=0.,lm=0.,lo=0.;for(int j=0;j<6;j++){vec3 q=p+s*(float(j)+.5)*lt;float k=max(length(q)-RE,-200.);lr+=exp(-k/8e3)*lt;lm+=exp(-k/1200.)*lt;lo+=max(0.,1.-abs(k-25e3)/15e3)*lt;}
  vec2 e=rs(p,s,RE);float shd=e.x>0.&&e.x<1e8?0.:1.;vec3 tr=exp(-(BR*(or_+lr)+BM*1.1*(om+lm)+BO*(oo+lo)));R+=tr*hr*shd;M+=tr*hm*shd;ms+=exp(-(BR*or_+BM*om)*.55)*(hr*BR+hm*BM*.7)*exp(-BR*lr*.35)*shd;}
 vec3 c=20.*(R*BR*pr+M*BM*pm)+ms*1.05*smoothstep(-.08,.35,s.y);return c;}
`;
export class Sky {
  constructor(renderer) {
    this.r = renderer; this.lut = RT(256, 160, { wrapS: THREE.RepeatWrapping });
    this.latm = new Pass(`#define PI 3.14159265\nuniform vec3 s;uniform float ov;${ATM}void main(){float az=vUv.x*2.*PI;float y=vUv.y*2.-1.;y=sign(y)*y*y;float c=sqrt(max(0.,1.-y*y));vec3 d=vec3(cos(az)*c,max(y,-.02),sin(az)*c);vec3 col=scatter(normalize(d),s);float l=dot(col,vec3(.3,.5,.2));col=mix(col,vec3(l)*vec3(.86,.93,1.)*.62,ov);gl_FragColor=vec4(col,1.);}`, { s: v(new V3()), ov: v(0) });
    this.u = { lut: v(this.lut.texture), sd: v(new V3()), md: v(new V3()), sc: v(new V3()), night: v(0), cov: v(.5), t: v(0), env: v(0), ov: v(0), flash: v(0), mz: v(.024), gl: v(new V3(1, .45, .3)) };
    const frag = /* glsl */`#define PI 3.14159265
varying vec3 vD;uniform sampler2D lut;uniform vec3 sd,md,sc,gl;uniform float night,cov,t,env,ov,flash,mz;${NOISE}
vec3 L(vec3 d){float y=sign(d.y)*sqrt(abs(d.y));return texture2D(lut,vec2(atan(d.z,d.x)/(2.*PI),y*.5+.5)).rgb;}
float cl(vec2 p){float a=fbm(p),b=fbm(p*2.7+vec2(t*.004,3.));return a*.72+b*.33;}
void main(){vec3 d=normalize(vD);vec3 u=vec3(d.x,max(d.y,.002),d.z);u=normalize(u);vec3 c=L(u);
 float hz=exp(-max(d.y,0.)*7.);vec3 nc=mix(vec3(.0035,.006,.017),vec3(.016,.02,.045),exp(-max(d.y,0.)*3.))+gl*.05*hz*hz;c+=nc*night;
 if(env<.5){vec2 q=vec2(atan(d.z,d.x)*140.,asin(clamp(d.y,-1.,1.))*140.);vec3 h=h32(floor(q));vec2 f=fract(q)-.5-(h.xy-.5)*.7;float st=smoothstep(.10,.0,length(f))*step(.965,h.z)*(.4+.6*sin(t*2.+h.x*80.));c+=st*night*smoothstep(.02,.3,d.y)*.55*vec3(.85,.92,1.);}
 float mu=dot(d,sd);float disc=smoothstep(.99994,.99997,mu);if(env<.5)c+=sc*disc*60.*step(0.,d.y);c+=sc*pow(max(mu,0.),900.)*1.2;
 vec3 mm=d-md*dot(d,md);float md_=length(mm);if(dot(d,md)>0.){float m=smoothstep(mz,mz*.985-.0011,md_);float tx=.72+.38*fbm(d.xz*90.+d.y*60.);float hz2=smoothstep(.03,.12,mz);if(hz2>0.){vec3 mr=normalize(vec3(md.z,0.,-md.x)),mu=cross(md,mr);vec2 q=vec2(dot(mm,mr),dot(mm,mu))/mz;float qz=sqrt(max(0.,1.-dot(q,q)));vec2 s=q/(.45+.55*qz)*1.0;float ma=smoothstep(.36,.66,fbm(s*1.5+3.7)*.75+fbm(s*4.+1.)*.28);float cr=0.;for(int i=0;i<3;i++){float f=3.+float(i)*4.5;vec2 g=s*f+float(i)*9.,id=floor(g);vec3 h=h32(id);vec2 o=fract(g)-.5-(h.xy-.5)*.5;float R=.10+.26*h.z*h.z,l=length(o)/R,e=dot(o/R,vec2(-.75,.66));cr+=(-e*.42*smoothstep(1.04,.72,l)*smoothstep(.05,.7,l)+e*.20*smoothstep(1.55,1.1,l)*smoothstep(.92,1.08,l)-.07*smoothstep(1.,.6,l))*(1.-float(i)*.2);}cr+=(fbm(s*7.+vec2(.05,-.04))-fbm(s*7.-vec2(.05,-.04)))*.9;float big=mix(.92,.36,ma)+cr*.8+(fbm(s*13.)-.5)*.18;tx=mix(tx,big*(.22+.78*pow(qz,.5)),hz2);}c=mix(c,vec3(0.),m*hz2*night);c+=(m*tx*vec3(1.,.96,.88)*mix(1.1,.62,hz2)+exp(-max(md_-mz+.024,0.)*mix(26.,9.,hz2))*vec3(.10,.12,.17)*mix(1.,.62,hz2)*(1.-m*hz2))*night*smoothstep(-.02,.05,d.y);}
 if(d.y>.005){vec2 p=d.xz/(d.y+.11)*.95+vec2(t*.0035,t*.0012);float n=cl(p);float k=mix(.66,.30,cov);float a=smoothstep(k,k+.26,n);float dn=smoothstep(k,k+.55,n);vec2 so=sd.xz*.10;float s2=smoothstep(k,k+.5,cl(p+so));float sh=exp(-s2*2.3);
  vec3 sun=sc*(.16+.95*sh)*(1.+2.2*pow(max(mu,0.),10.)*(1.-dn));vec3 am=L(vec3(0.,1.,0.))*1.25+L(normalize(vec3(-sd.x,.12,-sd.z)))*.45+vec3(.012,.014,.028)*night+gl*.035*night;vec3 cc=sun*.55+am*(1.-.45*dn);cc=mix(cc,vec3(dot(cc,vec3(.33)))*.8,ov*.7);cc+=flash*vec3(.8,.9,1.2)*dn;
  float fade=smoothstep(.01,.16,d.y);c=mix(c,cc,a*fade*.94);}
 c+=flash*vec3(.05,.06,.09);
 if(env>.5){float az=atan(d.z,d.x);float b=h12(vec2(floor(az*22.),3.)),b2=h12(vec2(floor(az*9.),7.));float sk=.05+.13*b*b2;vec3 gc=mix(L(normalize(vec3(d.x,.05,d.z)))*.16+vec3(.004)*night,vec3(0.),0.);if(d.y<sk)c=gc*1.2+night*step(.72,h12(floor(vec2(az*160.,d.y*120.))))*vec3(.22,.15,.08);if(d.y<0.)c=mix(gc,L(vec3(0.,1.,0.))*.10+sc*.05*max(sd.y,0.)+vec3(.05,.035,.022)*night*.5,smoothstep(0.,-.25,d.y));}
 gl_FragColor=vec4(max(c,0.),1.);}`;
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: this.u, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: frag });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.layers.enableAll();
    const em = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: this.mat.vertexShader, fragmentShader: frag, uniforms: { ...this.u, env: v(1) } }); this.envScene = new THREE.Scene(); const d2 = new THREE.Mesh(this.dome.geometry, em); d2.frustumCulled = false; this.envScene.add(d2); this.pm = new THREE.PMREMGenerator(renderer); this.last = new V3(9, 9, 9); this.lastOv = -1;
    this.sunCol = new V3();
  }
  static sunColor(y, o) { const m = 1 / (Math.max(y, 0) + .15 * Math.pow(93.885 - Math.acos(Math.min(1, Math.max(y, -.06))) * 57.2958, -1.253) || 1e-3); const am = Math.min(Math.max(m, 1), 40); return o.set(Math.exp(-.052 * am), Math.exp(-.118 * am), Math.exp(-.265 * am)); }
  update(sunDir, moonDir, night, cov, ov, t, flash, scene) {
    const u = this.u; u.sd.value.copy(sunDir); u.md.value.copy(moonDir); u.night.value = night; u.cov.value = cov; u.ov.value = ov; u.t.value = t; u.flash.value = flash; Sky.sunColor(sunDir.y, u.sc.value).multiplyScalar(4.2 * THREE.MathUtils.smoothstep(sunDir.y, -.09, .04) * (1 - ov * .8));
    if (this.last.distanceTo(sunDir) > .010 || Math.abs(this.lastOv - ov) > .03) {
      this.last.copy(sunDir); this.lastOv = ov; this.latm.u.s.value.copy(sunDir); this.latm.u.ov.value = ov; const old = this.r.getRenderTarget(); this.latm.draw(this.r, this.lut);
      const e = this.pm.fromScene(this.envScene, 0, .1, 10); if (this.env) this.env.dispose(); this.env = e; scene.environment = e.texture; this.r.setRenderTarget(old);
    }
  }
}
// ------------------------------------------------------------------ planar road reflection
export class Mirror {
  constructor() { this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(1); this.cam.layers.enable(3); this.rt = null; }
  size(w, h) { this.rt?.dispose(); this.rt = RT(w, h, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.uReflTex.value = this.rt.texture; }
  render(r, scene, cam) {
    const c = this.cam, p = cam.getWorldPosition(new V3()), q = new THREE.Matrix4().extractRotation(cam.matrixWorld), n = new V3(0, 1, 0), look = new V3(0, 0, -1).applyMatrix4(q).add(p), up = new V3(0, 1, 0).applyMatrix4(q).reflect(n);
    c.position.set(p.x, -p.y, p.z); c.up.copy(up); look.y *= -1; c.lookAt(look); c.fov = cam.fov; c.aspect = cam.aspect; c.near = .2; c.far = 1500; c.updateProjectionMatrix(); c.updateMatrixWorld();
    U.uReflMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const on = U.uReflOn.value; U.uReflOn.value = 0; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); U.uReflOn.value = on;
  }
}
// ------------------------------------------------------------------ post chain
const DEPTH = /* glsl */`uniform sampler2D tD;uniform mat4 iP;uniform vec2 px;vec3 vp(vec2 u){float z=texture2D(tD,u).r;vec4 q=iP*vec4(vec3(u,z)*2.-1.,1.);return q.xyz/q.w;}`;
export class Post {
  constructor(r) {
    this.r = r; this.prev = new THREE.Matrix4(); this.first = true;
    this.ao = new Pass(/* glsl */`${DEPTH}uniform mat4 P;uniform float fr;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){float z0=texture2D(tD,vUv).r;if(z0>=.99999){gl_FragColor=vec4(1.,1e4,0.,1.);return;}vec3 p=vp(vUv);vec3 r=vp(vUv+vec2(px.x,0.))-p,l=p-vp(vUv-vec2(px.x,0.)),u=vp(vUv+vec2(0.,px.y))-p,d=p-vp(vUv-vec2(0.,px.y));vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));
 float R=1.6,rp=clamp(R*P[1][1]*.5/-p.z,px.y*4.,.18);float a0=ign(gl_FragCoord.xy)*6.2831,j=ign(gl_FragCoord.xy+17.);float o=0.;
 for(int i=0;i<4;i++){float a=a0+float(i)*1.5708;vec2 dr=vec2(cos(a)*px.x/px.y,sin(a))*rp;float h=.12;for(int k=0;k<4;k++){float s=(float(k)+j+.15)/4.;vec3 q=vp(vUv+dr*s*s)-p;float ds=length(q);float c=dot(q,n)/max(ds,.001);float w=1.-smoothstep(R*.4,R,ds);h=max(h,mix(h,c,w));}o+=h-.12;}
 gl_FragColor=vec4(mix(clamp(1.-o/4.*1.35,0.,1.),1.,smoothstep(45.,130.,-p.z)),-p.z,0.,1.);}`, { tD: v(null), iP: v(null), px: v(new V2()), P: v(null), fr: v(0) });
    this.aob = new Pass(/* glsl */`uniform sampler2D t;uniform vec2 d;void main(){vec2 c=texture2D(t,vUv).rg;float s=c.r,w=1.;for(int i=-3;i<=3;i++){if(i==0)continue;vec2 q=texture2D(t,vUv+d*float(i)).rg;float k=exp(-abs(q.g-c.g)*3./(1.+c.g*.06))*exp(-float(i*i)*.12);s+=q.r*k;w+=k;}gl_FragColor=vec4(s/w,c.g,0.,1.);}`, { t: v(null), d: v(new V2()) });
    this.comb = new Pass(/* glsl */`uniform sampler2D t,tA,tS;uniform float aoK,shK;uniform vec3 sc;void main(){vec4 c=texture2D(t,vUv);float a=mix(1.,texture2D(tA,vUv).r,aoK);float l=dot(c.rgb,vec3(.3,.6,.1));a=mix(a,1.,smoothstep(1.2,5.,l));gl_FragColor=vec4(min(c.rgb,vec3(600.))*mix(vec3(a),pow(vec3(a),vec3(1.,1.12,1.2)),.5)+texture2D(tS,vUv).rgb*sc*shK,c.a);}`, { t: v(null), tA: v(null), tS: v(null), aoK: v(1), shK: v(0), sc: v(new V3()) });
    this.shaft = new Pass(/* glsl */`uniform sampler2D tD;uniform vec2 s;uniform float asp;void main(){vec2 d=(s-vUv)/28.;vec2 u=vUv;float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));u+=d*j;float a=0.,w=1.;for(int i=0;i<28;i++){float z=texture2D(tD,clamp(u,0.,1.)).r;vec2 q=(u-s)*vec2(asp,1.);a+=step(.99999,z)*w*exp(-dot(q,q)*9.);w*=.955;u+=d;}vec2 e=(vUv-s)*vec2(asp,1.);gl_FragColor=vec4(vec3(a/14.)*exp(-dot(e,e)*1.6),1.);}`, { tD: v(null), s: v(new V2()), asp: v(1) });
    this.mb = new Pass(/* glsl */`uniform sampler2D t,tD;uniform mat4 iVP,pVP,VP;uniform float k,asp,wn;uniform vec2 px;uniform vec3 eye;uniform vec4 wc[4],wa[4];
void main(){vec4 c=texture2D(t,vUv);float z=texture2D(tD,vUv).r;vec4 w=iVP*vec4(vec3(vUv,z)*2.-1.,1.);w/=w.w;float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5;
 if(wn>.5&&c.a<.02)for(int i=0;i<4;i++){vec3 q=w.xyz-wc[i].xyz,n=wa[i].xyz;float h=dot(q,n);q-=n*h;float r=length(q),R=wc[i].w,an=wa[i].w;if(r<R*1.01&&abs(h)<.17&&abs(an)>.03){vec3 s=c.rgb,b=cross(n,q);float m=1.;for(int e=-7;e<=7;e++){if(e==0)continue;float a=an*(float(e)+j)/15.;vec3 p=wc[i].xyz+n*h+q*cos(a)+b*sin(a);vec4 g=VP*vec4(p,1.);vec4 x=texture2D(t,g.xy/g.w*.5+.5);float o=step(x.a,.02);s+=min(x.rgb,vec3(30.))*o;m+=o;}gl_FragColor=vec4(s/m,c.a);return;}}
 vec4 q=pVP*w;vec2 vl=(vUv-(q.xy/q.w*.5+.5))*k;vl*=c.a;float l=length(vl*vec2(asp,1.));vl*=min(1.,.05/max(l,1e-5));if(l<px.y*.8){gl_FragColor=c;return;}vec3 s=c.rgb;float n=1.;for(int i=-5;i<=5;i++){if(i==0)continue;vec4 g=texture2D(t,vUv+vl*(float(i)+j)/10.);s+=g.rgb*g.a;n+=g.a;}gl_FragColor=vec4(s/n,c.a);}`, { t: v(null), tD: v(null), iVP: v(new THREE.Matrix4()), VP: v(new THREE.Matrix4()), pVP: v(this.prev), k: v(.5), asp: v(1), wn: v(0), px: v(new V2()), eye: v(new V3()), wc: v([0, 1, 2, 3].map(() => new THREE.Vector4())), wa: v([0, 1, 2, 3].map(() => new THREE.Vector4())) });
    // depth of field: a golden-angle disc, where each sample only spreads as far as its own blur
    this.dof = new Pass(/* glsl */`${DEPTH}uniform sampler2D t;uniform float f,k,mx,asp;float cz(vec2 u){return -vp(u).z;}float co(float z){return clamp(abs(1./f-1./z)*k,0.,mx);}
void main(){vec4 c=texture2D(t,vUv);float z=cz(vUv),cc=co(z);float a0=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;vec3 s=c.rgb;float n=1.;for(int i=1;i<=44;i++){float r=sqrt(float(i)/44.)*mx,a=float(i)*2.39996+a0;vec2 u=vUv+vec2(cos(a)/asp,sin(a))*r;vec4 q=texture2D(t,u);float sz=cz(u),sc=co(sz);if(sz>z)sc=min(sc,cc*1.6);float m=smoothstep(r-mx*.08,r+mx*.08,sc);vec3 g=min(q.rgb,vec3(40.));s+=mix(s/n,g,m);n+=1.;}gl_FragColor=vec4(s/n,c.a);}`, { tD: v(null), iP: v(null), t: v(null), f: v(6), k: v(0), mx: v(.02), asp: v(1) });
    this.down = new Pass(/* glsl */`uniform sampler2D t;uniform vec2 px;uniform float f;vec3 S(vec2 o){vec3 c=texture2D(t,vUv+o*px).rgb;if(f>.5){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-.9)/max(l,.001);c=min(c,vec3(24.));c/=1.+dot(c,vec3(.25));}return c;}void main(){vec3 a=S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1));vec3 b=S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,2))+S(vec2(0,-2));vec3 e=S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2));gl_FragColor=vec4(a*.125+b*.0625+e*.03125+S(vec2(0))*.125,1.);}`, { t: v(null), px: v(new V2()), f: v(0) });
    this.up = new Pass(/* glsl */`uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 s=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){float w=(x==0?2.:1.)*(y==0?2.:1.)/16.;s+=texture2D(t,vUv+vec2(x,y)*px).rgb*w;}gl_FragColor=vec4(texture2D(b,vUv).rgb+s*k,1.);}`, { t: v(null), b: v(null), px: v(new V2()), k: v(.8) });
    this.lum = new Pass(/* glsl */`uniform sampler2D t,p;uniform float k,time;void main(){float s=0.,w=0.;for(int y=0;y<10;y++)for(int x=0;x<14;x++){vec2 u=(vec2(float(x),float(y))+fract(vec2(.754,.569)*time))/vec2(14.,10.);float g=1.-.55*length(u-.5);vec3 c=min(texture2D(t,u).rgb,vec3(12.));s+=log(dot(c,vec3(.21,.72,.07))+.004)*g;w+=g;}gl_FragColor=vec4(mix(texture2D(p,vec2(.5)).r,s/w,k),0.,0.,1.);}`, { t: v(null), p: v(null), k: v(1), time: v(0) }); this.l1 = RT(1, 1); this.l2 = RT(1, 1);
    this.fin = new Pass(/* glsl */`uniform sampler2D t,tB,tL;uniform vec2 px;uniform float key,ex,bl,time,rain,sat,vig,fade,dmg,asp,boost;uniform vec3 tint;${NOISE}
vec3 aces(vec3 c){const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=a*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(b*c,0.,1.);}
vec2 drops(vec2 u,float s,float th){vec2 g=u*vec2(asp,1.)*s;g.y+=time*.0;vec2 i=floor(g);vec3 h=h32(i);float lf=fract(time*(.10+.2*h.z)+h.x*9.);vec2 f=fract(g)-.5-(h.xy-.5)*.6;f.y+=lf*lf*.35;float r=.16*h.z*(1.-lf)*step(th,h.x);float d=length(f*vec2(1.,.8));return f*smoothstep(r,r*.35,d)*step(.02,r);}
void main(){vec2 u=vUv;if(rain>.02){vec2 o=drops(u,9.,1.-.34*rain)*.5+drops(u+3.1,17.,1.-.3*rain)*.22;u-=o*.32;}
 vec2 c=u-.5;float r2=dot(c,c);vec2 ca=c*r2*(.0055+boost*.022);vec3 x=vec3(texture2D(t,u-ca).r,texture2D(t,u).g,texture2D(t,u+ca).b);
 vec3 n=texture2D(t,u+vec2(0.,px.y)).rgb+texture2D(t,u-vec2(0.,px.y)).rgb+texture2D(t,u+vec2(px.x,0.)).rgb+texture2D(t,u-vec2(px.x,0.)).rgb;vec3 sh=x*(1.+.9)-n*.225;x=mix(x,clamp(sh,x*.6,x*1.5),.5);
 x+=texture2D(tB,u).rgb*bl;float av=exp(texture2D(tL,vec2(.5)).r)*ex;x*=ex*tint*clamp(pow(key/max(av,.001),.72),.62,2.4);float l=dot(x,vec3(.2126,.7152,.0722));x=max(mix(vec3(l),x,sat),0.);x=aces(x*1.12);x=pow(x,vec3(1./2.2));
 x=mix(x,x*x*(3.-2.*x),.22);float lm=dot(x,vec3(.3,.6,.1));x+=mix(vec3(-.006,.004,.014),vec3(.012,.004,-.012),lm);x*=1.-vig*smoothstep(.12,.72,r2*1.5);
 x+=(h12(gl_FragCoord.xy+fract(time)*311.)-.5)*.022;x=mix(x,vec3(x.r*.8+.1,x.gb*.35),dmg*smoothstep(.05,.45,r2));gl_FragColor=vec4(x*fade,1.);}`, { t: v(null), tB: v(null), tL: v(null), key: v(.2), px: v(new V2()), ex: v(1), bl: v(.1), time: v(0), rain: v(0), sat: v(1.12), vig: v(.32), fade: v(1), dmg: v(0), asp: v(1), boost: v(0), tint: v(new V3(1, 1, 1)) });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true; this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
  }
  size(w, h, q) {
    this.w = w; this.h = h; this.q = q;[this.sc, this.A, this.B, this.a1, this.a2, this.sf, ...(this.bl || [])].forEach((t) => t?.dispose());
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type); dt.format = THREE.DepthStencilFormat; this.sc = RT(w, h, { depthBuffer: true, stencilBuffer: true, samples: q.msaa, depthTexture: dt });
    this.A = RT(w, h); this.B = RT(w, h); this.a1 = RT(w / 2, h / 2); this.a2 = RT(w / 2, h / 2); this.sf = RT(w / 4, h / 4); this.bl = []; for (let i = 1; i < 7; i++) this.bl.push(RT(w >> i, h >> i)); this.bu = this.bl.slice(0, 5).map((t) => RT(t.width, t.height)); this.first = true;
  }
  render(cam, dt, S) {
    const r = this.r, D = this.sc.depthTexture, w = this.w, h = this.h; let ao = this.white, sf = this.black;
    if (this.q.ao) { const u = this.ao.u; u.tD.value = D; u.iP.value = cam.projectionMatrixInverse; u.P.value = cam.projectionMatrix; u.px.value.set(2 / w, 2 / h); this.ao.draw(r, this.a1); const b = this.aob.u; b.t.value = this.a1.texture; b.d.value.set(2 / w, 0); this.aob.draw(r, this.a2); b.t.value = this.a2.texture; b.d.value.set(0, 2 / h); this.aob.draw(r, this.a1); ao = this.a1.texture; }
    const sp = S.sunDir.clone().multiplyScalar(1e4).add(cam.position).project(cam); const fr = S.shaft * (sp.z < 1 && S.sunDir.dot(cam.getWorldDirection(new V3())) > 0 ? 1 : 0) * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(sp.x), Math.abs(sp.y)) - .7) * 1.4);
    if (fr > .01 && this.q.shafts) { const u = this.shaft.u; u.tD.value = D; u.s.value.set(sp.x * .5 + .5, sp.y * .5 + .5); u.asp.value = w / h; this.shaft.draw(r, this.sf); sf = this.sf.texture; }
    { const u = this.comb.u; u.t.value = this.sc.texture; u.tA.value = ao; u.tS.value = sf; u.shK.value = fr; u.sc.value.copy(S.sunCol); this.comb.draw(r, this.A); }
    let src = this.A, out = this.B; if (S.cut) this.first = true; const kd = (S.dof || 0) * cam.projectionMatrix.elements[5] * .052; this.dk = S.cut ? kd : (this.dk || 0) + (kd - (this.dk || 0)) * Math.min(1, dt * 6); if (this.dk > .002) { const u = this.dof.u; u.tD.value = D; u.iP.value = cam.projectionMatrixInverse; u.t.value = this.A.texture; u.f.value = Math.max(.4, S.focus); u.k.value = this.dk; u.mx.value = .017; u.asp.value = w / h; this.dof.draw(r, this.B); src = this.B; out = this.A; }
    const vpm = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.q.blur && S.blur > 0 && (!this.first || S.wheels)) { const u = this.mb.u, W = S.wheels; if (this.first) this.prev.copy(vpm); u.VP.value.copy(vpm); u.wn.value = W ? 1 : 0; if (W) W.forEach((o, i) => { u.wc.value[i].set(o.c.x, o.c.y, o.c.z, o.r); u.wa.value[i].set(o.n.x, o.n.y, o.n.z, Math.max(-1.7, Math.min(1.7, o.w * (S.dt || 0) * S.blur * 1.15))); }); u.t.value = src.texture; u.tD.value = D; u.iVP.value.copy(vpm).invert(); u.k.value = S.blur * Math.min(1.5, .0166 / Math.max(dt, .004)); u.asp.value = w / h; u.px.value.set(1 / w, 1 / h); this.mb.draw(r, out); src = out; if (S.hq) { const o2 = out === this.B ? this.A : this.B; u.t.value = src.texture; u.k.value *= .13; u.wn.value = 0; this.mb.draw(r, o2); src = o2; } } this.prev.copy(vpm); this.first = false;
    let t = src.texture, pw = w, ph = h; this.bl.forEach((b, i) => { const u = this.down.u; u.t.value = t; u.px.value.set(1 / pw, 1 / ph); u.f.value = i ? 0 : 1; this.down.draw(r, b); t = b.texture; pw = b.width; ph = b.height; });
    for (let i = 4; i >= 0; i--) { const u = this.up.u; u.t.value = t; u.b.value = this.bl[i].texture; u.px.value.set(1 / pw, 1 / ph); u.k.value = .92; this.up.draw(r, this.bu[i]); t = this.bu[i].texture; pw = this.bu[i].width; ph = this.bu[i].height; }
    { const u = this.lum.u; u.t.value = src.texture; u.p.value = this.l1.texture; u.k.value = this.lk ? 1 - Math.exp(-dt * 1.6) : 1; this.lk = !S.cut; u.time.value = S.time % 100; this.lum.draw(r, this.l2);[this.l1, this.l2] = [this.l2, this.l1]; }
    const u = this.fin.u; u.tL.value = this.l1.texture; u.key.value = S.key; u.t.value = src.texture; u.tB.value = t; u.px.value.set(1 / w, 1 / h); u.ex.value = S.exposure; u.bl.value = S.bloom; u.time.value = S.time % 1000; u.rain.value = S.lensRain; u.asp.value = w / h; u.fade.value = S.fade; u.dmg.value = S.dmg; u.boost.value = S.boost; u.sat.value = S.sat; u.tint.value.copy(S.tint); this.fin.draw(r, null);
  }
}
