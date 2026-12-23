// Downloads the raw CC0 source assets (Poly Haven + ambientCG) into a cache folder.
// usage: node tools/fetch-assets.mjs <rawDir>
import fs from 'fs';
import path from 'path';
import { TEXTURES, MODELS, HDRIS, LEAVES } from './asset-list.mjs';

const RAW = process.argv[2] || './raw';
const UA = { 'User-Agent': 'asset-fetcher/1.0' };
let done = 0, bytes = 0, failed = [];

async function get(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return true;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(r.status);
      const b = Buffer.from(await r.arrayBuffer());
      fs.writeFileSync(dest, b); bytes += b.length; done++;
      return true;
    } catch (e) { if (i === 2) { failed.push(url + ' ' + e.message); return false; } }
  }
}
const api = async id => (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();

const jobs = [];
for (const id of Object.values(TEXTURES).map(t => t.id)) jobs.push(async () => {
  const f = await api(id), d = `${RAW}/tex/${id}`;
  const pick = (...ks) => { for (const k of ks) { const key = Object.keys(f).find(x => x.toLowerCase() === k); if (key && f[key]['1k']) return f[key]['1k'].jpg?.url || f[key]['1k'].png?.url; } };
  const diff = pick('diffuse', 'diff', 'col', 'col_1', 'col_01', 'coll1', 'diff_png');
  const nor = pick('nor_gl'), rough = pick('rough'), ao = pick('ao'), arm = pick('arm'), metal = pick('metal');
  if (!diff || !nor) failed.push(id + ' maps: ' + Object.keys(f).join(','));
  await Promise.all([
    diff && get(diff, `${d}/diff.jpg`), nor && get(nor, `${d}/nor.jpg`),
    rough && get(rough, `${d}/rough.jpg`), ao && get(ao, `${d}/ao.jpg`), !rough && arm && get(arm, `${d}/arm.jpg`), metal && get(metal, `${d}/metal.jpg`)]);
});
for (const { id, plant } of Object.values(MODELS)) jobs.push(async () => {
  const f = await api(id), g = f.gltf['1k'].gltf, d = `${RAW}/model/${id}`;
  if (plant) { const a = f.Alpha?.['1k'] || f.Mask?.['1k']; if (a) await get((a.jpg || a.png).url, `${d}/alpha.img`); else failed.push(id + ' no alpha'); }
  await Promise.all([get(g.url, `${d}/model.gltf`), ...Object.entries(g.include).map(([p, v]) => get(v.url, `${d}/${p}`))]);
});
for (const id of Object.values(HDRIS)) jobs.push(async () => { const f = await api(id); await get(f.hdri['1k'].hdr.url, `${RAW}/hdri/${id}.hdr`); });
for (const id of Object.values(LEAVES)) jobs.push(() => get(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, `${RAW}/leaf/${id}.zip`));

let i = 0;
await Promise.all(Array.from({ length: 10 }, async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { failed.push(String(e)); } } }));
console.log(`files ${done}, ${(bytes / 1e6).toFixed(1)} MB`, failed.length ? 'FAILED:\n' + failed.join('\n') : 'all ok');
