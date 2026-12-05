import { Router } from 'express';
import { getAdminDashboardOverview } from '../controllers/adminDashboardController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/overview', getAdminDashboardOverview);

export default router;
