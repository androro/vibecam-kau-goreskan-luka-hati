// Deploy only the client assets; keep tests and the local server out of dist.
import {rm, mkdir, cp} from 'node:fs/promises';
const root = new URL('./', import.meta.url);
const dist = new URL('dist/', root);
await rm(dist, {recursive: true, force: true});
await mkdir(dist, {recursive: true});
for (const name of ['index.html', 'styles.css', 'favicon.svg', 'src', 'assets']) {
  await cp(new URL(name, root), new URL(name, dist), {recursive: true});
}
console.log('Static site ready: dist/index.html');
