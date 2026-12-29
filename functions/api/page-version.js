import revisions from '../../page-revisions.json';

export function onRequestGet({request}) {
  const view = new URL(request.url).searchParams.get('view');
  const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'};
  if (!Object.prototype.hasOwnProperty.call(revisions, view)) return new Response(null, {status:404, headers});
  return Response.json({page:revisions[view]}, {headers});
}
