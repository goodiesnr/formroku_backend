import { Hono } from 'hono';
import { sign } from 'hono/jwt';
import bcrypt from 'bcryptjs';
import { auth, canAccess, isAdmin } from '../middleware/auth.js';
import { readBody } from '../lib/body.js';
import { sanitize } from '../lib/sanitize.js';
import { newId, newOtp } from '../lib/ids.js';
import { sendEmail } from '../lib/email.js';
import { toUser } from '../db/mappers.js';

const MAX_OTP_ATTEMPTS = 5;
const users = new Hono();

const findById = (db, id) => db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
const findByEmail = (db, email) => db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
const cleanEmail = (value) => sanitize(value).trim().toLowerCase();
const isDuplicate = (err) => String(err?.message).includes('UNIQUE constraint failed');

const sendOtp = (env, email, otp, subject, label) =>
  sendEmail(env, {
    to: env.OTP_OVERRIDE_EMAIL || email,
    subject,
    html: `<strong>${label}:</strong> ${otp}`,
  });

// Counts the attempt first, atomically, so parallel requests can't get extra guesses.
// `prefix` is only ever one of the two literals below, never user input.
async function useOtpAttempt(db, prefix, userId) {
  const row = await db
    .prepare(`UPDATE users SET ${prefix}_otp_attempts = ${prefix}_otp_attempts + 1
              WHERE id = ? AND ${prefix}_otp_attempts < ? RETURNING id`)
    .bind(userId, MAX_OTP_ATTEMPTS)
    .first();
  return Boolean(row);
}

