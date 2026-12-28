import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { corsPolicy } from './middleware/cors.js';
import users from './routes/users.js';
import forms from './routes/forms.js';
import submissions from './routes/submissions.js';
import checkout from './routes/checkout.js';

// strict: false makes /api/users/ match /api/users, as Express did.
const app = new Hono({ strict: false });

app.use('*', corsPolicy);
app.use('*', bodyLimit({
  maxSize: 100 * 1024,
  onError: (c) => c.json({ message: 'Request body too large' }, 413),
}));

app.route('/api/users', users);
app.route('/api/forms', forms);
app.route('/api/f', submissions);
app.route('/api/checkout', checkout);

app.get('/api/ping', (c) => c.text('OK'));

app.notFound((c) => c.json({ message: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ message: err.message }, err.status);
  console.error(err);
  return c.json({ message: 'Server error' }, 500);
});

export default app;
