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
  'corporate.approved': {
    subtitle: 'Approval complete',
    note: 'The request is now available to the vendor for the next step.',
    action: 'View request',
  },
  'corporate.rejected': {
    subtitle: 'Approval decision',
    note: 'Contact your approver if you have questions about this decision.',
    action: 'View request',
  },
  'corporate.quote_submitted': {
    subtitle: 'A vendor quote is ready',
    note: 'Review the quote details before accepting or declining it.',
    action: 'Review quote',
  },
  'corporate.quote_accepted': {
    subtitle: 'Quote accepted',
    note: 'The request can continue through the vendor workflow.',
    action: 'View request',
  },
  'corporate.quote_rejected': {
    subtitle: 'Quote declined',
    note: 'The requester has declined the submitted quote.',
    action: 'View request',
  },
  'corporate.reapproval_required': {
    subtitle: 'An approval is needed',
    note: 'Dispatch remains on hold until the updated amount is approved.',
    action: 'Review approval',
  },
  'corporate.dispatched': {
    subtitle: 'The order is on its way',
    note: 'The requester will be asked to confirm delivery.',
    action: 'View request',
  },
  'corporate.delivered': {
    subtitle: 'Delivery needs confirmation',
    note: 'Please confirm that the catering arrived as expected.',
    action: 'Confirm delivery',
  },
};

export default function corporateUpdate({ eventKey, title, body, userName, orderReference, vendorName, actionUrl }) {
  const copy = EVENT_COPY[eventKey] || {
    subtitle: 'Corporate catering update',
    note: 'Open the request to see its latest status.',
    action: 'View request',
  };
  const rows = [
    orderReference ? infoRow({ label: 'Request', value: `<span style="color:#0A8CFF;">${escapeHtml(orderReference)}</span>` }) : '',
    vendorName ? infoRow({ label: 'Vendor', value: escapeHtml(vendorName) }) : '',
  ].join('');

  return baseLayout({
    title: escapeHtml(title || 'Corporate catering update'),
    subtitle: copy.subtitle,
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hi <strong style="color:#111827;">${escapeHtml(userName || 'there')}</strong>,</p>
      <p class="e-body" style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#374151;">${escapeHtml(body || 'Your corporate catering request has an update.')}</p>
      ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">${rows}</table>` : ''}
      ${actionUrl ? ctaButton({ href: escapeHtml(actionUrl), label: copy.action }) : ''}
      ${finePrint({ children: escapeHtml(copy.note) })}
    `,
  });
}
