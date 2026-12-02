import './config/env.js';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { load as yamlLoad } from 'js-yaml';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import emailRoutes from './routes/emailRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import siteRoutes from './routes/siteRoutes.js';
import adminSiteRoutes from './routes/adminSiteRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import vendorInvitationRoutes from './routes/vendorInvitationRoutes.js';
import platformInvitationRoutes from './routes/platformInvitationRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import supportCaseRoutes from './routes/supportCaseRoutes.js';
import corporateRoutes from './routes/corporateRoutes.js';
import favoriteRoutes from './routes/favoriteRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminVendorRoutes from './routes/adminVendorRoutes.js';
import adminAssetRoutes from './routes/adminAssetRoutes.js';
import assetRoutes from './routes/assetRoutes.js';
import adminAuditRoutes from './routes/adminAuditRoutes.js';
import adminPlatformInvitationRoutes from './routes/adminPlatformInvitationRoutes.js';
import geocodeRoutes from './routes/geocodeRoutes.js';
import { bootstrapSuperAdmin } from './services/bootstrapSuperAdmin.js';
import { startCartExpiryWorker } from './services/cartExpiry.js';
import { startCollectionSlotScheduler } from './services/collectionSlotScheduler.js';
import { startInventoryExpiryWorker } from './services/inventoryExpiry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4000;

console.log('\n--- Environment Injection ---');
console.log(`NODE_ENV:            ${process.env.NODE_ENV || 'not set'}`);
console.log(`PORT:                ${port}`);
console.log(`CLIENT_ORIGIN:       ${process.env.CLIENT_ORIGIN || 'not set'}`);
console.log(`SUPABASE_URL:        ${process.env.SUPABASE_URL ? 'loaded' : 'NOT SET'}`);
console.log(`SUPABASE_ANON_KEY:   ${process.env.SUPABASE_ANON_KEY ? 'loaded' : 'NOT SET'}`);
console.log(`SUPABASE_SERVICE_ROLE_KEY: ${process.env.SUPABASE_SERVICE_ROLE_KEY ? 'loaded' : 'NOT SET'}`);
console.log(`RESEND_API_KEY:      ${process.env.RESEND_API_KEY ? 'loaded' : 'NOT SET'}`);
if (process.env.SEND_EMAIL_HOOK_SECRET) {
  const s = process.env.SEND_EMAIL_HOOK_SECRET;
  console.log(`HOOK_SECRET:         ...${s.slice(-8)} (len ${s.length})`);
} else {
  console.log('HOOK_SECRET:         NOT SET');
}
console.log('--- End Environment Injection ---\n');

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
// Keep raw body for webhook signature verification (Supabase Send Email Hook)
// 10 MB limit for base64 image uploads; asset controller enforces a 7 MB binary cap
// (base64 inflates ~4/3, so ~9.3 MB JSON stays under this limit)
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => { req.rawBody = buf; },
}));
morgan.token('redacted-url', (req) => req.originalUrl.replace(
  /(\/(?:vendor|platform)-invitations\/)[A-Za-z0-9_-]{43}(?=\/|[?#]|$)/g,
  '$1[redacted]',
));
app.use(morgan(':method :redacted-url :status :response-time ms - :res[content-length]'));

// Load and parse OpenAPI spec
const specPath = path.join(__dirname, 'docs', 'openapi.yaml');
const spec = yamlLoad(fs.readFileSync(specPath, 'utf8'));

// Swagger UI
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, {
  explorer: true,
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'Merchant Munchies API'
}));

app.use('/api/v1', healthRoutes);
// This router includes a public invitation preview and must be mounted before
// every router with namespace-wide authentication. Express runs router-level
// middleware even when no route matches, so a later invitation GET would still
// be rejected by the first authenticated router it passed through.
app.use('/api/v1', vendorInvitationRoutes);
app.use('/api/v1', platformInvitationRoutes);
app.use('/api/v1', authRoutes);
app.use('/api/v1', profileRoutes);
app.use('/api/v1', emailRoutes);
app.use('/api/v1', siteRoutes);
app.use('/api/v1', vendorRoutes);
app.use('/api/v1', cartRoutes);
app.use('/api/v1', orderRoutes);
app.use('/api/v1', complaintRoutes);
app.use('/api/v1', supportCaseRoutes);
app.use('/api/v1', corporateRoutes);
app.use('/api/v1', favoriteRoutes);
app.use('/api/v1', notificationRoutes);
app.use('/api/v1', adminRoutes);
app.use('/api/v1', adminSiteRoutes);
app.use('/api/v1', adminVendorRoutes);
app.use('/api/v1', adminAssetRoutes);
app.use('/api/v1', assetRoutes);
app.use('/api/v1', adminAuditRoutes);
app.use('/api/v1', adminPlatformInvitationRoutes);
app.use('/api/v1', geocodeRoutes);

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
});

const baseUrl = process.env.BASE_URL || `http://localhost:${port}`;
app.listen(port, () => {
  console.log(`🚀 Merchant Munchies API running on ${baseUrl}`);
  console.log(`📖 Swagger docs available at: ${baseUrl}/api-docs\n`);

  // Ensure the configured super admin always has admin access
  bootstrapSuperAdmin();
  startCartExpiryWorker();
  startCollectionSlotScheduler();
  startInventoryExpiryWorker();
});
