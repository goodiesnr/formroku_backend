// Keep the response shapes the Mongoose version returned, so the frontend doesn't change.
// Password and OTP columns are deliberately never exposed.
export const toUser = (r) => ({
  _id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  isAccountVerified: Boolean(r.is_account_verified),
  createdAt: r.created_at,
});

export const toForm = (r) => ({
  _id: r.id,
  user: r.user_id,
  name: r.name,
  notificationEmail: r.notification_email,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toSubmission = (r) => ({
  _id: r.id,
  form: r.form_id,
  data: JSON.parse(r.data),
  metadata: { ipAddress: r.ip_address, userAgent: r.user_agent, referrer: r.referrer },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
