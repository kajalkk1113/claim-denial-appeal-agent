import { Router } from 'express';
import {
  createAppealDraft,
  getUserAppeal,
  listUserAppeals,
  submitAppealForReview,
  updateAppealDraft,
} from '../controllers/appealController';
import { authenticate } from '../middleware/authenticate';

const router = Router();

router.use(authenticate);
router.get('/', listUserAppeals);
router.post('/', createAppealDraft);
router.post('/:id/submit', submitAppealForReview);
router.get('/:id', getUserAppeal);
router.put('/:id', updateAppealDraft);

export default router;
