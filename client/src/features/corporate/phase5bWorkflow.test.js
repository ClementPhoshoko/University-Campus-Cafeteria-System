import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts) => fs.readFileSync(path.join(here, ...parts), 'utf8');

const appSource = read('..', '..', 'App.jsx');
const approvalRouteSource = read('..', '..', 'components', 'auth', 'ApprovalRoute.jsx');
const navigationSource = read('..', '..', 'components', 'layout', 'navigationItems.jsx');
const adminReportsSource = read('..', 'admin', 'AdminReportsPage.jsx');
const approvalsSource = read('CorporateApprovalsPage.jsx');
const requesterSource = read('CorporateCateringPage.jsx');
const requesterWorkspaceSource = read('CorporateWorkspaceLayout.jsx');
const requesterCss = read('corporate-catering.css');
const requesterWorkspaceCss = read('corporate-workspace.css');
const vendorOpsSource = read('..', 'vendor', 'VendorOperationsPage.jsx');
const vendorLayoutSource = read('..', 'vendor', 'VendorWorkspaceLayout.jsx');
const vendorCateringSource = read('..', 'vendor', 'VendorCateringPage.jsx');

test('finance is a guarded approval surface and corporate routes are mounted', () => {
  assert.ok(appSource.includes('<Route element={<ApprovalRoute />}>'));
  assert.ok(appSource.includes('<Route path="/finance" element={<CorporateApprovalsPage />} />'));
  assert.ok(appSource.includes('<Route path="/admin/corporate-approvals" element={<CorporateApprovalsPage />} />'));
  assert.ok(appSource.includes('<Route path="/corporate" element={<CorporateCateringPage />} />'));
  assert.ok(appSource.includes('<Route path="/vendor/catering" element={<Navigate to="/vendor?view=catering" replace />} />'));
  assert.ok(approvalRouteSource.includes("const APPROVAL_ROLES = ['admin', 'finance'];"));
  assert.ok(approvalRouteSource.includes('if (sessionIssue) return <SessionExpiredScreen redirectTo={redirectTo} />;'));
  assert.ok(approvalRouteSource.includes('if (!roles.some((role) => APPROVAL_ROLES.includes(role)))'));
  assert.ok(approvalRouteSource.includes('<Navigate to="/" replace />'));
});

