import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconAlertTriangle, IconCheck, IconClock, IconRefresh, IconSearch, IconTicket } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import Pagination from '../../components/ui/Pagination.jsx';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import { listAdminComplaints } from '../../services/adminApi.js';
import './admin.css';

const CASE_STATES = ['open', 'assigned', 'in_review', 'resolved', 'closed', 'rejected'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const label = (value = '') => value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
const date = (value) => value ? new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

export default function AdminComplaintsPage() {
  const { session } = useAuth();
  const token = session?.access_token;
  const [cases, setCases] = useState([]);
  const [status, setStatus] = useState('');
  const [assignment, setAssignment] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadCases = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try { const response = await listAdminComplaints(token, { page, limit: 20, status: status || undefined, assignment: assignment || undefined, search: search.trim() || undefined }); setCases(response.complaints || []); setPagination(response.pagination || { page, totalPages: 1, total: (response.complaints || []).length, limit: 20 }); }
    catch (loadError) { setError(loadError.message || 'Could not load support cases.'); }
    finally { setLoading(false); }
  }, [token, status, assignment, search, page]);
  useEffect(() => { loadCases(); }, [loadCases]);
  const counts = useMemo(() => ({ open: cases.filter((item) => ['open', 'assigned'].includes(item.status)).length, review: cases.filter((item) => item.status === 'in_review').length, resolved: cases.filter((item) => ['resolved', 'closed'].includes(item.status)).length }), [cases]);
  return <div className="admin-orders admin-live-cases">
    <header className="admin-vendors__header"><div><span className="admin-card__eyebrow">Support &amp; feedback</span><p className="admin-vendors__sub">Review employee support cases, set priority, and route work to the support team.</p></div><button type="button" className="admin-action" onClick={loadCases} disabled={loading}><IconRefresh size={14} /> Refresh</button></header>
    <section className="admin-kpis admin-live-cases__kpis" aria-label="Complaint summary" aria-busy={loading}>
      <article className="admin-kpi">
        <div className="admin-kpi__icon-wrap"><IconAlertTriangle size={24} stroke={1.8} /></div>
        <div className="admin-kpi__body">
          <span className="admin-kpi__label">Open queue</span>
          <span className="admin-kpi__value">{loading ? <span className="skeleton skeleton--kpi-value" /> : counts.open}</span>
        </div>
      </article>
      <article className="admin-kpi">
        <div className="admin-kpi__icon-wrap"><IconClock size={24} stroke={1.8} /></div>
        <div className="admin-kpi__body">
          <span className="admin-kpi__label">In review</span>
          <span className="admin-kpi__value">{loading ? <span className="skeleton skeleton--kpi-value" /> : counts.review}</span>
        </div>
      </article>
      <article className="admin-kpi">
        <div className="admin-kpi__icon-wrap"><IconCheck size={24} stroke={1.8} /></div>
        <div className="admin-kpi__body">
          <span className="admin-kpi__label">Resolved / closed</span>
          <span className="admin-kpi__value">{loading ? <span className="skeleton skeleton--kpi-value" /> : counts.resolved}</span>
        </div>
      </article>
    </section>
    <div className="admin-orders__filters"><label className="admin-vendors__search admin-orders__search"><IconSearch size={16}/><input type="search" placeholder="Search subject" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label><AdminDropdown label="" placeholder="All statuses" options={[{ value: '', label: 'All statuses' }, ...CASE_STATES.map((value) => ({ value, label: label(value) }))]} value={status} onChange={(value) => { setStatus(value); setPage(1); }} /><AdminDropdown label="" placeholder="Any assignment" options={[{ value: '', label: 'Any assignment' }, { value: 'unassigned', label: 'Unassigned only' }]} value={assignment} onChange={(value) => { setAssignment(value); setPage(1); }} /></div>
    {error && <div className="admin-live-case-message" role="alert">{error}<button type="button" className="admin-action" onClick={loadCases}>Try again</button></div>}
    <section className="admin-card admin-card--full admin-live-case-table" aria-busy={loading}>
      {loading ? <div className="admin-live-case-skeleton" role="status" aria-label="Loading support cases">
        <div className="admin-table-wrap" aria-hidden="true">
          <table className="admin-table">
            <thead><tr><th>Case</th><th>Customer</th><th>Category / order</th><th>Status</th><th>Priority</th><th>Opened</th><th></th></tr></thead>
            <tbody>{[1, 2, 3, 4].map((row) => <tr className={`admin-live-case-skeleton__row admin-live-case-skeleton__row--${row}`} key={row}>
              <td><div className="admin-live-case-skeleton__lines"><i className="admin-live-case-skeleton__id" /><i className="admin-live-case-skeleton__subject" /></div></td>
              <td><i className="admin-live-case-skeleton__line admin-live-case-skeleton__customer" /></td>
              <td><div className="admin-live-case-skeleton__lines"><i className="admin-live-case-skeleton__category" />{row !== 4 && <i className="admin-live-case-skeleton__order" />}</div></td>
              <td><i className="admin-live-case-skeleton__badge admin-live-case-skeleton__status" /></td>
              <td><i className="admin-live-case-skeleton__badge admin-live-case-skeleton__priority" /></td>
              <td><i className="admin-live-case-skeleton__line admin-live-case-skeleton__date" /></td>
              <td><i className="admin-live-case-skeleton__line admin-live-case-skeleton__action" /></td>
            </tr>)}</tbody>
          </table>
        </div>
      </div> : cases.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Case</th><th>Customer</th><th>Category / order</th><th>Status</th><th>Priority</th><th>Opened</th><th></th></tr></thead><tbody>{cases.map((item) => <tr key={item.id}><td><Link className="admin-cmp-id" to={`/admin/complaints/${item.id}`}>{item.id.slice(0,8).toUpperCase()}</Link><strong className="admin-live-case-subject">{item.subject}</strong></td><td>{item.customer?.full_name || item.customer?.email || 'Employee'}</td><td>{item.complaint_categories?.name || 'General'}{item.order && <small className="admin-live-case-meta">Order {item.order.order_reference || item.order.order_number || ''}</small>}</td><td><span className={`admin-status admin-status--${['resolved','closed'].includes(item.status) ? 'success' : item.status === 'rejected' ? 'error' : 'warning'}`}>{label(item.status)}</span></td><td><span className={`admin-live-priority admin-live-priority--${item.priority || 'normal'}`}>{label(item.priority || 'normal')}</span></td><td>{date(item.created_at)}</td><td><Link to={`/admin/complaints/${item.id}`} className="admin-link-cta">Review →</Link></td></tr>)}</tbody></table></div> : <div className="admin-live-case-empty"><IconTicket size={26}/><strong>No support cases found</strong><span>Cases created by employees will appear here.</span></div>}
    </section>
    {!loading && pagination.total > 0 && <Pagination currentPage={pagination.page || page} totalPages={pagination.totalPages || 1} totalItems={pagination.total} itemsPerPage={pagination.limit || 20} label="cases" onPageChange={setPage} />}
  </div>;
}
