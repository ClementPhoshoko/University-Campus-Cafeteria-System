import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconCheck, IconClock, IconHeadset, IconLock, IconMessage, IconRefresh, IconSend, IconTicket, IconUserCircle } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import { addSupportCaseEvent, claimSupportCase, getSupportCase, listSupportCases, updateSupportCaseStatus } from '../../services/supportCaseApi.js';

const STATUS_LABELS = { open: 'Open', assigned: 'Assigned', in_review: 'In review', resolved: 'Resolved', closed: 'Closed', rejected: 'Rejected' };
const PRIORITY_LABELS = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
const formatDate = (value) => value ? new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const caseWithEvents = (response) => response?.complaint
  ? { ...response.complaint, events: response.events || [] }
  : null;

function CaseSkeleton() {
  return <div className="support-case-skeleton" role="status" aria-label="Loading support cases" aria-busy="true">
    {[0, 1, 2, 3].map((key) => <div className="support-case-skeleton__row" key={key}><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /></div>)}
  </div>;
}

function CaseListItem({ caseItem, selected, onSelect }) {
  return <button type="button" className={`support-case-row${selected ? ' is-active' : ''}`} onClick={onSelect}>
    <span className="support-case-row__main"><strong>{caseItem.subject}</strong><span>{caseItem.complaint_categories?.name || 'General support'} · {formatDate(caseItem.created_at)}</span></span>
    <span className={`support-case-badge support-case-badge--${caseItem.priority || 'normal'}`}>{PRIORITY_LABELS[caseItem.priority] || 'Normal'}</span>
    <span className="support-case-row__state">{caseItem.claimable ? 'Unassigned' : STATUS_LABELS[caseItem.status] || caseItem.status}</span>
  </button>;
}

