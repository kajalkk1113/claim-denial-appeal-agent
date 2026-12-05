import { Router } from 'express';
import {
  ingestAIAnalysis,
  updateIngestedAIAnalysis,
} from '../controllers/adminAIAnalysisController';
import { authenticateAIAnalysisIngest } from '../middleware/authenticateAIAnalysisIngest';

const router = Router();

router.post('/', authenticateAIAnalysisIngest, ingestAIAnalysis);
router.put('/:sourceId', authenticateAIAnalysisIngest, updateIngestedAIAnalysis);

export default router;
