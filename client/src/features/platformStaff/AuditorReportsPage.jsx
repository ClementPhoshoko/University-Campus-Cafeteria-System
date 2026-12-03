import { useEffect, useMemo, useState } from 'react';
import { IconDownload, IconRefresh, IconShieldCheck } from '@tabler/icons-react';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { exportAuditorOperationalReport, getAuditorOperationalReport } from '../../services/auditorReportsApi.js';
import { downloadCsvFile } from '../../utils/downloadCsv.js';

const RANGE_OPTIONS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'ytd', label: 'Year to date' },
];

const REPORT_OPTIONS = [
  { id: 'orders', label: 'Order activity' },
  { id: 'vendors', label: 'Vendor operations' },
  { id: 'demand', label: 'Demand & wastage' },
  { id: 'peaks', label: 'Peak periods' },
];

const numberFormat = new Intl.NumberFormat('en-ZA');
const decimalFormat = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 });
const weekdayNames = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const currentDate = () => new Date().toISOString().slice(0, 10);
const humanize = (value) => String(value || '').replaceAll('_', ' ');

function Metric({ label, value }) {
  return (
    <div className="auditor-reports__metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ReportTable({ title, columns, rows, emptyText }) {
  return (
    <section className="auditor-reports__table-card">
      <h3>{title}</h3>
      {rows.length ? (
        <div className="auditor-reports__table-scroll">
          <table>
            <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.key || row.item || row.vendor || row.date || row.hour || index}`}>
                  {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="auditor-reports__empty">{emptyText}</p>}
    </section>
  );
}

function reportMetrics(report, activeReport) {
  if (activeReport === 'orders') {
    const summary = report.orderSummary || {};
    return [
      { label: 'Orders', value: numberFormat.format(summary.total || 0) },
      { label: 'Completion rate', value: `${decimalFormat.format(summary.completionRate || 0)}%` },
      { label: 'Cancelled', value: numberFormat.format(summary.cancelled || 0) },
      { label: 'Rejected', value: numberFormat.format(summary.rejected || 0) },
    ];
  }
  if (activeReport === 'vendors') {
    const vendors = report.vendorPerformance || [];
    const orderCount = vendors.reduce((total, vendor) => total + Number(vendor.orders || 0), 0);
    const completed = vendors.reduce((total, vendor) => total + Number(vendor.completed || 0), 0);
    const rated = vendors.filter((vendor) => Number(vendor.ratingCount) > 0);
    const ratingCount = rated.reduce((total, vendor) => total + Number(vendor.ratingCount), 0);
    const weightedRating = rated.reduce((total, vendor) => total + Number(vendor.averageRating) * Number(vendor.ratingCount), 0);
    return [
      { label: 'Vendors', value: numberFormat.format(vendors.length) },
      { label: 'Orders', value: numberFormat.format(orderCount) },
      { label: 'Completed', value: numberFormat.format(completed) },
      { label: 'Average rating', value: ratingCount ? decimalFormat.format(weightedRating / ratingCount) : '—' },
    ];
  }
  if (activeReport === 'demand') {
    const rows = report.demandWastage || [];
    const sum = (field) => rows.reduce((total, row) => total + Number(row[field] || 0), 0);
    const produced = sum('produced');
    const wasted = sum('wasted');
    return [
      { label: 'Planned', value: numberFormat.format(sum('planned')) },
      { label: 'Ordered', value: numberFormat.format(sum('ordered')) },
      { label: 'Wasted', value: numberFormat.format(wasted) },
      { label: 'Waste rate', value: `${decimalFormat.format(produced ? (wasted / produced) * 100 : 0)}%` },
    ];
  }
  const hours = report.peakByHour || [];
  const weekdays = report.peakByWeekday || [];
  const peakHour = [...hours].sort((a, b) => Number(b.orders) - Number(a.orders))[0];
  const peakWeekday = [...weekdays].sort((a, b) => Number(b.orders) - Number(a.orders))[0];
  const total = hours.reduce((sum, item) => sum + Number(item.orders || 0), 0);
  return [
    { label: 'Orders', value: numberFormat.format(total) },
    { label: 'Peak hour', value: peakHour ? `${String(peakHour.hour).padStart(2, '0')}:00` : '—' },
    { label: 'Peak day', value: peakWeekday ? weekdayNames[peakWeekday.weekday] || '—' : '—' },
  ];
}

function renderReport(report, activeReport) {
  if (activeReport === 'orders') {
    return (
      <div className="auditor-reports__table-grid">
        <ReportTable
          title="Orders by status"
          columns={[
            { key: 'status', label: 'Status', render: (row) => humanize(row.status) },
            { key: 'count', label: 'Orders', render: (row) => numberFormat.format(row.count) },
          ]}
          rows={report.orderStatuses || []}
          emptyText="No orders were recorded in this period."
        />
        <ReportTable
          title="Daily order volume"
          columns={[
            { key: 'date', label: 'Date' },
            { key: 'orders', label: 'Orders', render: (row) => numberFormat.format(row.orders) },
          ]}
          rows={report.ordersByDay || []}
          emptyText="No daily order activity for this period."
        />
      </div>
    );
  }
  if (activeReport === 'vendors') {
    return (
      <ReportTable
        title="Vendor operational performance"
        columns={[
          { key: 'vendor', label: 'Vendor' },
          { key: 'orders', label: 'Orders', render: (row) => numberFormat.format(row.orders) },
          { key: 'completionRate', label: 'Complete', render: (row) => `${decimalFormat.format(row.completionRate)}%` },
          { key: 'averagePrepMinutes', label: 'Prep (min)', render: (row) => row.averagePrepMinutes == null ? '—' : decimalFormat.format(row.averagePrepMinutes) },
          { key: 'averageRating', label: 'Rating', render: (row) => row.averageRating == null ? '—' : `${decimalFormat.format(row.averageRating)} / 5` },
        ]}
        rows={report.vendorPerformance || []}
        emptyText="No vendor activity was recorded in this period."
      />
    );
  }
  if (activeReport === 'demand') {
    return (
      <ReportTable
        title="Demand and wastage by menu item"
        columns={[
          { key: 'item', label: 'Menu item' },
          { key: 'planned', label: 'Planned', render: (row) => numberFormat.format(row.planned) },
          { key: 'ordered', label: 'Ordered', render: (row) => numberFormat.format(row.ordered) },
          { key: 'produced', label: 'Produced', render: (row) => numberFormat.format(row.produced) },
          { key: 'unsold', label: 'Unsold', render: (row) => numberFormat.format(row.unsold) },
          { key: 'wasted', label: 'Wasted', render: (row) => numberFormat.format(row.wasted) },
          { key: 'wasteRate', label: 'Waste rate', render: (row) => `${decimalFormat.format(row.wasteRate)}%` },
        ]}
        rows={report.demandWastage || []}
        emptyText="No demand or wastage records were recorded in this period."
      />
    );
  }
  return (
    <div className="auditor-reports__table-grid">
      <ReportTable
        title="Orders by hour (SAST)"
        columns={[
          { key: 'hour', label: 'Hour', render: (row) => `${String(row.hour).padStart(2, '0')}:00` },
          { key: 'orders', label: 'Orders', render: (row) => numberFormat.format(row.orders) },
        ]}
        rows={report.peakByHour || []}
        emptyText="No hourly activity was recorded in this period."
      />
      <ReportTable
        title="Orders by weekday (SAST)"
        columns={[
          { key: 'weekday', label: 'Weekday', render: (row) => weekdayNames[row.weekday] || '—' },
          { key: 'orders', label: 'Orders', render: (row) => numberFormat.format(row.orders) },
        ]}
        rows={report.peakByWeekday || []}
        emptyText="No weekday activity was recorded in this period."
      />
    </div>
  );
}

export default function AuditorReportsPage() {
  const { session, initialized } = useAuth();
  const token = session?.access_token;
  const [range, setRange] = useState('30d');
  const [activeReport, setActiveReport] = useState('orders');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportMessage, setExportMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!initialized || !token) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getAuditorOperationalReport({ token, signal: controller.signal, range })
      .then((response) => {
        if (!controller.signal.aborted) setReport(response.report || null);
      })
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message || 'Could not load operational reports.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [initialized, token, range, reloadKey]);

  const metrics = useMemo(() => report ? reportMetrics(report, activeReport) : [], [report, activeReport]);
  const activeLabel = REPORT_OPTIONS.find((item) => item.id === activeReport)?.label || 'Operational report';

  const exportReport = async () => {
    if (!token || exporting || !report) return;
    setExporting(true);
    setExportError('');
    setExportMessage('');
    try {
      const csv = await exportAuditorOperationalReport({ token, range, report: activeReport });
      downloadCsvFile(csv, `auditor-${activeReport}-${range}-${currentDate()}.csv`);
      setExportMessage(`${activeLabel} exported. The export has been recorded in the audit log.`);
    } catch (exportError) {
      setExportError(exportError.message || 'Could not export this report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="platform-staff-home auditor-reports">
      <header className="platform-staff-home__header auditor-reports__header">
        <span className="platform-staff-home__eyebrow">Operational analytics</span>
        <div className="auditor-reports__title">
          <div>
            <h1>Operational reports</h1>
            <p>Review aggregate activity without customer, payment, or corporate finance details.</p>
          </div>
          <span className="auditor-reports__read-only"><IconShieldCheck size={16} /> Read-only</span>
        </div>
      </header>

      <section className="auditor-reports__panel" aria-labelledby="auditor-reports-title">
        <div className="auditor-reports__toolbar">
          <AdminDropdown label="Date range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
          <button type="button" className="auditor-reports__refresh" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <IconRefresh size={16} /> Refresh
          </button>
        </div>

        <div className="auditor-reports__tabs" role="group" aria-label="Operational report type">
          {REPORT_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeReport === item.id}
              className={activeReport === item.id ? 'is-active' : ''}
              onClick={() => { setActiveReport(item.id); setExportMessage(''); }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <header className="auditor-reports__report-heading">
          <div>
            <span className="platform-staff-home__eyebrow">Auditor-approved aggregate</span>
            <h2 id="auditor-reports-title">{activeLabel}</h2>
          </div>
          <button type="button" className="auditor-reports__export" onClick={exportReport} disabled={loading || exporting || !report}>
            <IconDownload size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </header>

        {exportMessage && <p className="auditor-reports__notice" role="status">{exportMessage}</p>}
        {exportError && <p className="auditor-reports__export-error" role="alert">{exportError}</p>}
        {error ? (
          <div className="auditor-reports__state auditor-reports__state--error" role="alert">
            <strong>Could not load operational report</strong>
            <p>{error}</p>
            <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        ) : loading ? (
          <div className="auditor-reports__loading" role="status" aria-label="Loading operational report" aria-busy="true">
            {[0, 1, 2, 3].map((item) => <span className="skeleton" key={item} />)}
          </div>
        ) : report ? (
          <>
            <div className="auditor-reports__metrics">
              {metrics.map((metric) => <Metric key={metric.label} {...metric} />)}
            </div>
            {renderReport(report, activeReport)}
            <p className="auditor-reports__privacy">Report values are aggregated. Individual orders, customer details, payment data, revenue and corporate finance details are excluded.</p>
          </>
        ) : (
          <div className="auditor-reports__state">
            <strong>No report data available</strong>
            <p>There is no operational data for this date range.</p>
          </div>
        )}
      </section>
    </div>
  );
}
