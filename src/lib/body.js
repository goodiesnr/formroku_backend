import { HTTPException } from 'hono/http-exception';

// Accepts JSON, urlencoded and multipart (file fields are ignored).
export async function readBody(c) {
  const type = (c.req.header('Content-Type') || '').toLowerCase();

  if (type.includes('application/json')) {
    let body;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: 'Invalid JSON' });
    }
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  }

  if (type.includes('form')) {
    const parsed = await c.req.parseBody({ all: true });
    const entries = Object.entries(parsed)
      .map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => typeof x === 'string') : v])
      .filter(([, v]) => typeof v === 'string' || (Array.isArray(v) && v.length));
    return Object.fromEntries(entries);
  }

  return {};
}
