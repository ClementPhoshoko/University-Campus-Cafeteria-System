import baseLayout, { ctaButton, finePrint } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function magicLink({ userName, magicUrl }) {
  const safeUserName = escapeHtml(userName || 'there');
  const safeMagicUrl = escapeHtml(magicUrl || '#');
  return baseLayout({
    title: 'Sign in to your account',
    subtitle: 'No password needed',
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hi <strong style="color:#111827;">${safeUserName}</strong>,</p>
      <p class="e-body" style="margin:0;font-size:15px;line-height:1.65;color:#374151;">
        Tap the button below to sign in to Merchant Munchies — no password required.
      </p>
      ${ctaButton({ href: safeMagicUrl, label: 'Sign In' })}
      ${finePrint({ children: "If you didn't request this link, you can safely ignore this email." })}
    `,
  });
}
