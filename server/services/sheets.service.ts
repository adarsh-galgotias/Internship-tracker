import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { TTLCache } from '../utils/cache';
import { writeQueue } from '../utils/writeQueue';
import crypto from 'crypto';

// Read credentials lazily (NOT at module load time, because dotenv may not have run yet)
function getEnvCredentials() {
  return {
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY,
    sheetId: process.env.GOOGLE_SHEET_ID,
  };
}

// Cache instances
const studentsCache = new TTLCache<any>(300000); // 5 min
const studentByIdCache = new TTLCache<any>(300000); // 5 min
const usersCache = new TTLCache<any>(300000); // 5 min
const settingsCache = new TTLCache<any>(300000); // 5 min
const specialisationsCache = new TTLCache<any>(300000); // 5 min
const facultyMasterCache = new TTLCache<any>(300000); // 5 min

export function clearUsersCache(): void {
  usersCache.clear();
  studentsCache.clear();
  studentByIdCache.clear();
  facultyMasterCache.clear();
}

// Get authenticated client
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

export function isGoogleSheetsConfigured(): boolean {
  const { email, key, sheetId } = getEnvCredentials();
  return !!(email && key && sheetId);
}

// Global doc instance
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

// Schema headers
const SCHEMAS: Record<string, string[]> = {
  Students: [
    'Student_ID', 'Name', 'Roll_No', 'Email', 'Mobile', 'Program', 'Admission_Year', 'Section',
    'Specialisation', 'Company', 'Designation', 'Offer_Letter_URL', 'Start_Date', 'End_Date',
    'Reporting_Frequency', 'Registration_Status', 'Assigned_Faculty_ID', 'Submitted_After_Deadline',
    'Created_At', 'Updated_At', 'Final_Sign_Off', 'Source_Of_Internship', 'Self_Declaration'
  ],
  Manager_Details: [
    'Student_ID', 'Manager_Name', 'Manager_Designation', 'Manager_Email', 'Manager_Phone',
    'Details_Provided', 'Updated_By', 'Updated_At'
  ],
  HR_Details: [
    'Student_ID', 'HR_Name', 'HR_Email', 'HR_Phone', 'Created_At'
  ],
  Faculty_Master: [
    'Faculty_ID', 'Faculty_Name', 'Faculty_Email', 'Contact_Number', 'Specialisation',
    'Account_Status', 'Created_By', 'Created_At'
  ],
  Faculty_Allocation: [
    'Allocation_ID', 'Faculty_ID', 'Student_ID', 'Specialisation', 'Allocation_Status',
    'Approved_By', 'Approved_At', 'Created_At'
  ],
  Verification_Status: [
    'Verification_ID', 'Student_ID', 'Faculty_ID', 'Status', 'Rejected_Fields',
    'Rejection_Comments', 'Reviewed_At', 'Resubmitted_At'
  ],
  Field_Edit_History: [
    'Edit_ID', 'Student_ID', 'Field_Name', 'Original_Value', 'New_Value',
    'Edited_By_Role', 'Edited_By_Name', 'Edited_By_ID', 'Edited_At'
  ],
  Core_Task_Log: [
    'Log_ID', 'Student_ID', 'Report_Number', 'Date_Range', 'Task_Details',
    'Manager_Name', 'Manager_Email', 'Company_Name', 'Submitted_At'
  ],
  Performance_Review: [
    'Review_ID', 'Student_ID', 'Report_Number', 'Date_Range', 'Review_Details',
    'Q1_Overall_Performance', 'Q2_Likely_To_Hire', 'Q3_Areas_Of_Improvement',
    'Manager_Name', 'Manager_Email', 'Submitted_At'
  ],
  User_Accounts: [
    'User_ID', 'Email', 'Password_Hash', 'Role', 'Display_Name',
    'Email_Verified', 'Account_Status', 'Last_Login', 'Created_At'
  ],
  Email_Verification: [
    'Token', 'User_ID', 'Email', 'Expires_At', 'Used', 'Created_At'
  ],
  Password_Reset: [
    'Token', 'User_ID', 'Email', 'Expires_At', 'Used', 'Created_At'
  ],
  Form_Settings: [
    'Setting_Key', 'Setting_Value', 'Last_Updated_By', 'Last_Updated_At'
  ],
  Audit_Logs: [
    'Log_ID', 'Record_ID', 'User_Role', 'User_Name', 'User_Email', 'Action_Type',
    'Field_Changed', 'Previous_Value', 'New_Value', 'Reason_Comment',
    'IP_Address', 'User_Agent', 'Timestamp'
  ],
  System_Config: [
    'Config_Key', 'Config_Value', 'Description'
  ],
  Specialisations: [
    'Name', 'Description', 'Created_At'
  ],
  Email_Queue: [
    'Queue_ID', 'To', 'Subject', 'Body', 'Status', 'Error_Message', 'Created_At', 'Processed_At'
  ],
  Final_Evaluations: [
    'Evaluation_ID', 'Student_ID', 'Faculty_ID', 'File_URL', 'Attempt_Number', 'Status', 'Marks', 'Feedback', 'Submitted_At', 'Reviewed_At'
  ]
};

