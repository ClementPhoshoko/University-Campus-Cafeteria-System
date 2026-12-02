import baseLayout, { ctaButton, finePrint } from './baseLayout.js';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export default function platformInvitation({ role, inviteUrl, expiresAt }) {
  const labels = { support: 'Technical Support', auditor: 'System Auditor' };
  const safeRole = escapeHtml(labels[role] || role);
  const safeInviteUrl = escapeHtml(inviteUrl);
  const expires = new Intl.DateTimeFormat('en-ZA', {
    dateStyle: 'medium', timeZone: 'Africa/Johannesburg',
  }).format(new Date(expiresAt));

  return baseLayout({
    title: 'Your Merchant Munchies staff invitation',
    subtitle: 'Platform access invitation',
    content: `<p style="margin:0;font-size:15px;line-height:1.6;color:#374151;">You have been invited to Merchant Munchies as <strong>${safeRole}</strong>. Review this single-use invitation to create an account or sign in with the invited email address.</p>${ctaButton({ href: safeInviteUrl, label: 'Review invitation' })}${finePrint({ children: `This invitation verifies the invited email address and expires on ${expires} South African time.` })}`,
  });
}
