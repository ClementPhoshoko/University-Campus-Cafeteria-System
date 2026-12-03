import baseLayout, { ctaButton, finePrint, infoRow } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const EVENT_COPY = {
  'support.case_submitted': {
    subtitle: 'We received your request',
    action: 'View support case',
    note: 'Our support team will follow up in the case conversation.',
  },
  'support.reply': {
    subtitle: 'A new reply is waiting',
    action: 'View conversation',
    note: 'Reply in your support case if you need more help.',
  },
  'support.resolved': {
    subtitle: 'Your case has been marked resolved',
    action: 'View support case',
    note: 'If you still need help, reply to your support case and our team can follow up.',
  },
};

export default function supportCaseUpdate({
  eventKey,
  title,
  body,
  userName,
  caseReference,
  subject,
  actionUrl,
}) {
  const copy = EVENT_COPY[eventKey] || EVENT_COPY['support.case_submitted'];
  const rows = [
    caseReference ? infoRow({ label: 'Case reference', value: escapeHtml(caseReference) }) : '',
    subject ? infoRow({ label: 'Subject', value: escapeHtml(subject) }) : '',
  ].join('');

  return baseLayout({
    title: escapeHtml(title || 'Support case update'),
    subtitle: copy.subtitle,
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hi <strong style="color:#111827;">${escapeHtml(userName || 'there')}</strong>,</p>
      <p class="e-body" style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#374151;">${escapeHtml(body || 'Your support case has an update.')}</p>
      ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">${rows}</table>` : ''}
      ${actionUrl ? ctaButton({ href: escapeHtml(actionUrl), label: copy.action }) : ''}
      ${finePrint({ children: escapeHtml(copy.note) })}
    `,
  });
}
