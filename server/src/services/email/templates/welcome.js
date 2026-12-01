import baseLayout, { ctaButton } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const FEATURES = [
  'Browse menus from our cafeterias',
  'Order ahead and choose your pickup time',
  'Track your order in real time',
];

export default function welcome({ userName, appUrl }) {
  const startUrl = escapeHtml(appUrl || '#');
  const safeUserName = escapeHtml(userName || 'there');
  const list = FEATURES.map(
    (text) => `
      <tr>
        <td width="20" style="padding:5px 0;font-size:14px;color:#0A8CFF;line-height:1.6;" valign="top">&bull;</td>
        <td style="padding:5px 0;font-size:15px;line-height:1.6;color:#374151;">${text}</td>
      </tr>`
  ).join('');

  return baseLayout({
    title: 'Welcome aboard!',
    subtitle: 'Your account is ready',
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hi <strong style="color:#111827;">${safeUserName}</strong>,</p>
      <p class="e-body" style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#374151;">
        You have just created a new account on <strong style="color:#111827;">Merchant Munchies</strong>.
        Here's what you can do:
      </p>

      <table role="presentation" cellpadding="0" cellspacing="0" border="0">${list}</table>

      ${ctaButton({ href: startUrl, label: 'Start Ordering' })}
    `,
  });
}
