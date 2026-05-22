import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';

// Load environment variables
dotenv.config();

function getEnvCredentials() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  const sheetId = process.env.GOOGLE_SHEET_ID;

  if (!email || !privateKey || !sheetId) {
    throw new Error('❌ Missing GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY or GOOGLE_SHEET_ID in your .env file.');
  }

  // Handle newline escapes in private key
  const formattedKey = privateKey.replace(/\\n/g, '\n');

  return { email, privateKey: formattedKey, sheetId };
}

function getISTTimestamp(): string {
  return new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
}

async function run() {
  const args = process.argv.slice(2);
  const name = args[0] || 'Dr. Suresh Kumar';
  const email = (args[1] || 'faculty@galgotiasuniversity.edu.in').toLowerCase().trim();
  const password = args[2] || 'FacultyPass123!';
  const specialisation = args[3] || 'HR'; // Default specialisation for allocation filtering

  console.log(`\n🚀 Initializing Faculty Creation Script...`);
  console.log(`👨‍🏫 Name:           ${name}`);
  console.log(`📧 Email:          ${email}`);
  console.log(`🔑 Password:       ${password}`);
  console.log(`📚 Specialisation: ${specialisation}`);
  console.log(`-----------------------------------------------`);

  try {
    const { email: svcEmail, privateKey, sheetId } = getEnvCredentials();

    // Authenticate with Google API
    const auth = new JWT({
      email: svcEmail,
      key: privateKey,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });

    const doc = new GoogleSpreadsheet(sheetId, auth);
    await doc.loadInfo();
    console.log(`⚡ Connected to Google Sheet: "${doc.title}"`);

    // 1. Check if user already exists
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    if (!usersSheet) {
      throw new Error('❌ "User_Accounts" sheet not found. Did you initialize the database?');
    }
    const userRows = await usersSheet.getRows();
    const existingUser = userRows.find(r => r.get('Email')?.toLowerCase().trim() === email);

    if (existingUser) {
      console.log(`⚠️ User with email [${email}] already exists in User_Accounts.`);
      return;
    }

    // 2. Hash Password
    console.log(`🔐 Hashing password...`);
    const passwordHash = await bcrypt.hash(password, 12);
    const facultyId = `FACULTY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    // 3. Add User Account row
    console.log(`✍️ Creating row in User_Accounts...`);
    await usersSheet.addRow({
      User_ID: facultyId,
      Email: email,
      Password_Hash: passwordHash,
      Role: 'faculty',
      Display_Name: name,
      Email_Verified: 'true',
      Account_Status: 'active',
      Last_Login: '',
      Created_At: getISTTimestamp()
    });

    // 4. Add Faculty Master row
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
    if (!facultySheet) {
      throw new Error('❌ "Faculty_Master" sheet not found.');
    }
    console.log(`✍️ Creating row in Faculty_Master...`);
    await facultySheet.addRow({
      Faculty_ID: facultyId,
      Faculty_Name: name,
      Faculty_Email: email,
      Contact_Number: '9876543210',
      Specialisation: specialisation,
      Account_Status: 'active',
      Created_By: 'ADMIN-MASTER-ID',
      Created_At: getISTTimestamp()
    });

    // 5. Add to Audit Logs
    const auditSheet = doc.sheetsByTitle['Audit_Logs'];
    if (auditSheet) {
      console.log(`📝 Appending row to Audit_Logs...`);
      await auditSheet.addRow({
        Log_ID: crypto.randomUUID(),
        Record_ID: facultyId,
        User_Role: 'system',
        User_Name: 'System Utility',
        User_Email: 'system@galgotiasuniversity.edu.in',
        Action_Type: 'FACULTY_CREATED_BY_SYSTEM',
        Field_Changed: 'N/A',
        Previous_Value: 'N/A',
        New_Value: email,
        Reason_Comment: `Faculty ${name} provisioned for testing.`,
        IP_Address: '127.0.0.1',
        User_Agent: 'Node-CLI',
        Timestamp: getISTTimestamp()
      });
    }

    console.log(`\n🎉 SUCCESS! Faculty account created successfully.`);
    console.log(`📧 Login Email:    ${email}`);
    console.log(`🔑 Login Password: ${password}`);
    console.log(`🆔 Faculty ID:     ${facultyId}\n`);

  } catch (error: any) {
    console.error(`\n❌ Error creating faculty account:`, error?.message || error);
  }
}

run();