// Helper for IST time
export function getISTTimestamp(): string {
  return new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
}

// Initialise sheets structure
export async function initializeSheets(): Promise<void> {
  if (!isGoogleSheetsConfigured()) {
    console.warn('⚠️ Google Sheets not configured. Skipping initialization.');
    return;
  }
  try {
    const doc = await getDoc();
    for (const [title, headers] of Object.entries(SCHEMAS)) {
      let sheet = doc.sheetsByTitle[title];
      if (!sheet) {
        console.log(`Creating sheet: ${title}...`);
        sheet = await doc.addSheet({ title, headerValues: headers });
      } else {
        // Ensure headers match or update them
        await sheet.setHeaderRow(headers);
      }
    }

    // Seed Form_Settings if empty
    const settingsSheet = doc.sheetsByTitle['Form_Settings'];
    const settingsRows = await settingsSheet.getRows();
    if (settingsRows.length === 0) {
      console.log('Seeding default Form_Settings...');
      const defaultSettings = [
        { Setting_Key: 'Form_Open', Setting_Value: 'Yes', Last_Updated_By: 'System', Last_Updated_At: getISTTimestamp() },
        { Setting_Key: 'Deadline_Date', Setting_Value: '2026-12-31', Last_Updated_By: 'System', Last_Updated_At: getISTTimestamp() },
        { Setting_Key: 'Deadline_Time', Setting_Value: '23:59', Last_Updated_By: 'System', Last_Updated_At: getISTTimestamp() },
        { Setting_Key: 'Accept_After_Deadline', Setting_Value: 'No', Last_Updated_By: 'System', Last_Updated_At: getISTTimestamp() },
        { Setting_Key: 'Publish_Final_Results', Setting_Value: 'No', Last_Updated_By: 'System', Last_Updated_At: getISTTimestamp() }
      ];
      await writeQueue.enqueue(() => settingsSheet.addRows(defaultSettings), 'seedFormSettings');
    }

    // Seed default specialisations if empty
    const specSheet = doc.sheetsByTitle['Specialisations'];
    const specRows = await specSheet.getRows();
    if (specRows.length === 0) {
      console.log('Seeding default Specialisations...');
      const defaultSpecs = [
        { Name: 'Consulting', Description: 'Strategy and operations consulting', Created_At: getISTTimestamp() },
        { Name: 'HR', Description: 'Human resource management', Created_At: getISTTimestamp() },
        { Name: 'Marketing', Description: 'Digital marketing, sales, brand management', Created_At: getISTTimestamp() },
        { Name: 'Finance', Description: 'Corporate finance, investment banking', Created_At: getISTTimestamp() },
        { Name: 'Sales', Description: 'Business development and sales engineering', Created_At: getISTTimestamp() }
      ];
      await writeQueue.enqueue(() => specSheet.addRows(defaultSpecs), 'seedSpecialisations');
    }

    console.log('✅ Google Sheets initialized successfully.');
  } catch (error) {
    console.error('❌ Failed to initialize Google Sheets:', error);
    throw error;
  }
}

// ─── USER ACCOUNTS ────────────────────────────────────────────────────────────

