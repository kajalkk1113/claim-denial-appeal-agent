import { Router } from 'express';
import { adminLogin, adminLogout } from '../controllers/adminAuthController';
import { authenticate, requireAdminRole } from '../middleware/authenticate';

const router = Router();

router.post('/login', adminLogin);
router.post('/logout', authenticate, requireAdminRole, adminLogout);

export default router;
