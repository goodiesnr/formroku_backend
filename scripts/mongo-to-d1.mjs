// Turns mongoexport JSON arrays into import.sql. See README.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2] ?? 'mongo-export';
const load = (name) => JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'));

const id = (v) => v?.$oid ?? v;
const date = (v) => {
  const raw = v?.$date?.$numberLong ?? v?.$date ?? v;
  return new Date(typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw ?? Date.now()).toISOString();
};
const num = (v) => Number(v?.$numberLong ?? v?.$numberDouble ?? v?.$numberInt ?? v ?? 0);
const q = (v) => (v === undefined || v === null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`);
const insert = (table, row) =>
  `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')});`;

const users = load('users');
const userIds = new Set(users.map((u) => id(u._id)));
const forms = load('forms').filter((f) => userIds.has(id(f.user)));
const formIds = new Set(forms.map((f) => id(f._id)));
const subs = load('submissions').filter((s) => formIds.has(id(s.form)));

const sql = [
  ...users.map((u) => insert('users', {
    id: id(u._id), name: u.name, email: u.email.toLowerCase(), password: u.password,
    role: u.role ?? 'user', is_account_verified: u.isAccountVerified ? 1 : 0,
    verify_otp: u.verifyOtp ?? '', verify_otp_expire_at: num(u.verifyOtpExpireAt),
    reset_otp: u.resetOtp ?? '', reset_otp_expire_at: num(u.resetOtpExpireAt),
    created_at: date(u.createdAt),
  })),
  ...forms.map((f) => insert('forms', {
    id: id(f._id), user_id: id(f.user), name: f.name, notification_email: f.notificationEmail,
    created_at: date(f.createdAt), updated_at: date(f.updatedAt),
  })),
  ...subs.map((s) => insert('submissions', {
    id: id(s._id), form_id: id(s.form), data: JSON.stringify(s.data ?? {}),
    ip_address: s.metadata?.ipAddress, user_agent: s.metadata?.userAgent, referrer: s.metadata?.referrer,
    created_at: date(s.createdAt), updated_at: date(s.updatedAt),
  })),
];

writeFileSync('import.sql', sql.join('\n') + '\n');
console.log(`users ${users.length}, forms ${forms.length}, submissions ${subs.length} -> import.sql`);