export async function findUserByEmail(email: string): Promise<any | null> {
  const normalizedEmail = email.toLowerCase().trim();
  const cached = usersCache.get(normalizedEmail);
  if (cached) return cached;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['User_Accounts'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Email')?.toLowerCase().trim() === normalizedEmail);
  if (!row) return null;

  const user = {
    userId: row.get('User_ID'),
    email: row.get('Email'),
    passwordHash: row.get('Password_Hash'),
    role: row.get('Role'),
    displayName: row.get('Display_Name'),
    emailVerified: row.get('Email_Verified') === 'TRUE' || row.get('Email_Verified') === 'true',
    accountStatus: row.get('Account_Status'),
    lastLogin: row.get('Last_Login'),
    createdAt: row.get('Created_At')
  };

  Object.defineProperty(user, '_row', {
    value: row,
    enumerable: false,
    writable: true,
    configurable: true
  });

  usersCache.set(normalizedEmail, user);
  return user;
}

export async function createUserAccount(data: {
  userId: string;
  email: string;
  passwordHash: string;
  role: string;
  displayName: string;
  emailVerified: boolean;
  accountStatus: string;
}): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['User_Accounts'];
  
  const newRow = {
    User_ID: data.userId,
    Email: data.email.toLowerCase().trim(),
    Password_Hash: data.passwordHash,
    Role: data.role,
    Display_Name: data.displayName,
    Email_Verified: data.emailVerified ? 'TRUE' : 'FALSE',
    Account_Status: data.accountStatus,
    Last_Login: '',
    Created_At: getISTTimestamp()
  };

  await writeQueue.enqueue(() => sheet.addRow(newRow), 'createUserAccount');
  usersCache.delete(data.email.toLowerCase().trim());
}

export async function updateUserLogin(email: string): Promise<void> {
  const user = await findUserByEmail(email);
  if (user && user._row) {
    user._row.set('Last_Login', getISTTimestamp());
    await writeQueue.enqueue(() => user._row.save(), 'updateUserLogin');
    usersCache.delete(email.toLowerCase().trim());
  }
}

export async function updatePassword(userId: string, newHash: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['User_Accounts'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('User_ID') === userId);
  if (row) {
    row.set('Password_Hash', newHash);
    await writeQueue.enqueue(() => row.save(), 'updatePassword');
    usersCache.clear(); // Clear all user cache
  } else {
    throw new Error('User not found to update password.');
  }
}

export async function markEmailVerified(userId: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['User_Accounts'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('User_ID') === userId);
  if (row) {
    row.set('Email_Verified', 'TRUE');
    row.set('Account_Status', 'active');
    await writeQueue.enqueue(() => row.save(), 'markEmailVerified');
    usersCache.clear();
  }
}

// ─── STUDENTS ──────────────────────────────────────────────────────────────────

export async function findStudentByEmail(email: string): Promise<any | null> {
  const normalizedEmail = email.toLowerCase().trim();
  const cached = studentsCache.get(normalizedEmail);
  if (cached) return cached;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Students'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Email')?.toLowerCase().trim() === normalizedEmail);
  if (!row) return null;

  const facultyMap = await getFacultyMasterMap();
  const student = rowToStudent(row, facultyMap);
  studentsCache.set(normalizedEmail, student);
  return student;
}

export async function findStudentById(id: string): Promise<any | null> {
  const cached = studentByIdCache.get(id);
  if (cached) return cached;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Students'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === id);
  if (!row) return null;

  const facultyMap = await getFacultyMasterMap();
  const student = rowToStudent(row, facultyMap);
  studentByIdCache.set(id, student);
  return student;
}

export async function getFacultyMasterMap(): Promise<Map<string, {name: string, email: string}>> {
  const cached = facultyMasterCache.get('all');
  if (cached) return cached;
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Faculty_Master'];
  const rows = await sheet.getRows();
  const map = new Map<string, {name: string, email: string}>();
  for (const r of rows) {
    map.set(r.get('Faculty_ID'), {
      name: r.get('Faculty_Name'),
      email: r.get('Faculty_Email')
    });
  }
  facultyMasterCache.set('all', map);
  return map;
}

