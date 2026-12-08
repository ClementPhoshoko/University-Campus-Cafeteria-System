import { useEffect, useState } from 'react';
import { IconActivity, IconClock, IconDatabase, IconDownload, IconFileText, IconRefresh, IconSearch, IconShieldCheck } from '@tabler/icons-react';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { listAuditorAuditLogs } from '../../services/auditorApi.js';
import { buildAuditDateBounds } from '../../utils/auditDateRange.js';

const PAGE_SIZE = 25;
const ACTION_LABELS = { INSERT: 'Created', UPDATE: 'Updated', DELETE: 'Deleted', EXPORT: 'Exported' };
const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'INSERT', label: 'Created' },
  { value: 'UPDATE', label: 'Updated' },
  { value: 'DELETE', label: 'Deleted' },
  { value: 'EXPORT', label: 'Exported' },
];
const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'data', label: 'Data' },
  { value: 'access', label: 'Access' },
  { value: 'config', label: 'Configuration' },
  { value: 'lifecycle', label: 'Lifecycle' },
  { value: 'support', label: 'Support' },
];
const formatDate = (value) => value
  ? new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : '—';

function AuditSummary({ label, value, icon: Icon, loading }) {
  return (
    <article className="auditor-audit__summary-card">
      <span className="auditor-audit__summary-icon"><Icon size={20} stroke={1.8} /></span>
      <div>
        <span>{label}</span>
        <strong>{loading ? '—' : value}</strong>
      </div>
    </article>
  );
}

function AuditEvent({ event }) {
  return (
    <li className="auditor-audit__event">
      <span className={`auditor-audit__event-icon auditor-audit__event-icon--${event.action.toLowerCase()}`}>
        <IconFileText size={17} stroke={1.8} />
      </span>
      <div className="auditor-audit__event-content">
        <div className="auditor-audit__event-heading">
          <div className="auditor-audit__event-actor">
            <strong>{event.actor_name}</strong>
            {event.actor_role && <span className="auditor-audit__actor-role">{event.actor_role}</span>}
            <span className={`auditor-audit__action auditor-audit__action--${event.action.toLowerCase()}`}>
              {ACTION_LABELS[event.action] || event.action}
            </span>
            {event.category && <span className="auditor-audit__category">{event.category}</span>}
          </div>
          <time dateTime={event.created_at}><IconClock size={14} />{formatDate(event.created_at)}</time>
        </div>
        <p className="auditor-audit__resource">
          <strong>{event.tableName}</strong>
          <span>{event.resource_name}</span>
        </p>
        {event.reason && <p className="auditor-audit__reason">{event.reason}</p>}
        {event.changed_field_count > 0 && (
          <p className="auditor-audit__changes">
            {event.changed_fields.length
              ? `Changed: ${event.changed_fields.join(', ')}${event.changed_field_count > event.changed_fields.length ? ` +${event.changed_field_count - event.changed_fields.length} more` : ''}`
              : `${event.changed_field_count} visible field${event.changed_field_count === 1 ? '' : 's'} changed`}
          </p>
        )}
        {event.redacted_field_count > 0 && (
          <p className="auditor-audit__redacted">{event.redacted_field_count} sensitive field{event.redacted_field_count === 1 ? '' : 's'} hidden.</p>
        )}
      </div>
    </li>
  );
}

function LoadingEvents() {
  return (
    <ul className="auditor-audit__events" aria-label="Loading audit events" aria-busy="true">
      {[0, 1, 2, 3].map((item) => (
        <li className="auditor-audit__event auditor-audit__event--loading" key={item}>
          <span className="skeleton" />
          <div><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /></div>
        </li>
      ))}
    </ul>
  );
}

