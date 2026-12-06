import { Router } from 'express';
import {
  createAdminAccount,
  getAdminAccount,
  listAdminAccounts,
  removeAdminAccess,
  resetAdminPassword,
  updateAdminAccountStatus,
  updateAdminDetails,
} from '../controllers/adminManagementController';
import { authenticate, requireAdmin, requireSuperAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin, requireSuperAdmin);
router.get('/', listAdminAccounts);
router.post('/', createAdminAccount);
router.get('/:id', getAdminAccount);
router.patch('/:id', updateAdminDetails);
router.patch('/:id/status', updateAdminAccountStatus);
router.patch('/:id/password', resetAdminPassword);
router.delete('/:id/access', removeAdminAccess);

export default router;
