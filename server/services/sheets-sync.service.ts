/**
 * sheets-sync.service.ts — Background sync from PostgreSQL → Google Sheets.
 *
 * This module provides fire-and-forget helpers that mirror SQL data into
 * Google Sheets for reporting/visualisation.  Failures are logged to a
 * dedicated "Sync_Error_Log" tab so they can be monitored.
 */

import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { writeQueue } from '../utils/writeQueue';

// ─── Google Sheets Auth (reused from old sheets.service.ts) ──────────────────

function getEnvCredentials() {
  return {
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY,
    sheetId: process.env.GOOGLE_SHEET_ID,
  };
}

function getAuthClient() {
  const { email, key } = getEnvCredentials();
  if (!email || !key) return null;
  return new JWT({
    email,
    key: key.split(String.raw`\n`).join('\n'),
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive'
    ],
  });
}

let docInstance: GoogleSpreadsheet | null = null;

export async function getDoc(): Promise<GoogleSpreadsheet> {
  if (docInstance) return docInstance;
  const auth = getAuthClient();
  const { sheetId } = getEnvCredentials();
  if (!auth || !sheetId) {
    throw new Error('Google Sheets are not configured. Check your environment variables.');
  }
  const doc = new GoogleSpreadsheet(sheetId, auth);
  await doc.loadInfo();
  docInstance = doc;
  return doc;
}

function isGoogleSheetsConfigured(): boolean {
  const { email, key, sheetId } = getEnvCredentials();
  return !!(email && key && sheetId);
}

// ─── Error Logging to Sync_Error_Log sheet ───────────────────────────────────

const SYNC_ERROR_LOG_HEADERS = [
  'Timestamp', 'Sheet_Name', 'Operation', 'Key_Column', 'Key_Value',
  'Error_Message', 'Data_Snapshot'
];

async function ensureSyncErrorLogSheet(): Promise<void> {
  try {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Sync_Error_Log'];
    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Sync_Error_Log', headerValues: SYNC_ERROR_LOG_HEADERS });
      console.log('📝 Created Sync_Error_Log sheet tab.');
    }
  } catch (e) {
    console.error('⚠️ Could not ensure Sync_Error_Log sheet:', e);
  }
}

async function logSyncError(
  sheetName: string, operation: string, keyColumn: string,
  keyValue: string, errorMessage: string, data?: any
): Promise<void> {
  try {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Sync_Error_Log'];
    if (!sheet) {
      await ensureSyncErrorLogSheet();
      sheet = doc.sheetsByTitle['Sync_Error_Log'];
    }
    if (!sheet) return;

    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const snapshot = data ? JSON.stringify(data).substring(0, 500) : 'N/A';

    await writeQueue.enqueue(() => sheet.addRow({
      Timestamp: timestamp,
      Sheet_Name: sheetName,
      Operation: operation,
      Key_Column: keyColumn,
      Key_Value: keyValue,
      Error_Message: String(errorMessage).substring(0, 500),
      Data_Snapshot: snapshot
    }), 'logSyncError');
  } catch (e) {
    console.error('❌ Failed to log sync error to Google Sheets:', e);
  }
}

// ─── Background Sync Functions ───────────────────────────────────────────────

/**
 * Sync a row of data to Google Sheets in the background.
 *
 * @param sheetName   The Google Sheet tab name (e.g. 'Students')
 * @param data        Object of column → value pairs to write
 * @param keyColumn   The sheet column that uniquely identifies the row (e.g. 'Student_ID')
 * @param keyValue    The value of the key column for this row
 * @param isUpdate    If true, find existing row and update it; otherwise add a new row
 */
export function syncToSheet(
  sheetName: string,
  data: Record<string, any>,
  keyColumn: string,
  keyValue: string,
  isUpdate: boolean = false
): void {
  if (!isGoogleSheetsConfigured()) return;

  // Fire and forget — do NOT await
  writeQueue.enqueue(async () => {
    try {
      const doc = await getDoc();
      const sheet = doc.sheetsByTitle[sheetName];
      if (!sheet) {
        console.warn(`⚠️ Sheet tab "${sheetName}" not found. Skipping sync.`);
        return;
      }

      if (isUpdate) {
        // Find existing row and update specific cells
        const rows = await sheet.getRows();
        const row = rows.find(r => r.get(keyColumn) === keyValue);
        if (row) {
          for (const [col, val] of Object.entries(data)) {
            row.set(col, val ?? '');
          }
          await row.save();
        } else {
          // Row not found for update — insert it as a new row instead
          await sheet.addRow(data as any);
        }
      } else {
        // Check if a row already exists (dedup)
        const rows = await sheet.getRows();
        const existing = rows.find(r => r.get(keyColumn) === keyValue);
        if (existing) {
          // Update the existing row
          for (const [col, val] of Object.entries(data)) {
            existing.set(col, val ?? '');
          }
          await existing.save();
        } else {
          await sheet.addRow(data as any);
        }
      }
    } catch (error: any) {
      console.error(`❌ [SHEETS SYNC ERROR] Sheet: ${sheetName}, Key: ${keyColumn}=${keyValue}:`, error?.message || error);
      logSyncError(sheetName, isUpdate ? 'UPDATE' : 'INSERT', keyColumn, keyValue, error?.message || String(error), data);
    }
  }, `sync_${sheetName}_${keyValue}`).catch(err => {
    console.error(`❌ [SHEETS SYNC QUEUE ERROR] ${sheetName}:`, err?.message || err);
  });
}

/**
 * Delete a row from Google Sheets in the background.
 */
export function syncDeleteToSheet(sheetName: string, keyColumn: string, keyValue: string): void {
  if (!isGoogleSheetsConfigured()) return;

  writeQueue.enqueue(async () => {
    try {
      const doc = await getDoc();
      const sheet = doc.sheetsByTitle[sheetName];
      if (!sheet) return;
      const rows = await sheet.getRows();
      const row = rows.find(r => r.get(keyColumn)?.toLowerCase().trim() === keyValue.toLowerCase().trim());
      if (row) await row.delete();
    } catch (error: any) {
      console.error(`❌ [SHEETS SYNC DELETE ERROR] Sheet: ${sheetName}, Key: ${keyColumn}=${keyValue}:`, error?.message || error);
      logSyncError(sheetName, 'DELETE', keyColumn, keyValue, error?.message || String(error));
    }
  }, `syncDelete_${sheetName}_${keyValue}`).catch(err => {
    console.error(`❌ [SHEETS SYNC DELETE QUEUE ERROR] ${sheetName}:`, err?.message || err);
  });
}

// Ensure Sync_Error_Log sheet is created on first load
if (isGoogleSheetsConfigured()) {
  ensureSyncErrorLogSheet().catch(() => {});
}
