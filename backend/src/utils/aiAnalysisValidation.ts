import mongoose from 'mongoose';
import { AI_ANALYSIS_STATUSES, type AIAnalysisStatus } from '../models/AIAnalysis';

export interface AIAnalysisInput {
  sourceId: string;
  claimId: string;
  model: string;
  status: AIAnalysisStatus;
  denialCode?: string;
  denialExplanation?: string;
  recommendations: string[];
  missingDocuments: string[];
}

type ValidationResult =
  | { success: true; data: AIAnalysisInput }
  | { success: false; error: string };

function boundedText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text && text.length <= maxLength ? text : undefined;
}

function textList(value: unknown, fieldName: string): { success: true; data: string[] } | { success: false; error: string } {
  if (typeof value === 'undefined') return { success: true, data: [] };
  if (!Array.isArray(value) || value.length > 10) {
    return { success: false, error: `${fieldName} must be an array of up to 10 items.` };
  }
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > 500) {
      return { success: false, error: `${fieldName} items must be non-empty text of 500 characters or fewer.` };
    }
    items.push(item.trim());
  }
  return { success: true, data: items };
}

export function validateAIAnalysisInput(input: Record<string, unknown>): ValidationResult {
  const sourceId = boundedText(input.sourceId, 128);
  const claimId = typeof input.claimId === 'string' ? input.claimId.trim() : '';
  const model = boundedText(input.model, 100);
  const status = input.status;
  const denialCode = boundedText(input.denialCode, 40);
  const denialExplanation = boundedText(input.denialExplanation, 3000);
  const recommendations = textList(input.recommendations, 'Recommendations');
  const missingDocuments = textList(input.missingDocuments, 'Missing documents');

  if (!sourceId || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(sourceId)) {
    return { success: false, error: 'A valid source ID of 1–128 safe characters is required.' };
  }
  if (!mongoose.isValidObjectId(claimId)) {
    return { success: false, error: 'A valid claim ID is required.' };
  }
  if (!model) return { success: false, error: 'Model name is required and must be 100 characters or fewer.' };
  if (typeof status !== 'string' || !AI_ANALYSIS_STATUSES.includes(status as AIAnalysisStatus)) {
    return { success: false, error: 'A supported analysis status is required.' };
  }
  if (typeof input.denialCode !== 'undefined' && !denialCode) {
    return { success: false, error: 'Denial code must be non-empty text of 40 characters or fewer.' };
  }
  if (typeof input.denialExplanation !== 'undefined' && !denialExplanation) {
    return { success: false, error: 'Denial explanation must be non-empty text of 3,000 characters or fewer.' };
  }
  if (!recommendations.success) return recommendations;
  if (!missingDocuments.success) return missingDocuments;
  if (status === 'completed' && (!denialCode || !denialExplanation)) {
    return { success: false, error: 'Completed analyses require a denial code and explanation.' };
  }

  return {
    success: true,
    data: {
      sourceId,
      claimId,
      model,
      status: status as AIAnalysisStatus,
      denialCode,
      denialExplanation,
      recommendations: recommendations.data,
      missingDocuments: missingDocuments.data,
    },
  };
}
