import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBuildingStore,
  IconCalendar,
  IconChartBar,
  IconChevronDown,
  IconCircleCheck,
  IconCoin,
  IconRefresh,
} from '@tabler/icons-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts';
import { Link } from 'react-router-dom';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  getAdminDashboardFailedPayments,
  getAdminDashboardOrderStatus,
  listAuditLogs,
  listVendorApprovals,
  listVendors,
} from '../../services/adminApi.js';
import {
  getAdminSalesReport,
  getAdminVendorPerformanceReport,
} from '../../services/adminReportsApi.js';
import notConnectedAvatar from '../../assets/avatars/not_connected_avatar.webp';
import {
  ADMIN_CHART_TOOLTIP_BAR_CURSOR,
  ADMIN_CHART_TOOLTIP_CONTENT_STYLE,
  ADMIN_CHART_TOOLTIP_ITEM_STYLE,
  ADMIN_CHART_TOOLTIP_LABEL_STYLE,
  ADMIN_CHART_TOOLTIP_LINE_CURSOR,
} from './adminChartTooltipStyles.js';

const PERIOD_OPTIONS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'ytd', label: 'Year to date' },
];

const STATUS_COLORS = {
  completed: 'var(--success-500)',
  in_progress: 'var(--color-action-primary)',
  awaiting_payment: 'var(--warning-500)',
  needs_attention: 'var(--error-500)',
};

const KPI_ICONS = {
  orders: IconChartBar,
  revenue: IconCoin,
  vendors: IconBuildingStore,
  failed: IconAlertTriangle,
};

const CURRENCY_FORMATTER = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('en-ZA');
const AMOUNT_FORMATTER = new Intl.NumberFormat('en-ZA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const RELATIVE_TIME_FORMATTER = new Intl.RelativeTimeFormat('en-ZA', { numeric: 'auto' });

function formatCurrency(value) {
  return CURRENCY_FORMATTER.format(Number(value) || 0);
}

function formatPaymentAmount(value, currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'Amount unavailable';
  const code = String(currency || '').trim().toUpperCase();
  return code === 'ZAR'
    ? formatCurrency(amount)
    : `${code || 'Currency unavailable'} ${AMOUNT_FORMATTER.format(amount)}`;
}

function formatNumber(value) {
  return NUMBER_FORMATTER.format(Number(value) || 0);
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function formatTrendDay(value, range) {
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  const options = range === '7d'
    ? { weekday: 'short' }
    : { day: 'numeric', month: 'short' };
  return new Intl.DateTimeFormat('en-ZA', {
    ...options,
    timeZone: 'Africa/Johannesburg',
  }).format(date);
}

function formatRelativeTime(value) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Time unavailable';

  const seconds = Math.round((timestamp - Date.now()) / 1000);
  if (Math.abs(seconds) < 60) return RELATIVE_TIME_FORMATTER.format(seconds, 'second');
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return RELATIVE_TIME_FORMATTER.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return RELATIVE_TIME_FORMATTER.format(hours, 'hour');
  return RELATIVE_TIME_FORMATTER.format(Math.round(hours / 24), 'day');
}

function formatDate(value) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Johannesburg',
  }).format(timestamp);
}

function useDashboardResource(loader, initialized, hasToken) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!initialized) {
      setState({ data: null, loading: true, error: '' });
      return undefined;
    }
    if (!hasToken) {
      setState({
        data: null,
        loading: false,
        error: 'Your admin session is unavailable. Sign in again to continue.',
      });
      return undefined;
    }

    const controller = new AbortController();
    setState({ data: null, loading: true, error: '' });
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: '' });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        setState({
          data: null,
          loading: false,
          error: error?.message || 'Could not load this dashboard section.',
        });
      });

    return () => controller.abort();
  }, [attempt, hasToken, initialized, loader]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  return { ...state, retry };
}

