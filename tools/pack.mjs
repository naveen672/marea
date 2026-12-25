// Packs assets/tex/*.webp into assets/tex.pack: [u32 index length][index JSON][files].
import fs from 'fs';
const R = new URL('../assets/', import.meta.url).pathname, ix = {}, parts = []; let o = 0;
for (const f of fs.readdirSync(R + 'tex').filter((f) => f.endsWith('.webp')).sort()) { const b = fs.readFileSync(R + 'tex/' + f); ix[f] = [o, b.length]; o += b.length; parts.push(b); }
const j = Buffer.from(JSON.stringify(ix)), n = Buffer.alloc(4); n.writeUInt32LE(j.length); fs.writeFileSync(R + 'tex.pack.bin', Buffer.concat([n, j, ...parts])); console.log(parts.length, 'textures', (o / 1e6).toFixed(1), 'MB');
