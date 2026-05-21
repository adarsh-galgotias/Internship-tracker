import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { google } from 'googleapis';
import { Readable } from 'stream';
import * as dotenv from 'dotenv';
dotenv.config();

// Security: Verify no sensitive env vars are exposed via Vite's VITE_ prefix
const SENSITIVE_KEYS = ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'GOOGLE_SHEET_ID'];
for (const key of SENSITIVE_KEYS) {
  if (process.env[`VITE_${key}`]) {
    console.error(`SECURITY WARNING: ${key} is prefixed with VITE_ and will be exposed to the client bundle! Remove the VITE_ prefix immediately.`);
    process.exit(1);
  }
}

// Load Google Credentials
const GOOGLE_SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const GOOGLE_PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY;
const GOOGLE_SHEET_ID = process.env.GOOGLE_SHEET_ID;

const BBA_FOLDER_ID = '1ZlaUUKnzW5kjaAIinvViiPZzyUY5aSAM';
const MBA_FOLDER_ID = '1tkE0SgM_ovXYvRfWtOz7zVDeanbNDQLt';

async function getAuthClient() {
  if (!GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY) return null;
  return new JWT({
    email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: GOOGLE_PRIVATE_KEY.split(String.raw`\n`).join('\n'),
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive'
    ],
  });
}

async function uploadToDrive(authClient: JWT, fileBase64: string, fileName: string, program: string) {
  const drive = google.drive({ version: 'v3', auth: authClient });
  const folderId = program === 'MBA' ? MBA_FOLDER_ID : BBA_FOLDER_ID;
  
  // Extract buffer and mime from base64
  const matches = fileBase64.match(/^data:(.+);base64,(.+)$/);
  if (!matches || matches.length !== 3) {
    throw new Error('Invalid base64 format');
  }
  const mimeType = matches[1];
  const buffer = Buffer.from(matches[2], 'base64');

  const fileMetadata = {
    name: fileName,
    parents: [folderId]
  };

  const svcEmail = GOOGLE_SERVICE_ACCOUNT_EMAIL || "your service account email";

  try {
    const file = await drive.files.create({
      requestBody: fileMetadata,
      media: {
        mimeType: mimeType,
        body: Readable.from(buffer)
      },
      supportsAllDrives: true,
      supportsTeamDrives: true,
      fields: 'id'
    });
    
    // Attempt to grant public read permission so coordinators can view the file from sheet
    try {
      await drive.permissions.create({
        fileId: file.data.id!,
        supportsAllDrives: true,
        supportsTeamDrives: true,
        requestBody: {
          role: 'reader',
          type: 'anyone'
        }
      });
    } catch (permErr: any) {
      console.warn("Could not set reader permission on Drive file:", permErr?.message || permErr);
    }

    return { fileId: file.data.id! };
  } catch (err: any) {
    const errorStr = String(err?.message || err || '');
    if (errorStr.includes('File not found') || err?.status === 404) {
      throw new Error(`Google Drive Folder '${folderId}' not found. Please share this folder with the service account email '${svcEmail}' as an 'Editor' so it can upload files.`);
    }
    if (errorStr.includes('Service Accounts do not have storage quota')) {
      throw new Error(`Google Service Account quota limitation. Your university account IT policy restricts you from creating Shared Drives. Workaround: Please ask your College IT Administrator or Program Coordinator to: 1) Create a Shared Drive in Google Drive, 2) Add you as a Manager, 3) Add the service account email '${svcEmail}' as a 'Contributor' or 'Content Manager' to that Shared Drive or the folder inside it. Once set up, any files uploaded will use the university's pooled institutional quota, bypassing the service account 0-byte user limit.`);
    }
    throw err;
  }
}

function isGoogleSheetsConfigured(): boolean {
  return !!(GOOGLE_SERVICE_ACCOUNT_EMAIL && GOOGLE_PRIVATE_KEY && GOOGLE_SHEET_ID);
}

interface SyncResult {
  synced: boolean;
  skipped: boolean;
  error?: string;
}

