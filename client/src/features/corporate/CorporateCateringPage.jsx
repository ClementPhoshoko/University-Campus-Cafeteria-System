import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  IconAlertTriangle,
  IconBuilding,
  IconCalendarEvent,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconFileText,
  IconInfoCircle,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTruck,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { useConfirm } from '../../components/confirmation/ConfirmProvider.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import PageContainer from '../../components/layout/PageContainer.jsx';
import PageHeader from '../../components/layout/PageHeader.jsx';
import PrimaryButton from '../../components/PrimaryButton.jsx';
import CustomDropdown from '../../components/ui/CustomDropdown.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import SmartImage from '../../components/ui/SmartImage.jsx';
import CorporateWorkspaceLayout from './CorporateWorkspaceLayout.jsx';
import '../../components/cards/CardSkeletonShimmer.css';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useImageRefreshSignal } from '../../hooks/useImageRefreshSignal.js';
import { useRoles } from '../../hooks/useRoles.js';
import { cancelMyOrder, listVendorMenu, listVendors } from '../../services/employeeApi.js';
import { CACHE_TTL, getCache } from '../../services/cache.js';
import { useFetch } from '../../hooks/useFetch.js';
import { refreshImageOnce } from '../../services/imageRefresh.js';
import {
  acceptCorporateQuote,
  confirmCorporateDelivery,
  createCorporateRequest,
  getMyCorporateRequest,
  listMyCorporateRequests,
  rejectCorporateQuote,
  requestCorporateReapproval,
} from '../../services/corporateApi.js';
import './corporate-catering.css';

const PAGE_SIZE = 8;
const MENU_PAGE_SIZE = 6;
const REQUESTER_ROLES = ['catering_requester'];
const VIEW_REQUESTS = 'requests';
const VIEW_NEW = 'new';
const CANCELLABLE_ORDER_STATUSES = ['payment_pending', 'submitted', 'payment_confirmed', 'received_by_vendor', 'accepted'];
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const dateTimeFormat = new Intl.DateTimeFormat('en-ZA', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

function pad(value) {
  return String(value).padStart(2, '0');
}

function toLocalInput(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultSchedule() {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start);
  end.setHours(12, 0, 0, 0);
  const delivery = new Date(start);
  delivery.setHours(9, 0, 0, 0);
  return {
    meetingStartAt: toLocalInput(start),
    meetingEndAt: toLocalInput(end),
    requiredDeliveryAt: toLocalInput(delivery),
  };
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function formatDateTime(value) {
  if (!value) return '—';
  try { return dateTimeFormat.format(new Date(value)); } catch { return value; }
}

function statusTone(status) {
  if (status === 'approved' || status === 'payment_confirmed') return 'success';
  if (['rejected', 'cancelled'].includes(status)) return 'error';
  if (['pending', 'submitted'].includes(status)) return 'warning';
  return 'info';
}

function formatStatus(value) {
  return String(value || '').replaceAll('_', ' ');
}

function canCancelRequest(request) {
  return request.canCancel === true || CANCELLABLE_ORDER_STATUSES.includes(request.orderStatus);
}

function CorporateDetailSkeleton() {
  return (
    <div className="corporate-detail-skeleton" aria-hidden="true">
      <div className="corporate-detail-skeleton__head">
        <div><Skeleton className={`${SHIMMER} corporate-detail-skeleton__eyebrow`} /><Skeleton className={`${SHIMMER} corporate-detail-skeleton__title`} /></div>
        <Skeleton className={`${SHIMMER} corporate-detail-skeleton__badge`} />
      </div>
      <div className="corporate-detail-skeleton__facts">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index}><Skeleton className={`${SHIMMER} corporate-detail-skeleton__label`} /><Skeleton className={`${SHIMMER} corporate-detail-skeleton__value`} /></div>
        ))}
      </div>
      <div className="corporate-detail-skeleton__items">
        {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className={`${SHIMMER} corporate-detail-skeleton__item`} />)}
      </div>
      <Skeleton className={`${SHIMMER} corporate-detail-skeleton__note`} />
    </div>
  );
}

function menuQuantityLimit(item) {
  if (!item.inventory?.tracking_enabled) return 500;
  return Math.max(1, Number(item.inventory.orderable_quantity) || 0);
}

function menuItemUnavailable(item) {
  return Boolean(item.inventory?.tracking_enabled) && Number(item.inventory.orderable_quantity || 0) <= 0;
}

const SHIMMER = 'home_card-skeleton-shimmer';

function RequestSkeleton() {
  return (
    <div className="corporate-request-skeleton" aria-hidden="true">
      <span className="corporate-request-skeleton__top">
        <Skeleton className={`${SHIMMER} corporate-request-skeleton__title`} />
        <Skeleton className={`${SHIMMER} corporate-request-skeleton__badge`} />
      </span>
      <Skeleton className={`${SHIMMER} corporate-request-skeleton__line`} />
      <Skeleton className={`${SHIMMER} corporate-request-skeleton__line corporate-request-skeleton__line--short`} />
      <span className="corporate-request-skeleton__foot">
        <Skeleton className={`${SHIMMER} corporate-request-skeleton__total`} />
        <Skeleton className={`${SHIMMER} corporate-request-skeleton__chevron`} />
      </span>
    </div>
  );
}

