import resend from './resend.js';

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'Merchant Munchies <onboarding@resend.dev>';

export async function sendEmail({ to, subject, html, attachments = [] }) {
  if (!resend) {
    throw new Error('RESEND_API_KEY not configured');
  }

  const message = { from: FROM_EMAIL, to, subject, html };
  if (attachments.length) message.attachments = attachments;

  const { data, error } = await resend.emails.send({
    ...message,
  });

  if (error) throw error;
  return data;
}
