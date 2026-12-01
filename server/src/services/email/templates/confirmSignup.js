import baseLayout, { ctaButton, finePrint } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function confirmSignup({ userName, confirmUrl }) {
  const safeUserName = escapeHtml(userName || 'there');
  const safeConfirmUrl = escapeHtml(confirmUrl || '#');
  return baseLayout({
    title: 'Confirm your email',
    subtitle: 'One step closer to skipping the queue',
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hi <strong style="color:#111827;">${safeUserName}</strong>,</p>
      <p class="e-body" style="margin:0;font-size:15px;line-height:1.65;color:#374151;">
        Welcome to Merchant Munchies! Confirm your email address to activate your account
        and start browsing cafeterias near you.
      </p>
      ${ctaButton({ href: safeConfirmUrl, label: 'Confirm Email', icon: '\u2713' })}
      ${finePrint({ children: "If you didn't create an account, you can safely ignore this email." })}
    `,
  });
}
