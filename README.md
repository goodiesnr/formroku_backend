# Formroku API (Hono + Cloudflare Workers + D1)

## Local
    npm install
    cp .dev.vars.example .dev.vars   # fill in values
    npm run db:local
    npm run dev

## Deploy
    npx wrangler d1 create formroku      # put the database_id in wrangler.jsonc
    npm run db:remote
    npx wrangler secret put JWT_SECRET     # reuse the old one to keep sessions valid
    npx wrangler secret put RESEND_API_KEY
    npx wrangler secret put POLAR_ACCESS_TOKEN
    npm run deploy

Use the Workers **Paid** plan: bcrypt password hashing needs more than the Free plan's 10 ms CPU limit.