import { Router } from 'express';
import { exportAdminReportCSV, getAdminReportsOverview } from '../controllers/adminReportsController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/overview', getAdminReportsOverview);
router.get('/export/:report', exportAdminReportCSV);

export default router;
