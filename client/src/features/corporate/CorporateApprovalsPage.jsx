import { Fragment, useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconFileText,
  IconInfoCircle,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import PageHeader from '../../components/layout/PageHeader.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import PrimaryButton from '../../components/PrimaryButton.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useConfirm } from '../../components/confirmation/ConfirmProvider.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import '../../components/cards/CardSkeletonShimmer.css';
import {
  decideCorporateApproval,
  getCorporateRequestForApproval,
  listPendingCorporateRequests,
} from '../../services/corporateApi.js';
import './corporate-catering.css';

const PAGE_SIZE = 8;
const SHIMMER = 'home_card-skeleton-shimmer';
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const dateTimeFormat = new Intl.DateTimeFormat('en-ZA', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

function formatDateTime(value) {
  if (!value) return '—';
  try { return dateTimeFormat.format(new Date(value)); } catch { return value; }
}

function formatStatus(value) {
  return String(value || '').replaceAll('_', ' ');
}

function ApprovalRequestSkeleton() {
  return (
    <div className="corporate-approval-request-skeleton" aria-hidden="true">
      <div className="corporate-approval-request-skeleton__top">
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__title`} />
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__badge`} />
      </div>
      <div className="corporate-approval-request-skeleton__meta">
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__line`} />
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__line corporate-approval-request-skeleton__line--short`} />
      </div>
      <div className="corporate-approval-request-skeleton__foot">
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__total`} />
        <Skeleton className={`${SHIMMER} corporate-approval-request-skeleton__state`} />
      </div>
    </div>
  );
}

function ApprovalDetailSkeleton() {
  return (
    <div className="corporate-approval-detail-skeleton" aria-hidden="true">
      <div className="corporate-approval-detail-skeleton__head">
        <div><Skeleton className={`${SHIMMER} corporate-approval-detail-skeleton__ref`} /><Skeleton className={`${SHIMMER} corporate-approval-detail-skeleton__title`} /></div>
        <Skeleton className={`${SHIMMER} corporate-approval-detail-skeleton__badge`} />
      </div>
      <div className="corporate-approval-detail-skeleton__facts">
        {Array.from({ length: 6 }, (_, index) => <div key={index}><Skeleton className={SHIMMER} /><Skeleton className={SHIMMER} /></div>)}
      </div>
      <div className="corporate-approval-detail-skeleton__items">
        {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className={SHIMMER} />)}
      </div>
      <Skeleton className={`${SHIMMER} corporate-approval-detail-skeleton__note`} />
      <div className="corporate-approval-detail-skeleton__actions"><Skeleton className={SHIMMER} /><Skeleton className={SHIMMER} /></div>
    </div>
  );
}

export default function CorporateApprovalsPage() {
  const { session } = useAuth();
  const confirm = useConfirm();
  const location = useLocation();
  const isAdminWorkspace = location.pathname === '/admin/corporate-approvals';
  const PageWrapper = isAdminWorkspace ? PageContainer : Fragment;
  const [searchParams] = useSearchParams();
  const requestedOrderId = searchParams.get('orderId') || '';
  const token = session?.access_token;
  const [requests, setRequests] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    setDetail(null);
    setLoadingDetail(Boolean(selectedId));
    setRefreshKey((key) => key + 1);
  }, [selectedId]);

  useEffect(() => {
    if (requestedOrderId) setSelectedId(requestedOrderId);
  }, [requestedOrderId]);

  useEffect(() => {
    if (!token) return undefined;
    const controller = new AbortController();
    setLoadingList(true);
    listPendingCorporateRequests({ token, page, limit: PAGE_SIZE, signal: controller.signal })
      .then((response) => {
        setRequests(response?.requests || []);
        setPagination(response?.pagination || pagination);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load pending approvals.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingList(false);
      });
    return () => controller.abort();
  }, [token, page, refreshKey]);

  useEffect(() => {
    if (!token || !selectedId) {
      setDetail(null);
      setLoadingDetail(false);
      return undefined;
    }
    const controller = new AbortController();
    setDetail(null);
    setLoadingDetail(true);
    setMessage('');
    getCorporateRequestForApproval(selectedId, { token, signal: controller.signal })
      .then((response) => setDetail(response))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load approval details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [token, selectedId, refreshKey]);

  const makeDecision = async (decision) => {
    if (!detail || busy) return;
    if (decision === 'rejected' && !comments.trim()) {
      setError('Add a reason before rejecting this request.');
      return;
    }
    setBusy(true);
    setSubmittingDecision(decision);
    setError('');
    setMessage('');
    try {
      const response = await decideCorporateApproval(detail.request.orderId, decision, comments.trim() || null, { token });
      setMessage(`${response.approvalStatus} · order status ${response.orderStatus}`);
      setComments('');
      setSelectedId('');
      refresh();
    } catch (err) {
      setError(err.message || 'Could not record the decision.');
    } finally {
      setBusy(false);
      setSubmittingDecision('');
    }
  };

  const confirmDecision = async (decision) => {
    if (!detail || busy) return;
    if (decision === 'rejected' && !comments.trim()) {
      setError('Add a reason before rejecting this request.');
      return;
    }
    const approving = decision === 'approved';
    const accepted = await confirm({
      title: approving ? 'Approve this catering request?' : 'Reject this catering request?',
      message: approving
        ? `Approval confirms the ${money.format(Number(detail.order?.total || 0))} charge to cost centre ${detail.request.costCentre || 'unassigned'} and releases the request to the vendor workflow.`
        : `Reject ${detail.request.reference}? The requester will be notified.`,
      confirmLabel: approving ? 'Approve request' : 'Reject request',
      tone: approving ? 'default' : 'danger',
    });
    if (accepted) await makeDecision(decision);
  };

  return (
    <PageWrapper>
      <PageHeader
        eyebrow={isAdminWorkspace ? 'Administration · Corporate workflow' : 'Finance · Corporate approvals'}
        title="Catering approvals"
        subtitle={isAdminWorkspace
          ? 'Review and authorize corporate catering requests. Admin tools remain available in the administration workspace.'
          : 'Review cost-centre charges and quote re-approvals. Decisions are recorded in the audit log.'}
        actions={<PrimaryButton type="button" onClick={refresh}>Refresh</PrimaryButton>}
      />

      {error && <p className="corporate-alert corporate-alert--error" role="alert">{error}</p>}
      {message && <p className="corporate-alert corporate-alert--success" role="status">{message}</p>}

      <div className="corporate-layout corporate-approval-layout">
        <section className="corporate-card corporate-approval-queue">
          <div className="corporate-card__heading">
            <IconClock size={20} />
            <div>
              <h3>Pending requests</h3>
              <p>Oldest required delivery first.</p>
            </div>
          </div>
          {loadingList ? (
            <div className="corporate-approval-request-list-skeleton" aria-label="Loading pending requests">
              {Array.from({ length: 4 }, (_, index) => <ApprovalRequestSkeleton key={index} />)}
            </div>
          ) : requests.length === 0 ? (
            <p className="corporate-empty">No requests are waiting for approval.</p>
          ) : (
            <div className="corporate-request-list">
              {requests.map((request) => (
                <button
                  key={request.orderId}
                  type="button"
                  className={`corporate-request${selectedId === request.orderId ? ' is-active' : ''}`}
                  onClick={() => {
                    if (selectedId === request.orderId) return;
                    setDetail(null);
                    setLoadingDetail(true);
                    setSelectedId(request.orderId);
                  }}
                >
                  <span className="corporate-request__top">
                    <strong>{request.eventName}</strong>
                    <span className={`corporate-badge is-${request.reapprovalRequired ? 'error' : 'warning'}`}>
                      {request.reapprovalRequired ? 'Quote re-approval' : `Cost centre · ${request.costCentre || 'unassigned'}`}
                    </span>
                  </span>
                  <span className="corporate-approval-request-meta">
                    <span><small>Reference</small><strong>{request.reference}</strong></span>
                    <span><small>Vendor</small><strong>{request.vendorName}</strong></span>
                    <span><small>Delivery</small><strong>{formatDateTime(request.requiredDeliveryAt)}</strong></span>
                    <span><small>Guests</small><strong>{request.attendees}</strong></span>
                  </span>
                  <span className="corporate-request__foot">
                    <strong>{money.format(Number(request.total || 0))}</strong>
                  </span>
                </button>
              ))}
            </div>
          )}
          <Pagination
            currentPage={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.total}
            itemsPerPage={pagination.limit}
            label="requests"
            onPageChange={setPage}
          />
        </section>

        <section className="corporate-card corporate-approval-detail" aria-busy={loadingDetail}>
          <div className="corporate-card__heading">
            <IconInfoCircle size={20} />
            <div>
              <h3>Review detail</h3>
              <p>Approver actions are attributed in the audit log.</p>
            </div>
          </div>

          {loadingDetail ? (
            <ApprovalDetailSkeleton />
          ) : !detail ? (
            <p className="corporate-empty">Select a pending request to review its items and requirements.</p>
          ) : (
            <>
              <div className="corporate-approval-summary">
                <div>
                  <span>Request {detail.request.reference}</span>
                  <h4>{detail.request.eventName}</h4>
                </div>
                <span className={`corporate-badge is-${detail.request.reapprovalRequired ? 'error' : 'warning'}`}>
                  {detail.request.reapprovalRequired ? 'Quote re-approval' : formatStatus(detail.request.approvalStatus)}
                </span>
              </div>
              {detail.request.reapprovalRequired && (
                <p className="corporate-approval-callout" role="status">
                  <IconAlertTriangle size={17} />
                  <span>Accepted quote total {money.format(Number(detail.request.quotedTotal || 0))} exceeds the originally approved charge. Approve this step to release dispatch.</span>
                </p>
              )}

              <dl className="corporate-approval-facts">
                <div><dt>Requester</dt><dd>{detail.request.department || '—'}</dd></div>
                <div><dt>Cost centre</dt><dd>{detail.request.costCentre || '—'}</dd></div>
                <div><dt>Venue</dt><dd>{detail.request.venue}</dd></div>
                <div><dt>Delivery</dt><dd>{formatDateTime(detail.request.requiredDeliveryAt)}</dd></div>
                <div><dt>Meeting</dt><dd>{formatDateTime(detail.request.meetingStartAt)} – {formatDateTime(detail.request.meetingEndAt)}</dd></div>
                <div><dt>Total</dt><dd>{money.format(Number(detail.order?.total || 0))}</dd></div>
              </dl>

              <section className="corporate-approval-items">
                <h4><IconFileText size={16} /> Items <span>{detail.items.length}</span></h4>
                <ul className="corporate-detail__items">
                  {detail.items.map((item) => (
                    <li key={item.id}><span>{item.name} × {item.quantity}</span><strong>{money.format(Number(item.lineTotal || 0))}</strong></li>
                  ))}
                </ul>
              </section>

              {detail.quotes.length > 0 && (
                <div className="corporate-workflow-panel">
                  <div className="corporate-workflow-panel__head">
                    <IconFileText size={16} />
                    <strong>Quotes</strong>
                  </div>
                  {detail.quotes.map((quote) => (
                    <div className="corporate-quote" key={quote.id}>
                      <div className="corporate-quote__top">
                        <strong>{money.format(Number(quote.total || 0))}</strong>
                        <span className={`corporate-badge is-${quote.status === 'accepted' ? 'success' : 'info'}`}>{formatStatus(quote.status)}</span>
                      </div>
                      <span>Valid until {formatDateTime(quote.validUntil)}</span>
                      {quote.notes && <p>{quote.notes}</p>}
                    </div>
                  ))}
                </div>
              )}

              {(detail.request.dietaryRequirements.length > 0 || detail.request.allergyRequirements.length > 0) && (
                <p className="corporate-detail__step">
                  Dietary: {detail.request.dietaryRequirements.join(', ') || 'none'} · Allergies: {detail.request.allergyRequirements.join(', ') || 'none'}
                </p>
              )}

              <label className="corporate-field corporate-approval-notes">
                <span>Decision notes</span>
                <textarea
                  className="admin-input"
                  rows="3"
                  value={comments}
                  onChange={(event) => setComments(event.target.value)}
                  maxLength={1000}
                  placeholder="Required when rejecting this request"
                />
              </label>

              <div className="corporate-approval-actions">
                <PrimaryButton
                  size="sm"
                  icon={IconCheck}
                  disabled={busy}
                  onClick={() => confirmDecision('approved')}
                >
                  Approve
                </PrimaryButton>
                <button
                  type="button"
                  className="corporate-decision corporate-decision--reject"
                  disabled={busy}
                  onClick={() => confirmDecision('rejected')}
                >
                  <IconX size={16} /> Reject
                </button>
              </div>
            </>
          )}
        </section>
      </div>
      {busy && (
        <div className="corporate-approval-submit-overlay">
          <section
            className="corporate-approval-submit-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="corporate-approval-submit-title"
            aria-describedby="corporate-approval-submit-message"
            aria-busy="true"
          >
            <span className="corporate-approval-submit-spinner" aria-hidden="true" />
            <div>
              <h2 id="corporate-approval-submit-title">
                {submittingDecision === 'approved' ? 'Approving request' : 'Rejecting request'}
              </h2>
              <p id="corporate-approval-submit-message">Saving the decision and updating the request…</p>
            </div>
          </section>
        </div>
      )}
    </PageWrapper>
  );
}
