-- IDs are 24-char hex strings so existing MongoDB ObjectIds (and live form URLs) keep working.
CREATE TABLE users (
  id                    TEXT PRIMARY KEY,
  name                  TEXT,
  email                 TEXT NOT NULL UNIQUE,
  password              TEXT NOT NULL,
  role                  TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_account_verified   INTEGER NOT NULL DEFAULT 0,
  verify_otp            TEXT NOT NULL DEFAULT '',
  verify_otp_expire_at  INTEGER NOT NULL DEFAULT 0,
  verify_otp_attempts   INTEGER NOT NULL DEFAULT 0,
  reset_otp             TEXT NOT NULL DEFAULT '',
  reset_otp_expire_at   INTEGER NOT NULL DEFAULT 0,
  reset_otp_attempts    INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT NOT NULL
);

CREATE TABLE forms (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  notification_email  TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX idx_forms_user_updated ON forms (user_id, updated_at DESC);

CREATE TABLE submissions (
  id          TEXT PRIMARY KEY,
  form_id     TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  data        TEXT NOT NULL,
  ip_address  TEXT,
  user_agent  TEXT,
  referrer    TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_submissions_form_created ON submissions (form_id, created_at DESC);