function rowToStudent(row: any, facultyMap?: Map<string, {name: string, email: string}>) {
  return {
    studentId: row.get('Student_ID'),
    name: row.get('Name'),
    rollNo: row.get('Roll_No'),
    email: row.get('Email'),
    mobile: row.get('Mobile'),
    program: row.get('Program'),
    admissionYear: row.get('Admission_Year'),
    section: row.get('Section'),
    specialisation: row.get('Specialisation'),
    company: row.get('Company'),
    designation: row.get('Designation'),
    sourceOfInternship: row.get('Source_Of_Internship'),
    offerLetterUrl: row.get('Offer_Letter_URL'),
    startDate: row.get('Start_Date'),
    endDate: row.get('End_Date'),
    reportingFrequency: row.get('Reporting_Frequency'),
    registrationStatus: row.get('Registration_Status'),
    assignedFacultyId: row.get('Assigned_Faculty_ID'),
    assignedFacultyName: facultyMap?.get(row.get('Assigned_Faculty_ID'))?.name || '',
    assignedFacultyEmail: facultyMap?.get(row.get('Assigned_Faculty_ID'))?.email || '',
    submittedAfterDeadline: row.get('Submitted_After_Deadline') === 'TRUE' || row.get('Submitted_After_Deadline') === 'true' || row.get('Submitted_After_Deadline') === 'Yes',
    createdAt: row.get('Created_At'),
    updatedAt: row.get('Updated_At'),
    finalSignOff: (row.get('Final_Sign_Off') === 'completed' || row.get('Final_Sign_Off') === 'Completed' || row.get('Final_Sign_Off') === 'Approved') ? 'completed' : 'pending',
    sourceOfInternship: row.get('Source_Of_Internship'),
    selfDeclaration: row.get('Self_Declaration') === 'TRUE' || row.get('Self_Declaration') === 'true'
  };
}

export async function createStudent(data: any): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Students'];
  
  const newRow = {
    Student_ID: data.studentId,
    Name: data.name,
    Roll_No: data.rollNo,
    Email: data.email.toLowerCase().trim(),
    Mobile: data.mobile,
    Program: data.program,
    Admission_Year: data.admissionYear,
    Section: data.section,
    Specialisation: data.specialisation,
    Company: data.company,
    Designation: data.designation,
    Offer_Letter_URL: data.offerLetterUrl,
    Start_Date: data.startDate,
    End_Date: data.endDate,
    Reporting_Frequency: data.reportingFrequency,
    Registration_Status: data.registrationStatus || 'Review_Pending',
    Assigned_Faculty_ID: data.assignedFacultyId || '',
    Submitted_After_Deadline: data.submittedAfterDeadline ? 'Yes' : 'No',
    Created_At: getISTTimestamp(),
    Updated_At: getISTTimestamp(),
    Final_Sign_Off: data.finalSignOff || 'pending',
    Source_Of_Internship: data.sourceOfInternship || '',
    Self_Declaration: data.selfDeclaration ? 'TRUE' : 'FALSE'
  };

  await writeQueue.enqueue(() => sheet.addRow(newRow), 'createStudent');
  studentsCache.delete(data.email.toLowerCase().trim());
  studentByIdCache.delete(data.studentId);
}

