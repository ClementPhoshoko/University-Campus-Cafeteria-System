import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconActivity, IconAlertTriangle, IconCheck, IconChevronDown, IconCircleCheck, IconClock, IconDownload, IconFileText, IconLoader2, IconRefresh, IconSearch, IconWorld } from '@tabler/icons-react';
import Pagination from '../../components/ui/Pagination.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { exportAuditLogs, listAuditLogs } from '../../services/adminApi.js';
import { useAuth } from '../../hooks/useAuth.js';
import { downloadCsvFile } from '../../utils/downloadCsv.js';
import { buildAuditDateBounds } from '../../utils/auditDateRange.js';
import emptyStateAvatar from '../../assets/avatars/Disappointed_Student_with_Error_Icon.webp';

const RESOURCE_OPTIONS = [
  { id: '', label: 'All resources' },
  { id: 'public.sites', label: 'Sites' },
  { id: 'public.buildings', label: 'Buildings' },
  { id: 'public.floors', label: 'Floors' },
  { id: 'public.collection_points', label: 'Collection points' },
  { id: 'public.delivery_locations', label: 'Delivery locations' },
  { id: 'public.vendors', label: 'Vendors' },
  { id: 'public.vendor_locations', label: 'Vendor locations' },
  { id: 'public.vendor_users', label: 'Staff members' },
  { id: 'public.menu_categories', label: 'Menu categories' },
  { id: 'public.user_roles', label: 'Roles' },
  { id: 'public.orders', label: 'Orders' },
];

const ACTION_OPTIONS = [
  { id: '', label: 'All actions' },
  { id: 'INSERT', label: 'Created' },
  { id: 'UPDATE', label: 'Updated' },
  { id: 'DELETE', label: 'Deleted' },
  { id: 'EXPORT', label: 'Exported' },
];

const CATEGORY_OPTIONS = [
  { id: '', label: 'All categories' },
  { id: 'data', label: 'Data' },
  { id: 'access', label: 'Access' },
  { id: 'config', label: 'Configuration' },
  { id: 'lifecycle', label: 'Lifecycle' },
  { id: 'support', label: 'Support' },
];

const ACTION_TONE = { INSERT: 'success', UPDATE: 'info', DELETE: 'error', EXPORT: 'info' };
const CATEGORY_TONE = { data: 'info', access: 'warning', config: 'default', lifecycle: 'success', support: 'info' };

function StatTile({ label, value, icon: Icon, loading }) {
  return (
    <div className="admin-kpi">
      {loading
        ? <Skeleton className="admin-kpi__skeleton-icon" />
        : <span className="admin-kpi__icon-wrap"><Icon size={24} stroke={1.8} /></span>}
      <div className="admin-kpi__body">
        <span className="admin-kpi__label">{label}</span>
        <span className="admin-kpi__value">{loading ? <Skeleton className="admin-kpi__skeleton-value" /> : value}</span>
      </div>
    </div>
  );
}

