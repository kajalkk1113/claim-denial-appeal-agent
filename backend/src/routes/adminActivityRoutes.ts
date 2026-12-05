import { Router } from 'express';
import {
  getAdminActivityLogs,
  getAdminNotifications,
  markAllAdminNotificationsRead,
  markAdminNotificationRead,
} from '../controllers/adminActivityController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/notifications', getAdminNotifications);
router.patch('/notifications/read-all', markAllAdminNotificationsRead);
router.patch('/notifications/:notificationId/read', markAdminNotificationRead);
router.get('/logs', getAdminActivityLogs);

export default router;
