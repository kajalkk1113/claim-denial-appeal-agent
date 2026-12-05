import { Router } from 'express';
import {
  changeAdminPassword,
  getAdminSettings,
  updateAdminProfile,
} from '../controllers/adminSettingsController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/', getAdminSettings);
router.patch('/profile', updateAdminProfile);
router.patch('/password', changeAdminPassword);

export default router;