export async function registerStudentAtomic(data: {
  studentId: string;
  name: string;
  rollNo: string;
  email: string;
  mobile: string;
  program: string;
  admissionYear: string;
  section: string;
  specialisation: string;
  company: string;
  designation: string;
  offerLetterUrl: string;
  startDate: string;
  endDate: string;
  reportingFrequency: string;
  registrationStatus?: string;
  submittedAfterDeadline: boolean;
  finalSignOff?: string;
  sourceOfInternship: string;
  selfDeclaration: boolean;
  
  managerName?: string;
  managerDesignation?: string;
  managerEmail?: string;
  managerPhone?: string;
  detailsProvided: boolean;
  
  hrName?: string;
  hrEmail?: string;
  hrPhone?: string;
  
  passwordHash: string;
}): Promise<void> {
  const doc = await getDoc();
  
  await writeQueue.enqueue(async () => {
    const studentsSheet = doc.sheetsByTitle['Students'];
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    
    // Check duplicates inside the queue!
    const studentRows = await studentsSheet.getRows();
    const existingRoll = studentRows.find(
      r => r.get('Roll_No')?.toLowerCase().trim() === data.rollNo.toLowerCase().trim()
    );
    if (existingRoll) {
      const err = new Error('Roll number is already registered.');
      (err as any).code = 'DUPLICATE_ROLL';
      throw err;
    }

    const userRows = await usersSheet.getRows();
    const existingUser = userRows.find(
      r => r.get('Email')?.toLowerCase().trim() === data.email.toLowerCase().trim()
    );
    if (existingUser) {
      const err = new Error('Email address is already registered.');
      (err as any).code = 'DUPLICATE_EMAIL';
      throw err;
    }

    // 1. Insert Student Row
    await studentsSheet.addRow({
      Student_ID: data.studentId,
      Name: data.name,
      Roll_No: data.rollNo,
      Email: data.email.toLowerCase().trim(),
      Mobile: data.mobile,
      Program: data.program,
      Admission_Year: data.admissionYear,
      Section: data.section,
      Specialisation: data.specialisation,
      Company: data.company,
      Designation: data.designation,
      Offer_Letter_URL: data.offerLetterUrl,
      Start_Date: data.startDate,
      End_Date: data.endDate,
      Reporting_Frequency: data.reportingFrequency,
      Registration_Status: data.registrationStatus || 'Review_Pending',
      Assigned_Faculty_ID: '',
      Submitted_After_Deadline: data.submittedAfterDeadline ? 'Yes' : 'No',
      Created_At: getISTTimestamp(),
      Updated_At: getISTTimestamp(),
      Final_Sign_Off: data.finalSignOff || 'pending',
      Source_Of_Internship: data.sourceOfInternship,
      Self_Declaration: data.selfDeclaration ? 'TRUE' : 'FALSE'
    });

    // 2. Insert Manager Details Row
    const managerSheet = doc.sheetsByTitle['Manager_Details'];
    await managerSheet.addRow({
      Student_ID: data.studentId,
      Manager_Name: data.managerName || '',
      Manager_Designation: data.managerDesignation || '',
      Manager_Email: (data.managerEmail || '').toLowerCase().trim(),
      Manager_Phone: data.managerPhone || '',
      Details_Provided: data.detailsProvided ? 'TRUE' : 'FALSE',
      Updated_By: 'Student',
      Updated_At: getISTTimestamp()
    });

    // 3. Insert HR Details Row
    const hrSheet = doc.sheetsByTitle['HR_Details'];
    await hrSheet.addRow({
      Student_ID: data.studentId,
      HR_Name: data.hrName || '',
      HR_Email: (data.hrEmail || '').toLowerCase().trim(),
      HR_Phone: data.hrPhone || '',
      Created_At: getISTTimestamp()
    });

    // 4. Insert User Account Row
    await usersSheet.addRow({
      User_ID: data.studentId,
      Email: data.email.toLowerCase().trim(),
      Password_Hash: data.passwordHash,
      Role: 'student',
      Display_Name: data.name,
      Email_Verified: 'FALSE',
      Account_Status: 'pending_verification',
      Last_Login: '',
      Created_At: getISTTimestamp()
    });

  }, 'registerStudentAtomic');

  // Invalidate caches
  studentsCache.delete(data.email.toLowerCase().trim());
  usersCache.delete(data.email.toLowerCase().trim());
  studentByIdCache.delete(data.studentId);
}

export async function updateStudentField(studentId: string, field: string, value: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Students'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === studentId);
  if (row) {
    row.set(field, value);
    row.set('Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => row.save(), 'updateStudentField');
    studentsCache.clear(); // Invalidate
    studentByIdCache.clear();
  }
}

// ─── MANAGER DETAILS ──────────────────────────────────────────────────────────

export async function createManagerDetails(data: any): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Manager_Details'];
  await writeQueue.enqueue(() => sheet.addRow({
    Student_ID: data.studentId,
    Manager_Name: data.managerName || '',
    Manager_Designation: data.managerDesignation || '',
    Manager_Email: (data.managerEmail || '').toLowerCase().trim(),
    Manager_Phone: data.managerPhone || '',
    Details_Provided: data.detailsProvided ? 'TRUE' : 'FALSE',
    Updated_By: data.updatedBy || 'Student',
    Updated_At: getISTTimestamp()
  }), 'createManagerDetails');
}