test('requester navigation is consolidated and the live corporate report replaces the mock', () => {
  assert.ok(navigationSource.includes("roles: ['catering_requester']"));
  assert.doesNotMatch(navigationSource, /roles: \['executive'/);
  assert.ok(adminReportsSource.includes("import { getCorporateReport } from '../../services/corporateApi.js';"));
  assert.ok(adminReportsSource.includes('getCorporateReport({ token, signal: controller.signal })'));
  assert.doesNotMatch(adminReportsSource, /CORPORATE_REPORT/);
  assert.ok(adminReportsSource.includes('No corporate orders yet'));
  assert.ok(adminReportsSource.includes('No upcoming events'));
});

test('approver UI shows sequence two context for quote re-approval', () => {
  assert.ok(approvalsSource.includes("import { useSearchParams } from 'react-router-dom';"));
  assert.ok(approvalsSource.includes("searchParams.get('orderId')"));
  assert.ok(approvalsSource.includes("reapprovalRequired ? 'Quote re-approval'"));
  assert.ok(approvalsSource.includes('Accepted quote total'));
  assert.ok(approvalsSource.includes('exceeds the originally approved charge'));
});

test('requester UI exposes quote, re-approval, and delivery confirmation actions', () => {
  for (const action of [
    'Accept quote',
    'Decline quote',
    'Request re-approval',
    'Confirm delivery',
    'Re-approval required',
  ]) {
    assert.ok(requesterSource.includes(action), `missing requester action ${action}`);
  }
  assert.ok(requesterSource.includes('acceptCorporateQuote(quote.id, { token })'));
  assert.ok(requesterSource.includes('rejectCorporateQuote('));
  assert.ok(requesterSource.includes('requestCorporateReapproval('));
  assert.ok(requesterSource.includes('confirmCorporateDelivery('));
});

test('requester views use shared controls with skeletons only in fetched areas', () => {
  assert.ok(requesterSource.includes("import CustomDropdown from '../../components/ui/CustomDropdown.jsx';"));
  assert.equal((requesterSource.match(/<CustomDropdown/g) || []).length, 2);
  assert.equal((requesterSource.match(/className="admin-input"/g) || []).length, 16);
  assert.doesNotMatch(requesterSource, /<select\b/);
  assert.doesNotMatch(requesterSource, /corporate-layout/);
  assert.ok(requesterSource.includes('function RequestSkeleton()'));
  assert.ok(requesterSource.includes('<RequestSkeleton key={index} />'));
  assert.ok(requesterSource.includes('loading={loadingVendors}'));
  assert.doesNotMatch(requesterSource, /function MenuSkeleton/);
  assert.doesNotMatch(requesterSource, /loadingDetail/);
  assert.doesNotMatch(requesterSource, /CorporateCateringSkeleton/);
});

test('menu picker shows images and reveals quantity only after selection', () => {
  assert.ok(requesterSource.includes("import SmartImage from '../../components/ui/SmartImage.jsx';"));
  assert.ok(requesterSource.includes('function MenuCardSkeleton()'));
  assert.ok(requesterSource.includes('<div className="corporate-menu-picker">'));
  assert.ok(requesterSource.includes('<SmartImage src={item.image_url} alt={item.name} className="corporate-menu-card__image" loading="lazy" />'));
  assert.ok(requesterSource.includes('aria-pressed={selected}'));
  assert.ok(requesterSource.includes("aria-label={`${selected ? 'Remove' : 'Select'} ${item.name}`}"));
  assert.ok(requesterSource.includes('onClick={() => toggleMenuItem(item)}'));
  assert.ok(requesterSource.includes('{selected && ('));
  assert.ok(requesterSource.includes('aria-label={`Quantity for ${item.name}`}'));
  assert.ok(requesterSource.includes('setSelectedMenuIds([])'));
  assert.doesNotMatch(requesterSource, /className="corporate-menu"/);
  assert.doesNotMatch(requesterSource, /corporate-menu__item/);
  assert.doesNotMatch(requesterCss, /corporate-menu__item/);
  assert.ok(requesterCss.includes('.corporate-menu-picker'));
  assert.ok(requesterCss.includes('.corporate-menu-card__image'));
  assert.ok(requesterCss.includes('.corporate-menu-card.is-selected'));
  assert.ok(requesterCss.includes('.corporate-menu-card__quantity .admin-input'));
});

test('menu cards and buttons use elevation without borders', () => {
  const cardCss = requesterCss.slice(
    requesterCss.indexOf('.corporate-menu-card,'),
    requesterCss.indexOf('.corporate-menu-card__media'),
  );
  assert.doesNotMatch(cardCss, /border:/);
  assert.ok(cardCss.includes('grid-template-rows: 112px auto;'));
  assert.ok(cardCss.includes('box-shadow: var(--elevation-sm);'));

  const mediaCss = requesterCss.slice(
    requesterCss.indexOf('.corporate-menu-card__media {'),
    requesterCss.indexOf('.corporate-menu-card__check'),
  );
  assert.doesNotMatch(mediaCss, /background:/);
  assert.ok(requesterCss.includes('height: 112px;'));
  assert.ok(requesterCss.includes('object-fit: contain;'));

  const buttonCss = requesterCss.slice(
    requesterCss.indexOf('.corporate-menu-card__select {'),
    requesterCss.indexOf('.corporate-menu-card__select:focus-visible'),
  );
  assert.doesNotMatch(buttonCss, /border:/);
  assert.ok(buttonCss.includes('min-height: 38px;'));
  assert.ok(buttonCss.includes('box-shadow: var(--elevation-sm);'));
});

test('requester workspace uses a vendor-style sidebar with My requests default', () => {
  assert.ok(requesterSource.includes("import { Navigate, useSearchParams } from 'react-router-dom';"));
  assert.ok(requesterSource.includes("import CorporateWorkspaceLayout from './CorporateWorkspaceLayout.jsx';"));
  assert.ok(requesterSource.includes("const activeView = searchParams.get('view') === VIEW_NEW ? VIEW_NEW : VIEW_REQUESTS;"));
  assert.ok(requesterSource.includes('<CorporateWorkspaceLayout activeView={activeView} onNavigate={setActiveView}>'));
  assert.ok(requesterSource.includes('{activeView === VIEW_NEW ? ('));
  assert.ok(requesterWorkspaceSource.includes("{ id: 'requests', label: 'My requests', Icon: IconClock }"));
  assert.ok(requesterWorkspaceSource.includes("{ id: 'new', label: 'New request', Icon: IconFileText }"));
  assert.ok(requesterWorkspaceCss.includes('.corporate-workspace__sidebar'));
  assert.ok(requesterWorkspaceCss.includes('.corporate-workspace__link.is-active'));
});

test('fetches are scoped to the active requester view', () => {
  assert.equal((requesterSource.match(/activeView !== VIEW_NEW/g) || []).length, 2);
  assert.equal((requesterSource.match(/activeView !== VIEW_REQUESTS/g) || []).length, 2);
  assert.ok(requesterSource.includes('setActiveView(VIEW_REQUESTS);'));
});

test('fetched placeholders match the real dropdown trigger and request card sizes', () => {
  assert.ok(requesterCss.includes('.corporate-field .custom-dropdown--loading .custom-dropdown__trigger'));
  assert.ok(requesterCss.includes('animation: home-card-skeleton-shimmer'));
  assert.ok(requesterCss.includes('.corporate-request-skeleton__top'));
  assert.ok(requesterCss.includes('.corporate-request-skeleton__badge'));
  assert.ok(requesterCss.includes('.corporate-request-skeleton__foot'));
  assert.ok(requesterCss.includes('gap: 5px;'));
  assert.ok(requesterCss.includes('border-radius: 999px'));
  assert.ok(requesterCss.includes('.corporate-menu-card-skeleton__media'));
  assert.ok(requesterCss.includes('.corporate-menu-card-skeleton__button'));
  assert.doesNotMatch(requesterCss, /corporate-skeleton-page/);
});

test('vendor Catering workspace is manager-only and covers quote through delivery', () => {
  assert.ok(vendorLayoutSource.includes("{ view: 'catering', label: 'Catering', Icon: IconBuilding }"));
  assert.ok(vendorLayoutSource.includes("const items = role === 'manager' ? [OVERVIEW_ITEM, ...MANAGER_ITEMS] : [OVERVIEW_ITEM];"));
  assert.ok(vendorOpsSource.includes("searchParams.get('view') === 'catering'"));
  assert.ok(vendorOpsSource.includes("if (showingManagerView && selectedVendor?.role !== 'manager' && vendorsState === 'ready')"));
  for (const action of [
    'Save draft',
    'Submit quote',
    'Withdraw quote',
    'Dispatch order',
    'Dispatch',
    'Mark delivered',
  ]) {
    assert.ok(vendorCateringSource.includes(action), `missing vendor action ${action}`);
  }
  assert.ok(vendorCateringSource.includes("['payment_confirmed', 'preparing'].includes(detail.request.orderStatus)"));
});
