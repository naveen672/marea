// Loads the compact .bin models made by tools/build-models.mjs
import * as THREE from 'three';
const texLoader = new THREE.TextureLoader(), texCache = new Map();
// All textures travel in one file; hand out blob URLs from it.
let pack; export const packProg = { f: null };
async function bytes(r) {
  if (!r.body) return r.arrayBuffer(); const rd = r.body.getReader(), L = [], all = +r.headers.get('content-length') || 17.7e6; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; L.push(value); n += value.length; packProg.f?.(Math.min(1, n / all)); }
  return new Blob(L).arrayBuffer();
}
export async function texURL(file) {
  pack = pack || fetch('assets/tex.pack.bin').then((r) => { if (!r.ok) throw new Error('textures ' + r.status); return bytes(r); }).then((b) => { const n = new DataView(b).getUint32(0, true); return { b, base: 4 + n, ix: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) }; });
  const { b, base, ix } = await pack, e = ix[file]; if (!e) throw new Error('texture ' + file);
  return URL.createObjectURL(new Blob([new Uint8Array(b, base + e[0], e[1])], { type: 'image/webp' }));
}
export function loadTex(file, srgb) {
  const k = file + (srgb ? '#c' : '');
  if (!texCache.has(k)) texCache.set(k, texURL(file).then((url) => new Promise((ok) => texLoader.load(url, (t) => { URL.revokeObjectURL(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    ok(t);
  }, undefined, () => { console.warn('texture missing', file); ok(null); }))));
  return texCache.get(k);
}
export async function loadModel(name) {
  const buf = await (await fetch(`assets/models/${name}.bin`)).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), base = 4 + n;
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const parts = await Promise.all(info.parts.map(async (p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, base + p.pos, p.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + p.nor, p.n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, base + p.uv, p.n * 2), 2));
    if (p.col >= 0) g.setAttribute('plain', new THREE.BufferAttribute(new Uint8Array(buf, base + p.col, p.n * 4), 4, true));
    const ix = p.ix.map(([o, c]) => new THREE.BufferAttribute(new (p.i32 ? Uint32Array : Uint16Array)(buf, base + o, c), 1));
    g.setIndex(ix[0]); g.computeBoundingSphere(); g.computeBoundingBox();
    const l = new THREE.BufferGeometry(); for (const k in g.attributes) l.setAttribute(k, g.attributes[k]);
    l.setIndex(ix[1]); l.boundingSphere = g.boundingSphere; l.boundingBox = g.boundingBox;
    const m = p.m || { color: [1, 1, 1, 1], metal: 0, rough: .6, mode: 'OPAQUE', em: [0, 0, 0] };
    const [map, nmap, rmap] = await Promise.all([m.map && loadTex(m.map, true), m.nmap && loadTex(m.nmap), m.rmap && loadTex(m.rmap)]);
    return { role: p.role, wheel: !!p.w, plain: !!p.plain, geo: g, lod: l, m, map, nmap, rmap };
  }));
  return { ...info, parts };
}
