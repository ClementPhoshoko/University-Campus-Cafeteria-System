import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IconChevronLeft, IconHeadset, IconLock, IconRefresh, IconUserCheck, IconUserCircle } from '@tabler/icons-react';
import Breadcrumb from '../../components/ui/Breadcrumb.jsx';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { assignAdminComplaint, getAdminComplaint, listSupportAgents, updateAdminComplaint } from '../../services/adminApi.js';
import './admin.css';

const STATUSES = ['open', 'assigned', 'in_review', 'resolved', 'closed', 'rejected'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const label = (value = '') => value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
const date = (value) => value ? new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

export default function AdminComplaintDetail() {
  const { complaintId } = useParams();
  const { session } = useAuth();
  const token = session?.access_token;
  const [complaint, setComplaint] = useState(null);
  const [events, setEvents] = useState([]);
  const [agents, setAgents] = useState([]);
  const [assignedTo, setAssignedTo] = useState('');
  const [status, setStatus] = useState('open');
  const [priority, setPriority] = useState('normal');
  const [resolution, setResolution] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loadDetail = useCallback(async () => {
    if (!token || !complaintId) return;
    setLoading(true); setError('');
    try {
      const [result, agentResult] = await Promise.all([getAdminComplaint(token, complaintId), listSupportAgents(token)]);
      const row = result.complaint; setComplaint(row); setEvents(result.events || []); setAgents(agentResult.agents || []); setAssignedTo(row.assigned_to || ''); setStatus(row.status); setPriority(row.priority || 'normal'); setResolution(row.resolution_notes || '');
    } catch (loadError) { setError(loadError.message || 'Could not load this support case.'); }
    finally { setLoading(false); }
  }, [token, complaintId]);
  useEffect(() => { loadDetail(); }, [loadDetail]);
  const save = async (event) => {
    event.preventDefault(); if (!token || !complaint || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if ((assignedTo || null) !== (complaint.assigned_to || null)) {
        await assignAdminComplaint(token, complaint.id, assignedTo || null);
      }
      await updateAdminComplaint(token, complaint.id, { status, priority, resolution_notes: resolution });
      setNotice('Case changes saved.'); await loadDetail();
    } catch (saveError) { setError(saveError.message || 'Could not save case changes.'); }
    finally { setBusy(false); }
  };
  const conversationEvents = events.filter((item) => item.event_type !== 'case_created');
  if (loading) return <div className="admin-order-detail admin-live-case-detail-skeleton" role="status" aria-label="Loading support case">
    <div className="admin-live-case-detail-skeleton__breadcrumb" aria-hidden="true"><i /><i /></div>
    <header className="admin-live-case-hero admin-live-case-detail-skeleton__hero" aria-hidden="true">
      <div className="admin-live-case-detail-skeleton__hero-content">
        <i className="admin-live-case-detail-skeleton__eyebrow" />
        <i className="admin-live-case-detail-skeleton__title" />
        <div className="admin-live-case-detail-skeleton__description"><i /><i /><i /></div>
        <div className="admin-live-case-detail-skeleton__meta"><i /><i /></div>
      </div>
      <div className="admin-live-case-detail-skeleton__actions"><i /><i /></div>
    </header>
    <div className="admin-live-case-detail-grid" aria-hidden="true">
      <section className="admin-card admin-live-case-thread admin-live-case-detail-skeleton__thread">
        <div className="admin-live-case-detail-skeleton__thread-head"><div><i /><i /></div><i /></div>
        <div className="admin-live-case-events">
          {[1, 2, 3, 4].map((message) => <article className={`admin-live-case-event ${message % 2 ? 'is-employee' : 'is-support'} admin-live-case-detail-skeleton__message admin-live-case-detail-skeleton__message--${message}`} key={message}>
            <div><strong><i className="admin-live-case-detail-skeleton__sender" /></strong><i className="admin-live-case-detail-skeleton__timestamp" /></div>
            <i className="admin-live-case-detail-skeleton__line" />
            {message !== 3 && <i className="admin-live-case-detail-skeleton__line admin-live-case-detail-skeleton__line--short" />}
          </article>)}
        </div>
      </section>
      <aside className="admin-card admin-live-case-controls admin-live-case-detail-skeleton__controls">
        <div className="admin-live-case-detail-skeleton__controls-head"><i /><i /></div>
        <div className="admin-live-case-detail-skeleton__customer"><i /><div><i /><i /></div></div>
        <div className="admin-live-case-detail-skeleton__fields"><i /><i /><i /><i /><i /></div>
      </aside>
    </div>
  </div>;
  if (!complaint) return <div className="admin-live-case-message" role="alert">{error || 'Support case not found.'}<Link to="/admin/complaints" className="admin-action"><IconChevronLeft size={14}/> Back to cases</Link></div>;
  return <div className="admin-order-detail admin-live-case-detail">
    <Breadcrumb homeLabel="Dashboard" homeTo="/admin" items={[{ label: 'Support cases', to: '/admin/complaints' }, { label: complaint.subject }]} />
    <header className="admin-live-case-hero">
      <div className="admin-live-case-hero__content">
        <div className="admin-live-case-hero__eyebrow">
          <span>Case {complaint.id.slice(0, 8).toUpperCase()}</span>
          <span>{complaint.complaint_categories?.name || 'General support'}</span>
        </div>
        <h1>{complaint.subject}</h1>
        <p>{complaint.description}</p>
        <div className="admin-live-case-hero__meta">
          <span><strong>Opened</strong>{date(complaint.created_at)}</span>
          {complaint.order && <span><strong>Order</strong>{complaint.order.order_reference || complaint.order.order_number || ''} · {complaint.order.vendor?.name || 'Vendor'}</span>}
        </div>
      </div>
      <div className="admin-live-case-hero__actions">
        <span className={`admin-live-case-hero__status admin-live-case-hero__status--${['resolved', 'closed'].includes(complaint.status) ? 'resolved' : complaint.status === 'rejected' ? 'rejected' : 'active'}`}>{label(complaint.status)}</span>
        <button className="admin-action" type="button" onClick={loadDetail} disabled={loading}><IconRefresh size={14} /> Refresh</button>
      </div>
    </header>
    {error && <p className="admin-live-case-message" role="alert">{error}</p>}{notice && <p className="admin-live-case-notice" role="status">{notice}</p>}
    <div className="admin-live-case-detail-grid"><section className="admin-card admin-live-case-thread">
      <header className="admin-card__head">
        <div><span className="admin-card__eyebrow">Case history</span><h2 className="admin-card__title">Conversation</h2></div>
        <span className="admin-live-case-thread__count">{conversationEvents.length + 1} {conversationEvents.length === 0 ? 'message' : 'messages'}</span>
      </header>
      <div className="admin-live-case-events" aria-label="Conversation messages">
        <article className="admin-live-case-event is-employee">
          <div><strong><span className="admin-live-case-event__avatar admin-live-case-event__avatar--customer"><IconUserCircle size={20} stroke={1.8} aria-hidden="true" /></span>{complaint.customer?.full_name || 'Employee'}</strong><time>{date(complaint.created_at)}</time></div>
          <p>{complaint.description}</p>
        </article>
        {conversationEvents.map((item) => {
          const isInternal = item.visibility === 'internal';
          const isEmployee = item.actor_user_id === complaint.user_id;
          return <article key={item.id} className={`admin-live-case-event${isInternal ? ' is-internal' : isEmployee ? ' is-employee' : ' is-support'}`}>
            <div><strong>
              <span className={`admin-live-case-event__avatar admin-live-case-event__avatar--${isInternal ? 'internal' : isEmployee ? 'customer' : 'support'}`}>
                {isInternal ? <IconLock size={18} stroke={1.8} aria-hidden="true" /> : isEmployee ? <IconUserCircle size={20} stroke={1.8} aria-hidden="true" /> : <IconHeadset size={20} stroke={1.8} aria-hidden="true" />}
              </span>
              {isInternal ? 'Internal note' : isEmployee ? (complaint.customer?.full_name || 'Employee') : 'Support team'}
            </strong><time>{date(item.created_at)}</time></div>
            <p>{item.body || label(item.event_type)}</p>
          </article>;
        })}
        {!conversationEvents.length && <p className="admin-live-case-meta">No replies or updates yet.</p>}
      </div>
    </section>
      <aside className="admin-card admin-live-case-controls"><header className="admin-card__head"><div><span className="admin-card__eyebrow">Case management</span><h2 className="admin-card__title">Owner and outcome</h2></div></header><div className="admin-live-case-customer"><IconUserCheck size={18}/><div><strong>{complaint.customer?.full_name || 'Employee'}</strong><span>{complaint.customer?.email || complaint.customer?.employee_number || ''}</span></div></div><form onSubmit={save}><AdminDropdown label="Assigned support agent" placeholder="Unassigned" options={agents.map((agent) => ({ value: agent.id, label: agent.full_name || agent.email }))} value={assignedTo} onChange={setAssignedTo} /><AdminDropdown label="Status" options={STATUSES.map((value) => ({ value, label: label(value) }))} value={status} onChange={setStatus} /><AdminDropdown label="Priority" options={PRIORITIES.map((value) => ({ value, label: label(value) }))} value={priority} onChange={setPriority} /><label className="admin-live-case-field">Resolution notes<textarea className="admin-input" rows={4} maxLength={4000} value={resolution} onChange={(event) => setResolution(event.target.value)} placeholder="Record the outcome or next steps." /></label><button className="admin-action admin-action--approve" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></form></aside></div>
  </div>;
}
