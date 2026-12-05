import mongoose from 'mongoose';

export interface AppealDraftInput {
  claimId: string;
  title: string;
  content: string;
}

export interface AppealDraftContent {
  title: string;
  content: string;
}

type ValidationResult =
  | { success: true; data: AppealDraftInput }
  | { success: false; error: string };

type ContentValidationResult =
  | { success: true; data: AppealDraftContent }
  | { success: false; error: string };

export function validateAppealDraftContent(input: Record<string, unknown>): ContentValidationResult {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const content = typeof input.content === 'string' ? input.content.trim() : '';

  if (!title) return { success: false, error: 'Appeal title is required.' };
  if (title.length > 160) return { success: false, error: 'Appeal title must be 160 characters or fewer.' };
  if (!content) return { success: false, error: 'Appeal letter content is required.' };
  if (content.length > 15000) return { success: false, error: 'Appeal letter content must be 15,000 characters or fewer.' };
  return { success: true, data: { title, content } };
}

export function validateAppealDraft(input: Record<string, unknown>): ValidationResult {
  const claimId = typeof input.claimId === 'string' ? input.claimId.trim() : '';
  if (!mongoose.isValidObjectId(claimId)) {
    return { success: false, error: 'A valid claim ID is required.' };
  }
  const content = validateAppealDraftContent(input);
  if (!content.success) return content;

  return { success: true, data: { claimId, ...content.data } };
}
