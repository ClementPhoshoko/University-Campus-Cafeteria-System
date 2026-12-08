import baseLayout, { finePrint } from './baseLayout.js';

const REPORT_TITLES = {
  sales: 'Sales',
  vendors: 'Vendor performance',
  peak: 'Peak Times',
  corporate: 'Corporate catering',
};

const RANGE_LABELS = {
  '7d': 'Last 7 days',
  '30d': '30 days',
  '90d': '90 days',
  ytd: 'Year to date',
};

/** Resolve a site cover image URL to a displayable URL. */
export const getSiteImageUrl = (coverImageUrl) => {
  if (!coverImageUrl) return '';
  // If it's already a full URL, return as-is
  if (/^https?:\/\//i.test(coverImageUrl)) return coverImageUrl;
  // For Supabase storage paths, return a placeholder;
  // full resolution would use the supabase storage SDK
  return `/placeholder-site.svg`;
};

/**
 * Format a number with thousand separators.
 * @param {number} num - The number to format
 * @returns {string} The formatted number string
 */
export const formatNumber = (num) => {
  if (num === null || num === undefined) return '0';
  return Number(num).toLocaleString();
};

/**
 * Default admin report email template.
 * @param {{ type: string, range: string, report?: object }} params - Report email parameters
 * @param {{ type: string, range: string, report?: object }} params.type - Report type (sales, vendors, peak, corporate)
 * @param {{ type: string, range: string, report?: object }} params.range - Date range (7d, 30d, 90d, ytd)
 * @param {{ type: string, range: string, report?: object }} params.report - Optional report data containing bySite entries with cover_image_url
 * @returns {object} baseLayout result with title, subtitle, and content
 */
export default function adminReportEmail({ type, range, report }) {
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_TITLES, type)) {
    throw new Error('Unsupported Admin report email template.');
  }
  const reportTitle = REPORT_TITLES[type];
  const period = type === 'corporate' ? 'All available corporate data' : RANGE_LABELS[range];
  if (!period) throw new Error('Unsupported Admin report email range.');

  // Build site images HTML if bySite data is available
  let siteImagesHtml = '';
  if (report && report.bySite && Array.isArray(report.bySite)) {
    siteImagesHtml = report.bySite
      .slice(0, 3) // Show top 3 sites with images
      .filter((row) => row.cover_image_url)
      .map((row) => {
        const imageUrl = getSiteImageUrl(row.cover_image_url);
        return `<tr>
          <td style="padding:8px 0;font-size:12px;color:#9CA3AF;text-align:center;">
            <img src="${imageUrl}" alt="${row.name}" style="width:32px;height:32px;border-radius:4px;object-fit:cover;">
          </td>
          <td style="padding:8px 0;font-size:12px;font-weight:600;color:#111827;text-align:right;">${formatNumber(row.netCollected)}</td>
          <td style="padding:8px 0;font-size:12px;color:#9CA3AF;text-align:center;">${formatNumber(row.orders)}</td>
        </tr>`;
      })
      .join('');
  }

  return baseLayout({
    title: `${reportTitle} report`,
    subtitle: `${period} · PDF attached`,
    content: `
      <p class="e-body" style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;">Hello,</p>
      <p class="e-body" style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#111827;">The requested <strong style="color:#111827;">${reportTitle}</strong> report is attached as a PDF.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #EAEAEA;border-bottom:1px solid #EAEAEA;">
        <tr>
          <td style="padding:10px 0;font-size:13px;color:#9CA3AF;">Report period</td>
          <td style="padding:10px 0;font-size:13px;font-weight:600;color:#111827;text-align:right;">${period}</td>
        </tr>
        ${siteImagesHtml}
      </table>
      ${finePrint({ children: 'This report may contain internal business information. Please handle the attachment appropriately.' })}
    `,
  });
}