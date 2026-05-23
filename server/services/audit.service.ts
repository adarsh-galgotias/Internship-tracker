import crypto from 'crypto';
import { getDoc, getISTTimestamp } from './sheets.service';

/**
 * Maximum number of audit log rows to retain in the Audit_Logs sheet.
 * When this cap is reached, the oldest row is deleted before a new one is added.
 * Override by setting the MAX_AUDIT_ROWS environment variable (must be a positive integer).
 */
const MAX_AUDIT_ROWS: number = process.env.MAX_AUDIT_ROWS
  ? parseInt(process.env.MAX_AUDIT_ROWS, 10)
  : 10000;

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

/**
 * Appends a log row to the Audit_Logs sheet.
 * Runs in a fire-and-forget fashion, swallowing any errors to keep the application responsive.
 *
 * When the number of existing data rows reaches MAX_AUDIT_ROWS, the oldest
 * log entry (first data row) is deleted to make room for the new one.
 */
export function logAudit(params: AuditParams): void {
  // Fire and forget, run in background
  (async () => {
    try {
      const doc = await getDoc();
      const sheet = doc.sheetsByTitle['Audit_Logs'];
      if (!sheet) {
        console.warn('⚠️ Audit_Logs sheet tab not found. Could not record audit log.');
        return;
      }

      const logRow = {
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

      // --- Audit log rotation: enforce row cap ---
      const rows = await sheet.getRows();
      if (rows.length >= MAX_AUDIT_ROWS) {
        await rows[0].delete(); // Remove the oldest log entry (first data row)
        console.log(`🔄 [AUDIT LOG ROTATION]: Removed oldest log entry (row count at cap: ${MAX_AUDIT_ROWS})`);
      }

      await sheet.addRow(logRow);
      console.log(`📝 [AUDIT LOG]: ${params.actionType} by ${params.userEmail}`);
    } catch (err) {
      console.error('❌ Failed to write to Audit_Logs sheet:', err);
    }
  })();
}
