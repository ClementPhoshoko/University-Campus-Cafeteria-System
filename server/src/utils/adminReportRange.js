import { ApiError } from './errors.js';

export const ADMIN_REPORT_TIMEZONE = 'Africa/Johannesburg';
const DAY_MS = 24 * 60 * 60 * 1000;

const REPORT_RANGES = {
  '7d': { label: 'Last 7 days', days: 7 },
  '30d': { label: 'Last 30 days', days: 30 },
  '90d': { label: 'Last 90 days', days: 90 },
  ytd: { label: 'Year to date' },
};

function localDate(value) {
  const parts = new Map(new Intl.DateTimeFormat('en-CA', {
    timeZone: ADMIN_REPORT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value).map(({ type, value: part }) => [type, part]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

function shiftDate(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setTime(date.getTime() + days * DAY_MS);
  return date.toISOString().slice(0, 10);
}

export function resolveAdminReportRange(query = {}, now = new Date()) {
  const key = query.range === undefined ? '30d' : query.range;
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_RANGES, key)) {
    throw new ApiError(400, 'INVALID_REPORT_RANGE', 'Choose 7 days, 30 days, 90 days, or year to date.');
  }
  const config = REPORT_RANGES[key];
  const today = localDate(now);
  const from = key === 'ytd'
    ? `${today.slice(0, 4)}-01-01`
    : shiftDate(today, 1 - config.days);
  return {
    key,
    label: config.label,
    from,
    to: shiftDate(today, 1),
    timezone: ADMIN_REPORT_TIMEZONE,
  };
}
