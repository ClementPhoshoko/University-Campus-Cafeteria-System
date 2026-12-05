import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IconChevronLeft, IconMapPin, IconClock, IconCreditCard, IconMessage, IconX } from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import OrderDetailBackground from '../../components/OrderDetailBackground.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import OrderProgress from '../../components/orders/OrderProgress.jsx';
import OrderItemList from '../../components/orders/OrderItemList.jsx';
import OrderSummary from '../../components/orders/OrderSummary.jsx';
import CollectionCode from '../../components/orders/CollectionCode.jsx';
import OrderActions from '../../components/orders/OrderActions.jsx';
import CustomDropdown from '../../components/ui/CustomDropdown.jsx';
import MockPaymentPanel from '../cart/MockPaymentPanel.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useFetch } from '../../hooks/useFetch.js';
import { CACHE_TTL, invalidateCache } from '../../services/cache.js';
import { getMyOrder, cancelMyOrder, reorderOrder, rateOrder, processMockPayment, createComplaint, listComplaintCategories } from '../../services/employeeApi.js';
import './orders.css';

const REFRESHABLE_ORDER_STATUSES = new Set([
  'payment_pending',
  'submitted',
  'payment_confirmed',
  'received_by_vendor',
  'accepted',
  'preparing',
]);

function formatOrderDate(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatOrderTime(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function OrderDetailSkeleton() {
  return (
    <div className="order-detail-skeleton" role="status" aria-label="Loading order details" aria-busy="true">
      <Skeleton className="order-detail-skeleton__back" />
      <div className="order-detail-skeleton__heading">
        <div className="order-detail-skeleton__heading-copy">
          <Skeleton className="order-detail-skeleton__title" />
          <Skeleton className="order-detail-skeleton__subtitle" />
        </div>
        <Skeleton className="order-detail-skeleton__total" />
      </div>
      <div className="order-detail__grid">
        <div className="order-detail__main">
          <div className="order-detail__panel order-detail-skeleton__panel">
            <Skeleton className="order-detail-skeleton__panel-title" />
            <Skeleton className="order-detail-skeleton__progress" />
          </div>
          <div className="order-detail__panel order-detail-skeleton__panel">
            <Skeleton className="order-detail-skeleton__panel-title" />
            {[1, 2, 3].map((row) => <Skeleton key={row} className="order-detail-skeleton__item" />)}
          </div>
          <div className="order-detail__panel order-detail-skeleton__panel">
            <Skeleton className="order-detail-skeleton__panel-title" />
            <Skeleton className="order-detail-skeleton__details" />
          </div>
        </div>
        <aside className="order-detail__sidebar">
          <div className="order-detail__panel order-detail-skeleton__panel"><Skeleton className="order-detail-skeleton__summary" /></div>
          <div className="order-detail__panel order-detail-skeleton__panel"><Skeleton className="order-detail-skeleton__summary" /></div>
        </aside>
      </div>
    </div>
  );
}

export default function OrderDetailPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const token = session?.access_token;
  const userId = session?.user?.id;
  const hasSession = Boolean(token && userId);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [caseComposerOpen, setCaseComposerOpen] = useState(false);
  const [caseCategories, setCaseCategories] = useState([]);
  const [caseCategoryId, setCaseCategoryId] = useState('');
  const [caseSubject, setCaseSubject] = useState('');
  const [caseDescription, setCaseDescription] = useState('');
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseError, setCaseError] = useState('');
  const [createdCase, setCreatedCase] = useState(null);
  const previousStatus = useRef(null);
  const loadOrder = useCallback(({ signal }) => getMyOrder(orderId, { token, signal }), [orderId, token]);
  const transformOrder = useCallback((response) => ({
    ownerId: userId,
    orderId,
    order: response?.order || null,
  }), [orderId, userId]);
  const orderFeed = useFetch(loadOrder, {
    cacheKey: hasSession && orderId ? `employee:order:${userId}:${orderId}` : null,
    enabled: hasSession && Boolean(orderId),
    staleTime: CACHE_TTL.orders,
    transform: transformOrder,
  });
  const orderResponse = orderFeed.data?.ownerId === userId && orderFeed.data?.orderId === orderId
    ? orderFeed.data
    : null;
  const order = orderResponse?.order || null;
  const latestRefund = order?.refunds?.[0] || null;
  const isInitialLoading = hasSession && Boolean(orderId) && !orderResponse
    && ['idle', 'loading', 'refreshing'].includes(orderFeed.state);
  const refreshOrder = useCallback(() => orderFeed.invalidate(), [orderFeed.invalidate]);

  useEffect(() => {
    if (!caseComposerOpen || !token) return undefined;
    let active = true;
    listComplaintCategories({ token }).then((response) => {
      if (active) setCaseCategories(response.categories || []);
    }).catch((error) => {
      if (active) setCaseError(error.message || 'Could not load support categories.');
    });
    return () => { active = false; };
  }, [caseComposerOpen, token]);

  useEffect(() => {
    if (!order?.status) return;
    if (previousStatus.current && previousStatus.current !== order.status && userId) {
      invalidateCache(`employee:orders:v2:${userId}`);
    }
    previousStatus.current = order.status;
  }, [order?.status, userId]);

  useEffect(() => {
    if (!REFRESHABLE_ORDER_STATUSES.has(order?.status)) return undefined;
    const interval = window.setInterval(refreshOrder, 15_000);
    const refreshOnFocus = () => refreshOrder();
    window.addEventListener('focus', refreshOnFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [refreshOrder, order?.status]);

  const handleCancel = async (id, reason) => {
    if (!token) return;
    setActionError('');
    setActionNotice('');
    try {
      const result = await cancelMyOrder(id, { reason }, { token });
      if (result?.refund?.status === 'pending') {
        setActionNotice('Order cancelled.');
      } else {
        setActionNotice('Order cancelled.');
      }
      invalidateCache(`employee:orders:v2:${userId}`);
      await refreshOrder();
    } catch (error) {
      setActionError(error.message || 'Could not cancel this order. Please try again.');
    }
  };

  const handleReorder = async (id) => {
    if (!token) return;
    setActionError('');
    try {
      await reorderOrder(id, { token });
      navigate('/cart');
    } catch (error) {
      setActionError(error.message || 'Could not reorder these items. Please try again.');
    }
  };

  const handleRate = async (id) => {
    if (!token) return;
    setActionError('');
    try {
      await rateOrder(id, { ratings: { overall: 5 }, comments: 'Great food!' }, { token });
      await refreshOrder();
    } catch (error) {
      setActionError(error.message || 'Could not submit your rating. Please try again.');
    }
  };

  const handleCreateCase = async (event) => {
    event.preventDefault();
    if (!token || !order?.id || caseBusy) return;
    setCaseBusy(true); setCaseError('');
    try {
      const response = await createComplaint({
        order_id: order.id,
        category_id: caseCategoryId || null,
        subject: caseSubject.trim(),
        description: caseDescription.trim(),
      }, { token });
      setCreatedCase(response.complaint);
      setCaseSubject(''); setCaseDescription(''); setCaseCategoryId('');
      setCaseComposerOpen(false);
    } catch (error) { setCaseError(error.message || 'Could not open a support case. Please try again.'); }
    finally { setCaseBusy(false); }
  };

  const handleMockPayment = async (outcome) => {
    if (!token || !order?.id || paymentBusy) return;
    setPaymentBusy(true);
    setPaymentError('');
    try {
      await processMockPayment(order.id, outcome, { token });
      if (outcome === 'succeeded') {
        await refreshOrder();
      } else if (outcome === 'failed') {
        setPaymentError('Test payment declined. No money was taken. You can retry or cancel this order.');
      } else {
        navigate('/orders');
      }
    } catch (error) {
      setPaymentError(error.message || 'Could not process the test payment. Please try again.');
    } finally {
      setPaymentBusy(false);
    }
  };

  if (!hasSession) {
    return (
      <PageContainer className="orders-page-container">
        <OrderDetailBackground />
        <div className="order-detail">
          <div className="orders-load-error" role="alert">
            <h2 className="orders-load-error__title">Sign in to view this order</h2>
            <p className="orders-load-error__text">Your session could not be verified. Please sign in again.</p>
          </div>
        </div>
      </PageContainer>
    );
  }

  if (isInitialLoading) {
    return (
      <PageContainer className="order-detail-container">
        <OrderDetailBackground />
        <div className="order-detail"><OrderDetailSkeleton /></div>
      </PageContainer>
    );
  }

  if (!orderResponse || !order) {
    const isNotFound = orderFeed.error?.status === 404;
    return (
      <PageContainer className="orders-page-container">
        <OrderDetailBackground />
        <div className="order-detail">
          <Link to="/orders" className="order-detail__back"><IconChevronLeft size={16} stroke={2} /> Back to orders</Link>
          <div className="orders-load-error" role="alert">
            <h2 className="orders-load-error__title">{isNotFound ? 'Order not found' : 'Could not load this order'}</h2>
            <p className="orders-load-error__text">
              {isNotFound ? 'This order may have been removed or is not available to your account.' : orderFeed.error?.message || 'Please check your connection and try again.'}
            </p>
            {!isNotFound && <button type="button" className="orders-retry" onClick={refreshOrder}>Try again</button>}
            <Link to="/orders" className="orders-retry-link">Back to my orders</Link>
          </div>
        </div>
      </PageContainer>
    );
  }

  const vendor = order.vendor;
  const showCode = [
    'payment_confirmed', 'received_by_vendor', 'accepted', 'preparing',
    'ready_for_collection', 'collected', 'completed',
  ].includes(order.status);

  if (order.status === 'payment_pending') {
    return (
      <PageContainer className="order-detail-container">
        <OrderDetailBackground />
        <MockPaymentPanel
          order={{ reference: order.order_reference, total: order.total, currency: order.currency || 'ZAR' }}
          busy={paymentBusy}
          error={paymentError}
          onPay={handleMockPayment}
          onCancel={() => handleMockPayment('cancelled')}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="order-detail-container">
      <OrderDetailBackground />
      <div className="order-detail">
        <div className="order-detail__header">
          <Link to="/orders" className="order-detail__back">
            <IconChevronLeft size={16} stroke={2} />
            Back to orders
          </Link>
          <div className="order-detail__heading">
            <div>
              <h1 className="order-detail__title">Order {order.order_reference || 'Reference unavailable'}</h1>
              <p className="order-detail__subtitle">
                {vendor?.name || 'Vendor'} · {formatOrderDate(order.created_at)} at {formatOrderTime(order.created_at)}
              </p>
            </div>
            <span className="order-detail__total">R {Number(order.total || 0).toFixed(2)}</span>
          </div>
        </div>

        {orderFeed.isError && (
          <p className="orders-refresh-error" role="status">
            This order could not be refreshed. Showing the last available details.
            <button type="button" className="orders-retry orders-retry--inline" onClick={refreshOrder}>Try again</button>
          </p>
        )}
        {actionError && <p className="orders-action-error" role="alert">{actionError}</p>}
        {actionNotice && <p className="orders-action-success" role="status">{actionNotice}</p>}
        {latestRefund && <p className={latestRefund.status === 'failed' || latestRefund.status === 'cancelled' ? 'orders-action-error' : 'orders-action-success'} role="status">{latestRefund.status === 'pending' || latestRefund.status === 'processing' ? `A refund of ${new Intl.NumberFormat('en-ZA', { style: 'currency', currency: order.currency || 'ZAR' }).format(Number(latestRefund.amount || 0))} is pending manual processing. Your payment remains recorded as paid until processing is complete.` : latestRefund.status === 'succeeded' ? `A refund of ${new Intl.NumberFormat('en-ZA', { style: 'currency', currency: order.currency || 'ZAR' }).format(Number(latestRefund.amount || 0))} has been processed.` : 'Refund processing did not complete. Please contact support.'}</p>}

        <div className="order-detail__grid">
          <div className="order-detail__main">
            <div className="order-detail__panel">
              <h3 className="order-detail__panel-title">Order Status</h3>
              <OrderProgress order={order} />
            </div>

            <OrderItemList items={order.items || []} />

            {order.notes && (
              <div className="order-detail__panel">
                <h3 className="order-detail__panel-title">Order Notes</h3>
                <p className="order-detail__notes">{order.notes}</p>
              </div>
            )}

            <div className="order-detail__panel">
              <h3 className="order-detail__panel-title">Collection Details</h3>
              <div className="order-detail__detail-rows">
                <div className="order-detail__detail-row-grid">
                  <div className="order-detail__detail-row">
                    <IconMapPin size={18} stroke={1.8} />
                    <div className="order-detail__detail-row-content">
                      <span className="order-detail__detail-row-label">Pickup point</span>
                      <span className="order-detail__detail-row-value">{order.collectionPoint?.name || 'Not assigned'}</span>
                    </div>
                  </div>
                  <div className="order-detail__detail-row">
                    <IconClock size={18} stroke={1.8} />
                    <div className="order-detail__detail-row-content">
                      <span className="order-detail__detail-row-label">Collection time</span>
                      <span className="order-detail__detail-row-value">
                        {order.collectionSlot
                          ? `${new Date(order.collectionSlot.starts_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}, ${formatOrderTime(order.collectionSlot.starts_at)}–${formatOrderTime(order.collectionSlot.ends_at)}`
                          : 'Pending'}
                      </span>
                    </div>
                  </div>
                  <div className="order-detail__detail-row">
                    <IconCreditCard size={18} stroke={1.8} />
                    <div className="order-detail__detail-row-content">
                      <span className="order-detail__detail-row-label">Payment</span>
                      <span className="order-detail__detail-row-value">{order.payment_method?.replace(/_/g, ' ') || 'Pending'}</span>
                    </div>
                  </div>
                </div>
                {order.collectionPoint?.instructions && (
                  <p className="order-detail__collection-instructions">{order.collectionPoint.instructions}</p>
                )}
              </div>
            </div>

          </div>

          <div className="order-detail__sidebar">
            {showCode && <CollectionCode order={order} />}
            <OrderSummary order={order} />
            <section className="order-detail__sidebar-actions" aria-label="Order actions">
              <h3 className="order-detail__panel-title">Order actions</h3>
              <OrderActions
                order={order}
                onCancel={handleCancel}
                onReorder={handleReorder}
                onRate={handleRate}
              />
            </section>
            <section className="order-support-card">
              <div className="order-support-card__intro">
                <span className="order-support-card__icon"><IconMessage size={18} stroke={1.8} /></span>
                <div>
                  <h3>Need help with this order?</h3>
                  <p>Message support and follow the conversation in your cases.</p>
                </div>
              </div>
              {!caseComposerOpen && !createdCase && <div className="order-support-card__actions order-support-card__actions--contact"><button type="button" className="orders-retry" onClick={() => { setCaseError(''); setCaseComposerOpen(true); }}>Contact support</button></div>}
              {createdCase && <p className="order-support-card__success" role="status">Support case created. <Link to="/my-support">View case</Link></p>}
              {caseComposerOpen && <form className="order-support-card__form" onSubmit={handleCreateCase}>
                <CustomDropdown
                  label="Category"
                  ariaLabel="Support case category"
                  placeholder="Choose an issue type"
                  options={caseCategories.map((category) => ({ id: category.id, name: category.name, available: true }))}
                  value={caseCategories.find((category) => category.id === caseCategoryId) || null}
                  onChange={(option) => setCaseCategoryId(option.id)}
                  showAvailabilityStatus={false}
                />
                <label>Subject<input className="admin-input" value={caseSubject} onChange={(event) => setCaseSubject(event.target.value)} maxLength={160} required placeholder="What do you need help with?" /></label>
                <label>Details<textarea className="admin-input" value={caseDescription} onChange={(event) => setCaseDescription(event.target.value)} rows={4} maxLength={5000} required placeholder="Describe what happened and how we can help." /></label>
                {caseError && <p className="orders-action-error" role="alert">{caseError}</p>}
                <div className="order-support-card__actions"><button type="button" className="orders-retry" disabled={caseBusy} onClick={() => setCaseComposerOpen(false)}><IconX size={14} /> Cancel</button><button type="submit" className="orders-retry orders-retry--primary" disabled={caseBusy}>{caseBusy ? 'Sending…' : 'Send to support'}</button></div>
              </form>}
            </section>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
