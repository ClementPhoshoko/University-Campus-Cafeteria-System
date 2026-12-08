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
  IconTrendingUp,
  IconLeaf,
  IconAlertTriangle,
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
  Legend,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
} from 'recharts';
import Skeleton from '../../components/ui/Skeleton.jsx';
import SkeletonTable from '../../components/ui/SkeletonTable.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getAdminSalesReport, getAdminVendorPerformanceReport } from '../../services/adminReportsApi.js';
import { exportCorporateReport, getCorporateReport } from '../../services/corporateApi.js';
import { downloadCsvFile } from '../../utils/downloadCsv.js';
import {
  REPORT_TYPES,
  REPORT_RANGES,
  DEMAND_REPORT,
  PEAK_REPORT,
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
    'Lunch window': IconClock,
    'Quiet hours': IconClock,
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
              <SkeletonTable rows={4} columns={5} />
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
                      contentStyle={{
                        background: 'rgba(255,255,255,0.96)',
                        border: '1px solid #E4F2FF',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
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
                        contentStyle={{
                          background: 'rgba(255,255,255,0.96)',
                          border: '1px solid #E4F2FF',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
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
                    <span className="admin-cp-vendor__logo" style={{ background: 'var(--color-action-secondary)' }}>
                      <IconLeaf size={16} stroke={1.8} color="var(--color-action-link)" />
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

function DemandReport() {
  const { plannedVsActual, trend, byMeal } = DEMAND_REPORT;

  return (
    <div className="admin-report-stack">
      <section className="admin-reports__kpis" aria-label="Demand summary">
        <StatTile label="Planned" value={plannedVsActual.planned.toLocaleString()} sub="units this period" tone="blue" />
        <StatTile label="Ordered" value={plannedVsActual.ordered.toLocaleString()} sub={`${Math.round((plannedVsActual.ordered / plannedVsActual.planned) * 100)}% of plan`} tone="green" />
        <StatTile label="Produced" value={plannedVsActual.produced.toLocaleString()} sub="kitchen output" tone="blue" />
        <StatTile
          label="Waste rate"
          value={`${plannedVsActual.wasteRate.toFixed(1)}%`}
          sub={`${plannedVsActual.unsold.toLocaleString()} unsold / ${plannedVsActual.wasted.toLocaleString()} wasted`}
          icon={IconAlertTriangle}
          tone="amber"
        />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Weekly" title="Planned vs ordered vs wasted" />
            <div className="admin-card__chart">
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={trend} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                  <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                  <XAxis dataKey="week" stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.96)',
                      border: '1px solid #E4F2FF',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="planned" fill="#E4F2FF" radius={[4, 4, 0, 0]} name="Planned" />
                  <Bar dataKey="ordered" fill="#0A8CFF" radius={[4, 4, 0, 0]} name="Ordered" />
                  <Bar dataKey="produced" fill="#22A559" radius={[4, 4, 0, 0]} name="Produced" />
                  <Line type="monotone" dataKey="wasted" stroke="#D94A4A" strokeWidth={2} name="Wasted" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="admin-card">
            <SectionHeader eyebrow="By meal" title="Demand vs waste by item" />
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Meal</th>
                  <th>Planned</th>
                  <th>Ordered</th>
                  <th>Produced</th>
                  <th>Wasted</th>
                  <th>Waste %</th>
                </tr>
              </thead>
              <tbody>
                {byMeal.map((m) => {
                  const pct = Math.round((m.wasted / m.produced) * 100);
                  return (
                    <tr key={m.meal} className="admin-order-row">
                      <td className="admin-vendor-name">{m.meal}</td>
                      <td>{m.planned.toLocaleString()}</td>
                      <td>{m.ordered.toLocaleString()}</td>
                      <td>{m.produced.toLocaleString()}</td>
                      <td>{m.wasted.toLocaleString()}</td>
                      <td>
                        <span className={`admin-flag admin-flag--${pct < 5 ? 'success' : pct < 10 ? 'warning' : 'error'}`}>
                          {pct}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="Insights" title="Waste reduction tips" />
            <ul className="admin-report-tips">
              <li>
                <span className="admin-report-tips__icon admin-report-tips__icon--success"><IconLeaf size={14} stroke={2} /></span>
                <span><strong>Vegetable Pasta</strong> sold out 2x in the last week — increase planned quantity by ~10%.</span>
              </li>
              <li>
                <span className="admin-report-tips__icon admin-report-tips__icon--warning"><IconAlertTriangle size={14} stroke={2} /></span>
                <span><strong>Berry Scone</strong> over-produced on Mondays. Drop production by 8% on Mondays.</span>
              </li>
              <li>
                <span className="admin-report-tips__icon admin-report-tips__icon--info"><IconChartBar size={14} stroke={2} /></span>
                <span><strong>House Cappuccino</strong> demand peaks 11:00 – 13:00 — stagger prep rounds to reduce waste.</span>
              </li>
              <li>
                <span className="admin-report-tips__icon admin-report-tips__icon--success"><IconLeaf size={14} stroke={2} /></span>
                <span>Save the average <strong>R 9 400 / month</strong> by tuning top 5 menu items to actual demand.</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── PEAK TIMES (HEATMAP) ── */

function PeakReport() {
  const { byHour, byDayOfWeek, heatmap } = PEAK_REPORT;

  const maxHeat = Math.max(...heatmap.map((h) => h.value));
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17'];

  return (
    <div className="admin-report-stack">
      <section className="admin-reports__kpis">
        <StatTile label="Peak hour" value="13:00" sub="386 orders · daily avg" tone="blue" />
        <StatTile label="Peak day" value="Thursday" sub="728 orders · avg" tone="green" />
        <StatTile label="Lunch window" value="12:00 – 14:00" sub="62% of daily orders" tone="amber" />
        <StatTile label="Quiet hours" value="08:00 – 10:00" sub="ideal for promos" tone="blue" />
      </section>

      <div className="admin-order-grid">
        <div className="admin-order-grid__main">
          <section className="admin-card">
            <SectionHeader eyebrow="Demand heatmap" title="Orders by day & hour" />
            <div className="admin-heatmap">
              <div className="admin-heatmap__head">
                <span></span>
                {hours.map((h) => (
                  <span key={h} className="admin-heatmap__hour">{h}:00</span>
                ))}
              </div>
              {days.map((d) => (
                <div key={d} className="admin-heatmap__row">
                  <span className="admin-heatmap__day">{d}</span>
                  {hours.map((h) => {
                    const cell = heatmap.find((x) => x.day === d && x.hour === h);
                    const intensity = cell ? Math.min(cell.value / maxHeat, 1) : 0;
                    return (
                      <div
                        key={`${d}-${h}`}
                        className="admin-heatmap__cell"
                        style={{
                          background: `rgba(10, 140, 255, ${0.06 + intensity * 0.85})`,
                          borderColor: `rgba(10, 140, 255, ${0.1 + intensity * 0.4})`,
                        }}
                        title={`${d} ${h}:00 — ${cell?.value ?? 0} orders`}
                      >
                        <span>{cell?.value ?? '—'}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>

          <section className="admin-card">
            <SectionHeader eyebrow="By day" title="Orders by day of week" />
            <div className="admin-card__chart">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={byDayOfWeek} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                  <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                  <XAxis dataKey="day" stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.96)',
                      border: '1px solid #E4F2FF',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="orders" fill="#0A8CFF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        <div className="admin-order-grid__side">
          <section className="admin-card">
            <SectionHeader eyebrow="By hour" title="Hourly distribution" />
            <div className="admin-card__chart">
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={byHour} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                  <defs>
                    <linearGradient id="peakAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0A8CFF" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#0A8CFF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(10,140,255,0.08)" vertical={false} />
                  <XAxis dataKey="hour" stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#98A3AF" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.96)',
                      border: '1px solid #E4F2FF',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="orders" stroke="#0A8CFF" strokeWidth={2.5} fill="url(#peakAreaFill)" />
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
  const { session } = useAuth();
  const token = session?.access_token;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getCorporateReport({ token, signal: controller.signal })
      .then((response) => setReport(response?.report || null))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load the corporate report.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [token]);

  if (loading) {
    return <CorporateReportSkeleton />;
  }

  if (error) {
    return (
      <section className="admin-card">
        <p className="admin-report-section__sub" role="alert">{error}</p>
      </section>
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

export default function AdminReportsPage() {
  const [tab, setTab] = useState('sales');
  const [range, setRange] = useState('30d');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const { session } = useAuth();

  const currentReport = REPORT_TYPES.find((r) => r.id === tab);
  const exportLiveCorporateReport = async () => {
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

  const renderReport = () => {
    switch (tab) {
      case 'sales': return <SalesReport range={range} token={session?.access_token} />;
      case 'vendors': return <VendorPerformanceReport key={range} range={range} token={session?.access_token} />;
      case 'demand': return <DemandReport />;
      case 'peak': return <PeakReport />;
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
          <button type="button" className="admin-action" disabled title="Scheduling is not available yet.">
            <IconMail size={13} stroke={2} />
            Schedule email
          </button>
          <button type="button" className="admin-action" disabled title="PDF export is not available yet.">
            <IconPrinter size={13} stroke={2} />
            Print PDF
          </button>
          <button
            type="button"
            className="admin-action admin-action--approve admin-reports__export-button"
            onClick={exportLiveCorporateReport}
            disabled={tab !== 'corporate' || exporting}
            aria-describedby="admin-report-export-help"
          >
            <IconDownload size={13} stroke={2} />
            {exporting ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </header>

      <p className="admin-reports__export-help" id="admin-report-export-help">
        {tab === 'corporate'
          ? 'Exports the live corporate report and records the export in the audit log. This report is not date-filtered.'
          : tab === 'sales'
            ? 'Sales data is live; CSV export is not available for this report yet.'
            : tab === 'vendors'
              ? 'Vendor performance data is live; CSV export is not available for this report yet.'
              : 'CSV export is available only for the live Corporate report; this report tab still uses mock data.'}
      </p>
      {exportError && <p className="admin-reports__export-error" role="alert">{exportError}</p>}

      <div className="admin-vendors__tabs" role="tablist">
        {REPORT_TYPES.map((t) => {
          const Icon = ICON_MAP[t.icon];
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`admin-vendors__tab${tab === t.id ? ' admin-vendors__tab--active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {Icon && <Icon size={16} stroke={1.8} />}
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="admin-reports__controls">
        {tab !== 'corporate' && (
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
          {tab === 'corporate' ? 'Corporate · Live report' : `${currentReport?.label} · ${REPORT_RANGES.find((r) => r.id === range).label}`}
        </div>
      </div>

      {renderReport()}
    </div>
  );
}
