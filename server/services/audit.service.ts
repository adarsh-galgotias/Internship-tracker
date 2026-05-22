import crypto from 'crypto';
import { getDoc, getISTTimestamp } from './sheets.service';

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

      await sheet.addRow(logRow);
      console.log(`📝 [AUDIT LOG]: ${params.actionType} by ${params.userEmail}`);
    } catch (err) {
      console.error('❌ Failed to write to Audit_Logs sheet:', err);
    }
  })();
}