export async function findManagerDetails(studentId: string): Promise<any | null> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Manager_Details'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === studentId);
  if (!row) return null;
  return {
    studentId: row.get('Student_ID'),
    managerName: row.get('Manager_Name'),
    managerDesignation: row.get('Manager_Designation'),
    managerEmail: row.get('Manager_Email'),
    managerPhone: row.get('Manager_Phone'),
    detailsProvided: row.get('Details_Provided') === 'TRUE' || row.get('Details_Provided') === 'true',
    updatedBy: row.get('Updated_By'),
    updatedAt: row.get('Updated_At')
  };
}

// ─── HR DETAILS ────────────────────────────────────────────────────────────────

export async function createHRDetails(data: any): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['HR_Details'];
  await writeQueue.enqueue(() => sheet.addRow({
    Student_ID: data.studentId,
    HR_Name: data.hrName || '',
    HR_Email: (data.hrEmail || '').toLowerCase().trim(),
    HR_Phone: data.hrPhone || '',
    Created_At: getISTTimestamp()
  }), 'createHRDetails');
}

export async function findHRDetails(studentId: string): Promise<any | null> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['HR_Details'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === studentId);
  if (!row) return null;
  return {
    studentId: row.get('Student_ID'),
    hrName: row.get('HR_Name'),
    hrEmail: row.get('HR_Email'),
    hrPhone: row.get('HR_Phone'),
    createdAt: row.get('Created_At')
  };
}

// ─── VERIFICATION STATUS ──────────────────────────────────────────────────────

export async function getVerificationStatus(studentId: string): Promise<any | null> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Verification_Status'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === studentId);
  if (!row) return null;
  let rejectedFields: string[] = [];
  try {
    rejectedFields = JSON.parse(row.get('Rejected_Fields') || '[]');
  } catch (e) {
    console.warn(`⚠️ Failed to parse Rejected_Fields for student ${studentId}:`, e);
  }

  return {
    verificationId: row.get('Verification_ID'),
    studentId: row.get('Student_ID'),
    facultyId: row.get('Faculty_ID'),
    status: row.get('Status'),
    rejectedFields,
    rejectionComments: row.get('Rejection_Comments'),
    reviewedAt: row.get('Reviewed_At'),
    resubmittedAt: row.get('Resubmitted_At')
  };
}

export async function updateVerificationStatus(data: {
  studentId: string;
  facultyId: string;
  status: string;
  rejectedFields: string[];
  rejectionComments: string;
}): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Verification_Status'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Student_ID') === data.studentId);
  if (row) {
    row.set('Status', data.status);
    row.set('Rejected_Fields', JSON.stringify(data.rejectedFields));
    row.set('Rejection_Comments', data.rejectionComments);
    row.set('Reviewed_At', getISTTimestamp());
    row.set('Faculty_ID', data.facultyId);
    await writeQueue.enqueue(() => row.save(), 'updateVerificationStatusSave');
  } else {
    await writeQueue.enqueue(() => sheet.addRow({
      Verification_ID: crypto.randomUUID(),
      Student_ID: data.studentId,
      Faculty_ID: data.facultyId,
      Status: data.status,
      Rejected_Fields: JSON.stringify(data.rejectedFields),
      Rejection_Comments: data.rejectionComments,
      Reviewed_At: getISTTimestamp(),
      Resubmitted_At: ''
    }), 'updateVerificationStatusAdd');
  }
}

// ─── FORM SETTINGS ─────────────────────────────────────────────────────────────

export async function getFormSettings(): Promise<Record<string, string>> {
  const cached = settingsCache.get('all');
  if (cached) return cached;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Form_Settings'];
  const rows = await sheet.getRows();
  const settings: Record<string, string> = {};
  for (const r of rows) {
    const key = r.get('Setting_Key');
    if (key) {
      settings[key] = r.get('Setting_Value');
    }
  }

  settingsCache.set('all', settings);
  return settings;
}

