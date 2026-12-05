import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function authenticateAIAnalysisIngest(req: Request, res: Response, next: NextFunction): void {
  const expectedSecret = process.env.AI_ANALYSIS_INGESTION_SECRET;
  if (!expectedSecret || Buffer.byteLength(expectedSecret) < 32) {
    res.status(503).json({ success: false, error: 'AI analysis ingestion is not configured.' });
    return;
  }

  const providedSecret = req.header('x-ai-analysis-token');
  if (!providedSecret) {
    res.status(401).json({ success: false, error: 'Internal analysis authentication required.' });
    return;
  }

  const expected = Buffer.from(expectedSecret, 'utf8');
  const provided = Buffer.from(providedSecret, 'utf8');
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    res.status(401).json({ success: false, error: 'Internal analysis authentication required.' });
    return;
  }
  next();
}