export default function AuditorWorkspacePage() {
  const { session, initialized } = useAuth();
  const token = session?.access_token;
  const [events, setEvents] = useState([]);
  const [actionCounts, setActionCounts] = useState({ INSERT: 0, UPDATE: 0, DELETE: 0, EXPORT: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [category, setCategory] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!initialized || !token) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const dateBounds = buildAuditDateBounds(dateFrom, dateTo);
    listAuditorAuditLogs({
      token,
      signal: controller.signal,
      page,
      limit: PAGE_SIZE,
      search,
      action,
      category,
      ...dateBounds,
    }).then((response) => {
      if (controller.signal.aborted) return;
      setEvents(response.logs || []);
      setActionCounts(response.action_counts || { INSERT: 0, UPDATE: 0, DELETE: 0, EXPORT: 0 });
      setPagination(response.pagination || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
    }).catch((loadError) => {
      if (loadError.name !== 'AbortError') setError(loadError.message || 'Could not load audit events.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [initialized, token, page, search, action, category, dateFrom, dateTo, refreshKey]);

  const updateSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  const updateAction = (value) => {
    setAction(value);
    setPage(1);
  };

  const updateCategory = (value) => {
    setCategory(value);
    setPage(1);
  };

  return (
    <div className="platform-staff-home auditor-audit">
      <header className="platform-staff-home__header auditor-audit__header">
        <span className="platform-staff-home__eyebrow">System audit</span>
        <div className="auditor-audit__title-row">
          <div>
            <h1>Audit overview</h1>
            <p>Review recorded platform changes in a read-only workspace.</p>
          </div>
          <span className="auditor-audit__readonly"><IconShieldCheck size={16} /> Read-only access</span>
        </div>
      </header>

      <section className="auditor-audit__summary" aria-label="Audit event totals">
        <AuditSummary label="Matching events" value={pagination.total} icon={IconActivity} loading={loading} />
        <AuditSummary label="Created" value={actionCounts.INSERT} icon={IconDatabase} loading={loading} />
        <AuditSummary label="Updated" value={actionCounts.UPDATE} icon={IconFileText} loading={loading} />
        <AuditSummary label="Deleted" value={actionCounts.DELETE} icon={IconRefresh} loading={loading} />
        <AuditSummary label="Exports" value={actionCounts.EXPORT} icon={IconDownload} loading={loading} />
      </section>

      <section className="auditor-audit__panel" aria-labelledby="auditor-audit-feed-title">
        <header className="auditor-audit__panel-heading">
          <div>
            <span className="platform-staff-home__eyebrow">Activity stream</span>
            <h2 id="auditor-audit-feed-title">Audit trail</h2>
          </div>
          <span className="auditor-audit__record-count">{pagination.total} events</span>
        </header>

        <div className="auditor-audit__filters">
          <label className="auditor-audit__filter-field">
            <span>Search</span>
            <div className="auditor-audit__search">
              <IconSearch size={16} aria-hidden="true" />
              <input type="search" value={search} onChange={(event) => updateSearch(event.target.value)} placeholder="Events or resources" />
            </div>
          </label>
          <div className="auditor-audit__filter-field auditor-audit__filter-dropdown">
            <AdminDropdown label="Action" options={ACTION_OPTIONS} value={action} onChange={updateAction} />
          </div>
          <div className="auditor-audit__filter-field auditor-audit__filter-dropdown">
            <AdminDropdown label="Category" options={CATEGORY_OPTIONS} value={category} onChange={updateCategory} />
          </div>
          <label className="auditor-audit__filter-field auditor-audit__date-field">
            <span>From</span>
            <input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} aria-label="From date" />
          </label>
          <label className="auditor-audit__filter-field auditor-audit__date-field">
            <span>To</span>
            <input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} aria-label="To date" />
          </label>
          <button type="button" className="auditor-audit__refresh" onClick={() => setRefreshKey((current) => current + 1)} disabled={loading}>
            <IconRefresh size={16} /> Refresh
          </button>
        </div>

        {error ? (
          <div className="auditor-audit__state auditor-audit__state--error" role="alert">
            <strong>Could not load audit events</strong>
            <p>{error}</p>
            <button type="button" onClick={() => setRefreshKey((current) => current + 1)}>Try again</button>
          </div>
        ) : loading ? (
          <LoadingEvents />
        ) : events.length ? (
          <>
            <ul className="auditor-audit__events">
              {events.map((event) => <AuditEvent key={event.id} event={event} />)}
            </ul>
            <Pagination
              currentPage={pagination.page || page}
              totalPages={pagination.totalPages || 1}
              totalItems={pagination.total}
              itemsPerPage={pagination.limit || PAGE_SIZE}
              label="events"
              onPageChange={setPage}
            />
          </>
        ) : (
          <div className="auditor-audit__state">
            <IconFileText size={25} stroke={1.6} />
            <strong>No audit events found</strong>
            <p>{search || action || category || dateFrom || dateTo ? 'Try adjusting the search, action, category, or date filters.' : 'Recorded platform changes will appear here.'}</p>
          </div>
        )}
        <p className="auditor-audit__privacy-note">Change values and network identifiers are hidden in the auditor feed.</p>
      </section>
    </div>
  );
}
