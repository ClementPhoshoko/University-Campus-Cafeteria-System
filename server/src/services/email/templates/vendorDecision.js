import baseLayout, { ctaButton, finePrint } from './baseLayout.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function vendorDecision({ vendorName, decision, reason, appUrl }) {
  const approved = decision === 'approved';
  const safeDecision = escapeHtml(decision || 'updated');
  const title = approved ? 'Your vendor application was approved' : `Your vendor application was ${safeDecision}`;
  const message = approved
    ? 'Your vendor profile is now active. You can continue preparing your locations, staff and menus for service.'
    : `Your vendor application was ${safeDecision}.`;
  return baseLayout({
    title: escapeHtml(title),
    subtitle: 'Merchant Munchies vendor operations',
    content: `
      <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hello <strong style="color:#111827;">${escapeHtml(vendorName || 'there')}</strong>,</p>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#374151;">${escapeHtml(message)}</p>
      ${reason ? `<p style="margin:14px 0 0;font-size:14px;line-height:1.6;color:#374151;"><strong>Review note:</strong> ${escapeHtml(reason)}</p>` : ''}
      ${ctaButton({ href: escapeHtml(appUrl || '#'), label: approved ? 'Open vendor dashboard' : 'Open Merchant Munchies' })}
      ${finePrint({ children: 'If you have questions about this decision, contact Merchant Munchies support.' })}
    `,
  });
}