function MenuCardSkeleton() {
  return (
    <div className="corporate-menu-card-skeleton" aria-hidden="true">
      <Skeleton className={`${SHIMMER} corporate-menu-card-skeleton__media`} />
      <div className="corporate-menu-card-skeleton__body">
        <Skeleton className={`${SHIMMER} corporate-menu-card-skeleton__title`} />
        <Skeleton className={`${SHIMMER} corporate-menu-card-skeleton__line`} />
        <Skeleton className={`${SHIMMER} corporate-menu-card-skeleton__button`} />
      </div>
    </div>
  );
}

function ReasonModal({ config, value, onChange, onSubmit, onCancel, saving }) {
  if (!config) return null;
  return (
    <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="corporate-reason-title">
      <button type="button" className="admin-modal__overlay" aria-label="Close" onClick={onCancel} />
      <form className="admin-modal__card corporate-reason-modal" onSubmit={onSubmit}>
        <header className="admin-modal__head">
          <div>
            <h3 className="admin-modal__title" id="corporate-reason-title">{config.title}</h3>
            <p className="admin-modal__sub">{config.message}</p>
          </div>
          <button type="button" className="admin-role-modal__close" onClick={onCancel} aria-label="Close"><IconX size={16} /></button>
        </header>
        <div className="admin-modal__body admin-modal__body--single">
          <label className="corporate-field">
            <span>{config.label}</span>
            <textarea
              className="admin-input"
              rows="4"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              maxLength={config.maxLength || 2000}
              placeholder={config.placeholder}
              required={config.required}
              autoFocus
            />
          </label>
        </div>
        <footer className="admin-modal__foot">
          <PrimaryButton type="button" disabled={saving} onClick={onCancel}>Cancel</PrimaryButton>
          <PrimaryButton type="submit" disabled={saving || (config.required && !value.trim())}>
            {saving ? 'Saving…' : config.confirmLabel}
          </PrimaryButton>
        </footer>
      </form>
    </div>
  );
}

