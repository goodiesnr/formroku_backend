import { Hono } from 'hono';
import { Polar } from '@polar-sh/sdk';

const checkout = new Hono();

// GET /api/checkout?products=ID&products=ID2&customerId=...&metadata={...}
checkout.get('/', async (c) => {
  const products = c.req.queries('products') ?? [];
  if (!products.length) return c.json({ error: 'Missing products in query params' }, 400);

  let metadata;
  const raw = c.req.query('metadata');
  if (raw) {
    try {
      metadata = JSON.parse(raw);
    } catch {
      console.error('Failed to parse metadata JSON');
    }
  }

  const polar = new Polar({ accessToken: c.env.POLAR_ACCESS_TOKEN, server: c.env.POLAR_SERVER });
  let successUrl;
  if (c.env.SUCCESS_URL) {
    const url = new URL(c.env.SUCCESS_URL);
    url.searchParams.set('checkoutId', '{CHECKOUT_ID}');
    successUrl = decodeURI(url.toString());
  }

  const result = await polar.checkouts.create({
    products,
    successUrl,
    customerId: c.req.query('customerId'),
    metadata,
  });
  const redirect = new URL(result.url);
  redirect.searchParams.set('theme', 'dark');
  return c.redirect(redirect.toString());
});

export default checkout;