export async function updateFormSetting(key: string, value: string, updatedBy: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Form_Settings'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Setting_Key') === key);
  if (row) {
    row.set('Setting_Value', value);
    row.set('Last_Updated_By', updatedBy);
    row.set('Last_Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => row.save(), 'updateFormSettingSave');
  } else {
    await writeQueue.enqueue(() => sheet.addRow({
      Setting_Key: key,
      Setting_Value: value,
      Last_Updated_By: updatedBy,
      Last_Updated_At: getISTTimestamp()
    }), 'updateFormSettingAdd');
  }
  settingsCache.clear();
}

// ─── SPECIALISATIONS ───────────────────────────────────────────────────────────

export async function getSpecialisations(): Promise<any[]> {
  const cached = specialisationsCache.get('all');
  if (cached) return cached;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Specialisations'];
  const rows = await sheet.getRows();
  const list = rows.map(r => ({
    name: r.get('Name'),
    description: r.get('Description'),
    createdAt: r.get('Created_At')
  }));

  specialisationsCache.set('all', list);
  return list;
}

export async function addSpecialisation(name: string, description: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Specialisations'];
  await writeQueue.enqueue(() => sheet.addRow({
    Name: name,
    Description: description || '',
    Created_At: getISTTimestamp()
  }), 'addSpecialisation');
  specialisationsCache.clear();
}

export async function deleteSpecialisation(name: string): Promise<boolean> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Specialisations'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Name')?.toLowerCase().trim() === name.toLowerCase().trim());
  if (!row) return false;
  await writeQueue.enqueue(() => row.delete(), 'deleteSpecialisation');
  specialisationsCache.clear();
  return true;
}

// ─── EMAIL VERIFICATION / PASSWORD RESET TOKENS ─────────────────────────────────

export async function storeVerificationToken(token: string, userId: string, email: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Email_Verification'];
  const expiresAt = new Date(Date.now() + 24 * 3600000); // 24 hours
  await writeQueue.enqueue(() => sheet.addRow({
    Token: token,
    User_ID: userId,
    Email: email.toLowerCase().trim(),
    Expires_At: expiresAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    Used: 'FALSE',
    Created_At: getISTTimestamp()
  }), 'storeVerificationToken');
}

export async function verifyEmailToken(token: string): Promise<string | null> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Email_Verification'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Token') === token && r.get('Used') !== 'TRUE');
  if (!row) return null;

  const expiresAt = new Date(row.get('Expires_At'));
  if (expiresAt.getTime() < Date.now()) return null; // Expired

  row.set('Used', 'TRUE');
  await writeQueue.enqueue(() => row.save(), 'verifyEmailToken');
  return row.get('User_ID');
}

export async function storePasswordResetToken(token: string, userId: string, email: string): Promise<void> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Password_Reset'];
  const expiresAt = new Date(Date.now() + 3600000); // 1 hour
  await writeQueue.enqueue(() => sheet.addRow({
    Token: token,
    User_ID: userId,
    Email: email.toLowerCase().trim(),
    Expires_At: expiresAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    Used: 'FALSE',
    Created_At: getISTTimestamp()
  }), 'storePasswordResetToken');
}

export async function verifyPasswordResetToken(token: string): Promise<string | null> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Password_Reset'];
  const rows = await sheet.getRows();
  const row = rows.find(r => r.get('Token') === token && r.get('Used') !== 'TRUE');
  if (!row) return null;

  const expiresAt = new Date(row.get('Expires_At'));
  if (expiresAt.getTime() < Date.now()) return null; // Expired

  row.set('Used', 'TRUE');
  await writeQueue.enqueue(() => row.save(), 'verifyPasswordResetToken');
  return row.get('User_ID');
}

// ─── TASK LOG & PERFORMANCE REVIEW ──────────────────────────────────────────────