async function syncToGoogleSheets(sheetTopic: string, headerValues: string[], rows: any[]): Promise<SyncResult> {
  const authClient = await getAuthClient();
  if (!authClient || !GOOGLE_SHEET_ID) {
    console.log('Skipping Google Sheets sync. Missing env variables.');
    return { synced: false, skipped: true, error: 'Google Sheets is not configured on the server. Please contact your coordinator.' };
  }

  try {
    const doc = new GoogleSpreadsheet(GOOGLE_SHEET_ID, authClient);
    await doc.loadInfo(); 
    
    let sheet = doc.sheetsByTitle[sheetTopic];
    if (!sheet) {
      sheet = await doc.addSheet({ headerValues, title: sheetTopic });
    } else {
      await sheet.setHeaderRow(headerValues);
    }

    await sheet.addRows(rows);
    console.log(`Successfully synced ${rows.length} rows to ${sheetTopic} sheet.`);
    return { synced: true, skipped: false };

  } catch (error: any) {
    console.error('Failed to sync to Google Sheets:', error);
    return { synced: false, skipped: false, error: error?.message || 'Unknown error syncing to Google Sheets' };
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  let logoCache: Buffer | null = null;
  app.get('/api/logo.gif', async (req, res) => {
    if (logoCache) {
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(logoCache);
    }

    const fileId = '1f39sGu1bBUYtw6WDBzHPG0dH6fZmnsX7';

    // 1. Try public fetch first (since the file is shared as public, this is super quick and robust)
    try {
      const url = `https://docs.google.com/uc?export=download&id=${fileId}`;
      const response = await fetch(url);
      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        logoCache = buffer;
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buffer);
      }
    } catch (err) {
      console.warn("Public Google Drive retrieval failed, trying Authenticated API:", err);
    }

    // 2. Try Google Drive API (if auth is configured)
    try {
      const authClient = await getAuthClient();
      if (authClient) {
        const drive = google.drive({ version: 'v3', auth: authClient });
        const driveRes = await drive.files.get({
          fileId: fileId,
          alt: 'media'
        }, { responseType: 'arraybuffer' });
        
        const buffer = Buffer.from(driveRes.data as ArrayBuffer);
        logoCache = buffer;
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buffer);
      }
    } catch (err) {
      console.error("Authenticated Google Drive API retrieval failed:", err);
    }

    // 3. Fallback to local file if both fail
    try {
      const localPath = path.join(process.cwd(), 'public', 'logo.gif');
      return res.sendFile(localPath);
    } catch (err) {
      res.status(404).send('Logo not found');
    }
  });

  app.get('/api/student', async (req, res) => {
    const { email } = req.query;
    if (!email) return res.status(400).json({ error: "Email required" });

    const authClient = await getAuthClient();
    if (!authClient || !GOOGLE_SHEET_ID) {
      return res.status(500).json({ error: "Google Sheets not configured" });
    }

    try {
      const doc = new GoogleSpreadsheet(GOOGLE_SHEET_ID, authClient);
      await doc.loadInfo();
      
      const studentsSheet = doc.sheetsByTitle['Students'];
      let student = null;
      if (studentsSheet) {
        const rows = await studentsSheet.getRows();
        // find last matching row
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i].get("Email")?.toLowerCase() === (email as string).toLowerCase()) {
            student = {
              id: rows[i].get("ID"),
              name: rows[i].get("Student Name"),
              rollNo: rows[i].get("Roll No"),
              email: rows[i].get("Email"),
              program: rows[i].get("Program"),
              admissionYear: rows[i].get("Admission Year"),
              section: rows[i].get("Section"),
              company: rows[i].get("Company"),
              designation: rows[i].get("Designation"),
              startDate: rows[i].get("Start Date"),
              endDate: rows[i].get("End Date"),
              managerName: rows[i].get("Manager Name") === "Pending" ? "" : rows[i].get("Manager Name"),
              managerDesignation: rows[i].get("Manager Designation") === "Pending" ? "" : rows[i].get("Manager Designation"),
              managerEmail: rows[i].get("Manager Email") === "Pending" ? "" : rows[i].get("Manager Email"),
              managerPhone: rows[i].get("Manager Phone") === "Pending" ? "" : rows[i].get("Manager Phone"),
              frequency: rows[i].get("Reporting Frequency"),
              managerProvidedDetailsLater: rows[i].get("Manager Name") === "Pending",
              offerLetter: rows[i].get("Offer Letter URL") || ""
            };
            break;
          }
        }
      }

      const reportsSheet = doc.sheetsByTitle['Reports'];
      let reports = [];
      if (student && reportsSheet) {
        const rRows = await reportsSheet.getRows();
        for (let r of rRows) {
          if (r.get("Student ID") === student.id || (r.get("Student Roll No") && r.get("Student Roll No") === student.rollNo)) { // checking roll no for backward compat
            reports.push({
              studentId: student.id,
              reportNumber: r.get("Report Number"),
              frequency: r.get("Report Type"),
              dateRange: r.get("Date Range"),
              task: r.get("Task Completed"),
              performanceReview: r.get("Manager Performance Review") || "No review logged.",
              review: r.get("Manager Performance Review") || "No review logged."
            });
          }
        }
      }

      res.json({ student, reports });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to fetch student data" });
    }
  });

  app.post('/api/student', async (req, res) => {
    const studentData = req.body;
    
    // Attempt file upload if base64 provided
    let fileUrl = "";
    if (studentData.offerLetter && studentData.offerLetter.startsWith('data:')) {
      try {
        const authClient = await getAuthClient();
        if (authClient) {
          const mime = studentData.offerLetter.match(/^data:(.+);base64/)?.[1] || '';
          let ext = '.pdf';
          if (mime.includes('image/jpeg')) ext = '.jpg';
          if (mime.includes('image/png')) ext = '.png';
          
          const fileName = `${studentData.name}_${studentData.program}_${studentData.admissionYear}${ext}`;
          
          // Use a strict 5-second timeout to prevent API/credentials/scopes issues from hanging the registration process
          const uploadPromise = uploadToDrive(authClient, studentData.offerLetter, fileName, studentData.program);
          const timeoutPromise = new Promise<{ fileId: string }>((_, reject) => {
            setTimeout(() => reject(new Error("Google Drive upload timed out after 5 seconds due to shared folder permission locks")), 5000);
          });

          const result = await Promise.race([uploadPromise, timeoutPromise]);
          fileUrl = `https://drive.google.com/open?id=${result.fileId}`;
        }
      } catch (err: any) {
        console.error("Failed or timed out uploading to Drive:", err);
        fileUrl = `Drive Upload Failed/Timed Out: ${err?.message || err}`;
      }
    } else if (studentData.offerLetter && (studentData.offerLetter.startsWith('http://') || studentData.offerLetter.startsWith('https://'))) {
      fileUrl = studentData.offerLetter;
    }
    
    const headers = [
      "ID", "Student Name", "Roll No", "Email", "Program", "Admission Year", "Section", "Company",
      "Designation", "Start Date", "End Date", "Manager Name", "Manager Designation", 
      "Manager Email", "Manager Phone", "Reporting Frequency", "Offer Letter URL", "Date Of Joining", "Submitted At"
    ];

    const rowData = [
      studentData.id || "",
      studentData.name || "",
      studentData.rollNo || "",
      studentData.email || "",
      studentData.program || "",
      studentData.admissionYear || "",
      studentData.section || "",
      studentData.company || "",
      studentData.designation || "",
      studentData.startDate || "",
      studentData.endDate || "",
      studentData.managerName || "Pending",
      studentData.managerDesignation || "Pending",
      studentData.managerEmail || "Pending",
      studentData.managerPhone || "Pending",
      studentData.frequency || "",
      fileUrl || (studentData.offerLetter ? "Failed to upload to Drive" : ""),
      studentData.startDate || "", // DOJ
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
    ];

    const rowObject: any = {};
    headers.forEach((h, i) => rowObject[h] = rowData[i]);

    const syncResult = await syncToGoogleSheets('Students', headers, [rowObject]);

    if (syncResult.skipped || !syncResult.synced) {
      return res.json({ 
        success: true, 
        message: "Student registered locally.",
        warning: syncResult.error || 'Data was not saved to Google Sheets.',
        sheetSynced: false
      });
    }

    res.json({ success: true, message: "Student registered successfully.", sheetSynced: true });
  });

  app.post('/api/student/manager', async (req, res) => {
    const { studentId, email, managerName, managerDesignation, managerEmail, managerPhone } = req.body;
    
    if (!studentId && !email) {
      return res.status(400).json({ error: "Student ID or Email is required" });
    }

    const authClient = await getAuthClient();
    if (!authClient || !GOOGLE_SHEET_ID) {
      return res.status(500).json({ error: "Google Sheets not configured" });
    }

    try {
      const doc = new GoogleSpreadsheet(GOOGLE_SHEET_ID, authClient);
      await doc.loadInfo();
      
      const studentsSheet = doc.sheetsByTitle['Students'];
      if (!studentsSheet) {
        return res.status(404).json({ error: "Students sheet not found" });
      }

      const rows = await studentsSheet.getRows();
      let updated = false;

      // Find the last student row matching email or ID (to update the most recent submission if duplicates exist)
      for (let i = rows.length - 1; i >= 0; i--) {
        const rowId = rows[i].get("ID");
        const rowEmail = rows[i].get("Email");
        
        if ((studentId && rowId === studentId) || (email && rowEmail?.toLowerCase() === email.toLowerCase())) {
          rows[i].set("Manager Name", managerName || "Pending");
          rows[i].set("Manager Designation", managerDesignation || "Pending");
          rows[i].set("Manager Email", managerEmail || "Pending");
          rows[i].set("Manager Phone", managerPhone || "Pending");
          await rows[i].save();
          updated = true;
          break;
        }
      }

      if (updated) {
        res.json({ success: true, message: "Manager details updated successfully in Google Sheet." });
      } else {
        res.status(404).json({ error: "Student not found in sheet to update." });
      }
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: "Failed to update manager details in Google Sheets.", details: e?.message });
    }
  });

  app.post('/api/report', async (req, res) => {
    const reportData = req.body;
    const headers = [
      "Student ID", "Student Roll No", "Report Type", "Report Number", "Date Range", "Task Completed", "Manager Performance Review", "Q1 Overall Performance", "Q2 Likely To Hire", "Q3 Areas Of Improvement", "Submitted At"
    ];

    const rowData = [
      reportData.studentId || "",
      reportData.rollNo || "",
      reportData.frequency || "",
      reportData.reportNumber || "",
      reportData.dateRange || "",
      reportData.task || "",
      reportData.performanceReview || "",
      reportData.q1OverallPerformance || "",
      reportData.q2LikelyToHire || "",
      reportData.q3AreasOfImprovement || "",
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
    ];

    const rowObject: any = {};
    headers.forEach((h, i) => rowObject[h] = rowData[i]);

    const syncResult = await syncToGoogleSheets('Reports', headers, [rowObject]);

    if (syncResult.skipped || !syncResult.synced) {
      return res.json({ 
        success: true, 
        message: "Report saved locally.",
        warning: syncResult.error || 'Report was not saved to Google Sheets.',
        sheetSynced: false
      });
    }

    res.json({ success: true, message: "Report submitted successfully.", sheetSynced: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Health/config check endpoint (no secrets exposed)
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      sheetsConfigured: isGoogleSheetsConfigured(),
      timestamp: new Date().toISOString()
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (!isGoogleSheetsConfigured()) {
      console.warn('\n⚠️  WARNING: Google Sheets is NOT configured. Data will NOT be synced to any spreadsheet.');
      console.warn('   Set GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, and GOOGLE_SHEET_ID in your .env file.\n');
    } else {
      console.log('✅ Google Sheets configuration detected.');
    }
  });
}

startServer();
