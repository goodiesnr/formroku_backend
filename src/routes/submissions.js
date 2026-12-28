import { Hono } from 'hono';
import { auth, canAccess } from '../middleware/auth.js';
import { readBody } from '../lib/body.js';
import { sanitize, escapeHtml } from '../lib/sanitize.js';
import { newId } from '../lib/ids.js';
import { sendEmail } from '../lib/email.js';
import { toSubmission } from '../db/mappers.js';
import { loadOwnedForm, listSubmissions } from './forms.js';

const submissions = new Hono();

// Public endpoint that users' HTML forms post to.
submissions.post('/:formId', async (c) => {
  const form = await c.env.DB.prepare('SELECT * FROM forms WHERE id = ?').bind(c.req.param('formId')).first();
  if (!form) return c.json({ message: 'Form endpoint not found.' }, 404);

  const formData = await readBody(c);
  if (formData._gotcha) return c.json({ message: 'Submission received' });
  delete formData._gotcha;
  delete formData._next;

  const data = Object.fromEntries(
    Object.entries(formData).map(([k, v]) => [sanitize(k), typeof v === 'string' ? sanitize(v) : v]),
  );

  const id = newId();
  const now = new Date().toISOString();
  const [inserted] = await c.env.DB.batch([
    c.env.DB
      .prepare(`INSERT INTO submissions (id, form_id, data, ip_address, user_agent, referrer, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
      .bind(
        id, form.id, JSON.stringify(data),
        c.req.header('CF-Connecting-IP') ?? null,
        c.req.header('User-Agent') ?? null,
        c.req.header('Referer') ?? c.req.header('Origin') ?? null,
        now, now,
      ),
    c.env.DB.prepare('UPDATE forms SET updated_at = ? WHERE id = ?').bind(now, form.id),
  ]);

  if (form.notification_email) {
    const items = Object.entries(data)
      .map(([k, v]) => {
        const text = typeof v === 'string' ? v : JSON.stringify(v);
        // Strings are already sanitised; anything else is escaped.
        return `<li><strong>${k}:</strong> ${typeof v === 'string' ? text : escapeHtml(text)}</li>`;
      })
      .join('');
    // waitUntil keeps the Worker alive after the response is sent.
    c.executionCtx.waitUntil(sendEmail(c.env, {
      to: form.notification_email,
      subject: `New Submission on ${form.name}`,
      html: `<h2>You received a new submission on <strong>${escapeHtml(form.name)}</strong></h2><ul>${items}</ul>`,
    }));
  }

  return c.json(
    { message: 'Submission received successfully', submission: toSubmission(inserted.results[0]) },
    201,
  );
});

submissions.get('/stats/:formId', auth, async (c) => {
  const { form, error } = await loadOwnedForm(c, c.req.param('formId'));
  if (error) return error;

  // Workers run in UTC. Weeks start on Sunday, as before.
  const now = new Date();
  const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  const iso = (month, day) => new Date(Date.UTC(y, month, day)).toISOString();

  const stats = await c.env.DB
    .prepare(`SELECT COUNT(*) AS total,
                COALESCE(SUM(created_at >= ?1), 0) AS today,
                COALESCE(SUM(created_at >= ?2), 0) AS thisWeek,
                COALESCE(SUM(created_at >= ?3), 0) AS thisMonth
              FROM submissions WHERE form_id = ?4`)
    .bind(iso(m, d), iso(m, d - now.getUTCDay()), iso(m, 1), form.id)
    .first();
  return c.json({ today: stats.today, thisWeek: stats.thisWeek, thisMonth: stats.thisMonth, total: stats.total });
});

submissions.get('/form/:formId', auth, async (c) => {
  const { form, error } = await loadOwnedForm(c, c.req.param('formId'));
  if (error) return error;
  return c.json(await listSubmissions(c.env.DB, form.id));
});

const findWithOwner = (db, id) =>
  db.prepare(`SELECT s.*, f.user_id AS owner_id FROM submissions s
              JOIN forms f ON f.id = s.form_id WHERE s.id = ?`).bind(id).first();

submissions.get('/:submissionId', auth, async (c) => {
  const row = await findWithOwner(c.env.DB, c.req.param('submissionId'));
  if (!row) return c.json({ message: 'Submission not found' }, 404);
  if (!canAccess(c.get('user'), row.owner_id)) return c.json({ message: 'Not authorized' }, 403);
  return c.json(toSubmission(row));
});

submissions.delete('/:submissionId', auth, async (c) => {
  const row = await findWithOwner(c.env.DB, c.req.param('submissionId'));
  if (!row) return c.json({ message: 'Submission not found' }, 404);
  if (!canAccess(c.get('user'), row.owner_id)) return c.json({ message: 'Not authorized to delete' }, 403);
  await c.env.DB.prepare('DELETE FROM submissions WHERE id = ?').bind(row.id).run();
  return c.json({ message: 'Submission deleted successfully' });
});

export default submissions;