export default function CorporateCateringPage() {
  const { session, sessionReady } = useAuth();
  const { roles, loading: rolesLoading } = useRoles();
  const confirm = useConfirm();
  const token = session?.access_token;
  const imageRefreshSignal = useImageRefreshSignal();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get('view') === VIEW_NEW ? VIEW_NEW : VIEW_REQUESTS;
  const schedule = useMemo(defaultSchedule, []);

  const [form, setForm] = useState({
    event_name: '',
    venue: '',
    attendee_count: '',
    cost_centre: '',
    department: '',
    business_unit: '',
    purchase_order_number: '',
    meeting_start_at: schedule.meetingStartAt,
    meeting_end_at: schedule.meetingEndAt,
    required_delivery_at: schedule.requiredDeliveryAt,
    dietary_requirements: '',
    allergy_requirements: '',
    delivery_setup_requirements: '',
    special_instructions: '',
  });
  const [vendors, setVendors] = useState([]);
  const [vendorId, setVendorId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [menuPage, setMenuPage] = useState(1);
  const debouncedMenuSearch = useDebounce(menuSearch.trim(), 300);
  const [selectedMenuItems, setSelectedMenuItems] = useState({});
  const [quantities, setQuantities] = useState({});
  const [requests, setRequests] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [detailId, setDetailId] = useState('');
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [notice, setNotice] = useState('');
  const [reasonConfig, setReasonConfig] = useState(null);
  const [reasonValue, setReasonValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [cancellingRequestId, setCancellingRequestId] = useState('');
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [error, setError] = useState('');
  const requestsLoading = loadingRequests || (activeView === VIEW_REQUESTS && !sessionReady);

  const setActiveView = useCallback((view) => {
    setSearchParams(view === VIEW_REQUESTS ? {} : { view: VIEW_NEW });
  }, [setSearchParams]);

  const selectedVendor = vendors.find((vendor) => vendor.id === vendorId) || null;
  const locations = selectedVendor?.locations || [];
  const selectedLocation = locations.find((location) => location.id === locationId) || null;
  const menuRequestKey = JSON.stringify({ vendorId, locationId, search: debouncedMenuSearch, page: menuPage });
  const targetMenuRequestKey = JSON.stringify({ vendorId, locationId, search: menuSearch.trim(), page: menuPage });
  const menuCacheKey = `employee:corporate-menu:${menuRequestKey}`;
  const loadCateringMenu = useCallback(async ({ signal }) => {
    const response = await listVendorMenu(vendorId, {
      token, locationId, signal, search: debouncedMenuSearch, page: menuPage, limit: MENU_PAGE_SIZE,
    });
    return {
      requestKey: menuRequestKey,
      items: (response?.categories || []).flatMap((category) => category.items || []),
      pagination: response?.pagination || { page: menuPage, limit: MENU_PAGE_SIZE, total: 0, totalPages: 1 },
    };
  }, [debouncedMenuSearch, locationId, menuPage, menuRequestKey, token, vendorId]);
  const menuFeed = useFetch(loadCateringMenu, {
    cacheKey: token && activeView === VIEW_NEW && vendorId && locationId ? menuCacheKey : null,
    enabled: Boolean(token && activeView === VIEW_NEW && vendorId && locationId),
    staleTime: CACHE_TTL.employeeMenu,
  });
  const cachedMenu = getCache(`employee:corporate-menu:${targetMenuRequestKey}`)?.data;
  const menuResult = menuFeed.data?.requestKey === targetMenuRequestKey
    ? menuFeed.data
    : cachedMenu?.requestKey === targetMenuRequestKey ? cachedMenu : null;
  const menuItems = menuResult?.items || [];
  const loadingMenu = Boolean(token && activeView === VIEW_NEW && vendorId && locationId) && !menuResult;
  const menuLoadError = menuFeed.isError && !menuResult
    ? menuFeed.error?.message || 'Could not load the selected menu.'
    : '';

  const vendorOptions = useMemo(() => vendors.map((vendor) => ({
    id: vendor.id,
    name: vendor.name,
    available: true,
  })), [vendors]);
  const locationOptions = useMemo(() => locations.map((location) => ({
    id: location.id,
    name: location.site_name || location.building_name
      ? `${location.site_name || 'Site'} · ${location.building_name || 'Building'}`
      : location.id,
    available: true,
  })), [locations]);
  const selectedVendorOption = vendorOptions.find((option) => option.id === vendorId) || null;
  const selectedLocationOption = locationOptions.find((option) => option.id === locationId) || null;
  const selectedMenuIds = useMemo(() => Object.keys(selectedMenuItems), [selectedMenuItems]);
  const selectedMenuIdSet = useMemo(() => new Set(selectedMenuIds), [selectedMenuIds]);

  useEffect(() => {
    if (!token || activeView !== VIEW_NEW) {
      setLoadingVendors(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoadingVendors(true);
    listVendors({ limit: 50, token, signal: controller.signal })
      .then((response) => {
        const eligible = (response?.vendors || []).filter((vendor) =>
          vendor.corporate_catering_enabled && (vendor.locations || []).some((location) => location.is_active));
        setVendors(eligible);
        if (eligible.length === 1) setVendorId(eligible[0].id);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load catering vendors.');
      })
      .finally(() => setLoadingVendors(false));
    return () => controller.abort();
  }, [token, activeView]);

  useEffect(() => {
    if (activeView !== VIEW_REQUESTS || !token) {
      if (activeView !== VIEW_REQUESTS || sessionReady) setLoadingRequests(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoadingRequests(true);
    listMyCorporateRequests({ token, page, limit: PAGE_SIZE, signal: controller.signal })
      .then((response) => {
        setRequests(response?.requests || []);
        setPagination(response?.pagination || pagination);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load catering requests.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRequests(false);
      });
    return () => controller.abort();
  }, [token, activeView, page, refreshKey, sessionReady]);

  useEffect(() => {
    setMenuSearch('');
    setMenuPage(1);
    setSelectedMenuItems({});
    setQuantities({});
  }, [vendorId, locationId]);

  useEffect(() => {
    if (!token || activeView !== VIEW_REQUESTS || !detailId) {
      setDetail(null);
      setLoadingDetail(false);
      return undefined;
    }
    const controller = new AbortController();
    setDetail(null);
    setLoadingDetail(true);
    getMyCorporateRequest(detailId, { token, signal: controller.signal })
      .then((response) => setDetail(response))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message || 'Could not load request details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [token, activeView, detailId, refreshKey]);

  const estimate = useMemo(() => selectedMenuIds.reduce((total, id) => (
    total + Number(selectedMenuItems[id]?.base_price || 0) * Number(quantities[id] || 0)
  ), 0), [quantities, selectedMenuIds, selectedMenuItems]);
  const selectedItemCount = selectedMenuIds.reduce((sum, id) => sum + Number(quantities[id] || 0), 0);

  const updateForm = useCallback((field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  }, []);

  const toggleMenuItem = (item) => {
    const wasSelected = selectedMenuIdSet.has(item.id);
    setSelectedMenuItems((current) => {
      if (wasSelected) {
        const next = { ...current };
        delete next[item.id];
        return next;
      }
      return { ...current, [item.id]: item };
    });
    setQuantities((current) => {
      if (!wasSelected) return { ...current, [item.id]: current[item.id] || 1 };
      const next = { ...current };
      delete next[item.id];
      return next;
    });
  };

  const updateQuantity = (itemId, value, max) => {
    const next = value === '' ? '' : Math.min(max, Math.max(1, Number(value) || 1));
    setQuantities((current) => ({ ...current, [itemId]: next }));
  };

  const refreshMenuItemImage = async (itemId, failedImage) => {
    if (!itemId || !failedImage) return;
    try {
      const image = await refreshImageOnce({ url: failedImage, size: 'thumb', token, signal: imageRefreshSignal });
      if (!image) {
        console.error(`Unable to refresh corporate menu image for item ${itemId}: no new image URL was returned.`);
        return;
      }
      menuFeed.mutate((current) => current?.requestKey === targetMenuRequestKey ? ({
        ...current,
        items: current.items.map((item) => (
          item.id === itemId && item.image_url === failedImage
            ? { ...item, image_url: image }
            : item
        )),
      }) : current);
    } catch (refreshError) {
      if (refreshError?.name === 'AbortError' || refreshError?.code === 'ABORT_ERR') return;
      console.error(`Unable to refresh corporate menu image for item ${itemId}:`, refreshError);
    }
  };

  const handleVendorChange = (option) => {
    setVendorId(option?.id || '');
    setLocationId('');
    setError('');
  };

  const handleLocationChange = (option) => {
    setLocationId(option?.id || '');
    setError('');
  };

  const handleCancelRequest = async (request) => {
    if (!canCancelRequest(request)) return;
    const approved = await confirm({
      title: 'Cancel this catering request?',
      message: `Cancel ${request.reference || request.eventName}? This action cannot be undone.`,
      confirmLabel: 'Cancel request',
      tone: 'danger',
    });
    if (!approved) return;

    setCancellingRequestId(request.orderId);
    setError('');
    setNotice('');
    try {
      await cancelMyOrder(request.orderId, { reason: 'Requester cancelled corporate catering request' }, { token });
      setNotice(`${request.reference || 'Catering request'} was cancelled.`);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.message || 'Could not cancel the catering request.');
    } finally {
      setCancellingRequestId('');
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setConfirmation(null);
    const selectedItems = selectedMenuIds
      .filter((id) => Number(quantities[id] || 0) > 0)
      .map((id) => ({ menuItemId: id, quantity: Number(quantities[id]) }));
    if (!vendorId || !locationId || !selectedItems.length) {
      setError('Choose a vendor, location, and at least one menu item.');
      return;
    }

    setBusy(true);
    try {
      const response = await createCorporateRequest({
        vendor_id: vendorId,
        vendor_location_id: locationId,
        items: selectedItems,
        event_name: form.event_name,
        venue: form.venue,
        attendee_count: Number(form.attendee_count),
        meeting_start_at: new Date(form.meeting_start_at).toISOString(),
        meeting_end_at: new Date(form.meeting_end_at).toISOString(),
        required_delivery_at: new Date(form.required_delivery_at).toISOString(),
        cost_centre: form.cost_centre,
        department: form.department,
        business_unit: form.business_unit,
        purchase_order_number: form.purchase_order_number,
        dietary_requirements: splitList(form.dietary_requirements),
        allergy_requirements: splitList(form.allergy_requirements),
        delivery_setup_requirements: form.delivery_setup_requirements,
        special_instructions: form.special_instructions,
      }, { token });
      setConfirmation(response);
      setSelectedMenuItems({});
      setQuantities({});
      setPage(1);
      setActiveView(VIEW_REQUESTS);
      setRefreshKey((key) => key + 1);
      setForm((current) => ({ ...current, event_name: '', venue: '', attendee_count: '' }));
    } catch (err) {
      setError(err.message || 'Could not submit the catering request.');
    } finally {
      setBusy(false);
    }
  };

  const openReason = (config) => {
    setNotice('');
    setReasonValue('');
    setReasonConfig(config);
  };

  const handleAcceptQuote = async (quote) => {
    const approved = await confirm({
      title: 'Accept this quote?',
      message: `Accepting the ${money.format(Number(quote.total || 0))} quote confirms the charge to ${detail.request.costCentre || 'the cost centre'}.`,
      confirmLabel: 'Accept quote',
      tone: 'primary',
    });
    if (!approved) return;
    setWorkflowBusy(true);
    setNotice('');
    try {
      const response = await acceptCorporateQuote(quote.id, { token });
      setNotice(response?.reapprovalRequired
        ? 'Quote accepted. The updated total now needs approval before dispatch.'
        : 'Quote accepted. The vendor can begin preparing the order.');
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.message || 'Could not accept the quote.');
    } finally {
      setWorkflowBusy(false);
    }
  };

  const submitReason = async (event) => {
    event.preventDefault();
    if (!reasonConfig) return;
    setWorkflowBusy(true);
    setNotice('');
    try {
      if (reasonConfig.type === 'reject') {
        await rejectCorporateQuote(reasonConfig.quoteId, reasonValue.trim(), { token });
        setNotice('The quote was declined. The vendor can submit a revised quote.');
      } else if (reasonConfig.type === 'reapproval') {
        await requestCorporateReapproval(detail.request.orderId, reasonValue.trim(), { token });
        setNotice('Re-approval requested. An admin or finance approver will review it.');
      } else {
        await confirmCorporateDelivery(detail.request.orderId, {
          token,
          missingOrIncorrectItems: reasonValue.trim() || null,
        });
        setNotice('Delivery confirmed. Thank you.');
      }
      setReasonConfig(null);
      setReasonValue('');
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.message || 'Could not complete this action.');
    } finally {
      setWorkflowBusy(false);
    }
  };

  if (!rolesLoading && !roles.some((role) => REQUESTER_ROLES.includes(role))) {
    return <Navigate to="/" replace />;
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Corporate services"
        title="Catering requests"
        subtitle="Arrange catering for meetings and events. An admin or finance approver confirms the cost-centre charge before the vendor begins work."
        actions={(
          <PrimaryButton
            icon={IconRefresh}
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Refresh
          </PrimaryButton>
        )}
      />

      {error && <p className="corporate-alert corporate-alert--error" role="alert">{error}</p>}
      {notice && <p className="corporate-alert corporate-alert--success" role="status">{notice}</p>}
      {confirmation && (
        <div className="corporate-alert corporate-alert--success" role="status">
          <IconCheck size={18} />
          <div>
            <strong>Request {confirmation.reference} submitted.</strong>
            <span>Status: {formatStatus(confirmation.approvalStatus)} · Total: {money.format(Number(confirmation.total || 0))}</span>
          </div>
        </div>
      )}

      <CorporateWorkspaceLayout activeView={activeView} onNavigate={setActiveView}>
        {activeView === VIEW_NEW ? (
          <form className="corporate-card corporate-form" onSubmit={handleSubmit}>
          <div className="corporate-card__heading">
            <IconBuilding size={20} />
            <div>
              <h3>New catering request</h3>
              <p>Vendor prices are snapshotted when the request is submitted. The standard service fee is calculated by the server.</p>
            </div>
          </div>

          <div className="corporate-field-grid">
            <div className="corporate-field">
              <CustomDropdown
                label="Catering vendor"
                ariaLabel="Catering vendor"
                placeholder="Select a vendor"
                options={vendorOptions}
                value={selectedVendorOption}
                onChange={handleVendorChange}
                loading={loadingVendors}
                disabled={busy}
                showAvailabilityStatus={false}
              />
            </div>
            <div className="corporate-field">
              <CustomDropdown
                label="Collection location"
                ariaLabel="Collection location"
                placeholder="Select a location"
                options={locationOptions}
                value={selectedLocationOption}
                onChange={handleLocationChange}
                loading={loadingVendors}
                disabled={!vendorId || busy}
                showAvailabilityStatus={false}
              />
            </div>
            <label className="corporate-field">
              <span>Event name</span>
              <input className="admin-input" value={form.event_name} onChange={updateForm('event_name')} maxLength={160} required />
            </label>
            <label className="corporate-field">
              <span>Venue</span>
              <input className="admin-input" value={form.venue} onChange={updateForm('venue')} maxLength={200} required />
            </label>
            <label className="corporate-field">
              <span>Attendees</span>
              <input className="admin-input" type="number" min="1" max="20000" value={form.attendee_count} onChange={updateForm('attendee_count')} required />
            </label>
            <label className="corporate-field">
              <span>Cost centre</span>
              <input className="admin-input" value={form.cost_centre} onChange={updateForm('cost_centre')} maxLength={120} required />
            </label>
            <label className="corporate-field">
              <span>Department</span>
              <input className="admin-input" value={form.department} onChange={updateForm('department')} maxLength={120} />
            </label>
            <label className="corporate-field">
              <span>Business unit</span>
              <input className="admin-input" value={form.business_unit} onChange={updateForm('business_unit')} maxLength={120} />
            </label>
            <label className="corporate-field">
              <span>Purchase order</span>
              <input className="admin-input" value={form.purchase_order_number} onChange={updateForm('purchase_order_number')} maxLength={120} />
            </label>
          </div>

          <div className="corporate-subheading"><IconCalendarEvent size={17} /><span>Schedule</span></div>
          <div className="corporate-field-grid">
            <label className="corporate-field">
              <span>Required delivery</span>
              <input className="admin-input" type="datetime-local" value={form.required_delivery_at} onChange={updateForm('required_delivery_at')} required />
            </label>
            <label className="corporate-field">
              <span>Meeting starts</span>
              <input className="admin-input" type="datetime-local" value={form.meeting_start_at} onChange={updateForm('meeting_start_at')} required />
            </label>
            <label className="corporate-field">
              <span>Meeting ends</span>
              <input className="admin-input" type="datetime-local" value={form.meeting_end_at} onChange={updateForm('meeting_end_at')} required />
            </label>
          </div>
          <p className="corporate-hint">Delivery must be before the meeting starts and in the future.</p>

          <div className="corporate-subheading"><IconUsers size={17} /><span>Requirements</span></div>
          <div className="corporate-field-grid">
            <label className="corporate-field">
              <span>Dietary requirements <small>comma separated</small></span>
              <input className="admin-input" value={form.dietary_requirements} onChange={updateForm('dietary_requirements')} placeholder="Vegetarian, Halaal" />
            </label>
            <label className="corporate-field">
              <span>Allergy requirements <small>comma separated</small></span>
              <input className="admin-input" value={form.allergy_requirements} onChange={updateForm('allergy_requirements')} placeholder="Nut-free, Gluten-free" />
            </label>
            <label className="corporate-field corporate-field--wide">
              <span>Delivery and setup</span>
              <textarea className="admin-input" rows="3" value={form.delivery_setup_requirements} onChange={updateForm('delivery_setup_requirements')} maxLength={2000} />
            </label>
            <label className="corporate-field corporate-field--wide">
              <span>Special instructions</span>
              <textarea className="admin-input" rows="3" value={form.special_instructions} onChange={updateForm('special_instructions')} maxLength={2000} />
            </label>
          </div>

          <div className="corporate-subheading"><IconBuilding size={17} /><span>Menu</span></div>
          {loadingVendors ? (
            <div className="corporate-menu-picker" aria-busy="true" aria-label="Loading menu items">
              {Array.from({ length: 3 }, (_, index) => <MenuCardSkeleton key={index} />)}
            </div>
          ) : !selectedLocation ? (
            <p className="corporate-empty">Choose an active vendor location to load its menu.</p>
          ) : (
            <>
              <div className="corporate-menu-picker-tools">
                <label className="corporate-menu-picker-search">
                  <IconSearch size={17} aria-hidden="true" />
                  <span className="corporate-sr-only">Search menu items</span>
                  <input
                    type="search"
                    value={menuSearch}
                    onChange={(event) => { setMenuSearch(event.target.value); setMenuPage(1); }}
                    placeholder="Search menu items..."
                    aria-label="Search menu items"
                  />
                </label>
                <span className="corporate-menu-picker-count">
                  {menuResult ? `${menuResult.pagination.total} ${menuResult.pagination.total === 1 ? 'item' : 'items'}` : loadingMenu ? 'Loading...' : ''}
                </span>
              </div>
              {menuLoadError ? (
                <p className="corporate-empty" role="alert">{menuLoadError}</p>
              ) : loadingMenu ? (
                <div className="corporate-menu-picker" aria-busy="true" aria-label="Loading menu items">
                  {Array.from({ length: MENU_PAGE_SIZE }, (_, index) => <MenuCardSkeleton key={index} />)}
                </div>
              ) : !menuResult?.pagination?.total && !menuItems.length ? (
                <p className="corporate-empty">{menuSearch.trim() ? 'No menu items match your search. Try another term.' : 'This location has no currently available menu items.'}</p>
              ) : menuItems.length ? (
                <div className="corporate-menu-picker">
                  {menuItems.map((item) => {
                    const selected = selectedMenuIdSet.has(item.id);
                    const unavailable = menuItemUnavailable(item);
                    const limit = menuQuantityLimit(item);
                    return (
                      <article className={`corporate-menu-card${selected ? ' is-selected' : ''}${unavailable ? ' is-unavailable' : ''}`} key={item.id}>
                        <div className="corporate-menu-card__media">
                          <SmartImage src={item.image_url} alt={item.name} className="corporate-menu-card__image" loading="lazy" onError={() => refreshMenuItemImage(item.id, item.image_url)} />
                          {selected && <span className="corporate-menu-card__check"><IconCheck size={14} stroke={2.4} /></span>}
                        </div>
                        <div className="corporate-menu-card__body">
                          <div className="corporate-menu-card__heading">
                            <strong title={item.name}>{item.name}</strong>
                            <span>{money.format(Number(item.base_price || 0))}</span>
                          </div>
                          {item.description && <p className="corporate-menu-card__description">{item.description}</p>}
                          <div className="corporate-menu-card__actions">
                            <button
                              type="button"
                              className="corporate-menu-card__select"
                              aria-pressed={selected}
                              aria-label={`${selected ? 'Remove' : 'Select'} ${item.name}`}
                              disabled={(unavailable && !selected) || busy}
                              onClick={() => toggleMenuItem(item)}
                            >
                              {selected ? <IconCheck size={15} /> : <IconPlus size={15} />}
                              {unavailable ? 'Unavailable' : selected ? 'Selected' : 'Select'}
                            </button>
                            {selected && (
                              <label className="corporate-menu-card__quantity">
                                <span>Qty</span>
                                <input
                                  className="admin-input"
                                  type="number"
                                  min="1"
                                  max={limit}
                                  aria-label={`Quantity for ${item.name}`}
                                  value={quantities[item.id] ?? 1}
                                  onChange={(event) => updateQuantity(item.id, event.target.value, limit)}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}
              {!loadingMenu && menuResult?.pagination?.total > 0 && (
                <Pagination
                  currentPage={menuPage}
                  totalPages={menuResult.pagination.totalPages || 1}
                  totalItems={menuResult.pagination.total || 0}
                  itemsPerPage={MENU_PAGE_SIZE}
                  label="menu items"
                  onPageChange={setMenuPage}
                />
              )}
            </>
          )}

          <div className="corporate-form__footer">
            <p>
              <IconInfoCircle size={15} />
              {selectedItemCount} items · estimated subtotal {money.format(estimate)} before service fee
            </p>
            <PrimaryButton
              type="submit"
              disabled={busy || !vendorId || !locationId || selectedItemCount === 0}
            >
              {busy ? 'Submitting…' : 'Submit request'}
            </PrimaryButton>
          </div>
          </form>
        ) : (
          <section className="corporate-card corporate-requests">
          <div className="corporate-card__heading">
            <IconClock size={20} />
            <div>
              <h3>My requests</h3>
              <p>Approval and vendor progress appear here as they change.</p>
            </div>
          </div>

          <div className={`corporate-request-workspace${detailId ? ' has-detail' : ''}`}>
          <div className="corporate-request-pane">
          {requestsLoading ? (
            <div className="corporate-request-skeletons" aria-hidden="true">
              {[0, 1, 2].map((index) => <RequestSkeleton key={index} />)}
            </div>
          ) : requests.length === 0 ? (
            <p className="corporate-empty">No catering requests yet.</p>
          ) : (
            <div className="corporate-request-list">
              {requests.map((request) => (
                <article
                  key={request.orderId}
                  className={`corporate-request${detailId === request.orderId ? ' is-active' : ''}`}
                >
                  <button
                    type="button"
                    className="corporate-request__select"
                    aria-pressed={detailId === request.orderId}
                    onClick={() => setDetailId(request.orderId)}
                  >
                    <span className="corporate-request__top">
                      <strong>{request.eventName}</strong>
                      <span className={`corporate-badge is-${statusTone(request.approvalStatus)}`}>
                        {formatStatus(request.approvalStatus)}
                      </span>
                    </span>
                    <span className="corporate-request__meta">
                      <span className="corporate-request__meta-item"><span>Reference</span><strong>{request.reference}</strong></span>
                      <span className="corporate-request__meta-item"><span>Vendor</span><strong>{request.vendorName}</strong></span>
                      <span className="corporate-request__meta-item"><span>Delivery</span><strong>{formatDateTime(request.requiredDeliveryAt)}</strong></span>
                      <span className="corporate-request__meta-item"><span>Guests</span><strong>{request.attendees}</strong></span>
                    </span>
                  </button>
                  <span className="corporate-request__foot">
                    <strong>{money.format(Number(request.total || 0))}</strong>
                    <span className="corporate-request__foot-actions">
                      {(canCancelRequest(request) || detailId === request.orderId) && (
                        <button
                          type="button"
                          className="corporate-request__cancel"
                          aria-label={`Cancel request ${request.reference || request.eventName}`}
                          title={canCancelRequest(request) ? 'Cancel this request' : 'This request can no longer be cancelled'}
                          disabled={Boolean(cancellingRequestId) || !canCancelRequest(request)}
                          onClick={() => handleCancelRequest(request)}
                        >
                          {cancellingRequestId === request.orderId ? 'Cancelling…' : 'Cancel'}
                        </button>
                      )}
                      <IconChevronRight size={16} aria-hidden="true" />
                    </span>
                  </span>
                </article>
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
          </div>

          {loadingDetail ? (
            <div className="corporate-detail" aria-busy="true" aria-label="Loading request details">
              <CorporateDetailSkeleton />
            </div>
          ) : detail ? (
            <div className="corporate-detail">
              <div className="corporate-detail__head">
                <div>
                  <span>Request detail</span>
                  <h4>{detail.request.eventName}</h4>
                </div>
                <span className={`corporate-badge is-${statusTone(detail.request.approvalStatus)}`}>
                  {formatStatus(detail.request.approvalStatus)}
                </span>
              </div>
              <dl>
                <div><dt>Venue</dt><dd>{detail.request.venue}</dd></div>
                <div><dt>Cost centre</dt><dd>{detail.request.costCentre || '—'}</dd></div>
                <div><dt>Meeting</dt><dd>{formatDateTime(detail.request.meetingStartAt)} – {formatDateTime(detail.request.meetingEndAt)}</dd></div>
                <div><dt>Delivery</dt><dd>{formatDateTime(detail.request.requiredDeliveryAt)}</dd></div>
                <div><dt>Total</dt><dd>{money.format(Number(detail.order?.total || 0))}</dd></div>
              </dl>
              {detail.items.length > 0 && (
                <ul className="corporate-detail__items">
                  {detail.items.map((item) => (
                    <li key={item.id}><span>{item.name} × {item.quantity}</span><strong>{money.format(Number(item.lineTotal || 0))}</strong></li>
                  ))}
                </ul>
              )}
              {detail.approvalSteps.length > 0 && (
                <p className="corporate-detail__step">
                  Approval: {formatStatus(detail.approvalSteps[0].status)}
                  {detail.approvalSteps[0].comments ? ` — ${detail.approvalSteps[0].comments}` : ''}
                </p>
              )}
              {detail.quotes.length > 0 && (
                <div className="corporate-workflow-panel">
                  <div className="corporate-workflow-panel__head">
                    <IconFileText size={16} />
                    <strong>Quotes</strong>
                    {detail.request.reapprovalRequired && (
                      <span className="corporate-badge is-warning">Re-approval required</span>
                    )}
                  </div>
                  {detail.quotes.map((quote) => (
                    <div className="corporate-quote" key={quote.id}>
                      <div className="corporate-quote__top">
                        <strong>{money.format(Number(quote.total || 0))}</strong>
                        <span className={`corporate-badge is-${statusTone(quote.status)}`}>{formatStatus(quote.status)}</span>
                      </div>
                      <span>Valid until {formatDateTime(quote.validUntil)}</span>
                      <span>Subtotal {money.format(Number(quote.subtotal || 0))} · Fee {money.format(Number(quote.serviceFee || 0))} · Tax {money.format(Number(quote.tax || 0))}</span>
                      {quote.notes && <p>{quote.notes}</p>}
                      {quote.status === 'submitted' && detail.request.canAcceptQuote && (
                        <div className="corporate-workflow-actions">
                          <button type="button" className="corporate-decision" disabled={workflowBusy} onClick={() => handleAcceptQuote(quote)}>
                            <IconCheck size={14} /> Accept quote
                          </button>
                          <button
                            type="button"
                            className="corporate-decision corporate-decision--reject"
                            disabled={workflowBusy}
                            onClick={() => openReason({
                              type: 'reject',
                              quoteId: quote.id,
                              title: 'Decline this quote?',
                              message: 'Tell the vendor why this quote does not work. They can then submit a revised quote.',
                              label: 'Reason for declining',
                              placeholder: 'For example, the proposed total exceeds the approved budget.',
                              confirmLabel: 'Decline quote',
                              required: true,
                              maxLength: 1000,
                              tone: 'danger',
                            })}
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {detail.request.acceptedQuoteId && detail.request.approvalStatus === 'approved' && (
                    <button
                      type="button"
                      className="corporate-decision"
                      disabled={workflowBusy}
                      onClick={() => openReason({
                        type: 'reapproval',
                        title: 'Request re-approval?',
                        message: 'An admin or finance approver will review the accepted quote before the vendor continues.',
                        label: 'Reason for re-approval',
                        placeholder: 'Explain what changed since the quote was accepted.',
                        confirmLabel: 'Request re-approval',
                        required: true,
                        maxLength: 1000,
                      })}
                    >
                      <IconAlertTriangle size={14} /> Request re-approval
                    </button>
                  )}
                </div>
              )}
              {detail.delivery && (
                <div className="corporate-workflow-panel">
                  <div className="corporate-workflow-panel__head">
                    <IconTruck size={16} />
                    <strong>Delivery</strong>
                    <span className={`corporate-badge is-${statusTone(detail.delivery.status)}`}>{formatStatus(detail.delivery.status)}</span>
                  </div>
                  <dl>
                    <div><dt>Courier</dt><dd>{detail.delivery.deliveryPersonName || '—'}</dd></div>
                    <div><dt>Contact</dt><dd>{detail.delivery.deliveryPersonContact || '—'}</dd></div>
                    <div><dt>Dispatched</dt><dd>{formatDateTime(detail.delivery.dispatchedAt)}</dd></div>
                    <div><dt>Delivered</dt><dd>{formatDateTime(detail.delivery.deliveredAt)}</dd></div>
                    <div><dt>Confirmed</dt><dd>{formatDateTime(detail.delivery.recipientConfirmedAt)}</dd></div>
                  </dl>
                  {detail.delivery.deliveryNotes && <p className="corporate-detail__step">{detail.delivery.deliveryNotes}</p>}
                  {detail.delivery.missingOrIncorrectItems && (
                    <p className="corporate-detail__step">Reported issues: {detail.delivery.missingOrIncorrectItems}</p>
                  )}
                  {detail.request.canConfirmDelivery && (
                    <button
                      type="button"
                      className="corporate-decision"
                      disabled={workflowBusy}
                      onClick={() => openReason({
                        type: 'delivery',
                        title: 'Confirm delivery?',
                        message: 'Confirm that the catering arrived. You can optionally report missing or incorrect items.',
                        label: 'Missing or incorrect items',
                        placeholder: 'Optional: describe anything that was missing or incorrect.',
                        confirmLabel: 'Confirm delivery',
                        required: false,
                        maxLength: 2000,
                      })}
                    >
                      <IconCheck size={14} /> Confirm delivery
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="corporate-empty">Select a request to view its approval and delivery progress.</p>
          )}
          </div>
          </section>
        )}
      </CorporateWorkspaceLayout>
      <ReasonModal
        config={reasonConfig}
        value={reasonValue}
        onChange={setReasonValue}
        onSubmit={submitReason}
        onCancel={() => { setReasonConfig(null); setReasonValue(''); }}
        saving={workflowBusy}
      />
    </PageContainer>
  );
}
