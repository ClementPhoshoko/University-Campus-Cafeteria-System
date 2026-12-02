import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconMessage, IconRefresh, IconSend, IconTicket } from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getMyComplaint, listMyComplaints, replyToMyComplaint } from '../../services/employeeApi.js';
import './orders.css';

const statusLabel = (status = '') => status.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
const dateLabel = (value) => value ? new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';

export default function MySupportCasesPage() {
  const { session } = useAuth();
  const token = session?.access_token;
  const [cases, setCases] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loadCases = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try { const response = await listMyComplaints({ page: 1, limit: 50, token }); const rows = response.complaints || []; setCases(rows); setSelectedId((current) => rows.some((item) => item.id === current) ? current : rows[0]?.id || ''); }
    catch (loadError) { setError(loadError.message || 'Could not load your support cases.'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { loadCases(); }, [loadCases]);
  useEffect(() => {
    if (!token || !selectedId) { setDetail(null); return; }
    let active = true; setDetailLoading(true); setError('');
    getMyComplaint(selectedId, { token }).then((response) => { if (active) setDetail(response.complaint || null); }).catch((loadError) => { if (active) setError(loadError.message || 'Could not load this case.'); }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [token, selectedId]);
  const sendReply = async (event) => {
    event.preventDefault(); if (!token || !detail || !reply.trim() || busy) return;
    setBusy(true); setError('');
    try { await replyToMyComplaint(detail.id, reply.trim(), { token }); setReply(''); const response = await getMyComplaint(detail.id, { token }); setDetail(response.complaint); await loadCases(); }
    catch (sendError) { setError(sendError.message || 'Could not send your reply.'); }
    finally { setBusy(false); }
  };
  return <PageContainer className="my-support-page">
    <header className="my-support-page__header"><div><Link to="/orders" className="orders-help-link">‹ Back to orders</Link><h1>My support cases</h1><p>Follow up on questions you have sent to the support team.</p></div><button className="orders-retry" type="button" onClick={loadCases} disabled={loading}><IconRefresh size={15} /> Refresh</button></header>
    {error && <p className="orders-action-error" role="alert">{error}</p>}
    <div className="my-support-page__grid">
      <section className="my-support-page__list" aria-label="Your support cases" aria-busy={loading}>
        <h2>Cases <span>{cases.length}</span></h2>
        {loading ? <div className="my-support-skeleton" role="status" aria-label="Loading support cases">{[1, 2, 3].map((item) => <div key={item}><i /><i /><i /></div>)}</div> : cases.length ? cases.map((item) => <button type="button" key={item.id} className={`my-support-case${selectedId === item.id ? ' is-active' : ''}`} onClick={() => setSelectedId(item.id)}><strong>{item.subject}</strong><span>{item.complaint_categories?.name || 'General support'} · {dateLabel(item.created_at)}</span><em>{statusLabel(item.status)}</em></button>) : <div className="my-support-empty"><IconTicket size={23} /><strong>No support cases yet</strong><span>Contact support from an order if you need help.</span><Link to="/orders">View orders</Link></div>}
      </section>
      <section className="my-support-page__detail" aria-busy={detailLoading}>
        {detailLoading ? <div className="my-support-detail-skeleton" role="status" aria-label="Loading case details"><i /><i /><i /><i /></div> : detail ? <>
          <header><div><span>Case {detail.id.slice(0, 8).toUpperCase()} · {detail.complaint_categories?.name || 'General support'}</span><h2>{detail.subject}</h2></div><em>{statusLabel(detail.status)}</em></header>
          <div className="my-support-timeline"><article><small>You · {dateLabel(detail.created_at)}</small><p>{detail.description}</p></article>{(detail.events || []).filter((item) => item.event_type !== 'case_created').map((item) => <article key={item.id} className={item.actor_user_id === session?.user?.id ? '' : 'is-support'}><small>{item.actor_user_id === session?.user?.id ? 'You' : 'Support'} · {dateLabel(item.created_at)}</small><p>{item.body}</p></article>)}</div>
          {!['closed', 'rejected'].includes(detail.status) && <form className="my-support-reply" onSubmit={sendReply}><label htmlFor="support-case-reply">Add a reply</label><textarea id="support-case-reply" value={reply} onChange={(event) => setReply(event.target.value)} rows={3} maxLength={4000} placeholder="Write a message to the support team…" /><button type="submit" className="orders-retry orders-retry--primary" disabled={busy || !reply.trim()}><IconSend size={15} />{busy ? 'Sending…' : 'Send reply'}</button></form>}
        </> : <div className="my-support-empty my-support-empty--detail"><IconMessage size={25} /><strong>Select a case</strong><span>Choose a case to view its conversation.</span></div>}
      </section>
    </div>
  </PageContainer>;
}
