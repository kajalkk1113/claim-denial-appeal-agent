import AdminActivityLog, {
  type AdminActivityEntityType,
} from '../models/AdminActivityLog';

interface AdminActivityInput {
  actorId: string;
  action: string;
  entityType: AdminActivityEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
}

export class AdminActivityLogError extends Error {
  constructor() {
    super('Admin activity log could not be written.');
    this.name = 'AdminActivityLogError';
  }
}

export async function recordAdminActivity(input: AdminActivityInput): Promise<void> {
  try {
    await AdminActivityLog.create(input);
  } catch (error) {
    console.error('Writing admin activity log failed:', error instanceof Error ? error.name : 'Unknown error');
    throw new AdminActivityLogError();
  }
}

export function auditWriteFailure(res: import('express').Response): void {
  res.status(500).json({
    success: false,
    error: 'The change was saved, but its audit log could not be recorded. Do not retry; contact support.',
  });
}
