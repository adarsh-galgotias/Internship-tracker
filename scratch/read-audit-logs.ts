import * as dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { getDoc } from '../server/services/sheets.service';

async function readAudit() {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Audit_Logs'];
  const rows = await sheet.getRows();
  console.log(`Total Audit Logs: ${rows.length}`);
  const lastRows = rows.slice(-15);
  for (const r of lastRows) {
    console.log({
      Timestamp: r.get('Timestamp'),
      User: r.get('User_Email'),
      Action: r.get('Action_Type'),
      Reason: r.get('Reason_Comment'),
      NewValue: r.get('New_Value')
    });
  }
}

readAudit().catch(console.error);
