import { Hono } from 'hono';
import { auth, canAccess, isAdmin } from '../middleware/auth.js';
import { readBody } from '../lib/body.js';
import { sanitize } from '../lib/sanitize.js';
import { newId } from '../lib/ids.js';
import { toForm, toSubmission } from '../db/mappers.js';

const forms = new Hono();
forms.use('*', auth);

// Loads the form and checks ownership; returns { form } or { error }.
export async function loadOwnedForm(c, formId, forbidden = 'Not authorized') {
  const form = await c.env.DB.prepare('SELECT * FROM forms WHERE id = ?').bind(formId).first();
  if (!form) return { error: c.json({ message: 'Form not found' }, 404) };
  if (!canAccess(c.get('user'), form.user_id)) return { error: c.json({ message: forbidden }, 403) };
  return { form };
}

const listSubmissions = async (db, formId) => {
  const { results } = await db
    .prepare('SELECT * FROM submissions WHERE form_id = ? ORDER BY created_at DESC')
    .bind(formId)
    .all();
  return results.map(toSubmission);
};

forms.post('/', async (c) => {
  const body = await readBody(c);
  const name = sanitize(body.name).trim();
  if (!name) return c.json({ message: 'Form name is required' }, 400);

  const user = await c.env.DB
    .prepare('SELECT id, email FROM users WHERE id = ?')
    .bind(c.get('user').userId)
    .first();
  if (!user) return c.json({ message: 'User not found' }, 404);

  const email = body.notificationEmail ? sanitize(body.notificationEmail) : user.email;
  const now = new Date().toISOString();
  const row = await c.env.DB
    .prepare(`INSERT INTO forms (id, user_id, name, notification_email, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?) RETURNING *`)
    .bind(newId(), user.id, name, email.trim().toLowerCase(), now, now)
    .first();
  return c.json({ message: 'New Form created', form: toForm(row) }, 201);
});

forms.get('/my-forms', async (c) => {
  const { results } = await c.env.DB
    .prepare('SELECT * FROM forms WHERE user_id = ? ORDER BY updated_at DESC')
    .bind(c.get('user').userId)
    .all();
  return c.json(results.map(toForm));
});

forms.get('/latest', async (c) => {
  const row = await c.env.DB
    .prepare('SELECT * FROM forms WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
    .bind(c.get('user').userId)
    .first();
  return row ? c.json(toForm(row)) : c.json({ message: 'No forms found' }, 404);
});

forms.get('/admin/all', async (c) => {
  if (!isAdmin(c.get('user'))) return c.json({ message: 'Not authorized. Admin access required.' }, 403);
  const { results } = await c.env.DB.prepare('SELECT * FROM forms').all();
  return c.json(results.map(toForm));
});

forms.get('/:formId', async (c) => {
  const { form, error } = await loadOwnedForm(c, c.req.param('formId'), 'Not authorized to view this form');
  if (error) return error;
  return c.json({ ...toForm(form), submissions: await listSubmissions(c.env.DB, form.id) });
});

forms.put('/:formId', async (c) => {
  const { form, error } = await loadOwnedForm(c, c.req.param('formId'), 'Not authorized to update this form');
  if (error) return error;

  const body = await readBody(c);
  const name = body.name ? sanitize(body.name).trim() : form.name;
  const email = body.notificationEmail
    ? sanitize(body.notificationEmail).trim().toLowerCase()
    : form.notification_email;
  if (!name) return c.json({ message: 'Form name is required' }, 400);

  const row = await c.env.DB
    .prepare('UPDATE forms SET name = ?, notification_email = ?, updated_at = ? WHERE id = ? RETURNING *')
    .bind(name, email, new Date().toISOString(), form.id)
    .first();
  return c.json(toForm(row));
});

forms.delete('/:formId', async (c) => {
  const { form, error } = await loadOwnedForm(c, c.req.param('formId'), 'Not authorized to delete this form');
  if (error) return error;
  await c.env.DB.prepare('DELETE FROM forms WHERE id = ?').bind(form.id).run();
  return c.json({ message: 'Form and associated submissions deleted successfully!' });
});

export { listSubmissions };
export default forms;
