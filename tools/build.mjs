// Bundles src/ + assets/ into one self-contained index.html.   usage: node tools/build.mjs [outfile] [--dev] [--split]
// --split is for hosting: the music is written next to the page and fetched when needed, and the loading bar follows the download
// SITE_URL=https://... (with --split) adds the title, picture and address that link previews show
import { build } from 'esbuild';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), dev = args.includes('--dev'), out = path.resolve(root, args.find(a => !a.startsWith('--')) || 'index.html');
const glsl = { // strip comments and indentation from shader template strings
  name: 'glsl', setup(b) { b.onLoad({ filter: /shaders\.js$/ }, a => { let s = fs.readFileSync(a.path, 'utf8'); if (!dev) s = s.replace(/`[^`]*`/g, m => m.replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').replace(/\n /g, '\n')); return { contents: s, loader: 'js' }; }); } };
const r = await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: !dev, format: 'iife', target: 'es2022', write: false, legalComments: 'none', charset: 'utf8', plugins: [glsl], sourcemap: dev ? 'inline' : false, logLevel: 'warning' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), A = path.join(root, 'assets'), font = fs.readFileSync(path.join(A, 'font.woff2')).toString('base64');
fs.mkdirSync(path.dirname(out), { recursive: true });
const split = args.includes('--split'), all = fs.readdirSync(A).filter(f => f !== 'font.woff2').sort(), files = all.filter(f => !split || !f.startsWith('mus_')); if (split) for (const f of all) if (f.startsWith('mus_')) fs.copyFileSync(path.join(A, f), path.join(path.dirname(out), f));
const raw = files.map(f => fs.readFileSync(path.join(A, f)).toString('base64')), total = raw.reduce((a, r) => a + r.length, 0); let sum = 0, mark = 0; // on the web, a tiny script after every 4% moves the bar while the page is still arriving
const blocks = (split ? `<script>window.__dl=f=>{const g=i=>document.getElementById(i);g('lb').style.width=g('la').style.left=(f*60).toFixed(1)+'%'};document.getElementById('lt').textContent='Fetching the worlds';document.getElementById('lp').textContent='About ${Math.round(total * .75 / 1048576)} MB. This can take a minute on a slow connection.'</script>\n` : '') + files.map((f, i) => { sum += raw[i].length; let s = `<script type="text/plain" id="a:${f}">${raw[i]}</script>`; if (split && sum / total > mark + .04) { mark = sum / total; s += `<script>__dl(${mark.toFixed(3)})</script>`; } return s; }).join('\n');
const site = split && process.env.SITE_URL?.replace(/\/*$/, '/'), desc = 'You are one ant. Find the food, then carry it home to the mound through ten miniature worlds. A free 3D platformer that runs in your browser.';
const meta = site ? `<meta name="description" content="${desc}">\n<link rel="canonical" href="${site}">\n<meta property="og:type" content="website">\n<meta property="og:title" content="Formica">\n<meta property="og:description" content="${desc}">\n<meta property="og:url" content="${site}">\n<meta property="og:image" content="${site}cover.jpg">\n<meta name="twitter:card" content="summary_large_image">` : '';

const html = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8').replace(/<meta name="claude:search"[^>]*>/, m => meta || m).replace('/*FONT*/', () => font).replace('<!--ASSETS-->', () => blocks).replace('/*BUNDLE*/', () => js);
fs.writeFileSync(out, html); console.log(`${path.basename(out)}  ${(html.length / 1048576).toFixed(1)} MB  (js ${(js.length / 1024).toFixed(0)} KB, ${files.length} assets)`);
