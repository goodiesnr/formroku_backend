// Plain fetch against the Resend API: no SDK needed. Never throws.
export async function sendEmail(env, { to, subject, html }) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [to], subject, html }),
    });
    if (!res.ok) console.error('Resend API error:', res.status, await res.text());
  } catch (err) {
    console.error('Resend network error:', err);
  }
}
