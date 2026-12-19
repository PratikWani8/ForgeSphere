import { AuditLog } from '../models/OperationsRecords';
import { AuthUserPayload } from '../middleware/auth';
import { logger } from '../utils/logger';

export async function recordAuditLog(params: {
  user?: AuthUserPayload | null;
  action: string;
  resource: string;
  resourceId: string;
  previousValue?: unknown;
  newValue?: unknown;
}): Promise<void> {
  try {
    await AuditLog.create({
      userId: params.user?.userId,
      userEmail: params.user?.email,
      userRole: params.user?.role,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      previousValue: params.previousValue,
      newValue: params.newValue,
      timestamp: new Date(),
    });
  } catch (err) {
    logger.warn('Failed to persist audit log', err instanceof Error ? err.message : err);
  }
}
