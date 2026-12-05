import { Router } from 'express';
import {
  deleteAdminUser,
  getAdminUser,
  listAdminUsers,
  updateAdminUserStatus,
} from '../controllers/adminUserController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/', listAdminUsers);
router.get('/:id', getAdminUser);
router.patch('/:id/status', updateAdminUserStatus);
router.delete('/:id', deleteAdminUser);

export default router;
