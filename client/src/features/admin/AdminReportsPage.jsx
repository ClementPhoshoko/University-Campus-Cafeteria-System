import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IconReceipt,
  IconBuildingStore,
  IconChartLine,
  IconClock,
  IconBriefcase,
  IconFileAnalytics,
  IconDownload,
  IconCalendar,
  IconPrinter,
  IconMail,
  IconArrowUpRight,
  IconChevronLeft,
  IconChevronRight,
  IconTrendingUp,
  IconChartBar,
  IconUsers,
  IconShoppingBag,
  IconStar,
  IconBuilding,
} from '@tabler/icons-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
} from 'recharts';
import Skeleton from '../../components/ui/Skeleton.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  emailAdminReport,
  getAdminPeakTimesReport,
  getAdminSalesReport,
  getAdminVendorPerformanceReport,
} from '../../services/adminReportsApi.js';
import { exportCorporateReport, getCorporateReport } from '../../services/corporateApi.js';
import { downloadCsvFile } from '../../utils/downloadCsv.js';
import {
  ADMIN_CHART_TOOLTIP_BAR_CURSOR,
  ADMIN_CHART_TOOLTIP_CONTENT_STYLE,
  ADMIN_CHART_TOOLTIP_ITEM_STYLE,
  ADMIN_CHART_TOOLTIP_LABEL_STYLE,
  ADMIN_CHART_TOOLTIP_LINE_CURSOR,
} from './adminChartTooltipStyles.js';
import {
  REPORT_TYPES,
  REPORT_RANGES,
  formatCurrency,
} from './adminMockData.js';

const ICON_MAP = {
  IconReceipt,
  IconBuildingStore,
  IconChartLine,
  IconClock,
  IconBriefcase,
};

const corporateDateTime = new Intl.DateTimeFormat('en-ZA', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
});
const salesDateTime = new Intl.DateTimeFormat('en-ZA', {
  day: '2-digit', month: 'short', timeZone: 'Africa/Johannesburg',
});

const PAYMENT_METHOD_LABELS = {
  bank_card: 'Bank card',
  digital_wallet: 'Digital wallet',
  instant_electronic_payment: 'Instant electronic payment',
  employee_subsidy: 'Employee subsidy',
  cost_centre: 'Cost centre',
  corporate_purchasing: 'Corporate purchasing',
};
const PAYMENT_METHOD_COLORS = ['#0A8CFF', '#22A559', '#D99A00', '#D94A4A', '#7357D9', '#1C9A9A'];

function formatCorporateWhen(value) {
  if (!value) return 'Date to be confirmed';
  try { return corporateDateTime.format(new Date(value)); } catch { return value; }
}

