import baseLayout, { finePrint } from './baseLayout.js';

const REPORT_TITLES = {
  sales: 'Sales',
  vendors: 'Vendor performance',
  peak: 'Peak Times',
  corporate: 'Corporate catering',
};

const RANGE_LABELS = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  ytd: 'Year to date',
};

export default function adminReportEmail({ type, range }) {
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_TITLES, type)) {
    throw new Error('Unsupported Admin report email template.');
  }
  const reportTitle = REPORT_TITLES[type];
  const period = type === 'corporate' ? 'All available corporate data' : RANGE_LABELS[range];
  if (!period) throw new Error('Unsupported Admin report email range.');

  return baseLayout({
    title: `${reportTitle} report`,
    subtitle: `${period} · PDF attached`,
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hello,</p>
      <p class="e-body" style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#374151;">The requested <strong style="color:#111827;">${reportTitle}</strong> report is attached as a PDF.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #EAEAEA;border-bottom:1px solid #EAEAEA;">
        <tr>
          <td style="padding:10px 0;font-size:13px;color:#9CA3AF;">Report period</td>
          <td style="padding:10px 0;font-size:13px;font-weight:600;color:#111827;text-align:right;">${period}</td>
        </tr>
      </table>
      ${finePrint({ children: 'This report may contain internal business information. Please handle the attachment appropriately.' })}
    `,
  });
}