export default function SupportWorkspacePage() {
  const { session } = useAuth();
  const token = session?.access_token;
  const [cases, setCases] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [eventType, setEventType] = useState('reply');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const timelineRef = useRef(null);
  const dockTimelineToLatest = useRef(false);

  const loadCases = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setListLoading(true);
    try {
      const response = await listSupportCases({ page: 1, limit: 50, token });
      const nextCases = response.cases || [];
      setCases(nextCases);
      setSelectedId((current) => nextCases.some((item) => item.id === current) ? current : nextCases[0]?.id || '');
    } catch (loadError) {
      setError(loadError.message || 'Could not load support cases.');
    } finally { if (!silent) setListLoading(false); }
  }, [token]);

  useEffect(() => { loadCases(); }, [loadCases]);

  const selectedCase = useMemo(() => cases.find((item) => item.id === selectedId) || null, [cases, selectedId]);

  const loadDetail = useCallback(async ({ silent = false } = {}) => {
    if (!token || !selectedId || selectedCase?.claimable) { setDetail(null); return; }
    if (!silent) setDetailLoading(true);
    setError('');
    try {
      const response = await getSupportCase(selectedId, { token });
      const caseDetail = caseWithEvents(response);
      setDetail(caseDetail);
      if (caseDetail) {
        dockTimelineToLatest.current = true;
        setCases((current) => current.map((item) => item.id === selectedId ? { ...item, ...caseDetail } : item));
      }
    } catch (loadError) {
      setError(loadError.message || 'Could not load this case.');
      setDetail(null);
    } finally { if (!silent) setDetailLoading(false); }
  }, [token, selectedId, selectedCase?.claimable]);

  useEffect(() => { loadDetail(); }, [loadDetail]);
  useEffect(() => {
    if (!dockTimelineToLatest.current || !detail?.events) return;
    dockTimelineToLatest.current = false;
    const timeline = timelineRef.current;
    if (!timeline) return;
    timeline.scrollTo({
      top: timeline.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [detail?.events]);

  const claimSelected = async () => {
    if (!token || !selectedCase?.claimable || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await claimSupportCase(selectedCase.id, { token });
      setNotice('Case assigned to you. Customer and order details are now available.');
      await loadCases();
    } catch (claimError) { setError(claimError.message || 'Could not claim this case.'); }
    finally { setBusy(false); }
  };

  const submitEvent = async (event) => {
    event.preventDefault();
    if (!token || !detail || !message.trim() || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await addSupportCaseEvent(detail.id, { event_type: eventType, body: message.trim() }, { token });
      setMessage('');
      setNotice(eventType === 'reply' ? 'Reply sent to the customer.' : 'Internal note added.');
      await Promise.all([
        loadDetail({ silent: true }),
        loadCases({ silent: true }),
      ]);
    } catch (submitError) { setError(submitError.message || 'Could not save your update.'); }
    finally { setBusy(false); }
  };

  const changeStatus = async (status) => {
    if (!token || !detail || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await updateSupportCaseStatus(detail.id, status, { token });
      setNotice(status === 'resolved' ? 'Case marked as resolved.' : 'Case moved back to review.');
      await Promise.all([
        loadDetail({ silent: true }),
        loadCases({ silent: true }),
      ]);
    } catch (statusError) { setError(statusError.message || 'Could not update case status.'); }
    finally { setBusy(false); }
  };

  const conversationEvents = (detail?.events || []).filter((item) => item.event_type !== 'case_created');

  return <div className="platform-staff-home support-desk">
    <header className="platform-staff-home__header">
      <span className="platform-staff-home__eyebrow">Technical support</span>
      <h1>Support desk</h1>
      <p>Claim unassigned cases or work through the cases assigned to you. Order and customer details appear after assignment.</p>
    </header>
    {notice && <p className="support-desk__notice" role="status">{notice}</p>}
    {error && <p className="support-desk__error" role="alert">{error}</p>}
    <div className="support-desk__grid">
      <section className="support-desk__queue" aria-label="Support case queue">
        <header className="support-desk__queue-head">
          <div><h2>Case queue</h2><span>{cases.length} assigned or available to claim</span></div>
          <button type="button" className="support-desk__refresh" onClick={loadCases} disabled={listLoading}><IconRefresh size={15} /> Refresh</button>
        </header>
        {listLoading ? <CaseSkeleton /> : cases.length ? <div className="support-desk__list">{cases.map((item) => <CaseListItem key={item.id} caseItem={item} selected={selectedId === item.id} onSelect={() => { setSelectedId(item.id); setError(''); setNotice(''); }} />)}</div> : <div className="support-desk__empty"><IconTicket size={24} /><strong>No cases in your queue</strong><span>New employee cases will appear here.</span></div>}
      </section>

      <section className="support-desk__detail" aria-label="Selected support case" aria-busy={detailLoading}>
        {!selectedCase ? <div className="support-desk__empty support-desk__empty--detail"><IconMessage size={25} /><strong>Select a case</strong><span>Choose a case from the queue to review it.</span></div>
          : selectedCase.claimable ? <div className="support-desk__claim-card">
            <span className="support-case-badge support-case-badge--normal">Unassigned case</span>
            <h2>{selectedCase.subject}</h2>
            <p>{selectedCase.complaint_categories?.name || 'General support'} · Opened {formatDate(selectedCase.created_at)}</p>
            <p>Claim this case to view the customer’s message and any linked order details.</p>
            <button type="button" className="support-desk__primary" onClick={claimSelected} disabled={busy}>{busy ? 'Claiming…' : 'Claim case'}</button>
          </div>
          : detailLoading ? <div className="support-desk__detail-skeleton" role="status" aria-label="Loading case details"><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /><span className="skeleton skeleton--card" /></div>
            : detail ? <>
              <header className="support-desk__case-head">
                <div><span className="support-desk__case-id">Case {detail.id.slice(0, 8).toUpperCase()}</span><h2>{detail.subject}</h2><p>{detail.complaint_categories?.name || 'General support'} · Opened {formatDate(detail.created_at)}</p></div>
                <span className={`support-case-badge support-case-badge--${detail.priority || 'normal'}`}>{PRIORITY_LABELS[detail.priority] || 'Normal'}</span>
              </header>
              <div className="support-desk__context">
                <div><span>Status</span><strong>{STATUS_LABELS[detail.status] || detail.status}</strong></div>
                <div><span>Customer</span><strong>{detail.customer?.full_name || detail.customer?.email || 'Customer'}</strong></div>
                {detail.order && <div><span>Order</span><strong>#{detail.order.order_number} · {detail.order.vendor?.name || 'Vendor'}</strong></div>}
              </div>
              {detail.order && <div className="support-desk__order-items"><strong>Linked order</strong><span>{detail.order.status.replaceAll('_', ' ')} · R {Number(detail.order.total || 0).toFixed(2)}</span><ul>{detail.order.items.map((item) => <li key={item.id}>{item.quantity} × {item.item_name_snapshot}</li>)}</ul></div>}
              <div className="support-desk__conversation">
                <header className="support-desk__conversation-head">
                  <div><span>CASE HISTORY</span><h3>Conversation</h3></div>
                  <span className="support-desk__conversation-count">{conversationEvents.length + 1} {conversationEvents.length === 0 ? 'message' : 'messages'}</span>
                </header>
                <div className="support-desk__timeline" aria-label="Case conversation and notes" ref={timelineRef}>
                  <article className="support-desk__event support-desk__event--public support-desk__event--customer">
                    <div><strong><span className="support-desk__event-avatar support-desk__event-avatar--customer"><IconUserCircle size={20} stroke={1.8} aria-hidden="true" /></span>{detail.customer?.full_name || detail.customer?.email || 'Customer'}</strong><time>{formatDate(detail.created_at)}</time></div>
                    <p>{detail.description}</p>
                  </article>
                  {conversationEvents.map((item) => {
                    const isInternal = item.visibility === 'internal';
                    const isSupport = item.actor_user_id === session?.user?.id;
                    const eventClasses = isInternal ? 'support-desk__event--internal' : `support-desk__event--public support-desk__event--${isSupport ? 'support' : 'customer'}`;
                    return <article className={`support-desk__event ${eventClasses}`} key={item.id}>
                      <div><strong>
                        <span className={`support-desk__event-avatar support-desk__event-avatar--${isInternal ? 'internal' : isSupport ? 'support' : 'customer'}`}>
                          {isInternal ? <IconLock size={18} stroke={1.8} aria-hidden="true" /> : isSupport ? <IconHeadset size={20} stroke={1.8} aria-hidden="true" /> : <IconUserCircle size={20} stroke={1.8} aria-hidden="true" />}
                        </span>
                        {isInternal ? 'Internal note' : isSupport ? 'You' : detail.customer?.full_name || detail.customer?.email || 'Customer'}
                      </strong><time>{formatDate(item.created_at)}</time></div>
                      <p>{item.body}</p>
                    </article>;
                  })}
                </div>
              </div>
              {!['closed', 'rejected'].includes(detail.status) && <form className="support-desk__composer" onSubmit={submitEvent}>
                <div className="support-desk__composer-head"><strong>Update case</strong><div role="group" aria-label="Update type"><button type="button" className={eventType === 'reply' ? 'is-active' : ''} onClick={() => setEventType('reply')}>Reply</button><button type="button" className={eventType === 'internal_note' ? 'is-active' : ''} onClick={() => setEventType('internal_note')}>Internal note</button></div></div>
                <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} rows={3} placeholder={eventType === 'reply' ? 'Write a reply visible to the employee…' : 'Add a private note for the support team…'} />
                <div className="support-desk__composer-actions">
                  {detail.status !== 'resolved' && <button type="button" className="support-desk__secondary" onClick={() => changeStatus('resolved')} disabled={busy}><IconCheck size={15} /> Resolve</button>}
                  {detail.status === 'resolved' && <button type="button" className="support-desk__secondary" onClick={() => changeStatus('in_review')} disabled={busy}><IconClock size={15} /> Reopen</button>}
                  <button type="submit" className="support-desk__primary" disabled={busy || !message.trim()}><IconSend size={15} /> {busy ? 'Saving…' : eventType === 'reply' ? 'Send reply' : 'Add note'}</button>
                </div>
              </form>}
            </>
            : <div className="support-desk__empty support-desk__empty--detail"><IconMessage size={25} /><strong>Case details unavailable</strong><span>Refresh the queue and try again.</span></div>}
      </section>
    </div>
  </div>;
}