users.post('/signup', async (c) => {
  const body = await readBody(c);
  const name = sanitize(body.name);
  const email = cleanEmail(body.email);
  if (!email || typeof body.password !== 'string' || !body.password) {
    return c.json({ message: 'Email and password are required' }, 400);
  }
  if (await findByEmail(c.env.DB, email)) return c.json({ message: 'User already exists' }, 400);

  const hash = await bcrypt.hash(body.password, 10);
  try {
    await c.env.DB
      .prepare('INSERT INTO users (id, name, email, password, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(newId(), name, email, hash, new Date().toISOString())
      .run();
  } catch (err) {
    if (isDuplicate(err)) return c.json({ message: 'User already exists' }, 400);
    throw err;
  }
  return c.json({ message: 'User created successfully', email }, 201);
});

users.post('/login', async (c) => {
  const body = await readBody(c);
  const user = await findByEmail(c.env.DB, cleanEmail(body.email));
  if (!user) return c.json({ message: 'User not found' }, 400);
  if (typeof body.password !== 'string' || !(await bcrypt.compare(body.password, user.password))) {
    return c.json({ message: 'Wrong password entered' }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const token = await sign(
    { userId: user.id, role: user.role, iat: now, exp: now + 23 * 60 * 60 },
    c.env.JWT_SECRET,
    'HS256',
  );
  return c.json({ message: 'Login successful', token });
});

users.post('/sendotp', auth, async (c) => {
  const user = await findById(c.env.DB, c.get('user').userId);
  if (!user) return c.json({ success: false, message: 'User not found' }, 404);
  if (user.is_account_verified) {
    return c.json({ success: false, message: 'Account already verified' }, 400);
  }

  const ttl = 24 * 60 * 60 * 1000;
  if (user.verify_otp_expire_at - Date.now() > ttl - 60_000) {
    return c.json({ success: false, message: 'Please wait a minute before requesting another OTP' }, 429);
  }

  const otp = newOtp();
  await c.env.DB
    .prepare('UPDATE users SET verify_otp = ?, verify_otp_expire_at = ?, verify_otp_attempts = 0 WHERE id = ?')
    .bind(otp, Date.now() + ttl, user.id)
    .run();
  await sendOtp(c.env, user.email, otp, 'Verify your email', 'Verification OTP');
  return c.json({ success: true, message: 'Verification OTP sent Email successfully' });
});

users.post('/verifyemail', auth, async (c) => {
  const { otp } = await readBody(c);
  if (!otp) return c.json({ success: false, message: 'Missing Details' }, 400);

  const user = await findById(c.env.DB, c.get('user').userId);
  if (!user) return c.json({ success: false, message: 'User not found' }, 404);
  if (!(await useOtpAttempt(c.env.DB, 'verify', user.id))) {
    return c.json({ success: false, message: 'Too many attempts. Request a new OTP.' }, 429);
  }
  if (!user.verify_otp || user.verify_otp !== String(otp)) {
    return c.json({ success: false, message: 'Invalid OTP' }, 400);
  }
  if (user.verify_otp_expire_at < Date.now()) {
    return c.json({ success: false, message: 'OTP expired' }, 400);
  }

  await c.env.DB
    .prepare(`UPDATE users SET is_account_verified = 1, verify_otp = '', verify_otp_expire_at = 0 WHERE id = ?`)
    .bind(user.id)
    .run();
  return c.json({ success: true, message: 'Email verified successfully' });
});

users.post('/sendresetotp', async (c) => {
  const body = await readBody(c);
  const email = cleanEmail(body.email);
  if (!email) return c.json({ success: false, message: 'Email is required' }, 400);

  const user = await findByEmail(c.env.DB, email);
  if (!user) return c.json({ success: false, message: 'User not found' }, 404);

  // One code per minute, so the attempt limit can't be reset at will.
  const ttl = 15 * 60 * 1000;
  if (user.reset_otp_expire_at - Date.now() > ttl - 60_000) {
    return c.json({ success: false, message: 'Please wait a minute before requesting another OTP' }, 429);
  }

  const otp = newOtp();
  await c.env.DB
    .prepare('UPDATE users SET reset_otp = ?, reset_otp_expire_at = ?, reset_otp_attempts = 0 WHERE id = ?')
    .bind(otp, Date.now() + ttl, user.id)
    .run();
  await sendOtp(c.env, user.email, otp, 'Reset your password', 'Password reset OTP');
  return c.json({ success: true, message: 'Password reset OTP sent successfully' });
});

users.post('/resetpassword', async (c) => {
  const body = await readBody(c);
  const { otp, newPassword } = body;
  const email = cleanEmail(body.email);
  if (!email || !otp || typeof newPassword !== 'string' || !newPassword) {
    return c.json({ success: false, message: 'Email, OTP, and new password are required' }, 400);
  }

  const user = await findByEmail(c.env.DB, email);
  if (!user) return c.json({ success: false, message: 'User not found' }, 404);
  if (!(await useOtpAttempt(c.env.DB, 'reset', user.id))) {
    return c.json({ success: false, message: 'Too many attempts. Request a new OTP.' }, 429);
  }
  if (!user.reset_otp || user.reset_otp !== String(otp)) {
    return c.json({ success: false, message: 'Invalid OTP' }, 400);
  }
  if (user.reset_otp_expire_at < Date.now()) {
    return c.json({ success: false, message: 'expired OTP' }, 400);
  }

  const hash = await bcrypt.hash(newPassword, 10);
  await c.env.DB
    .prepare(`UPDATE users SET password = ?, reset_otp = '', reset_otp_expire_at = 0 WHERE id = ?`)
    .bind(hash, user.id)
    .run();
  return c.json({ success: true, message: 'Password has been reset successfully' });
});

users.get('/me', auth, async (c) => {
  const user = await findById(c.env.DB, c.get('user').userId);
  return user ? c.json(toUser(user)) : c.json({ message: 'User not found' }, 404);
});

users.get('/', auth, async (c) => {
  if (!isAdmin(c.get('user'))) return c.json({ message: 'Not authorized to get all users' }, 403);
  const { results } = await c.env.DB.prepare('SELECT * FROM users').all();
  return c.json({ allUsers: results.map(toUser) });
});

users.get('/:userId', auth, async (c) => {
  const userId = c.req.param('userId');
  if (!/^[a-f0-9]{24}$/i.test(userId)) return c.json({ message: 'Invalid User ID format' }, 400);
  if (!canAccess(c.get('user'), userId)) return c.json({ message: 'Not authorized to get this user' }, 403);
  const user = await findById(c.env.DB, userId);
  return user ? c.json(toUser(user)) : c.json({ message: 'User not found' }, 400);
});

users.delete('/:userId', auth, async (c) => {
  const userId = c.req.param('userId');
  if (!canAccess(c.get('user'), userId)) return c.json({ message: 'Not authorized to delete this user' }, 403);
  // Forms and submissions go with the user (ON DELETE CASCADE).
  const row = await c.env.DB.prepare('DELETE FROM users WHERE id = ? RETURNING id').bind(userId).first();
  return row ? c.json({ message: 'User deleted successfully!' }) : c.json({ message: 'Cannot find user' }, 404);
});

users.put('/:userId', auth, async (c) => {
  const userId = c.req.param('userId');
  if (!canAccess(c.get('user'), userId)) return c.json({ message: 'Not authorized to update this user' }, 403);

  const { name, email, password } = await readBody(c);
  let hash = null;
  if (password) {
    if (typeof password !== 'string' || password.length < 6) {
      return c.json({ message: 'Password must be at least 6 characters' }, 400);
    }
    hash = await bcrypt.hash(password, 10);
  }

  let row;
  try {
    row = await c.env.DB
      .prepare(`UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email),
                password = COALESCE(?, password) WHERE id = ? RETURNING *`)
      .bind(name ? sanitize(name) : null, email ? cleanEmail(email) : null, hash, userId)
      .first();
  } catch (err) {
    if (isDuplicate(err)) return c.json({ message: 'Email already in use' }, 400);
    throw err;
  }
  if (!row) return c.json({ message: 'User not found' }, 404);
  return c.json({
    message: 'User updated successfully',
    user: { id: row.id, name: row.name, email: row.email, role: row.role },
  });
});

export default users;