function StatTile({ label, value, sub, trend, icon: Icon, tone = 'blue' }) {
  const MetricIcon = Icon || ({
    Revenue: IconChartLine,
    Orders: IconReceipt,
    'Avg basket': IconShoppingBag,
    'New customers': IconUsers,
    'Top vendor revenue': IconBuildingStore,
    'Top vendor orders': IconReceipt,
    'Avg prep time': IconClock,
    'Avg rating': IconStar,
    Planned: IconCalendar,
    Ordered: IconReceipt,
    Produced: IconBuildingStore,
    'Peak hour': IconClock,
    'Peak day': IconCalendar,
    'Busiest 3-hour window': IconClock,
    'Quiet hour': IconClock,
    'Active cost centres': IconBuilding,
    'Avg order': IconReceipt,
  }[label] || IconChartBar);

  return (
    <div className={`admin-kpi admin-kpi--${tone}`}>
      <span className="admin-kpi__icon-wrap"><MetricIcon size={22} stroke={1.8} /></span>
      <div className="admin-kpi__body">
        <span className="admin-kpi__label">{label}</span>
        <span className="admin-kpi__value">{value}</span>
        {sub && <span className="admin-kpi__sub">{sub}</span>}
        {trend && (
          <div className="admin-kpi__foot">
            <IconTrendingUp size={14} stroke={2} />
            <span className="admin-kpi__delta admin-kpi__delta--up">{trend}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function SectionHeader({ eyebrow, title, sub, actions }) {
  return (
    <header className="admin-card__head admin-card__head--inline">
      <div>
        <span className="admin-card__eyebrow">{eyebrow}</span>
        <h3 className="admin-card__title">{title}</h3>
        {sub && <p className="admin-report-section__sub">{sub}</p>}
      </div>
      {actions && <div className="admin-report-section__actions">{actions}</div>}
    </header>
  );
}

function ReportKpiSkeleton({ label, sub }) {
  return (
    <div className="admin-kpi" aria-hidden="true">
      <Skeleton className="admin-kpi__skeleton-icon" />
      <div className="admin-kpi__body">
        <span className="admin-kpi__label">{label}</span>
        <Skeleton className="admin-kpi__skeleton-value" />
        {sub && <span className="admin-kpi__sub">{sub}</span>}
      </div>
    </div>
  );
}

function CorporateReportSkeleton() {
  return (
    <div className="admin-report-stack corporate-report-skeleton" role="status" aria-label="Loading corporate report" aria-busy="true">
      <section className="admin-reports__kpis" aria-hidden="true">
        {[
          ['Orders', 'Corporate catering orders'],
          ['Revenue', 'Net corporate revenue'],
          ['Avg order', 'Average event value'],
          ['Active cost centres', 'Business units'],
        ].map(([label, sub]) => <ReportKpiSkeleton key={label} label={label} sub={sub} />)}
      </section>

      <div className="admin-order-grid" aria-hidden="true">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Cost centre" title="Top business units" />
            <div className="corporate-report-skeleton__table">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Department</th>
                    <th>Orders</th>
                    <th>Revenue</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 4 }, (_, row) => (
                    <tr key={row}>
                      <td><Skeleton className="corporate-report-skeleton__code" /></td>
                      <td><Skeleton className="corporate-report-skeleton__department" /></td>
                      <td><Skeleton className="corporate-report-skeleton__orders" /></td>
                      <td><Skeleton className="corporate-report-skeleton__revenue" /></td>
                      <td>
                        <span className="corporate-report-skeleton__share">
                          <Skeleton className="corporate-report-skeleton__share-bar" />
                          <Skeleton className="corporate-report-skeleton__share-value" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="admin-card">
            <SectionHeader eyebrow="Pipeline" title="Upcoming corporate events" />
            <ul className="admin-cp-rows">
              {[0, 1, 2].map((key) => (
                <li className="admin-cp-row" key={key}>
                  <span className="admin-cp-row__icon"><Skeleton className="corporate-report-skeleton__event-icon" /></span>
                  <div className="admin-cp-row__body">
                    <div className="admin-cp-row__head">
                      <Skeleton className="corporate-report-skeleton__event-name" />
                      <Skeleton className="corporate-report-skeleton__cost-centre" />
                    </div>
                    <Skeleton className="corporate-report-skeleton__event-meta" />
                  </div>
                  <Skeleton className="corporate-report-skeleton__view" />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Vendors" title="Revenue by vendor" />
            <ul className="admin-report-list">
              {[0, 1, 2, 3].map((key) => (
                <li className="admin-report-row" key={key}>
                  <Skeleton className="corporate-report-skeleton__vendor-name" />
                  <Skeleton className="corporate-report-skeleton__vendor-bar" />
                  <span className="corporate-report-skeleton__vendor-total">
                    <Skeleton className="corporate-report-skeleton__revenue" />
                    <Skeleton className="corporate-report-skeleton__orders" />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── SALES ── */

function SalesReportSkeleton() {
  return (
    <div className="admin-report-stack" role="status" aria-label="Loading sales report" aria-busy="true">
      <section className="admin-reports__kpis" aria-hidden="true">
        {[
          ['Net collected', 'Successful payments less refunds'],
          ['Orders placed', 'Personal cafeteria orders'],
          ['Avg paid order', 'Net collected per paid order'],
          ['Refunded', 'Successful refunds'],
        ].map(([label, sub]) => <ReportKpiSkeleton key={label} label={label} sub={sub} />)}
      </section>
      <div className="admin-order-grid" aria-hidden="true">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Performance" title="Net collected and orders" />
            <Skeleton className="admin-sales-skeleton__chart" />
          </section>
        </div>
        <div className="admin-order-grid__side">
          {[0, 1].map((section) => (
            <section className="admin-card" key={section}>
              <SectionHeader eyebrow={section ? 'Sites' : 'Payments'} title={section ? 'Net collected by site' : 'Captured by method'} />
              <div className="admin-sales-skeleton__rows">
                {[0, 1, 2].map((row) => <Skeleton className="admin-sales-skeleton__row" key={row} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function formatSalesDay(value) {
  return salesDateTime.format(new Date(`${value}T12:00:00Z`));
}

function SalesReport({ range, token }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setReport(null);

    if (!token) {
      setError('Your session is unavailable. Sign in again to view this report.');
      setLoading(false);
      return () => controller.abort();
    }

    getAdminSalesReport({ token, range, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        if (!response?.success || !response.report?.summary
          || !Array.isArray(response.report.dailyTrend)
          || !Array.isArray(response.report.byPaymentMethod)
          || !Array.isArray(response.report.bySite)) {
          throw new Error('The sales report response was incomplete. Please retry.');
        }
        setReport(response.report);
      })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load the sales report.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [range, retry, token]);

  if (loading) return <SalesReportSkeleton />;
  if (error) {
    return (
      <div className="admin-sales-report__error" role="alert">
        <p>{error}</p>
        <button type="button" className="admin-action" onClick={() => setRetry((value) => value + 1)}>
          Retry
        </button>
      </div>
    );
  }
  if (!report) {
    return (
      <div className="admin-sales-report__error" role="alert">
        <p>Sales report data is unavailable.</p>
        <button type="button" className="admin-action" onClick={() => setRetry((value) => value + 1)}>
          Retry
        </button>
      </div>
    );
  }

  const { summary, dailyTrend, byPaymentMethod, bySite } = report;
  const paymentMethods = byPaymentMethod.map((entry, index) => ({
    ...entry,
    name: PAYMENT_METHOD_LABELS[entry.method] || entry.method,
    color: PAYMENT_METHOD_COLORS[index % PAYMENT_METHOD_COLORS.length],
  }));
  const hasOrders = summary.orders > 0;
  const hasPaymentCaptures = summary.captured > 0 && paymentMethods.length > 0;

  return (
    <div className="admin-report-stack">
      <section className="admin-reports__kpis" aria-label="Sales summary">
        <StatTile label="Net collected" value={formatCurrency(summary.netCollected)} sub="Successful payments less successful refunds" tone="blue" />
        <StatTile label="Orders placed" value={summary.orders.toLocaleString()} sub={`${summary.paidOrders.toLocaleString()} with successful payment`} tone="green" />
        <StatTile label="Avg paid order" value={formatCurrency(summary.avgPaidOrder)} sub="Net collected per paid order" tone="blue" />
        <StatTile label="Refunded" value={formatCurrency(summary.refunded)} sub="Successful refunds against these orders" tone="amber" />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader
              eyebrow="Performance"
              title="Net collected & orders placed"
              sub="Personal orders created in this range; net collected subtracts successful refunds against those orders."
              actions={<span className="admin-card__chip">{report.range.label}</span>}
            />
            {hasOrders ? (
              <div className="admin-card__chart">
                <ResponsiveContainer width="100%" height={300}>
                  <ComposedChart data={dailyTrend} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                    <defs>
                      <linearGradient id="reportSalesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0A8CFF" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="#0A8CFF" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatSalesDay}
                      stroke="#98A3AF"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis yAxisId="sales" tickFormatter={formatCurrency} stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="orders" orientation="right" stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      labelFormatter={(value) => formatSalesDay(value)}
                      formatter={(value, name) => [name === 'Net collected' ? formatCurrency(value) : value, name]}
                      contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                      labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                      itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                      cursor={ADMIN_CHART_TOOLTIP_LINE_CURSOR}
                    />
                    <Area yAxisId="sales" type="monotone" dataKey="netCollected" stroke="#0A8CFF" strokeWidth={2.5} fill="url(#reportSalesFill)" name="Net collected" />
                    <Line yAxisId="orders" type="monotone" dataKey="orders" stroke="#22A559" strokeWidth={2} dot={{ r: 3 }} name="Orders placed" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="admin-empty"><h3>No orders in this range</h3><p>Try a longer date range to view sales activity.</p></div>
            )}
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Payments" title="Captured by method" />
            {hasPaymentCaptures ? (
              <>
                <div className="admin-card__chart admin-card__chart--pie">
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={paymentMethods} innerRadius={50} outerRadius={70} paddingAngle={3} dataKey="captured">
                        {paymentMethods.map((entry) => <Cell key={entry.method} fill={entry.color} />)}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [formatCurrency(value), name]}
                        contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                        labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                        itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="admin-legend">
                  {paymentMethods.map((entry) => (
                    <li key={entry.method}>
                      <span className="admin-legend__dot" style={{ background: entry.color }} />
                      <span className="admin-legend__label">{entry.name}</span>
                      <span className="admin-legend__value">{entry.percent}%</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="admin-empty"><h3>No payment captures</h3><p>Payment method totals appear when successful payments have a positive captured amount.</p></div>
            )}
          </section>

          <section className="admin-card">
            <SectionHeader eyebrow="Sites" title="Top sites by net collected" />
            {bySite.length ? (
              <ul className="admin-cp-vendor-list">
                {bySite.map((site) => (
                  <li key={site.id} className="admin-cp-vendor">
                    <span className="admin-cp-vendor__logo" style={{ background: 'var(--color-action-secondary)' }}>
                      <IconReceipt size={16} stroke={1.8} color="var(--color-action-link)" />
                    </span>
                    <div className="admin-cp-vendor__body">
                      <span className="admin-cp-vendor__name">{site.name}</span>
                      <span className="admin-cp-vendor__cats">{site.orders.toLocaleString()} orders · {site.share}% of net collected</span>
                    </div>
                    <span className="admin-cp-vendor__meta"><span><strong>{formatCurrency(site.netCollected)}</strong></span></span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="admin-empty"><h3>No site totals</h3><p>Site totals appear when orders are placed.</p></div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── VENDOR PERFORMANCE ── */

function VendorPerformanceSkeleton() {
  return (
    <div className="admin-report-stack" role="status" aria-label="Loading vendor performance report" aria-busy="true">
      <section className="admin-reports__kpis" aria-hidden="true">
        {[
          ['Orders in scope', 'Personal vendor-workflow orders'],
          ['Completion rate', 'Collected or completed orders'],
          ['Avg prep time', 'Valid preparing-to-ready samples'],
          ['Avg rating', 'Ratings on scoped orders'],
        ].map(([label, sub]) => <ReportKpiSkeleton key={label} label={label} sub={sub} />)}
      </section>
      <div className="admin-order-grid" aria-hidden="true">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Rankings" title="Vendor rankings by order volume" sub="Personal orders that entered vendor workflow; payment-pending checkouts are excluded." />
            <div className="admin-vendor-performance__table-wrap" aria-hidden="true">
              <table className="admin-table admin-vendor-performance__table--skeleton">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Vendor</th>
                    <th>Orders</th>
                    <th>Completed</th>
                    <th>Cancelled</th>
                    <th>Rejected</th>
                    <th>Orders with successful refunds</th>
                    <th>Avg prep</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 3 }, (_, index) => (
                    <tr key={index}>
                      {Array.from({ length: 9 }, (_, column) => (
                        <td key={column}><Skeleton className={`admin-vendor-performance__skeleton-cell${column === 1 ? ' is-name' : ''}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Top items" title="Most ordered item snapshots" />
            <div className="admin-vendor-performance__loading-list">
              {[0, 1, 2].map((key) => (
                <div className="admin-vendor-performance__loading-item" key={key}>
                  <Skeleton className="admin-vendor-performance__loading-name" />
                  <Skeleton className="admin-vendor-performance__loading-meta" />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function VendorPerformanceReport({ range, token }) {
  const [report, setReport] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setReport(null);

    if (!token) {
      setError('Your session is unavailable. Sign in again to view this report.');
      setLoading(false);
      return () => controller.abort();
    }

    getAdminVendorPerformanceReport({ token, range, page, limit: pagination.limit, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        if (!response?.success || !response.report?.summary
          || !Array.isArray(response.report.vendors)
          || !Array.isArray(response.report.topItems)
          || !Number.isInteger(response.pagination?.total)) {
          throw new Error('The vendor performance report response was incomplete. Please retry.');
        }
        setReport(response.report);
        setPagination(response.pagination);
      })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load the vendor performance report.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [range, page, pagination.limit, retry, token]);

  if (loading) return <VendorPerformanceSkeleton />;
  if (error || !report) {
    return (
      <div className="admin-sales-report__error" role="alert">
        <p>{error || 'Vendor performance report data is unavailable.'}</p>
        <button type="button" className="admin-action" onClick={() => setRetry((value) => value + 1)}>
          Retry
        </button>
      </div>
    );
  }

  const { summary, vendors, topItems } = report;
  const percent = (value) => `${Number(value || 0).toFixed(1)}%`;

  return (
    <div className="admin-report-stack">
      <section className="admin-reports__kpis" aria-label="Vendor performance summary">
        <StatTile
          label="Orders in scope"
          value={Number(summary.orders || 0).toLocaleString()}
          sub={`${Number(summary.vendorCount || 0).toLocaleString()} vendors · top by volume: ${summary.topVendor?.name || '—'}`}
          tone="blue"
        />
        <StatTile
          label="Completion rate"
          value={percent(summary.completionRate)}
          sub={`${Number(summary.completedOrders || 0).toLocaleString()} of ${Number(summary.orders || 0).toLocaleString()} workflow orders`}
          tone="green"
        />
        <StatTile
          label="Avg prep time"
          value={summary.averagePrepMinutes == null ? '—' : `${Number(summary.averagePrepMinutes).toFixed(1)} min`}
          sub={summary.prepSampleCount ? `Based on ${summary.prepSampleCount.toLocaleString()} valid samples` : 'No valid prep samples'}
          tone="amber"
        />
        <StatTile
          label="Avg rating"
          value={summary.averageRating == null ? 'No ratings' : `${Number(summary.averageRating).toFixed(1)} / 5`}
          sub={`${Number(summary.ratingCount || 0).toLocaleString()} ratings on scoped orders`}
          tone="blue"
        />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader
              eyebrow="Rankings"
              title="Vendor rankings by order volume"
              sub="Personal orders that entered vendor workflow; payment-pending checkouts are excluded. Outcome rates use all scoped orders as the denominator."
            />
            {vendors.length ? (
              <>
                <div className="admin-table-wrap admin-vendor-performance__table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Vendor</th>
                        <th>Orders</th>
                        <th>Completed</th>
                        <th>Cancelled</th>
                        <th>Rejected</th>
                        <th>Orders with successful refunds</th>
                        <th>Avg prep</th>
                        <th>Rating</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendors.map((vendor) => (
                        <tr key={vendor.id} className="admin-order-row">
                          <td><span className="admin-report-rank"><span className="admin-report-rank__num">#{vendor.rank}</span></span></td>
                          <td className="admin-vendor-name">{vendor.name}</td>
                          <td>{Number(vendor.orders || 0).toLocaleString()}</td>
                          <td><strong>{Number(vendor.completedOrders || 0).toLocaleString()}</strong><small>{percent(vendor.completionRate)}</small></td>
                          <td>{Number(vendor.cancelledOrders || 0).toLocaleString()}<small>{percent(vendor.cancellationRate)}</small></td>
                          <td>{Number(vendor.rejectedOrders || 0).toLocaleString()}<small>{percent(vendor.rejectionRate)}</small></td>
                          <td>{Number(vendor.refundedOrders || 0).toLocaleString()}</td>
                          <td>
                            {vendor.averagePrepMinutes == null
                              ? '—'
                              : <><strong>{Number(vendor.averagePrepMinutes).toFixed(1)} min</strong><small>{Number(vendor.prepSampleCount || 0).toLocaleString()} samples</small></>}
                          </td>
                          <td>
                            {vendor.averageRating == null
                              ? 'No ratings'
                              : <><span className="admin-vendor-rating">★ {Number(vendor.averageRating).toFixed(1)}</span><small>{Number(vendor.ratingCount || 0).toLocaleString()} ratings</small></>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={pagination.page || page}
                  totalPages={pagination.totalPages || 1}
                  totalItems={pagination.total}
                  itemsPerPage={pagination.limit}
                  label="vendors"
                  onPageChange={setPage}
                />
              </>
            ) : (
              <div className="admin-empty"><h3>No vendor orders in this range</h3><p>Personal orders appear here after they enter vendor workflow.</p></div>
            )}
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Top items" title="Most ordered item snapshots" sub="Order-item units across submitted orders, including orders later cancelled or rejected." />
            {topItems.length ? (
              <ul className="admin-cp-vendor-list">
                {topItems.map((item) => (
                  <li key={`${item.vendor}-${item.name}`} className="admin-cp-vendor">
                    <span className="admin-cp-vendor__logo">
                      {item.logo_url ? (
                        <img
                          src={item.logo_url}
                          alt={item.vendor}
                          style={{
                            width: 16,
                            height: 16,
                            objectFit: 'contain',
                          }}
                        />
                      ) : (
                        <IconShoppingBag size={16} stroke={1.8} color="var(--color-action-link)" />
                      )}
                    </span>
                    <div className="admin-cp-vendor__body">
                      <span className="admin-cp-vendor__name">{item.name}</span>
                      <span className="admin-cp-vendor__cats">{item.vendor} · {Number(item.orders || 0).toLocaleString()} orders</span>
                    </div>
                    <span className="admin-cp-vendor__meta"><strong>{Number(item.units || 0).toLocaleString()} units</strong></span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="admin-empty"><h3>No item orders in this range</h3><p>Item snapshots appear when vendor-workflow orders contain items.</p></div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── DEMAND & WASTAGE ── */

function UnavailableDemandReport() {
  return (
    <section className="admin-card admin-reports__unavailable" aria-label="Demand and wastage unavailable">
      <span className="admin-card__eyebrow">Not available yet</span>
      <h3 className="admin-card__title">Demand &amp; wastage reporting is paused</h3>
      <p>Vendor wastage data is not being recorded yet. This report will be enabled once reliable data capture is available.</p>
    </section>
  );
}

/* ── PEAK TIMES (HEATMAP) ── */

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PEAK_HEATMAP_WINDOW_HOURS = 8;
const PEAK_HEATMAP_SHIFT_HOURS = 4;
const PEAK_HEATMAP_MAX_START = 24 - PEAK_HEATMAP_WINDOW_HOURS;
const formatHourLabel = (hour) => `${String(hour).padStart(2, '0')}:00`;

function PeakHeatmapControls({ hourStart, disabled = false, onShift }) {
  const hourEnd = Math.min(hourStart + PEAK_HEATMAP_WINDOW_HOURS - 1, 23);
  const rangeLabel = `${formatHourLabel(hourStart)}–${formatHourLabel(hourEnd).replace(':00', ':59')}`;

  return (
    <div className="admin-peak-report__heatmap-controls" role="group" aria-label="Shift displayed heatmap hours">
      <button
        type="button"
        className="admin-action admin-action--ghost admin-peak-report__shift-button"
        onClick={() => onShift(-PEAK_HEATMAP_SHIFT_HOURS)}
        disabled={disabled || hourStart === 0}
        aria-label={`Show 4 earlier hours than ${rangeLabel}`}
        title="Shift 4 hours earlier"
      >
        <IconChevronLeft size={15} stroke={2} />
      </button>
      <span className="admin-peak-report__hour-range" aria-live="polite">{rangeLabel}</span>
      <button
        type="button"
        className="admin-action admin-action--ghost admin-peak-report__shift-button"
        onClick={() => onShift(PEAK_HEATMAP_SHIFT_HOURS)}
        disabled={disabled || hourStart >= PEAK_HEATMAP_MAX_START}
        aria-label={`Show 4 later hours than ${rangeLabel}`}
        title="Shift 4 hours later"
      >
        <IconChevronRight size={15} stroke={2} />
      </button>
    </div>
  );
}

function PeakReportSkeleton() {
  const allHours = Array.from({ length: 24 }, (_, hour) => hour);

  return (
    <div className="admin-report-stack admin-peak-report" role="status" aria-label="Loading peak-times report" aria-busy="true">
      <section className="admin-reports__kpis" aria-hidden="true">
        {[
          ['Peak hour', 'Average orders per day'],
          ['Peak day', 'Average for this weekday'],
          ['Busiest 3-hour window', 'Average orders per day'],
          ['Quiet hour', 'Average orders per day'],
        ].map(([label, sub]) => <ReportKpiSkeleton key={label} label={label} sub={sub} />)}
      </section>
      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader
              eyebrow="Demand heatmap"
              title="Average orders by weekday & hour"
              sub="Average orders per weekday/hour. Use the arrows to shift the view by 4 hours."
              actions={<PeakHeatmapControls hourStart={0} disabled onShift={() => {}} />}
            />
            <div className="admin-heatmap admin-peak-report__heatmap-skeleton" aria-hidden="true">
              <div className="admin-heatmap__head">
                <span />
                <div className="admin-heatmap__hours-viewport">
                  <div className="admin-heatmap__hours-track">
                    {allHours.map((hour) => <Skeleton key={hour} className="admin-peak-report__hour-label" />)}
                  </div>
                </div>
              </div>
              {WEEKDAYS.map((day) => (
                <div key={day} className="admin-heatmap__row">
                  <span className="admin-heatmap__day">{day.slice(0, 3)}</span>
                  <div className="admin-heatmap__hours-viewport">
                    <div className="admin-heatmap__hours-track">
                      {allHours.map((hour) => (
                        <Skeleton key={hour} className="admin-peak-report__heatmap-cell" />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="admin-card">
            <SectionHeader eyebrow="By day" title="Orders by weekday" />
            <Skeleton className="admin-peak-report__chart-skeleton" aria-hidden="true" />
          </section>
        </div>
        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="By hour" title="Average hourly distribution" />
            <Skeleton className="admin-peak-report__chart-skeleton admin-peak-report__chart-skeleton--hourly" aria-hidden="true" />
          </section>
        </div>
      </div>
    </div>
  );
}

function PeakReport({ range, token }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [heatmapHourStart, setHeatmapHourStart] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setReport(null);

    if (!token) {
      setError('Your session is unavailable. Sign in again to view this report.');
      setLoading(false);
      return () => controller.abort();
    }

    getAdminPeakTimesReport({ token, range, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        if (!response?.success
          || !response.report?.summary
          || !Array.isArray(response.report.byHour)
          || !Array.isArray(response.report.byWeekday)
          || !Array.isArray(response.report.heatmap)) {
          throw new Error('The peak-times report response was incomplete. Please retry.');
        }
        setReport(response.report);
      })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load the peak-times report.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [range, retry, token]);

  if (loading) return <PeakReportSkeleton />;
  if (error || !report) {
    return (
      <div className="admin-sales-report__error" role="alert">
        <p>{error || 'Peak-times report data is unavailable.'}</p>
        <button type="button" className="admin-action" onClick={() => setRetry((value) => value + 1)}>
          Retry
        </button>
      </div>
    );
  }

  const { summary, byHour: hourlyTotals, byWeekday, heatmap } = report;
  if (!summary.orders) {
    return (
      <div className="admin-report-stack">
        <section className="admin-reports__kpis" aria-label="Peak-times summary">
          <StatTile label="Peak hour" value="—" sub="No orders in range" />
          <StatTile label="Peak day" value="—" sub="No orders in range" />
          <StatTile label="Busiest 3-hour window" value="—" sub="No orders in range" />
          <StatTile label="Quiet hour" value="—" sub="No orders in range" />
        </section>
        <div className="admin-empty">
          <h3>No vendor-workflow orders in this range</h3>
          <p>Try a longer date range to view peak ordering times.</p>
        </div>
      </div>
    );
  }

  const averagePerDay = (orders) => orders / summary.days;
  const hourlyData = hourlyTotals.map((row) => ({
    ...row,
    hourLabel: formatHourLabel(row.hour),
    averageOrders: averagePerDay(row.orders),
  }));
  const peakHour = hourlyData.reduce((best, row) => (
    row.averageOrders > best.averageOrders ? row : best
  ), hourlyData[0]);
  const quietHour = hourlyData.reduce((quietest, row) => (
    row.averageOrders < quietest.averageOrders ? row : quietest
  ), hourlyData[0]);
  const peakDay = byWeekday.reduce((best, row) => (
    row.averageOrders > best.averageOrders ? row : best
  ), byWeekday[0]);
  let busiestWindow = { start: 0, averageOrders: -1 };
  for (let start = 0; start <= hourlyData.length - 3; start += 1) {
    const windowOrders = hourlyData.slice(start, start + 3)
      .reduce((total, row) => total + row.orders, 0);
    const windowAverage = averagePerDay(windowOrders);
    if (windowAverage > busiestWindow.averageOrders) {
      busiestWindow = { start, averageOrders: windowAverage };
    }
  }
  const windowEnd = busiestWindow.start + 2;
  const heatmapMax = Math.max(...heatmap.map((cell) => cell.averageOrders));
  const heatmapBySlot = new Map(heatmap.map((cell) => [`${cell.weekday}-${cell.hour}`, cell]));
  const heatmapTrackStyle = {
    transform: `translateX(-${(heatmapHourStart / 24) * 100}%)`,
  };

  return (
    <div className="admin-report-stack admin-peak-report">
      <section className="admin-reports__kpis" aria-label="Peak-times summary">
        <StatTile label="Peak hour" value={peakHour.hourLabel} sub={`${peakHour.averageOrders.toFixed(1)} orders per day on average`} tone="blue" />
        <StatTile label="Peak day" value={WEEKDAYS[peakDay.weekday - 1]} sub={`${Number(peakDay.averageOrders).toFixed(1)} orders per matching weekday`} tone="green" />
        <StatTile
          label="Busiest 3-hour window"
          value={`${formatHourLabel(busiestWindow.start)}–${formatHourLabel(windowEnd).replace(':00', ':59')}`}
          sub={`${busiestWindow.averageOrders.toFixed(1)} orders per day on average`}
          tone="amber"
        />
        <StatTile label="Quiet hour" value={quietHour.hourLabel} sub={`${quietHour.averageOrders.toFixed(1)} orders per day on average`} tone="blue" />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader
              eyebrow="Demand heatmap"
              title="Average orders by weekday & hour"
              sub="Average orders per weekday/hour in Africa/Johannesburg time. Use the arrows to shift 4 hours at a time."
              actions={(
                <PeakHeatmapControls
                  hourStart={heatmapHourStart}
                  onShift={(amount) => setHeatmapHourStart((current) => (
                    Math.max(0, Math.min(PEAK_HEATMAP_MAX_START, current + amount))
                  ))}
                />
              )}
            />
            <div className="admin-heatmap">
              <div className="admin-heatmap__head">
                <span />
                <div className="admin-heatmap__hours-viewport">
                  <div className="admin-heatmap__hours-track" style={heatmapTrackStyle}>
                    {hourlyData.map((row) => (
                      <span key={row.hour} className="admin-heatmap__hour">{row.hourLabel}</span>
                    ))}
                  </div>
                </div>
              </div>
              {WEEKDAYS_SHORT.map((day, dayIndex) => (
                <div key={day} className="admin-heatmap__row">
                  <span className="admin-heatmap__day">{day}</span>
                  <div className="admin-heatmap__hours-viewport">
                    <div className="admin-heatmap__hours-track" style={heatmapTrackStyle}>
                      {hourlyData.map((row) => {
                        const cell = heatmapBySlot.get(`${dayIndex + 1}-${row.hour}`);
                        const averageOrders = Number(cell?.averageOrders || 0);
                        const intensity = heatmapMax ? averageOrders / heatmapMax : 0;
                        const cellLabel = averageOrders >= 100
                          ? Math.round(averageOrders).toString()
                          : averageOrders.toFixed(1);
                        return (
                          <div
                            key={`${day}-${row.hour}`}
                            className="admin-heatmap__cell"
                            style={{
                              background: `rgba(10, 140, 255, ${0.06 + intensity * 0.85})`,
                              borderColor: `rgba(10, 140, 255, ${0.1 + intensity * 0.4})`,
                            }}
                            title={`${day} ${row.hourLabel}: ${averageOrders.toFixed(2)} average orders; ${cell?.orders ?? 0} total in range`}
                          >
                            <span>{cellLabel}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="admin-card">
            <SectionHeader eyebrow="By day" title="Average orders by weekday" sub="Average per occurrence of each weekday in the selected range." />
            <div className="admin-card__chart">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={byWeekday} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                  <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                  <XAxis dataKey="weekday" tickFormatter={(weekday) => WEEKDAYS_SHORT[weekday - 1]} stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    labelFormatter={(weekday) => WEEKDAYS[weekday - 1]}
                    formatter={(value) => [`${Number(value).toFixed(2)} orders`, 'Daily average']}
                    cursor={ADMIN_CHART_TOOLTIP_BAR_CURSOR}
                    contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                    labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                    itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                  />
                  <Bar dataKey="averageOrders" fill="#0A8CFF" radius={[6, 6, 0, 0]} name="Average orders" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="By hour" title="Average hourly distribution" sub="Average orders per hour across the selected date range." />
            <div className="admin-card__chart">
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={hourlyData} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                  <defs>
                    <linearGradient id="peakAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0A8CFF" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#0A8CFF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                  <XAxis dataKey="hourLabel" interval={2} stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    formatter={(value) => [`${Number(value).toFixed(2)} orders per day`, 'Hourly average']}
                    contentStyle={ADMIN_CHART_TOOLTIP_CONTENT_STYLE}
                    labelStyle={ADMIN_CHART_TOOLTIP_LABEL_STYLE}
                    itemStyle={ADMIN_CHART_TOOLTIP_ITEM_STYLE}
                    cursor={ADMIN_CHART_TOOLTIP_LINE_CURSOR}
                  />
                  <Area type="monotone" dataKey="averageOrders" stroke="#0A8CFF" strokeWidth={2.5} fill="url(#peakAreaFill)" name="Average orders" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── CORPORATE ── */

export function CorporateReport({ approvalPath = '/admin/corporate-approvals' } = {}) {
  const navigate = useNavigate();
  const { session, initialized } = useAuth();
  const token = session?.access_token;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!initialized) return undefined;

    const controller = new AbortController();
    setLoading(true);
    setError('');
    setReport(null);

    if (!token) {
      setError('Your session is unavailable. Sign in again to view this report.');
      setLoading(false);
      return () => controller.abort();
    }

    getCorporateReport({ token, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        if (!response?.success
          || !response.report?.summary
          || !Array.isArray(response.report.byCostCentre)
          || !Array.isArray(response.report.byVendor)
          || !Array.isArray(response.report.upcoming)) {
          throw new Error('The corporate report response was incomplete. Please retry.');
        }
        setReport(response.report);
      })
      .catch((err) => {
        if (!controller.signal.aborted && err.name !== 'AbortError') {
          setError(err.message || 'Could not load the corporate report.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [initialized, retry, token]);

  if (loading) {
    return <CorporateReportSkeleton />;
  }

  if (error) {
    return (
      <div className="admin-sales-report__error" role="alert">
        <p>{error}</p>
        <button type="button" className="admin-action" onClick={() => setRetry((value) => value + 1)}>
          Retry
        </button>
      </div>
    );
  }

  const summary = report?.summary || { orders: 0, revenue: 0, avgOrder: 0, growth: '0%' };
  const byCostCentre = report?.byCostCentre || [];
  const byVendor = report?.byVendor || [];
  const upcoming = report?.upcoming || [];
  const shareBase = Number(summary.revenue) || 0;
  const vendorBase = Number(byVendor[0]?.revenue) || 0;

  return (
    <div className="admin-report-stack">
      <section className="admin-reports__kpis">
        <StatTile label="Orders" value={summary.orders} trend={summary.growth} tone="blue" />
        <StatTile label="Revenue" value={formatCurrency(summary.revenue)} tone="green" />
        <StatTile label="Avg order" value={formatCurrency(summary.avgOrder)} sub="per event" tone="amber" />
        <StatTile label="Active cost centres" value={byCostCentre.length} sub="business units" tone="blue" />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Cost centre" title="Top business units" />
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Department</th>
                  <th>Orders</th>
                  <th>Revenue</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {byCostCentre.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <div className="admin-empty"><h3>No corporate orders yet</h3><p>Cost centre totals appear once a catering request is approved.</p></div>
                    </td>
                  </tr>
                ) : byCostCentre.map((cc) => {
                  const share = shareBase ? Math.round((cc.revenue / shareBase) * 100) : 0;
                  return (
                    <tr key={cc.code} className="admin-order-row">
                      <td><span className="admin-user-num">{cc.code}</span></td>
                      <td className="admin-vendor-name">{cc.name}</td>
                      <td>{cc.orders}</td>
                      <td><strong>{formatCurrency(cc.revenue)}</strong></td>
                      <td>
                        <div className="admin-report-row__bar admin-report-row__bar--mini">
                          <span className="admin-report-row__bar-fill" style={{ width: `${share}%` }} />
                        </div>
                        <small>{share}%</small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="admin-card">
            <SectionHeader eyebrow="Pipeline" title="Upcoming corporate events" />
            {upcoming.length === 0 ? (
              <div className="admin-empty"><h3>No upcoming events</h3><p>Approved catering with a future delivery date will appear here.</p></div>
            ) : (
              <ul className="admin-cp-rows">
                {upcoming.map((event) => (
                  <li key={event.id} className="admin-cp-row">
                    <div className="admin-cp-row__icon"><IconBriefcase size={18} stroke={1.8} /></div>
                    <div className="admin-cp-row__body">
                      <div className="admin-cp-row__head">
                        <span className="admin-cp-row__name">{event.event}</span>
                        <span className="admin-tag admin-tag--blue">{event.costCentre}</span>
                      </div>
                      <span className="admin-cp-row__loc">
                        <IconCalendar size={11} stroke={1.8} /> {formatCorporateWhen(event.when)} · {event.attendees} attendees · {event.vendor}
                      </span>
                    </div>
                    <div className="admin-cp-row__meta">
                      <button
                        type="button"
                        className="admin-link-cta"
                        onClick={() => navigate(`${approvalPath}?orderId=${encodeURIComponent(event.id)}`)}
                      >
                        View <IconArrowUpRight size={13} stroke={2} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Vendors" title="Revenue by vendor" />
            {byVendor.length === 0 ? (
              <div className="admin-empty"><h3>No vendor revenue yet</h3><p>Vendor totals appear once corporate orders are approved.</p></div>
            ) : (
              <ul className="admin-report-list">
                {byVendor.map((vendor) => (
                  <li key={vendor.vendor} className="admin-report-row">
                    <span className="admin-report-row__label">{vendor.vendor}</span>
                    <div className="admin-report-row__bar">
                      <span className="admin-report-row__bar-fill" style={{ width: `${vendorBase ? (vendor.revenue / vendorBase) * 100 : 0}%` }} />
                    </div>
                    <span className="admin-report-row__value">
                      <strong>{formatCurrency(vendor.revenue)}</strong>
                      <small>{vendor.orders} orders</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── MAIN ── */

async function loadReportForPdf({ type, range, token }) {
  if (!token) throw new Error('Your session is unavailable. Sign in again to export this report.');

  if (type === 'sales') {
    const response = await getAdminSalesReport({ token, range });
    if (!response?.success || !response.report?.summary
      || !Array.isArray(response.report.dailyTrend)
      || !Array.isArray(response.report.byPaymentMethod)
      || !Array.isArray(response.report.bySite)) {
      throw new Error('The sales report response was incomplete. Please retry.');
    }
    return response.report;
  }

  if (type === 'vendors') {
    const firstPage = await getAdminVendorPerformanceReport({ token, range, page: 1, limit: 50 });
    if (!firstPage?.success || !firstPage.report?.summary
      || !Array.isArray(firstPage.report.vendors)
      || !Array.isArray(firstPage.report.topItems)
      || !Number.isInteger(firstPage.pagination?.totalPages)) {
      throw new Error('The vendor performance report response was incomplete. Please retry.');
    }

    const vendors = [...firstPage.report.vendors];
    for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
      const response = await getAdminVendorPerformanceReport({ token, range, page, limit: 50 });
      if (!response?.success || !Array.isArray(response.report?.vendors)) {
        throw new Error('Could not load all vendor rows for the PDF. Please retry.');
      }
      vendors.push(...response.report.vendors);
    }
    return { ...firstPage.report, vendors };
  }

  if (type === 'peak') {
    const response = await getAdminPeakTimesReport({ token, range });
    if (!response?.success || !response.report?.summary
      || !Array.isArray(response.report.byHour)
      || !Array.isArray(response.report.byWeekday)
      || !Array.isArray(response.report.heatmap)) {
      throw new Error('The Peak Times report response was incomplete. Please retry.');
    }
    return response.report;
  }

  if (type === 'corporate') {
    const response = await getCorporateReport({ token });
    if (!response?.success || !response.report?.summary
      || !Array.isArray(response.report.byCostCentre)
      || !Array.isArray(response.report.byVendor)
      || !Array.isArray(response.report.upcoming)) {
      throw new Error('The Corporate report response was incomplete. Please retry.');
    }
    return response.report;
  }

  throw new Error('PDF and email exports are unavailable for this report.');
}

async function createActiveReportPdf({ type, range, token }) {
  const report = await loadReportForPdf({ type, range, token });
  const [pdfModule, brandModule] = await Promise.all([
    import('./adminReportPdf.js'),
    import('./adminReportPdfBrand.js'),
  ]);
  const logoDataUrl = await brandModule.loadAdminReportLogo();
  return {
    pdf: pdfModule.createAdminReportPdf({ type, range, report, logoDataUrl }),
    download: pdfModule.downloadAdminReportPdf,
  };
}

export default function AdminReportsPage() {
  const [tab, setTab] = useState('sales');
  const [range, setRange] = useState('30d');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [pdfExporting, setPdfExporting] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSent, setEmailSent] = useState('');
  const { session } = useAuth();

  const currentReport = REPORT_TYPES.find((r) => r.id === tab);
  const exportLiveCorporateCsv = async () => {
    if (tab !== 'corporate' || !session?.access_token || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const csv = await exportCorporateReport({ token: session.access_token });
      downloadCsvFile(csv, `corporate-report-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (error) {
      setExportError(error.message || 'Could not export the corporate report.');
    } finally {
      setExporting(false);
    }
  };

  const exportActiveReportPdf = async () => {
    if (tab === 'demand' || !session?.access_token || pdfExporting || emailSending) return;
    setPdfExporting(true);
    setExportError('');
    try {
      const { pdf, download } = await createActiveReportPdf({
        type: tab,
        range,
        token: session.access_token,
      });
      download(pdf);
    } catch (error) {
      setExportError(error.message || 'Could not create the report PDF.');
    } finally {
      setPdfExporting(false);
    }
  };

  const openEmailDialog = () => {
    setEmailError('');
    setEmailSent('');
    setEmailDialogOpen(true);
  };

  const emailActiveReport = async (event) => {
    event.preventDefault();
    if (tab === 'demand' || !session?.access_token || emailSending || pdfExporting) return;
    setEmailSending(true);
    setEmailError('');
    setEmailSent('');
    try {
      const { pdf } = await createActiveReportPdf({ type: tab, range, token: session.access_token });
      const response = await emailAdminReport({
        token: session.access_token,
        recipient: emailRecipient.trim(),
        type: tab,
        range: tab === 'corporate' ? undefined : range,
        pdfBase64: pdf.base64,
      });
      if (!response?.success) throw new Error('The report email could not be confirmed. Please retry.');
      setEmailSent(`Report PDF sent to ${emailRecipient.trim()}.`);
    } catch (error) {
      setEmailError(error.message || 'Could not email the report.');
    } finally {
      setEmailSending(false);
    }
  };

  const renderReport = () => {
    switch (tab) {
      case 'sales': return <SalesReport range={range} token={session?.access_token} />;
      case 'vendors': return <VendorPerformanceReport key={range} range={range} token={session?.access_token} />;
      case 'demand': return <UnavailableDemandReport />;
      case 'peak': return <PeakReport key={range} range={range} token={session?.access_token} />;
      case 'corporate': return <CorporateReport />;
      default: return <SalesReport />;
    }
  };

  return (
    <div className="admin-orders">
      <header className="admin-vendors__header">
        <div>
          <span className="admin-card__eyebrow">Analytics</span>
          <p className="admin-vendors__sub">
            Generate sales, vendor performance, demand & wastage, peak times and corporate catering reports.
          </p>
        </div>
        <div className="admin-vendors__actions">
          <button
            type="button"
            className="admin-action"
            onClick={openEmailDialog}
            disabled={tab === 'demand' || !session?.access_token || emailSending || pdfExporting}
          >
            <IconMail size={13} stroke={2} />
            Email report
          </button>
          <button
            type="button"
            className="admin-action"
            onClick={exportActiveReportPdf}
            disabled={tab === 'demand' || !session?.access_token || pdfExporting || emailSending}
          >
            <IconPrinter size={13} stroke={2} />
            {pdfExporting ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          <button
            type="button"
            className="admin-action admin-action--approve admin-reports__export-button"
            onClick={exportLiveCorporateCsv}
            disabled={tab !== 'corporate' || exporting || pdfExporting || emailSending}
            title="Download the Corporate report as CSV."
          >
            <IconDownload size={13} stroke={2} />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </header>

      <p className="admin-reports__export-help" id="admin-report-export-help">
        {tab === 'corporate'
          ? 'Download or email the live Corporate report as a PDF. The separate CSV export is audit-logged; Corporate data is not date-filtered.'
          : tab === 'sales'
            ? 'Download or email a PDF snapshot of the live Sales report for the selected date range.'
            : tab === 'vendors'
              ? 'Download or email a PDF snapshot of the live Vendor Performance report for the selected date range.'
              : tab === 'peak'
                ? 'Download or email a PDF snapshot of the live Peak Times report for the selected date range.'
                : 'Demand & wastage reporting is unavailable until vendor wastage data is recorded.'}
      </p>
      {exportError && <p className="admin-reports__export-error" role="alert">{exportError}</p>}

      <div className="admin-vendors__tabs" role="tablist">
        {REPORT_TYPES.map((t) => {
          const Icon = ICON_MAP[t.icon];
          const unavailable = t.id === 'demand';
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-disabled={unavailable || undefined}
              title={unavailable ? 'Unavailable until vendor wastage data is being recorded.' : undefined}
              className={`admin-vendors__tab${tab === t.id ? ' admin-vendors__tab--active' : ''}${unavailable ? ' admin-reports__tab--unavailable' : ''}`}
              onClick={() => { if (!unavailable) setTab(t.id); }}
            >
              {Icon && <Icon size={16} stroke={1.8} />}
              {t.label}
              {unavailable && <span className="admin-reports__tab-status">Unavailable</span>}
            </button>
          );
        })}
      </div>

      <div className="admin-reports__controls">
        {tab !== 'corporate' && tab !== 'demand' && (
          <div className="admin-reports__filters">
            <div className="admin-reports__filter-label">
              <IconCalendar size={14} stroke={1.8} />
              Range
            </div>
            <div className="admin-vendors__chips" role="group" aria-label="Date range">
              {REPORT_RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={range === r.id}
                  className={`admin-vendors__chip${range === r.id ? ' admin-vendors__chip--active' : ''}`}
                  onClick={() => setRange(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="admin-reports__active-name">
          <IconFileAnalytics size={14} stroke={1.8} />
          {tab === 'corporate'
            ? 'Corporate · Live report'
            : tab === 'demand'
              ? 'Demand & wastage · Unavailable'
              : `${currentReport?.label} · ${REPORT_RANGES.find((r) => r.id === range).label}`}
        </div>
      </div>

      {renderReport()}
      {emailDialogOpen && (
        <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-report-email-title">
          <button
            type="button"
            className="admin-modal__overlay"
            aria-label="Close email report dialog"
            disabled={emailSending}
            onClick={() => { if (!emailSending) setEmailDialogOpen(false); }}
          />
          <form className="admin-modal__card admin-report-email-modal" onSubmit={emailActiveReport}>
            <header className="admin-modal__head">
              <div>
                <h2 className="admin-modal__title" id="admin-report-email-title">Email report PDF</h2>
                <p className="admin-modal__sub">
                  Send the {tab === 'corporate' ? 'Corporate' : currentReport?.label} report
                  {tab !== 'corporate' ? ` for ${REPORT_RANGES.find((item) => item.id === range)?.label}` : ''}
                  {' '}as a PDF attachment.
                </p>
              </div>
            </header>
            <div className="admin-modal__body admin-modal__body--single">
              <div className="admin-modal__left">
                <label className="admin-modal__field admin-modal__field--full" htmlFor="admin-report-email-recipient">
                  <span>Recipient email</span>
                  <input
                    id="admin-report-email-recipient"
                    className="admin-input"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={emailRecipient}
                    onChange={(event) => {
                      setEmailRecipient(event.target.value);
                      setEmailError('');
                      setEmailSent('');
                    }}
                    required
                    disabled={emailSending}
                  />
                </label>
              </div>
            </div>
            {emailError && <p className="admin-reports__export-error" role="alert">{emailError}</p>}
            {emailSent && <p className="admin-report-email__success" role="status">{emailSent}</p>}
            <footer className="admin-modal__foot">
              <button type="button" className="admin-action" onClick={() => setEmailDialogOpen(false)} disabled={emailSending}>
                Close
              </button>
              <button type="submit" className="admin-action admin-action--approve" disabled={emailSending || !emailRecipient.trim() || !!emailSent}>
                <IconMail size={13} stroke={2} />
                {emailSending ? 'Sending…' : 'Send report'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}
