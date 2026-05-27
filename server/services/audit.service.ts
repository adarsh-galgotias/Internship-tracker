/**
 * audit.service.ts — Audit logging backed by PostgreSQL via Prisma.
 *
 * Entries are buffered in memory and flushed in bulk to the database,
 * then synced to Google Sheets in the background.
 */

import crypto from 'crypto';
import { prisma, getISTTimestamp } from './db.service';
import { syncToSheet } from './sheets-sync.service';

const FLUSH_INTERVAL_MS = 30_000; // 30 seconds
const MAX_BUFFER_SIZE = 25;

export interface AuditParams {
  recordId: string;
  userRole: string;
  userName: string;
  userEmail: string;
  actionType: string;
  fieldChanged?: string;
  previousValue?: string;
  newValue?: string;
  reasonComment?: string;
  ipAddress?: string;
  userAgent?: string;
}

interface AuditRow {
  logId: string;
  recordId: string;
  userRole: string;
  userName: string;
  userEmail: string;
  actionType: string;
  fieldChanged: string;
  previousValue: string;
  newValue: string;
  reasonComment: string;
  ipAddress: string;
  userAgent: string;
}

let auditBuffer: AuditRow[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;

function ensureFlushTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    if (auditBuffer.length > 0) {
      flushAuditBuffer();
    }
  }, FLUSH_INTERVAL_MS);
  if (flushTimer && typeof flushTimer === 'object' && 'unref' in flushTimer) {
    (flushTimer as any).unref();
  }
}

async function flushAuditBuffer(): Promise<void> {
  if (auditBuffer.length === 0) return;
  const entriesToFlush = [...auditBuffer];
  auditBuffer = [];

  try {
    // Write to PostgreSQL
    await prisma.auditLog.createMany({
      data: entriesToFlush.map(e => ({
        logId: e.logId,
        recordId: e.recordId,
        userRole: e.userRole,
        userName: e.userName,
        userEmail: e.userEmail,
        actionType: e.actionType,
        fieldChanged: e.fieldChanged,
        previousValue: e.previousValue,
        newValue: e.newValue,
        reasonComment: e.reasonComment,
        ipAddress: e.ipAddress,
        userAgent: e.userAgent
      }))
    });

    // Background sync each entry to Google Sheets
    for (const e of entriesToFlush) {
      syncToSheet('Audit_Logs', {
        Log_ID: e.logId, Record_ID: e.recordId, User_Role: e.userRole,
        User_Name: e.userName, User_Email: e.userEmail, Action_Type: e.actionType,
        Field_Changed: e.fieldChanged, Previous_Value: e.previousValue,
        New_Value: e.newValue, Reason_Comment: e.reasonComment,
        IP_Address: e.ipAddress, User_Agent: e.userAgent,
        Timestamp: getISTTimestamp()
      }, 'Log_ID', e.logId);
    }

    console.log(`📝 [AUDIT LOG BATCH]: Flushed ${entriesToFlush.length} entries to database`);
  } catch (err) {
    console.error('❌ Failed to flush audit log buffer:', err);
    auditBuffer = [...entriesToFlush, ...auditBuffer];
  }
}

export function logAudit(params: AuditParams): void {
  const logRow: AuditRow = {
    logId: crypto.randomUUID(),
    recordId: params.recordId || 'N/A',
    userRole: params.userRole || 'N/A',
    userName: params.userName || 'N/A',
    userEmail: params.userEmail || 'N/A',
    actionType: params.actionType,
    fieldChanged: params.fieldChanged || 'N/A',
    previousValue: params.previousValue || 'N/A',
    newValue: params.newValue || 'N/A',
    reasonComment: params.reasonComment || 'N/A',
    ipAddress: params.ipAddress || 'N/A',
    userAgent: params.userAgent || 'N/A'
  };

  auditBuffer.push(logRow);
  ensureFlushTimer();

  if (auditBuffer.length >= MAX_BUFFER_SIZE) {
    flushAuditBuffer();
  }
}

// Graceful shutdown helpers
const handleShutdown = async (signal: string) => {
  console.log(`🔌 [AUDIT] Received ${signal}. Flushing remaining audit entries...`);
  if (auditBuffer.length > 0) {
    try {
      await flushAuditBuffer();
      console.log('✅ [AUDIT] Audit logs flushed successfully.');
    } catch (e) {
      console.error('❌ [AUDIT] Failed to flush audit logs during shutdown:', e);
    }
  }
  process.exit(0);
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

process.on('beforeExit', () => {
  if (auditBuffer.length > 0) {
    console.log(`🔄 [AUDIT] Flushing ${auditBuffer.length} remaining audit entries before exit...`);
    flushAuditBuffer();
  }
});
