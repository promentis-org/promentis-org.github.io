import * as contact from './contact.js';

const handlers = new Map([
  ['/', []],
  ['/contact', [contact]],
  ['/contact-success', []]
]);

// Completed fingerprints only. Pages attaches an immutable asset set to
// each deployment. Never hold a user request or a D1 result in this cache.
const pageHashes = new WeakMap();
async function digest(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('').slice(0,24);
}

async function fingerprint(assets, origin, view) {
  if (!pageHashes.has(assets)) pageHashes.set(assets, new Map());
  const cache = pageHashes.get(assets);
  if (cache.has(view)) return cache.get(view);
  const files = new Map();
  const pending = [view];
  for (let index = 0; index < pending.length; index++) {
    const file = pending[index];
    // Only approved pages and their own static assets. Never relay request
    // headers, URL parameters, remote URLs or credentials to asset storage.
    const url = new URL(file, origin);
    const response = await assets.fetch(url);
    if (!response.ok) throw Error('Asset unavailable');
    if (file !== view && !/\.(js|css)$/.test(file)) {
      const etag = response.headers.get('ETag');
      if (etag) {
        files.set(file, etag);
        await response.body?.cancel();
      } else files.set(file, await digest(await response.arrayBuffer()));
      continue;
    }
    const body = await response.text();
    files.set(file, await digest(body));
    const pattern = /(?:\b(?:src|href)=["']|\bfrom\s+["']|\burl\(\s*["']?)((?:\/?assets\/|\.\.?\/)[^\s"')?#]+)/g;
    for (const match of body.matchAll(pattern)) {
      const child = new URL(match[1], url);
      if (child.origin === origin && child.pathname.startsWith('/assets/') && !pending.includes(child.pathname)) pending.push(child.pathname);
    }
  }
  const sources = handlers.get(view).flatMap(module => Object.values(module).map(item =>
    typeof item === 'function' ? String(item) : JSON.stringify(item)
  ));
  const hash = await digest(JSON.stringify([[...files], sources]));
  cache.set(view, hash);
  return hash;
}

export async function onRequestGet({request,env}) {
  const {origin, searchParams} = new URL(request.url);
  const view = searchParams.get('view');
  const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'};
  if (!handlers.has(view)) return new Response(null, {status:404, headers});
  try {
    const page = await fingerprint(env.ASSETS, origin, view);
    return Response.json({page}, {headers});
  } catch {
    return new Response(null, {status:503, headers});
  }
}
