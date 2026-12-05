import { Router } from 'express';
import { adminLogin, adminLogout } from '../controllers/adminAuthController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.post('/login', adminLogin);
router.post('/logout', authenticate, requireAdmin, adminLogout);

export default router;