function KpiSkeleton({ label }) {
  return (
    <div className="admin-kpi" aria-label={`Loading ${label}`}>
      <Skeleton className="admin-kpi__skeleton-icon" />
      <div className="admin-kpi__body">
        <Skeleton className="admin-kpi__skeleton-label" />
        <Skeleton className="admin-kpi__skeleton-value" />
        <Skeleton className="admin-kpi__skeleton-sub" />
      </div>
    </div>
  );
}

function KpiItem({ id, label, value, sub, loading, error, retry, tone }) {
  const KpiIcon = KPI_ICONS[id];
  if (loading) return <KpiSkeleton label={label} />;

  return (
    <div className={`admin-kpi admin-kpi--${tone || 'blue'}`}>
      <div className="admin-kpi__icon-wrap">
        {KpiIcon && <KpiIcon size={24} stroke={1.8} />}
      </div>
      <div className="admin-kpi__body">
        <span className="admin-kpi__label">{label}</span>
        <span className="admin-kpi__value">{error ? '—' : value}</span>
        <div className="admin-kpi__foot">
          {error ? (
            <button type="button" className="admin-dashboard__retry-text" onClick={retry}>
              Retry
            </button>
          ) : (
            <span className="admin-kpi__sub">{sub}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionMessage({ message, retry, empty = false, title, description }) {
  return (
    <div className={`admin-dashboard__message${empty ? ' admin-dashboard__message--empty' : ''}`} role={empty ? undefined : 'alert'}>
      {empty ? (
        <>
          <img src={notConnectedAvatar} alt="" className="admin-dashboard__empty-avatar" />
          <div className="admin-dashboard__empty-copy">
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        </>
      ) : (
        <span>{message}</span>
      )}
      {!empty && retry && (
        <button type="button" className="admin-dashboard__retry" onClick={retry}>
          <IconRefresh size={14} stroke={1.8} />
          Retry
        </button>
      )}
    </div>
  );
}

function ChartSkeleton({ className = '' }) {
  return (
    <div className={`admin-dashboard__chart-skeleton ${className}`} aria-hidden="true">
      <div className="admin-dashboard__chart-skeleton-plot">
        {[42, 68, 55, 82, 61, 91, 73].map((height, index) => (
          <Skeleton
            key={index}
            className="admin-dashboard__chart-skeleton-bar"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
      <div className="admin-dashboard__chart-skeleton-labels">
        {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="admin-dashboard__chart-skeleton-label" />)}
      </div>
    </div>
  );
}

function ListSkeleton({ rows = 3 }) {
  return (
    <ul className="admin-dashboard__list-skeleton" aria-label="Loading dashboard data">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index}>
          <Skeleton className="admin-dashboard__list-skeleton-icon" />
          <div>
            <Skeleton className="admin-dashboard__list-skeleton-line" />
            <Skeleton className="admin-dashboard__list-skeleton-line admin-dashboard__list-skeleton-line--short" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ActivityItem({ item }) {
  return (
    <li className={`admin-activity admin-activity--${item.tone}`}>
      <span className="admin-activity__dot" aria-hidden="true" />
      <div className="admin-activity__body">
        <span className="admin-activity__line">
          <strong>{item.actor}</strong> {item.action} <em>{item.target}</em>
        </span>
        <span className="admin-activity__time" title={item.exactTime}>{item.time}</span>
      </div>
    </li>
  );
}

function activityFromAuditLog(log) {
  const action = String(log.action_type || log.action || '').toLowerCase();
  const actionLabels = { insert: 'created', update: 'updated', delete: 'removed' };
  const tones = { insert: 'success', update: 'info', delete: 'warning' };
  const exactTime = new Date(log.created_at);
  return {
    id: log.id,
    actor: log.actor_name || 'System',
    action: actionLabels[action] || action || 'changed',
    target: `${log.tableName || log.table_name || 'record'} · ${log.resource_name || log.record_key || '—'}`,
    time: formatRelativeTime(log.created_at),
    exactTime: Number.isNaN(exactTime.getTime())
      ? 'Time unavailable'
      : new Intl.DateTimeFormat('en-ZA', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Johannesburg',
      }).format(exactTime),
    tone: tones[action] || 'info',
  };
}

function PendingApprovalItem({ item }) {
  const location = item.location?.site_name
    || item.location?.building_name
    || 'Location to be confirmed';
  const category = Array.isArray(item.categories) ? item.categories[0] : '';

  return (
    <li className="admin-pending-item">
      <span className="admin-pending-icon">
        <IconBuildingStore size={16} stroke={1.8} />
      </span>
      <div className="admin-pending-info">
        <span className="admin-pending-name">{item.name}</span>
        <span className="admin-pending-meta">
          <span>{location}</span>
          {category && <><span aria-hidden="true">·</span><span>{category}</span></>}
        </span>
      </div>
      <span className="admin-pending-time">{formatDate(item.created_at)}</span>
      <Link to="/admin/vendors" className="admin-link-cta">
        Review <IconArrowRight size={13} stroke={2} />
      </Link>
    </li>
  );
}

function FailedPaymentRow({ payment }) {
  return (
    <li className="admin-failed-item">
      <div className="admin-failed-info">
        <span className="admin-failed-head">
          {payment.orderReference} · <strong>{formatPaymentAmount(payment.amount, payment.currency)}</strong>
        </span>
        <span className="admin-failed-meta">
          {payment.vendorName} · {payment.failureReason} · {formatRelativeTime(payment.failedAt)}
        </span>
      </div>
      <Link to="/admin/orders" className="admin-action admin-action--ghost">View</Link>
    </li>
  );
}

function VendorRow({ vendor, orders }) {
  const serviceStatus = vendor.location?.service_status;
  const statusClass = !serviceStatus || serviceStatus === 'temporarily_unavailable'
    ? 'closed'
    : serviceStatus;
  const statusLabel = serviceStatus
    ? serviceStatus.replaceAll('_', ' ')
    : 'no active location';
  const rating = Number(vendor.average_rating);
  const hasRating = Number(vendor.rating_count) > 0 && Number.isFinite(rating);

  return (
    <tr className="admin-vendor-row">
      <td><span className="admin-vendor-name">{vendor.name}</span></td>
      <td><span className={`admin-status admin-status--${statusClass}`}>{statusLabel}</span></td>
      <td>{orders === undefined ? '—' : formatNumber(orders)}</td>
      <td><span className="admin-vendor-rating">{hasRating ? `★ ${rating.toFixed(1)}` : '—'}</span></td>
      <td className="admin-vendor-cta">
        <Link to="/admin/vendors" className="admin-link-cta">
          View <IconArrowRight size={13} stroke={2} />
        </Link>
      </td>
    </tr>
  );
}

export default function AdminDashboardPage() {
  const { session, initialized } = useAuth();
  const token = session?.access_token || null;
  const [period, setPeriod] = useState('7d');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const dropdownRef = useRef(null);
  const selectedLabel = PERIOD_OPTIONS.find((option) => option.value === period)?.label || 'Last 7 days';
  const hasToken = Boolean(token);

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!dropdownRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const loadSales = useCallback(async (signal) => {
    const response = await getAdminSalesReport({ token, range: period, signal });
    if (!response?.success || !response.report?.summary
      || !Array.isArray(response.report.dailyTrend)
      || !Number.isInteger(response.report.summary.orders)
      || response.report.summary.orders < 0
      || !isNonNegativeNumber(response.report.summary.netCollected)
      || response.report.dailyTrend.some((item) => !item
        || typeof item.date !== 'string'
        || !Number.isInteger(item.orders)
        || item.orders < 0
        || !isNonNegativeNumber(item.netCollected))) {
      throw new Error('The sales summary is incomplete. Please retry.');
    }
    return response.report;
  }, [period, token]);

  const loadOrderStatus = useCallback(async (signal) => {
    const response = await getAdminDashboardOrderStatus(token, { range: period }, { signal });
    if (!response?.success || !Number.isInteger(response.report?.totalOrders)
      || response.report.totalOrders < 0
      || !Array.isArray(response.report?.buckets)
      || response.report.buckets.some((bucket) => !bucket
        || typeof bucket.key !== 'string'
        || typeof bucket.label !== 'string'
        || !Number.isInteger(bucket.value)
        || bucket.value < 0)) {
      throw new Error('The order-status summary is incomplete. Please retry.');
    }
    return response.report;
  }, [period, token]);

  const loadVendorPerformance = useCallback(async (signal) => {
    const response = await getAdminVendorPerformanceReport({
      token,
      range: period,
      page: 1,
      limit: 5,
      signal,
    });
    if (!response?.success || !Array.isArray(response.report?.vendors)
      || response.report.vendors.some((vendor) => !vendor
        || typeof vendor.id !== 'string'
        || typeof vendor.name !== 'string'
        || !Number.isInteger(vendor.orders)
        || vendor.orders < 0)) {
      throw new Error('The vendor performance summary is incomplete. Please retry.');
    }
    return response.report;
  }, [period, token]);

  const loadVendors = useCallback(async (signal) => {
    const response = await listVendors(token, { status: 'approved', page: 1, limit: 6 }, { signal });
    if (!response?.success || !Array.isArray(response.vendors)
      || !Number.isInteger(response.pagination?.total)) {
      throw new Error('The vendor directory response is incomplete. Please retry.');
    }
    return response;
  }, [token]);

  const loadActivity = useCallback(async (signal) => {
    const response = await listAuditLogs(token, { page: 1, limit: 5 }, { signal });
    if (!response?.success || !Array.isArray(response.logs)) {
      throw new Error('The recent activity response is incomplete. Please retry.');
    }
    return response;
  }, [token]);

  const loadApprovals = useCallback(async (signal) => {
    const response = await listVendorApprovals(token, { page: 1, limit: 4 }, { signal });
    if (!response?.success || !Array.isArray(response.approvals)
      || !Number.isInteger(response.pagination?.total)) {
      throw new Error('The vendor approval response is incomplete. Please retry.');
    }
    return response;
  }, [token]);

  const loadFailedPayments = useCallback(async (signal) => {
    const response = await getAdminDashboardFailedPayments(
      token,
      { range: period, limit: 4 },
      { signal },
    );
    if (!response?.success || !Number.isInteger(response.report?.totalFailedPayments)
      || response.report.totalFailedPayments < 0
      || !Array.isArray(response.report?.payments)
      || response.report.payments.some((payment) => !payment
        || typeof payment.id !== 'string'
        || typeof payment.orderId !== 'string'
        || typeof payment.currency !== 'string'
        || typeof payment.failureReason !== 'string'
        || typeof payment.failedAt !== 'string'
        || payment.amount === null
        || payment.amount === undefined
        || !isNonNegativeNumber(Number(payment.amount)))) {
      throw new Error('The failed payment summary is incomplete. Please retry.');
    }
    return response.report;
  }, [period, token]);

  const sales = useDashboardResource(loadSales, initialized, hasToken);
  const statuses = useDashboardResource(loadOrderStatus, initialized, hasToken);
  const vendorPerformance = useDashboardResource(loadVendorPerformance, initialized, hasToken);
  const vendors = useDashboardResource(loadVendors, initialized, hasToken);
  const activity = useDashboardResource(loadActivity, initialized, hasToken);
  const approvals = useDashboardResource(loadApprovals, initialized, hasToken);
  const failedPayments = useDashboardResource(loadFailedPayments, initialized, hasToken);

  const trend = (sales.data?.dailyTrend || []).map((item) => ({
    day: formatTrendDay(item.date, period),
    orders: Number(item.orders) || 0,
    netCollected: Number(item.netCollected) || 0,
  }));
  const vendorMetrics = new Map(
    (vendorPerformance.data?.vendors || []).map((vendor) => [vendor.id, vendor]),
  );
  const orderStatusBuckets = (statuses.data?.buckets || []).map((bucket) => ({
    ...bucket,
    color: STATUS_COLORS[bucket.key] || 'var(--color-text-tertiary)',
  }));
  const totalStatusOrders = orderStatusBuckets.reduce((total, bucket) => total + bucket.value, 0);
  const trendTickInterval = trend.length > 30 ? Math.ceil(trend.length / 10) : 0;
  const selectedRange = PERIOD_OPTIONS.find((option) => option.value === period)?.label || selectedLabel;

  return (
    <div className="admin-dashboard">
      <div className="admin-dashboard__kpis-controls">
        <span className="admin-dashboard__kpis-title">OVERVIEW</span>
        <div className="admin-dashboard__kpis-dropdown" ref={dropdownRef}>
          <button
            type="button"
            className="admin-dashboard__kpis-period"
            onClick={() => setIsOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={isOpen}
          >
            <IconCalendar size={13} stroke={1.8} />
            {selectedLabel}
            <IconChevronDown size={12} stroke={2} />
          </button>
          {isOpen && (
            <div className="admin-dashboard__kpis-dropdown-menu" role="menu" aria-label="Dashboard date range">
              {PERIOD_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={period === option.value}
                  className={`admin-dashboard__kpis-dropdown-item${period === option.value ? ' admin-dashboard__kpis-dropdown-item--active' : ''}`}
                  onClick={() => {
                    setPeriod(option.value);
                    setIsOpen(false);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="admin-dashboard__kpis">
        <div className="admin-dashboard__kpis-row">
          <KpiItem
            id="orders"
            label="Orders"
            value={sales.data ? formatNumber(sales.data.summary.orders) : '—'}
            sub={`Personal orders · ${selectedRange.toLowerCase()}`}
            loading={sales.loading}
            error={sales.error}
            retry={sales.retry}
            tone="blue"
          />
          <KpiItem
            id="revenue"
            label="Net collected"
            value={sales.data ? formatCurrency(sales.data.summary.netCollected) : '—'}
            sub="ZAR · After successful refunds"
            loading={sales.loading}
            error={sales.error}
            retry={sales.retry}
            tone="green"
          />
          <KpiItem
            id="vendors"
            label="Approved vendors"
            value={vendors.data ? formatNumber(vendors.data.pagination.total) : '—'}
            sub="With approved status"
            loading={vendors.loading}
            error={vendors.error}
            retry={vendors.retry}
            tone="blue"
          />
          <KpiItem
            id="failed"
            label="Failed payments"
            value={failedPayments.data ? formatNumber(failedPayments.data.totalFailedPayments) : '—'}
            sub={`Payment failures · ${selectedRange.toLowerCase()}`}
            loading={failedPayments.loading}
            error={failedPayments.error}
            retry={failedPayments.retry}
            tone="amber"
          />
        </div>
      </div>

      <section className="admin-charts">
        <div className="admin-card admin-card--wide">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Daily trend</span>
              <h2 className="admin-card__title">Orders &amp; net sales</h2>
            </div>
            <span className="admin-card__chip">{selectedLabel}</span>
          </header>
          <div className="admin-chart-legend">
            <span className="admin-chart-legend__item">
              <span className="admin-chart-legend__dot" style={{ background: 'var(--color-action-primary)' }} />
              Orders
            </span>
            <span className="admin-chart-legend__item">
              <span className="admin-chart-legend__dot" style={{ background: 'var(--success-500)' }} />
              Net collected
            </span>
          </div>
          <div className="admin-card__chart">
            {sales.loading && <ChartSkeleton />}
            {sales.error && <SectionMessage message={sales.error} retry={sales.retry} />}
            {sales.data && trend.length === 0 && (
              <SectionMessage
                empty
                title="No orders yet"
                description={`Orders placed during ${selectedRange.toLowerCase()} will appear in this trend.`}
              />
            )}
            {sales.data && trend.length > 0 && (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={trend} margin={{ top: 10, right: 12, bottom: 0, left: 8 }}>
                  <defs>
                    <linearGradient id="adminOrdersFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-action-primary)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--color-action-primary)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="adminRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--success-500)" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="var(--success-500)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} strokeDasharray="4 4" />
                  <XAxis
                    dataKey="day"
                    stroke="var(--color-text-tertiary)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    interval={trendTickInterval}
                    minTickGap={14}
                  />
                  <YAxis
                    yAxisId="orders"
                    stroke="var(--color-text-tertiary)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    width={38}
                    allowDecimals={false}
                  />
                  <YAxis
                    yAxisId="revenue"
                    orientation="right"
                    stroke="var(--color-text-tertiary)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tickFormatter={(value) => formatCurrency(value).replace('.00', '')}
                  />
                  <Tooltip
                    contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                    labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                    itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                    cursor={ADMIN_CHART_TOOLTIP_LINE_CURSOR}
                    formatter={(value, name) => (
                      name === 'Net collected'
                        ? [formatCurrency(value), name]
                        : [formatNumber(value), name]
                    )}
                  />
                  <Area
                    yAxisId="orders"
                    type="monotone"
                    dataKey="orders"
                    stroke="var(--color-action-primary)"
                    strokeWidth={2.5}
                    fill="url(#adminOrdersFill)"
                    name="Orders"
                  />
                  <Area
                    yAxisId="revenue"
                    type="monotone"
                    dataKey="netCollected"
                    stroke="var(--success-500)"
                    strokeWidth={2}
                    fill="url(#adminRevenueFill)"
                    name="Net collected"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="admin-card">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Selected period</span>
              <h2 className="admin-card__title">Order status mix</h2>
            </div>
          </header>
          <div className="admin-card__pie-wrap">
            <div className="admin-card__chart admin-card__chart--pie">
              {statuses.loading && <Skeleton className="admin-dashboard__pie-skeleton" />}
              {statuses.error && <SectionMessage message={statuses.error} retry={statuses.retry} />}
              {statuses.data && totalStatusOrders === 0 && (
                <SectionMessage
                  empty
                  title="No order statuses to show"
                  description={`Personal ZAR orders from ${selectedRange.toLowerCase()} will be grouped here.`}
                />
              )}
              {statuses.data && totalStatusOrders > 0 && (
                <>
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie
                        data={orderStatusBuckets}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={activeIndex !== null ? 78 : 72}
                        dataKey="value"
                        nameKey="label"
                        strokeWidth={0}
                        onMouseEnter={(_, index) => setActiveIndex(index)}
                        onMouseLeave={() => setActiveIndex(null)}
                        isAnimationActive
                        animationDuration={250}
                        animationEasing="ease-out"
                      >
                        {orderStatusBuckets.map((entry, index) => (
                          <Cell
                            key={entry.key}
                            fill={entry.color}
                            opacity={activeIndex === null || activeIndex === index ? 1 : 0.5}
                            style={{ cursor: 'pointer', transition: 'opacity 0.2s ease' }}
                          />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="admin-card__pie-center">
                    <span className="admin-card__pie-total">{formatNumber(statuses.data.totalOrders)}</span>
                    <span className="admin-card__pie-label">orders</span>
                  </div>
                </>
              )}
            </div>
            {statuses.data && totalStatusOrders > 0 && (
              <ul className="admin-legend">
                {orderStatusBuckets.map((entry, index) => (
                  <li
                    key={entry.key}
                    className={activeIndex === index ? 'admin-legend--active' : ''}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseLeave={() => setActiveIndex(null)}
                  >
                    <span className="admin-legend__dot" style={{ background: entry.color }} />
                    <span className="admin-legend__label">{entry.label}</span>
                    <span className="admin-legend__value">{formatNumber(entry.value)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="admin-card__pie-note">Personal orders · {selectedRange.toLowerCase()}</p>
        </div>
      </section>

      <section className="admin-grid">
        <div className="admin-card admin-card--wide">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Top performers</span>
              <h2 className="admin-card__title">Vendor orders</h2>
            </div>
            <div className="admin-card__head-actions">
              <span className="admin-card__chip">{selectedLabel}</span>
              <Link to="/admin/reports" className="admin-card__link">
                Reports <IconArrowRight size={13} stroke={2} />
              </Link>
            </div>
          </header>
          <div className="admin-chart-legend">
            <span className="admin-chart-legend__item">
              <span className="admin-chart-legend__dot" style={{ background: 'var(--color-action-primary)' }} />
              Orders
            </span>
          </div>
          <div className="admin-card__chart">
            {vendorPerformance.loading && <ChartSkeleton className="admin-dashboard__chart-skeleton--vendor" />}
            {vendorPerformance.error && (
              <SectionMessage message={vendorPerformance.error} retry={vendorPerformance.retry} />
            )}
            {vendorPerformance.data && vendorPerformance.data.vendors.length === 0 && (
              <SectionMessage
                empty
                title="No vendor orders yet"
                description={`Vendor rankings will appear when orders enter vendor workflow during ${selectedRange.toLowerCase()}.`}
              />
            )}
            {vendorPerformance.data && vendorPerformance.data.vendors.length > 0 && (
              <ResponsiveContainer width="100%" height={210}>
                <BarChart
                  data={vendorPerformance.data.vendors}
                  layout="vertical"
                  margin={{ top: 0, right: 28, bottom: 0, left: 0 }}
                >
                  <CartesianGrid stroke="var(--color-border-subtle)" horizontal={false} vertical strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    stroke="var(--color-text-tertiary)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="var(--color-text-tertiary)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={100}
                  />
                  <Tooltip
                    contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                    labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                    itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                    cursor={ADMIN_CHART_TOOLTIP_BAR_CURSOR}
                    formatter={(value) => [formatNumber(value), 'Orders']}
                  />
                  <Bar
                    dataKey="orders"
                    fill="var(--color-action-primary)"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                    name="Orders"
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="admin-card">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Audit log</span>
              <h2 className="admin-card__title">Recent admin activity</h2>
            </div>
            <Link to="/admin/audit" className="admin-card__link">
              View all <IconArrowRight size={13} stroke={2} />
            </Link>
          </header>
          <div className="admin-activity-wrap">
            <div className="admin-activity-scroll">
              {activity.loading && <ListSkeleton rows={4} />}
              {activity.error && <SectionMessage message={activity.error} retry={activity.retry} />}
              {activity.data && activity.data.logs.length === 0 && (
                <SectionMessage
                  empty
                  title="No recent admin activity"
                  description="Administrative changes will appear here when platform data is updated."
                />
              )}
              {activity.data && activity.data.logs.length > 0 && (
                <ul className="admin-activity-list">
                  {activity.data.logs.map((log) => (
                    <ActivityItem key={log.id} item={activityFromAuditLog(log)} />
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="admin-grid">
        <div className="admin-card admin-card--wide">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Vendor directory</span>
              <h2 className="admin-card__title">Approved cafeterias</h2>
            </div>
            <Link to="/admin/vendors" className="admin-card__link">
              View all <IconArrowRight size={13} stroke={2} />
            </Link>
          </header>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Service</th>
                  <th>Orders in range</th>
                  <th>Rating</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {vendors.loading && (
                  <tr><td colSpan="5"><ListSkeleton rows={3} /></td></tr>
                )}
                {vendors.error && (
                  <tr><td colSpan="5"><SectionMessage message={vendors.error} retry={vendors.retry} /></td></tr>
                )}
                {vendors.data && vendors.data.vendors.length === 0 && (
                  <tr>
                    <td colSpan="5">
                      <SectionMessage
                        empty
                        title="No approved cafeterias yet"
                        description="Approved vendors and their service status will appear here."
                      />
                    </td>
                  </tr>
                )}
                {vendors.data?.vendors.map((vendor) => (
                  <VendorRow
                    key={vendor.id}
                    vendor={vendor}
                    orders={vendorMetrics.get(vendor.id)?.orders}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="admin-card">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Needs attention</span>
              <h2 className="admin-card__title">Failed payments</h2>
            </div>
            {failedPayments.data && (
              <span className="admin-card__chip admin-card__chip--warning">
                <IconAlertTriangle size={13} stroke={2} />
                {formatNumber(failedPayments.data.totalFailedPayments)}
              </span>
            )}
          </header>
          <div className="admin-activity-wrap">
            <div className="admin-activity-scroll">
              {failedPayments.loading && <ListSkeleton rows={3} />}
              {failedPayments.error && (
                <SectionMessage message={failedPayments.error} retry={failedPayments.retry} />
              )}
              {failedPayments.data && failedPayments.data.payments.length === 0 && (
                <SectionMessage
                  empty
                  title="No payment issues"
                  description={`Failed payments from ${selectedRange.toLowerCase()} will appear here if they occur.`}
                />
              )}
              {failedPayments.data && failedPayments.data.payments.length > 0 && (
                <ul className="admin-failed-list">
                  {failedPayments.data.payments.map((payment) => (
                    <FailedPaymentRow key={payment.id} payment={payment} />
                  ))}
                </ul>
              )}
            </div>
            <Link to="/admin/orders" className="admin-activity-load-more">
              View orders
            </Link>
          </div>
        </div>
      </section>

      <section className="admin-grid admin-dashboard__bottom-grid">
        <div className="admin-card admin-card--wide">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Needs review</span>
              <h2 className="admin-card__title">Pending vendor approvals</h2>
            </div>
            {approvals.data && (
              <span className="admin-card__chip admin-card__chip--warning">
                {formatNumber(approvals.data.pagination.total)}
              </span>
            )}
          </header>
          <div className="admin-activity-wrap">
            <div className="admin-activity-scroll">
              {approvals.loading && <ListSkeleton rows={3} />}
              {approvals.error && <SectionMessage message={approvals.error} retry={approvals.retry} />}
              {approvals.data && approvals.data.approvals.length === 0 && (
                <SectionMessage
                  empty
                  title="You're all caught up"
                  description="New vendor applications will appear here when they need review."
                />
              )}
              {approvals.data && approvals.data.approvals.length > 0 && (
                <ul className="admin-pending-list">
                  {approvals.data.approvals.map((item) => (
                    <PendingApprovalItem key={item.id} item={item} />
                  ))}
                </ul>
              )}
            </div>
            <Link to="/admin/vendors" className="admin-activity-load-more">
              Review approvals
            </Link>
          </div>
        </div>
        <div className="admin-card admin-dashboard__scope-card">
          <header className="admin-card__head">
            <div>
              <span className="admin-card__eyebrow">Data scope</span>
              <h2 className="admin-card__title">What these figures include</h2>
            </div>
            <IconCircleCheck size={18} stroke={1.8} />
          </header>
          <p className="admin-dashboard__scope-copy">
            Sales and order trends cover personal cafeteria orders in ZAR. Net collected subtracts successful refunds.
            Corporate catering is reported separately.
          </p>
          <p className="admin-dashboard__scope-copy">
            Vendor status reflects approval; service availability is shown per primary location.
          </p>
        </div>
      </section>
    </div>
  );
}
