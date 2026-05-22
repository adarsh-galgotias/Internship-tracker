import { initializeSheets, getDoc } from '../server/services/sheets.service';
import * as dotenv from 'dotenv';
import path from 'path';

const envPath = path.resolve(process.cwd(), '.env');
dotenv.config({ path: envPath });

async function run() {
  await initializeSheets();
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['User_Accounts'];
  const rows = await sheet.getRows();
  console.log('--- USER ACCOUNTS ---');
  for (const r of rows) {
    console.log({
      userId: r.get('User_ID'),
      email: r.get('Email'),
      role: r.get('Role'),
      displayName: r.get('Display_Name'),
    });
  }
}

run().catch(console.error);
