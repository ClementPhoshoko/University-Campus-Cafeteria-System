import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IconChevronLeft, IconRefresh, IconUserCheck } from '@tabler/icons-react';
import Breadcrumb from '../../components/ui/Breadcrumb.jsx';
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
  if (loading) return <div className="admin-live-case-detail-skeleton" role="status" aria-label="Loading support case"><i/><i/><i/><i/><i/></div>;
  if (!complaint) return <div className="admin-live-case-message" role="alert">{error || 'Support case not found.'}<Link to="/admin/complaints" className="admin-action"><IconChevronLeft size={14}/> Back to cases</Link></div>;
  return <div className="admin-order-detail admin-live-case-detail">
    <Breadcrumb homeLabel="Dashboard" homeTo="/admin" items={[{ label: 'Support cases', to: '/admin/complaints' }, { label: complaint.subject }]} />
    <header className="admin-live-case-hero"><div><span>Case {complaint.id.slice(0,8).toUpperCase()} · {complaint.complaint_categories?.name || 'General support'}</span><h1>{complaint.subject}</h1><p>{complaint.description}</p><div><span>Opened {date(complaint.created_at)}</span>{complaint.order && <span>Order {complaint.order.order_reference || complaint.order.order_number || ''} · {complaint.order.vendor?.name || 'Vendor'}</span>}</div></div><button className="admin-action" type="button" onClick={loadDetail} disabled={loading}><IconRefresh size={14}/> Refresh</button></header>
    {error && <p className="admin-live-case-message" role="alert">{error}</p>}{notice && <p className="admin-live-case-notice" role="status">{notice}</p>}
    <div className="admin-live-case-detail-grid"><section className="admin-card admin-live-case-thread"><header className="admin-card__head"><div><span className="admin-card__eyebrow">Case history</span><h2 className="admin-card__title">Conversation and internal activity</h2></div></header><div className="admin-live-case-events"><article><small>{complaint.customer?.full_name || complaint.customer?.email || 'Employee'} · {date(complaint.created_at)}</small><p>{complaint.description}</p></article>{events.filter((item) => item.event_type !== 'case_created').map((item) => <article key={item.id} className={item.visibility === 'internal' ? 'is-internal' : ''}><small>{item.visibility === 'internal' ? 'Internal activity' : 'Public reply / update'} · {date(item.created_at)}</small><p>{item.body || label(item.event_type)}</p></article>)}{!events.length && <p className="admin-live-case-meta">No replies or updates yet.</p>}</div></section>
      <aside className="admin-card admin-live-case-controls"><header className="admin-card__head"><div><span className="admin-card__eyebrow">Case management</span><h2 className="admin-card__title">Owner and outcome</h2></div></header><div className="admin-live-case-customer"><IconUserCheck size={18}/><div><strong>{complaint.customer?.full_name || 'Employee'}</strong><span>{complaint.customer?.email || complaint.customer?.employee_number || ''}</span></div></div><form onSubmit={save}><label>Assigned support agent<select className="admin-input" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}><option value="">Unassigned</option>{agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.full_name || agent.email}</option>)}</select></label><label>Status<select className="admin-input" value={status} onChange={(event) => setStatus(event.target.value)}>{STATUSES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label><label>Priority<select className="admin-input" value={priority} onChange={(event) => setPriority(event.target.value)}>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label><label>Resolution notes<textarea className="admin-input" rows={4} maxLength={4000} value={resolution} onChange={(event) => setResolution(event.target.value)} placeholder="Record the outcome or next steps." /></label><button className="admin-action admin-action--approve" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></form></aside></div>
  </div>;
}
