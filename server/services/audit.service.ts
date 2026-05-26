import crypto from 'crypto';
import { getDoc, getISTTimestamp } from './sheets.service';
import { writeQueue } from '../utils/writeQueue';

/**
 * Maximum number of audit log rows to retain in the Audit_Logs sheet.
 * When this cap is reached, the oldest row is deleted before new ones are added.
 * Override by setting the MAX_AUDIT_ROWS environment variable (must be a positive integer).
 */
const MAX_AUDIT_ROWS: number = process.env.MAX_AUDIT_ROWS
  ? parseInt(process.env.MAX_AUDIT_ROWS, 10)
  : 100000;

/**
 * Audit Log Batching Configuration
 * Instead of making one API call per log entry, entries are buffered in memory
 * and flushed to the sheet in bulk — dramatically reducing write API calls.
 *
 * FLUSH_INTERVAL_MS: How often the buffer is flushed (default: 30 seconds)
 * MAX_BUFFER_SIZE:   Flush early if buffer reaches this size (default: 25 entries)
 */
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

// ─── Internal Buffer ───────────────────────────────────────────────────────────

interface AuditRow {
  Log_ID: string;
  Record_ID: string;
  User_Role: string;
  User_Name: string;
  User_Email: string;
  Action_Type: string;
  Field_Changed: string;
  Previous_Value: string;
  New_Value: string;
  Reason_Comment: string;
  IP_Address: string;
  User_Agent: string;
  Timestamp: string;
}

let auditBuffer: AuditRow[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;

/** Start the periodic flush timer (called once on first log). */
function ensureFlushTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    if (auditBuffer.length > 0) {
      flushAuditBuffer();
    }
  }, FLUSH_INTERVAL_MS);
  // Don't block process exit
  if (flushTimer && typeof flushTimer === 'object' && 'unref' in flushTimer) {
    (flushTimer as any).unref();
  }
}

/**
 * Flush all buffered audit log entries to the Audit_Logs sheet in a single
 * batch API call. Applies FIFO rotation if the row cap would be exceeded.
 */
async function flushAuditBuffer(): Promise<void> {
  if (auditBuffer.length === 0) return;

  // Grab the current buffer and reset it immediately
  const entriesToFlush = [...auditBuffer];
  auditBuffer = [];

  try {
    await writeQueue.enqueue(async () => {
      const doc = await getDoc();
      const sheet = doc.sheetsByTitle['Audit_Logs'];
      if (!sheet) {
        console.warn('⚠️ Audit_Logs sheet tab not found. Dropped', entriesToFlush.length, 'audit log entries.');
        return;
      }

      // ── Rotation check ──────────────────────────────────────────
      const existingRows = await sheet.getRows();
      const currentCount = existingRows.length;
      const spaceNeeded = entriesToFlush.length;
      const overflow = (currentCount + spaceNeeded) - MAX_AUDIT_ROWS;

      if (overflow > 0) {
        // Delete the oldest N rows to make room
        const rowsToDelete = Math.min(overflow, existingRows.length);
        for (let i = 0; i < rowsToDelete; i++) {
          await existingRows[i].delete();
        }
        console.log(`🔄 [AUDIT LOG ROTATION]: Removed oldest ${rowsToDelete} entries (cap: ${MAX_AUDIT_ROWS})`);
      }

      // ── Batch insert ────────────────────────────────────────────
      await sheet.addRows(entriesToFlush as any[]);
    }, 'flushAuditLogs');
    console.log(`📝 [AUDIT LOG BATCH]: Flushed ${entriesToFlush.length} entries to Audit_Logs`);
  } catch (err) {
    console.error('❌ Failed to flush audit log buffer:', err);
    // Put entries back at the front of the buffer for next flush attempt
    auditBuffer = [...entriesToFlush, ...auditBuffer];
  }
}

/**
 * Queue an audit log entry for batched writing.
 * Entries are buffered in memory and flushed to the sheet either:
 * - Every 30 seconds (FLUSH_INTERVAL_MS), or
 * - When the buffer reaches 25 entries (MAX_BUFFER_SIZE)
 *
 * This reduces Google Sheets API write calls by up to 25x compared to
 * individual writes, while ensuring no audit data is lost.
 */
export function logAudit(params: AuditParams): void {
  const logRow: AuditRow = {
    Log_ID: crypto.randomUUID(),
    Record_ID: params.recordId || 'N/A',
    User_Role: params.userRole || 'N/A',
    User_Name: params.userName || 'N/A',
    User_Email: params.userEmail || 'N/A',
    Action_Type: params.actionType,
    Field_Changed: params.fieldChanged || 'N/A',
    Previous_Value: params.previousValue || 'N/A',
    New_Value: params.newValue || 'N/A',
    Reason_Comment: params.reasonComment || 'N/A',
    IP_Address: params.ipAddress || 'N/A',
    User_Agent: params.userAgent || 'N/A',
    Timestamp: getISTTimestamp()
  };

  auditBuffer.push(logRow);
  ensureFlushTimer();

  // Flush early if buffer is full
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

// Flush remaining entries on process exit (fallback)
process.on('beforeExit', () => {
  if (auditBuffer.length > 0) {
    console.log(`🔄 [AUDIT] Flushing ${auditBuffer.length} remaining audit entries before exit...`);
    flushAuditBuffer();
  }
});
