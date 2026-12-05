import { Router } from 'express';
import {
  getAdminAIAnalysis,
  listAdminAIAnalyses,
  markAdminAIAnalysisReviewed,
} from '../controllers/adminAIAnalysisController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/', listAdminAIAnalyses);
router.get('/:id', getAdminAIAnalysis);
router.patch('/:id/review', markAdminAIAnalysisReviewed);

export default router;