export async function getStudentReports(studentId: string): Promise<{ taskLogs: any[]; reviews: any[]; finalEvaluations: any[] }> {
  const doc = await getDoc();
  
  const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
  const tasksRows = await tasksSheet.getRows();
  const taskLogs = tasksRows
    .filter(r => r.get('Student_ID') === studentId)
    .map(r => ({
      logId: r.get('Log_ID'),
      studentId: r.get('Student_ID'),
      reportNumber: parseInt(r.get('Report_Number')),
      dateRange: r.get('Date_Range'),
      taskDetails: r.get('Task_Details'),
      managerName: r.get('Manager_Name'),
      managerEmail: r.get('Manager_Email'),
      companyName: r.get('Company_Name'),
      submittedAt: r.get('Submitted_At')
    }));

  const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
  const reviewsRows = await reviewsSheet.getRows();
  const reviews = reviewsRows
    .filter(r => r.get('Student_ID') === studentId)
    .map(r => ({
      reviewId: r.get('Review_ID'),
      studentId: r.get('Student_ID'),
      reportNumber: parseInt(r.get('Report_Number')),
      dateRange: r.get('Date_Range'),
      reviewDetails: r.get('Review_Details'),
      q1OverallPerformance: parseInt(r.get('Q1_Overall_Performance')),
      q2LikelyToHire: parseInt(r.get('Q2_Likely_To_Hire')),
      q3AreasOfImprovement: r.get('Q3_Areas_Of_Improvement'),
      managerName: r.get('Manager_Name'),
      managerEmail: r.get('Manager_Email'),
      submittedAt: r.get('Submitted_At')
    }));

  const finalEvalsSheet = doc.sheetsByTitle['Final_Evaluations'];
  const finalEvalsRows = await finalEvalsSheet.getRows();
  const finalEvaluations = finalEvalsRows
    .filter(r => r.get('Student_ID') === studentId)
    .map(r => ({
      evaluationId: r.get('Evaluation_ID'),
      studentId: r.get('Student_ID'),
      facultyId: r.get('Faculty_ID'),
      fileUrl: r.get('File_URL'),
      attemptNumber: parseInt(r.get('Attempt_Number')),
      status: r.get('Status'),
      marks: r.get('Marks'),
      feedback: r.get('Feedback'),
      submittedAt: r.get('Submitted_At'),
      reviewedAt: r.get('Reviewed_At')
    }));

  return { taskLogs, reviews, finalEvaluations };
}

// ─── ADMIN PAGINATED LISTS ─────────────────────────────────────────────────────

export async function getAllStudents(page = 1, limit = 25, filters?: any): Promise<any> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle['Students'];
  const rows = await sheet.getRows();
  const facultyMap = await getFacultyMasterMap();
  let students = rows.map(r => rowToStudent(r, facultyMap));

  // Apply filters in memory (extremely fast on cached rows!)
  if (filters) {
    if (filters.program) {
      students = students.filter(s => s.program === filters.program);
    }
    if (filters.status) {
      students = students.filter(s => s.registrationStatus === filters.status);
    }
    if (filters.specialisation) {
      students = students.filter(s => s.specialisation === filters.specialisation);
    }
    if (filters.signOff) {
      students = students.filter(s => s.finalSignOff === filters.signOff);
    }
    if (filters.source) {
      students = students.filter(s => s.sourceOfInternship === filters.source);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      students = students.filter(s => 
        s.name.toLowerCase().includes(q) || 
        s.email.toLowerCase().includes(q) || 
        s.rollNo.toLowerCase().includes(q)
      );
    }
  }

  const total = students.length;
  const totalPages = Math.ceil(total / limit);
  const offset = (page - 1) * limit;
  const paginatedData = students.slice(offset, offset + limit);

  return {
    data: paginatedData,
    total,
    page,
    totalPages
  };
}

export async function queueEmail(to: string, subject: string, htmlBody: string): Promise<boolean> {
  try {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Email_Queue'];
    if (!sheet) {
      console.warn('⚠️ Email_Queue sheet tab not found. Dropped email.');
      return false;
    }
    await writeQueue.enqueue(() => sheet.addRow({
      Queue_ID: crypto.randomUUID(),
      To: to,
      Subject: subject,
      Body: htmlBody,
      Status: 'Pending',
      Error_Message: '',
      Created_At: getISTTimestamp(),
      Processed_At: ''
    }), 'queueEmail');
    console.log(`✉️ Email queued in Google Sheets for [${to}]: ${subject}`);
    return true;
  } catch (error) {
    console.error('❌ Failed to queue email in Google Sheets:', error);
    return false;
  }
}
