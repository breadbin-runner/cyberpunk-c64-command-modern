/* Aggregate counter for consenting desktop profiles.
 * Cloudflare receives the client IP for both requests. Only the aggregate
 * is written to KV. The public increment endpoint and non-atomic update
 * make this an estimate. See README.md for client consent and setup.
 */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {...CORS_HEADERS, 'Content-Type': 'application/json'},
  });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {headers: CORS_HEADERS});
    }

    const url = new URL(request.url);

    if (url.pathname === '/count' && request.method === 'GET') {
      const count = Number(await env.INSTALL_COUNT.get('count')) || 0;
      return json({count});
    }

    if (url.pathname === '/increment' && request.method === 'POST') {
      const current = Number(await env.INSTALL_COUNT.get('count')) || 0;
      const next = current + 1;
      await env.INSTALL_COUNT.put('count', String(next));
      return json({count: next});
    }

    return json({error: 'not found'}, 404);
  },
};
