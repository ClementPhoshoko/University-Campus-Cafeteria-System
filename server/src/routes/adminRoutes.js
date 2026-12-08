import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/auth.js';
import {
  listUsers,
  getUserRoles,
  setUserRoles,
  addRole,
  removeRole,
} from '../controllers/adminController.js';
import {
  createCatalogueMetadata,
  listCatalogueMetadata,
  updateCatalogueMetadata,
} from '../controllers/adminCatalogueMetadataController.js';
import {
  assignAdminComplaint,
  getAdminComplaint,
  listAdminComplaints,
  listSupportAgents,
  updateAdminComplaint,
} from '../controllers/complaintController.js';
import {
  listAdminCancellationRules,
  listAdminNotificationTemplates,
  listAdminServiceFeeRules,
  listAdminTaxRates,
  saveAdminCancellationRule,
  saveAdminNotificationTemplate,
  saveAdminServiceFeeRule,
  saveAdminTaxRate,
} from '../controllers/adminConfigurationController.js';
import { getAdminSalesReport } from '../controllers/adminSalesReportController.js';
import { getAdminVendorPerformanceReport } from '../controllers/adminVendorPerformanceReportController.js';
import { getAdminPeakTimesReport } from '../controllers/adminPeakTimesReportController.js';
import {
  getAdminDashboardFailedPayments,
  getAdminDashboardOrderStatus,
} from '../controllers/adminDashboardController.js';
import { emailAdminReport } from '../controllers/adminReportEmailController.js';
import { rateLimit } from '../middleware/rateLimit.js';

const adminRouter = Router();

// Keep the role guard within the admin namespace. This router shares the
// /api/v1 mount point with employee endpoints; unmatched employee routes must
// not fall through and be reported as admin-only.
adminRouter.use('/admin', authenticate, requireRole('admin'));

adminRouter.get('/admin/users', listUsers);
adminRouter.get('/admin/users/:userId/roles', getUserRoles);
adminRouter.put('/admin/users/:userId/roles', setUserRoles);
adminRouter.post('/admin/users/:userId/roles', addRole);
adminRouter.delete('/admin/users/:userId/roles/:role', removeRole);
adminRouter.get('/admin/catalogue-metadata', listCatalogueMetadata);
adminRouter.post('/admin/catalogue-metadata', createCatalogueMetadata);
adminRouter.patch('/admin/catalogue-metadata/:type/:id', updateCatalogueMetadata);
adminRouter.get('/admin/configuration/service-fees', listAdminServiceFeeRules);
adminRouter.post('/admin/configuration/service-fees', saveAdminServiceFeeRule);
adminRouter.patch('/admin/configuration/service-fees/:ruleId', saveAdminServiceFeeRule);
adminRouter.get('/admin/configuration/tax-rates', listAdminTaxRates);
adminRouter.post('/admin/configuration/tax-rates', saveAdminTaxRate);
adminRouter.patch('/admin/configuration/tax-rates/:rateId', saveAdminTaxRate);
adminRouter.get('/admin/configuration/notifications', listAdminNotificationTemplates);
adminRouter.put('/admin/configuration/notifications/:eventKey', saveAdminNotificationTemplate);
adminRouter.get('/admin/configuration/cancellations', listAdminCancellationRules);
adminRouter.post('/admin/configuration/cancellations', saveAdminCancellationRule);
adminRouter.patch('/admin/configuration/cancellations/:vendorLocationId', saveAdminCancellationRule);
adminRouter.get('/admin/complaints', listAdminComplaints);
adminRouter.get('/admin/reports/sales', getAdminSalesReport);
adminRouter.get('/admin/reports/vendors', getAdminVendorPerformanceReport);
adminRouter.get('/admin/reports/peaks', getAdminPeakTimesReport);
adminRouter.get('/admin/dashboard/order-status', getAdminDashboardOrderStatus);
adminRouter.get('/admin/dashboard/failed-payments', getAdminDashboardFailedPayments);
adminRouter.post('/admin/reports/email', rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyPrefix: 'admin-report-email:',
}), emailAdminReport);
adminRouter.get('/admin/support-agents', listSupportAgents);
adminRouter.get('/admin/complaints/:caseId', getAdminComplaint);
adminRouter.patch('/admin/complaints/:caseId', updateAdminComplaint);
adminRouter.patch('/admin/complaints/:caseId/assignment', assignAdminComplaint);

export default adminRouter;
