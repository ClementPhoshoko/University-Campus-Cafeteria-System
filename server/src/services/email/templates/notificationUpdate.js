import baseLayout, { ctaButton, finePrint } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function notificationUpdate({ title, body, actionUrl, userName }) {
  const safeTitle = escapeHtml(title || 'Account update');
  const safeBody = escapeHtml(body || 'You have a new update from Merchant Munchies.');
  const greeting = userName ? `Hi <strong>${escapeHtml(userName)}</strong>,` : 'Hello,';

  return baseLayout({
    title: safeTitle,
    subtitle: 'Merchant Munchies update',
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">${greeting}</p>
      <p class="e-body" style="margin:0;font-size:15px;line-height:1.65;color:#374151;">${safeBody}</p>
      ${actionUrl ? ctaButton({ href: escapeHtml(actionUrl), label: 'View in Merchant Munchies' }) : ''}
      ${finePrint({ children: 'This message is about activity on your Merchant Munchies account.' })}
    `,
  });
}
