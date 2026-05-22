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
  const userRow = rows.find(r => r.get('Email')?.toLowerCase().trim() === 'manas.arora@galgotiasuniversity.edu.in');
  
  if (!userRow) {
    console.log('❌ User not found in sheet!');
    return;
  }
  
  console.log('Raw row columns:');
  const rawData: any = {};
  for (const cell of (userRow as any)._rawData) {
    console.log(cell);
  }
  console.log('Row get Role:', userRow.get('Role'));
  console.log('Row get Email:', userRow.get('Email'));
  console.log('Row get User_ID:', userRow.get('User_ID'));
  console.log('Full row get keys:');
  sheet.headerValues.forEach(header => {
    console.log(`${header}: "${userRow.get(header)}"`);
  });
}

run().catch(console.error);
