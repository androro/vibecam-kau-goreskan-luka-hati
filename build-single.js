// Build a portable single-file edition from the modular source (no dependencies).
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {SOUNDTRACK_SOURCE} from './src/audio.js';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const names=['gestures','quality','inference-worker','camera','effects','audio','snapshot','diagnostics','app'];
let bundle='const modules = {};\n';
for(const name of names){let code=read(`src/${name}.js`);if(name==='audio'){const mp3=readFileSync(new URL(SOUNDTRACK_SOURCE,import.meta.url)).toString('base64');code=code.replace(/(export const SOUNDTRACK_SOURCE = )['"][^'"]+['"];?/,(_,prefix)=>prefix+JSON.stringify('data:audio/mpeg;base64,'+mp3)+';');}const exported=[];code=code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'".]+)\.js['"];?/g,(_,members,dep)=>`const {${members}} = modules[${JSON.stringify(dep)}];`);code=code.replace(/export\s+(class|function|const)\s+(\w+)/g,(_,type,id)=>{exported.push(id);return `${type} ${id}`;});code=code.replace(/export\s+async\s+function\s+(\w+)/g,(_,id)=>{exported.push(id);return `async function ${id}`;});bundle+=`modules[${JSON.stringify(name)}] = (() => {\n${code}\nreturn {${exported.join(',')}};\n})();\n`;}
const favicon=Buffer.from(read('favicon.svg')).toString('base64');const html=read('index.html').replace('href="favicon.svg"',`href="data:image/svg+xml;base64,${favicon}"`).replace('<link rel="stylesheet" href="styles.css">',`<style>${read('styles.css')}</style>`).replace('<script type="module" src="src/app.js"></script>',()=>`<script type="module">\n${bundle}\n</script>`);
const dest=process.argv[2]||fileURLToPath(new URL('VibeCam.html',import.meta.url));writeFileSync(dest,html);console.log(`Built ${dest}`);
