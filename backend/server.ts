
import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';

import { connectDatabase } from './src/config/db';
import authRoutes from './src/routes/authRoutes';
import adminAIAnalysisRoutes from './src/routes/adminAIAnalysisRoutes';
import adminActivityRoutes from './src/routes/adminActivityRoutes';
import adminAppealRoutes from './src/routes/adminAppealRoutes';
import adminAuthRoutes from './src/routes/adminAuthRoutes';
import adminManagementRoutes from './src/routes/adminManagementRoutes';
import adminClaimRoutes from './src/routes/adminClaimRoutes';
import adminDashboardRoutes from './src/routes/adminDashboardRoutes';
import adminReportsRoutes from './src/routes/adminReportsRoutes';
import adminSettingsRoutes from './src/routes/adminSettingsRoutes';
import adminUserRoutes from './src/routes/adminUserRoutes';
import aiAnalysisIngestionRoutes from './src/routes/aiAnalysisIngestionRoutes';
import appealRoutes from './src/routes/appealRoutes';
import claimRoutes from './src/routes/claimRoutes';
import { getJwtSecret } from './src/utils/jwt';
import { provisionInitialSuperAdmin } from './src/services/initialAdminProvisioning';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 5000);

app.disable('x-powered-by');

app.use(cors({
  origin: true,
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ success: true, message: 'Backend is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin/auth', adminAuthRoutes);
app.use('/api/admin/admins', adminManagementRoutes);
app.use('/api/admin/ai-analyses', adminAIAnalysisRoutes);
app.use('/api/admin/activity', adminActivityRoutes);
app.use('/api/admin/appeals', adminAppealRoutes);
app.use('/api/admin/claims', adminClaimRoutes);
app.use('/api/admin/dashboard', adminDashboardRoutes);
app.use('/api/admin/reports', adminReportsRoutes);
app.use('/api/admin/settings', adminSettingsRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/appeals', appealRoutes);
app.use('/api/internal/ai-analyses', aiAnalysisIngestionRoutes);

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error('Unhandled API error:', error instanceof Error ? error.name : 'Unknown error');

  if (error instanceof SyntaxError) {
    res.status(400).json({ success: false, error: 'Invalid JSON.' });
    return;
  }

  if (error instanceof multer.MulterError) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }

  res.status(500).json({
    success: false,
    error: 'Internal server error.',
  });
};

app.use(errorHandler);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: 'API route not found'
  });
});

async function startServer() {
  getJwtSecret();
  await connectDatabase();
  await provisionInitialSuperAdmin();

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on port ${port}`);
  });
}

startServer().catch((error: unknown) => {
  console.error('Server startup failed:', error instanceof Error ? error.name : 'Unknown error');
  process.exitCode = 1;
});
