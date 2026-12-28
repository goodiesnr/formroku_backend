import { cors } from 'hono/cors';

// Anyone may POST to a form endpoint, from any website.
const publicCors = cors({
  origin: '*',
  allowMethods: ['POST', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Accept'],
});

const appCors = cors({
  origin: (origin, c) =>
    c.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).includes(origin) ? origin : null,
  credentials: true,
});

export const corsPolicy = (c, next) => {
  const method = c.req.method === 'OPTIONS'
    ? c.req.header('Access-Control-Request-Method')
    : c.req.method;
  const isPublicSubmit = method === 'POST' && /^\/api\/f\/[^/]+\/?$/.test(c.req.path);
  return (isPublicSubmit ? publicCors : appCors)(c, next);
};
