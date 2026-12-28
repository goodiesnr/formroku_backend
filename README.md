# Formroku API

Formroku is a serverless form backend for account authentication, form management, submission collection, and checkout sessions. It runs on Cloudflare Workers with Hono and uses Cloudflare D1 for persistence.

## Features

- User signup, login, JWT authentication, email verification, and password reset
- Form creation, updating, deletion, ownership checks, and admin access
- Public form submission endpoints with honeypot support
- Submission history, per-form statistics, and email notifications
- Polar checkout session creation
- Cloudflare D1 persistence and XSS sanitization
- CORS allowlisting and a 100 KB request body limit

## Tech stack

- [Hono](https://hono.dev/) — HTTP routing and middleware
- [Cloudflare Workers](https://developers.cloudflare.com/workers/) — serverless runtime
- [Cloudflare D1](https://developers.cloudflare.com/d1/) — SQLite database
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) — local development and deployment
- [bcryptjs](https://www.npmjs.com/package/bcryptjs) — password hashing
- [Resend](https://resend.com/) — transactional email
- [Polar](https://polar.sh/) — checkout sessions

## Prerequisites

- Node.js and npm
- A Cloudflare account
- A Resend API key for email features
- A Polar access token for checkout features

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the local environment template:

   ```bash
   cp .dev.vars.example .dev.vars
   ```

3. Fill in `.dev.vars`, then apply migrations to the local D1 database:

   ```bash
   npm run db:local
   ```

4. Start the Worker:

   ```bash
   npm run dev
   ```

The API will be available from the URL printed by Wrangler, commonly `http://localhost:8787`.

Check it with:

```bash
curl http://localhost:8787/api/ping
```

## Configuration

Set these values in `.dev.vars` for local development or through Wrangler secrets and `wrangler.jsonc` in production.

| Variable | Type | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Secret | Signs and verifies login JWTs. Keep this stable to preserve existing sessions. |
| `RESEND_API_KEY` | Secret | Authenticates requests to the Resend API. |
| `POLAR_ACCESS_TOKEN` | Secret | Authenticates requests to Polar. |
| `ALLOWED_ORIGINS` | Variable | Comma-separated origins allowed by CORS. |
| `RESEND_FROM_EMAIL` | Variable | Sender address used for email notifications. |
| `POLAR_SERVER` | Variable | Polar environment, typically `sandbox` or `production`. |
| `SUCCESS_URL` | Variable | Checkout success URL. `{CHECKOUT_ID}` is replaced with the checkout ID placeholder. |
| `OTP_OVERRIDE_EMAIL` | Optional secret | Sends OTP emails to a test address instead of the account email. |

The D1 database bindings are `DB` and `formroku`; both currently use the database ID configured in `wrangler.jsonc`.

## API overview

All endpoints are prefixed with `/api`.

| Area | Methods | Authentication | Description |
| --- | --- | --- | --- |
| `/api/ping` | `GET` | No | Health check |
| `/api/users/signup` | `POST` | No | Create an account |
| `/api/users/login` | `POST` | No | Log in and receive a JWT |
| `/api/users/sendresetotp` | `POST` | No | Request a password-reset OTP |
| `/api/users/resetpassword` | `POST` | No | Reset a password with an OTP |
| `/api/users/me` | `GET` | Yes | Get the current user |
| `/api/users` | `GET` | Admin | List all users |
| `/api/users/:userId` | `GET`, `PUT`, `DELETE` | Yes | Read, update, or delete a user |
| `/api/users/sendotp` | `POST` | Yes | Send an email-verification OTP |
| `/api/users/verifyemail` | `POST` | Yes | Verify an account with an OTP |
| `/api/forms` | `POST` | Yes | Create a form |
| `/api/forms/my-forms` | `GET` | Yes | List the current user's forms |
| `/api/forms/latest` | `GET` | Yes | Get the latest form for the current user |
| `/api/forms/admin/all` | `GET` | Admin | List every form |
| `/api/forms/:formId` | `GET`, `PUT`, `DELETE` | Yes | Read, update, or delete a form |
| `/api/f/:formId` | `POST` | No | Public submission endpoint |
| `/api/f/form/:formId` | `GET` | Yes | List submissions for a form |
| `/api/f/stats/:formId` | `GET` | Yes | Get submission totals and time-window counts |
| `/api/f/:submissionId` | `GET`, `DELETE` | Yes | Read or delete a submission |
| `/api/checkout` | `GET` | No | Redirect to a Polar checkout |

Send authenticated requests with a bearer token:

```http
Authorization: Bearer <JWT>
```

### Submit a form

An HTML form can post directly to the public endpoint:

```html
<form action="https://your-worker.example/api/f/<FORM_ID>" method="POST">
  <input name="name" />
  <input name="email" type="email" />
  <textarea name="message"></textarea>
  <input type="hidden" name="_gotcha" />
  <button type="submit">Send</button>
</form>
```

The `_gotcha` field acts as a honeypot. It should remain empty: submissions containing a value are accepted but not stored.

Use `_next` if your client wants to provide a redirect value; it is removed before the submission is stored.

## Database migrations

Migrations are stored in `migrations/`.

Apply migrations locally:

```bash
npm run db:local
```

Apply migrations to the remote D1 database:

```bash
npm run db:remote
```

The initial migration keeps 24-character hexadecimal IDs so existing form and account URLs remain compatible with the original MongoDB ObjectIds.

## Deployment

### 1. Create or configure D1

For a new database:

```bash
npx wrangler login
npx wrangler d1 create formroku
```

Add the returned `database_id` to `wrangler.jsonc`, then apply the migrations:

```bash
npm run db:remote
```

### 2. Set production secrets

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put POLAR_ACCESS_TOKEN
```

Reuse the existing `JWT_SECRET` when deploying an existing database so previously issued sessions remain valid.

### 3. Update worker variables

Set `ALLOWED_ORIGINS`, `RESEND_FROM_EMAIL`, `SUCCESS_URL`, and `POLAR_SERVER` in `wrangler.jsonc` or configure them for the Worker environment.

### 4. Deploy

```bash
npm run deploy
```

Use a Cloudflare Workers **Paid** plan for production. Password hashing with bcrypt needs more CPU than the Free plan's 10 ms limit.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the Worker locally with Wrangler |
| `npm run db:local` | Apply migrations to local D1 |
| `npm run db:remote` | Apply migrations to remote D1 |
| `npm run deploy` | Deploy the Worker |

## Project structure

```text
src/
  index.js             Worker entry point and route registration
  db/mappers.js        Database-to-API response mapping
  lib/                Body parsing, IDs, sanitization, and email helpers
  middleware/          Authentication and CORS middleware
  routes/              User, form, submission, and checkout endpoints
migrations/            D1 SQL migrations
scripts/               Database migration utilities
wrangler.jsonc         Worker, D1, and environment configuration
```

## License

This project is licensed under the [MIT License](LICENSE).
