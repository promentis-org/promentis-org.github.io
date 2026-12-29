// Pages runs this during dependency installation on each Git deployment.
// Keep this script dependency-free. A failed build must leave the last deployment live.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { posix as path } from 'node:path';
import { spawnSync } from 'node:child_process';

const handlers = {'/contact':['contact']};
const files = new Map();
const revisions = Object.create(null);
const digest = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 24);
const write = (name, bytes) => {
  const destination = path.join('public', name);
  mkdirSync(path.dirname(destination), {recursive:true});
  writeFileSync(destination, bytes);
};
const walk = folder => readdirSync(folder, {withFileTypes:true}).flatMap(entry => {
  const name = path.join(folder, entry.name);
  return entry.isDirectory() ? walk(name) : [name];
});

// Fingerprint local script imports, styles, fonts and images transitively.
// URL versions keep browser and edge caches aligned with the new HTML.
function load(name) {
  if (files.has(name)) return files.get(name);
  if (!/^(?:assets|functions)\//.test(name) || name.includes('..')) throw Error('Unknown dependency ' + name);
  let bytes = readFileSync(name);
  const hashes = [];
  if (name.endsWith('.js') || name.endsWith('.css')) {
    if (name.endsWith('.js')) {
      const result = spawnSync(process.execPath, ['--check', name], {windowsHide:true, encoding:'utf8'});
      if (result.status !== 0) throw Error(result.stderr || 'Syntax check failed for ' + name);
    }
    const text = bytes.toString('utf8').replace(/\r\n/g, '\n').replace(
      /(\bfrom\s+['"]|url\(\s*['"]?)((?:\/assets\/|\.\.?\/)[^\s"')?]+)(?:\?[^"')\s]*)?/g,
      (match, prefix, src) => {
        const dependency = path.resolve('/', path.dirname(name), src).slice(1);
        if (dependency === 'page-revisions.json') return match;
        const hash = load(dependency);
        hashes.push(hash);
        return name.startsWith('functions/') ? match : prefix + src + '?v=' + hash;
      });
    bytes = Buffer.from(text);
  }
  if (name.startsWith('assets/')) write(name, bytes);
  const hash = digest(digest(bytes) + hashes.join(''));
  files.set(name, hash);
  return hash;
}
for (const file of walk('assets')) load(file);
for (const file of walk('functions')) if (file.endsWith('.js')) load(file);

for (const file of readdirSync('.').filter(name => name.endsWith('.html'))) {
  const view = file === 'index.html' ? '/' : '/' + file.replace(/\.html$/, '');
  let html = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  if (!/<\/head>/i.test(html) || !/<\/body>/i.test(html)) throw Error('Incomplete page ' + file);
  const controls = '<link rel="stylesheet" href="/assets/page-refresh.css">\n' +
    '<script src="/assets/page-refresh.js" defer data-view="' + view + '" data-revision="PAGE_HASH"></script>\n';
  html = html.replace(/<head[^>]*>/i, tag => tag + '\n' + controls).replace(
    /\b(src|href)="(\/?assets\/[^"?]+)(?:\?[^"]*)?"/g,
    (_, attr, src) => attr + '="' + src + '?v=' + load(src.replace(/^\//,'')) + '"');
  const dependencies = (handlers[view] || []).map(route => load('functions/api/' + route + '.js'));
  revisions[view] = digest(html + dependencies.join(''));
  write(file, html.replace('PAGE_HASH', revisions[view]));
}
writeFileSync('page-revisions.json', JSON.stringify(revisions));
console.log('Validated and built', Object.keys(revisions).length, 'pages.');