function AuditLogSkeleton() {
  return (
    <div className="admin-audit-skeleton" role="status" aria-busy="true" aria-label="Loading audit log events">
      <span className="sr-only">Loading audit log events</span>
      <section className="admin-card admin-card--full" aria-hidden="true">
        <header className="admin-card__head">
          <div>
            <span className="admin-card__eyebrow">Activity stream</span>
            <h3 className="admin-card__title">Audit trail</h3>
          </div>
          <span className="admin-card__chip"><IconCircleCheck size={13} /> Database records</span>
        </header>
        <ul className="admin-audit-list">
          {Array.from({ length: 3 }, (_, index) => (
            <li className="admin-audit-row admin-audit-row--skeleton" key={index}>
              <div className="admin-audit-row__rail">
                <Skeleton className="admin-audit-skeleton__icon" />
                {index < 2 && <span className="admin-audit-row__line" />}
              </div>
              <div className="admin-audit-row__body">
                <header className="admin-audit-row__head">
                  <Skeleton className="admin-audit-skeleton__actor" />
                  <Skeleton className="admin-audit-skeleton__action" />
                </header>
                <div className="admin-audit-skeleton__detail">
                  <Skeleton className="admin-audit-skeleton__resource" />
                  <Skeleton className="admin-audit-skeleton__meta" />
                </div>
                <Skeleton className="admin-audit-skeleton__delta" />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Avatar({ name }) {
  const initials = (name || 'Unattributed').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  return <span className="admin-user-avatar admin-audit-avatar--admin" style={{ width: 32, height: 32, fontSize: 12 }}>{initials}</span>;
}

function DiffBlock({ entry }) {
  const displayValue = (value) => {
    if (value == null) return '—';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  };
  const redactionNote = entry.redacted_field_count > 0
    ? <p className="admin-audit-row__redaction">{entry.redacted_field_count} sensitive field{entry.redacted_field_count === 1 ? '' : 's'} redacted.</p>
    : null;

  if (entry.action === 'UPDATE' && entry.old_data && entry.new_data) {
    const keys = [...new Set([...Object.keys(entry.old_data), ...Object.keys(entry.new_data)])];
    const changed = entry.changed_fields || keys.filter((key) => JSON.stringify(entry.old_data[key]) !== JSON.stringify(entry.new_data[key]));
    if (!changed.length) return redactionNote;
    return (
      <>
        <div className="admin-audit-row__delta">
          {changed.map((key) => (
            <div key={key} className="admin-audit-row__delta-row">
              <span className="admin-audit-row__delta-label">{key}</span>
              <span className="admin-audit-row__delta-from">{displayValue(entry.old_data[key])}</span>
              <span className="admin-audit-row__delta-arrow">→</span>
              <span className="admin-audit-row__delta-to">{displayValue(entry.new_data[key])}</span>
            </div>
          ))}
        </div>
        {redactionNote}
      </>
    );
  }
  if (entry.action === 'INSERT' && entry.new_data) {
    const keys = entry.changed_fields || Object.keys(entry.new_data).filter((key) => entry.new_data[key] != null);
    if (!keys.length) return redactionNote;
    return (
      <>
        <div className="admin-audit-row__delta">
          {keys.map((key) => (
            <div key={key} className="admin-audit-row__delta-row">
              <span className="admin-audit-row__delta-label">{key}</span>
              <span className="admin-audit-row__delta-to">{displayValue(entry.new_data[key])}</span>
            </div>
          ))}
        </div>
        {redactionNote}
      </>
    );
  }
  if (entry.action === 'DELETE' && entry.old_data) {
    const keys = entry.changed_fields || Object.keys(entry.old_data).filter((key) => entry.old_data[key] != null);
    if (!keys.length) return redactionNote;
    return (
      <>
        <div className="admin-audit-row__delta">
          {keys.map((key) => (
            <div key={key} className="admin-audit-row__delta-row">
              <span className="admin-audit-row__delta-label">{key}</span>
              <span className="admin-audit-row__delta-from">{displayValue(entry.old_data[key])}</span>
            </div>
          ))}
        </div>
        {redactionNote}
      </>
    );
  }
  return redactionNote;
}

function AuditEntry({ entry, isLast }) {
  const tone = ACTION_TONE[entry.action] || 'info';
  return (
    <li className={`admin-audit-row admin-audit-row--${tone}`}>
      <div className="admin-audit-row__rail">
        <span className="admin-audit-resource-icon"><IconFileText size={14} /></span>
        {!isLast && <span className="admin-audit-row__line" />}
      </div>
      <div className="admin-audit-row__body">
        <header className="admin-audit-row__head">
          <div className="admin-audit-row__lead">
            <Avatar name={entry.actor_name} />
            <span className="admin-audit-row__actor">
              {entry.actor_name}
              {entry.actor_role && <span className="admin-tag admin-tag--default">{entry.actor_role}</span>}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {entry.category && <span className={`admin-tag admin-tag--${CATEGORY_TONE[entry.category] || 'default'}`}>{entry.category}</span>}
            <span className={`admin-audit-row__action admin-status admin-status--${tone}`}>{entry.action}</span>
          </div>
        </header>
        <div className="admin-audit-row__detail">
          <span className="admin-audit-row__resource"><strong>{entry.tableName}:</strong> {entry.resource_name}</span>
          <span className="admin-audit-row__meta"><IconClock size={11} /> {new Date(entry.created_at).toLocaleString('en-ZA')} <span>·</span><IconWorld size={11} /> {entry.ipAddress}</span>
        </div>
        {entry.reason && <div className="admin-audit-row__reason" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: 4, fontStyle: 'italic' }}>&ldquo;{entry.reason}&rdquo;</div>}
        <DiffBlock entry={entry} />
      </div>
    </li>
  );
}

export default function AdminAuditLogPage() {
  const { session, initialized } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [logs, setLogs] = useState([]);
  const [actionCounts, setActionCounts] = useState({ INSERT: 0, UPDATE: 0, DELETE: 0, EXPORT: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [query, setQuery] = useState('');
  const [resource, setResource] = useState('');
  const [action, setAction] = useState('');
  const [category, setCategory] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [resourceDropdownOpen, setResourceDropdownOpen] = useState(false);
  const [actionDropdownOpen, setActionDropdownOpen] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [page, setPageState] = useState(() => parseInt(searchParams.get('page')) || 1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const token = session?.access_token;

  useEffect(() => {
    const urlPage = parseInt(searchParams.get('page')) || 1;
    if (urlPage !== page) setPageState(urlPage);
  }, [searchParams]);

  const setPage = (value) => {
    setPageState(value);
    setSearchParams((prev) => {
      if (value === 1 || value === undefined) prev.delete('page');
      else prev.set('page', String(value));
      return prev;
    });
  };

  useEffect(() => { setPage(1); }, [query, resource, action, category, dateFrom, dateTo]);
  useEffect(() => {
    if (!initialized || !token) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = {
      page,
      limit: 25,
      search: query,
      table_name: resource,
      action,
      category,
      ...buildAuditDateBounds(dateFrom, dateTo),
    };
    listAuditLogs(token, params)
      .then((response) => {
        if (!cancelled) {
          setLogs(response.logs || []);
          setActionCounts(response.action_counts || { INSERT: 0, UPDATE: 0, DELETE: 0, EXPORT: 0 });
          setPagination(response.pagination || {});
        }
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load audit logs.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [action, category, dateFrom, dateTo, initialized, page, query, resource, token]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (resourceDropdownOpen && !e.target.closest('.admin-orders__resource-select-wrapper')) setResourceDropdownOpen(false);
      if (actionDropdownOpen && !e.target.closest('.admin-orders__action-select-wrapper')) setActionDropdownOpen(false);
      if (categoryDropdownOpen && !e.target.closest('.admin-orders__category-select-wrapper')) setCategoryDropdownOpen(false);
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [resourceDropdownOpen, actionDropdownOpen, categoryDropdownOpen]);

  const selectedResource = RESOURCE_OPTIONS.find((o) => o.id === resource);
  const selectedAction = ACTION_OPTIONS.find((o) => o.id === action);
  const selectedCategory = CATEGORY_OPTIONS.find((o) => o.id === category);
  const hasActiveFilters = query || resource || action || category || dateFrom || dateTo;
  const exportLogs = async () => {
    if (exporting || loading || !token || !pagination.total) return;
    setExporting(true);
    setExportError('');
    setExportStatus('Preparing CSV for matching audit events…');
    const params = {
      search: query,
      table_name: resource,
      action,
      category,
      ...buildAuditDateBounds(dateFrom, dateTo),
    };
    try {
      const csv = await exportAuditLogs(token, params);
      downloadCsvFile(csv, `admin-audit-log-${new Date().toISOString().slice(0, 10)}.csv`);
      setExportStatus('Audit log CSV downloaded. The export was recorded in the audit log.');
    } catch (exportRequestError) {
      setExportStatus('');
      setExportError(exportRequestError.message || 'Could not export audit logs.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="admin-orders">
      <header className="admin-vendors__header">
        <div><span className="admin-card__eyebrow">Compliance &amp; security</span><p className="admin-vendors__sub">Searchable record of admin changes and system mutations.</p></div>
        <div className="admin-vendors__actions">
          <button type="button" className="admin-action" onClick={() => setPage(1)}><IconRefresh size={13} /> Refresh</button>
          <button
            type="button"
            className="admin-action admin-action--approve admin-audit__export"
            onClick={exportLogs}
            disabled={loading || exporting || !token || !pagination.total}
            aria-busy={exporting}
            aria-describedby="admin-audit-export-help"
          >
            {exporting
              ? <IconLoader2 className="admin-audit__export-spinner" size={13} aria-hidden="true" />
              : <IconDownload size={13} />}
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </header>
      <p className="admin-audit__export-help" id="admin-audit-export-help">
        Exports matching audit events across all pages (up to 5,000 most recent). Before/after values are not included.
      </p>
      {exportError && <p className="admin-audit__export-error" role="alert">{exportError}</p>}
      {exportStatus && <p className="admin-audit__export-status" role="status" aria-live="polite">{exportStatus}</p>}

      <section className="admin-kpis admin-audit__kpis" aria-label="Audit summary">
        <StatTile label="Total events" value={pagination.total || 0} icon={IconFileText} loading={loading} />
        <StatTile label="Creates" value={actionCounts.INSERT || 0} icon={IconCheck} loading={loading} />
        <StatTile label="Updates" value={actionCounts.UPDATE || 0} icon={IconActivity} loading={loading} />
        <StatTile label="Deletes" value={actionCounts.DELETE || 0} icon={IconAlertTriangle} loading={loading} />
        <StatTile label="Exports" value={actionCounts.EXPORT || 0} icon={IconDownload} loading={loading} />
      </section>

      <div className="admin-orders__filters admin-audit__filters" role="group" aria-label="Search and filter audit logs">
        <label className="admin-vendors__search admin-orders__search admin-audit__search">
          <IconSearch size={16} />
          <input type="search" maxLength={100} aria-label="Search audit logs" placeholder="Search action, table, record or reason..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="admin-orders__resource-select-wrapper admin-audit__select">
          <button type="button" className="admin-orders__vendor-select" onClick={() => setResourceDropdownOpen(!resourceDropdownOpen)} aria-label="Filter by resource">
            {selectedResource?.label || 'All resources'}
            <IconChevronDown size={14} stroke={2} />
          </button>
          {resourceDropdownOpen && (
            <div className="admin-orders__vendor-select-dropdown">
              {RESOURCE_OPTIONS.map((option) => (
                <button key={option.id} type="button" className={`admin-orders__vendor-select-option${resource === option.id ? ' admin-orders__vendor-select-option--active' : ''}`} onClick={() => { setResource(option.id); setResourceDropdownOpen(false); }}>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="admin-orders__action-select-wrapper admin-audit__select">
          <button type="button" className="admin-orders__vendor-select" onClick={() => setActionDropdownOpen(!actionDropdownOpen)} aria-label="Filter by action">
            {selectedAction?.label || 'All actions'}
            <IconChevronDown size={14} stroke={2} />
          </button>
          {actionDropdownOpen && (
            <div className="admin-orders__vendor-select-dropdown">
              {ACTION_OPTIONS.map((option) => (
                <button key={option.id} type="button" className={`admin-orders__vendor-select-option${action === option.id ? ' admin-orders__vendor-select-option--active' : ''}`} onClick={() => { setAction(option.id); setActionDropdownOpen(false); }}>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="admin-orders__category-select-wrapper admin-audit__select">
          <button type="button" className="admin-orders__vendor-select" onClick={() => setCategoryDropdownOpen(!categoryDropdownOpen)} aria-label="Filter by category">
            {selectedCategory?.label || 'All categories'}
            <IconChevronDown size={14} stroke={2} />
          </button>
          {categoryDropdownOpen && (
            <div className="admin-orders__vendor-select-dropdown">
              {CATEGORY_OPTIONS.map((option) => (
                <button key={option.id} type="button" className={`admin-orders__vendor-select-option${category === option.id ? ' admin-orders__vendor-select-option--active' : ''}`} onClick={() => { setCategory(option.id); setCategoryDropdownOpen(false); }}>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="admin-audit__date-field">
          <span>From</span>
          <input type="date" className="admin-input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
        </label>
        <label className="admin-audit__date-field">
          <span>To</span>
          <input type="date" className="admin-input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
        </label>
        {hasActiveFilters && (
          <button type="button" className="admin-action admin-action--ghost admin-audit__clear" onClick={() => { setQuery(''); setResource(''); setAction(''); setCategory(''); setDateFrom(''); setDateTo(''); }}>
            Clear filters
          </button>
        )}
      </div>

      {loading ? <AuditLogSkeleton /> : error ? <div className="admin-empty"><img src={emptyStateAvatar} alt="" className="admin-empty__avatar" /><h3>Could not load audit logs</h3><p>{error}</p><button type="button" className="admin-action--ghost" onClick={() => setPage(1)}>Try again</button></div> : logs.length ? <><section className="admin-card admin-card--full"><header className="admin-card__head"><div><span className="admin-card__eyebrow">Activity stream</span><h3 className="admin-card__title">Audit trail</h3></div><span className="admin-card__chip"><IconCircleCheck size={13} /> Database records</span></header><ul className="admin-audit-list">{logs.map((entry, index) => <AuditEntry key={entry.id} entry={entry} isLast={index === logs.length - 1} />)}</ul></section><Pagination currentPage={page} totalPages={pagination.totalPages || 1} totalItems={pagination.total || logs.length} itemsPerPage={pagination.limit || 25} label="events" onPageChange={setPage} /></> : <div className="admin-empty"><img src={emptyStateAvatar} alt="" className="admin-empty__avatar" /><h3>No audit entries found</h3><p>There are no events matching the selected filters.</p><button type="button" className="admin-action--ghost" onClick={() => { setQuery(''); setResource(''); setAction(''); setCategory(''); setDateFrom(''); setDateTo(''); }}>Clear filters</button></div>}
    </div>
  );
}
