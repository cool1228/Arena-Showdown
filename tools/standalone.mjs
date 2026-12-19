// Run after bundling. Keep binary data out of the JS parser and release each
// base64 payload as soon as GLTFLoader has its bytes.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const binary=p=>readFileSync(p).toString('base64');
const escapeScript=s=>s.replace(/<\/script/gi,'<\\/script');
const models=readdirSync('assets').filter(n=>n.endsWith('.glb'));
const assets=models.map(n=>`<script type="application/octet-stream" id="model-${n}">${binary('assets/'+n)}</script>`);
assets.push(`<script type="application/json" id="animation-data">${escapeScript(read('assets/anims.json'))}</script>`);
// Normalize whitespace in shader template strings emitted by esbuild.
const bundle=read('dist/main.js').replace(/[ \t]+$/gm,'');
writeFileSync('dist/main.js',bundle);
assets.push(`<script type="module">${escapeScript(bundle.replace(/^ +(?=\t)/gm,''))}</script>`);
const html=read('index.html')
  .replace(/url\('(\.\/assets\/fonts\/[^']+)'\)/g,(_,p)=>"url('data:font/woff2;base64,"+binary(p)+"')")
  .replace('<script type="module" src="./dist/main.js"></script>',()=>assets.join('\n'));
writeFileSync('dist/Arena-Showdown.html',html);
console.log('Standalone HTML',models.length,'models',Buffer.byteLength(html),'bytes');
