/**
 * db.service.ts — Primary data-access layer backed by Supabase PostgreSQL via Prisma.
 *
 * Every public function signature mirrors the old sheets.service.ts so that
 * route files can swap imports with zero logic changes.
 *
 * After each successful write, a background job is queued to mirror the data
 * to Google Sheets for reporting / visualisation (see sheets-sync.service.ts).
 */

// server/services/db.service.ts

// server/services/db.service.ts

// server/services/db.service.ts
import { PrismaClient } from '@prisma/client';
import { syncToSheet } from './sheets-sync.service';


// Prisma 6 bina kisi bakchodi ke .env se URL utha lega
const prisma = new PrismaClient();

export { prisma };
// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getISTTimestamp(): string {
  return new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
}

export function isGoogleSheetsConfigured(): boolean {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;
  const sheetId = process.env.GOOGLE_SHEET_ID;
  return !!(email && key && sheetId);
}

// Cache-clear stubs (no-op now — Prisma always queries live DB)
export function clearUsersCache(): void { /* no-op */ }

// ─── INITIALISE (seed defaults) ───────────────────────────────────────────────

export async function initializeSheets(): Promise<void> {
  try {
    // Seed Form_Settings if empty
    const settingsCount = await prisma.formSetting.count();
    if (settingsCount === 0) {
      console.log('Seeding default Form_Settings...');
      await prisma.formSetting.createMany({
        data: [
          { settingKey: 'Form_Open', settingValue: 'Yes', lastUpdatedBy: 'System' },
          { settingKey: 'Deadline_Date', settingValue: '2026-12-31', lastUpdatedBy: 'System' },
          { settingKey: 'Deadline_Time', settingValue: '23:59', lastUpdatedBy: 'System' },
          { settingKey: 'Accept_After_Deadline', settingValue: 'No', lastUpdatedBy: 'System' },
          { settingKey: 'Publish_Final_Results', settingValue: 'No', lastUpdatedBy: 'System' }
        ]
      });
    }

    // Seed Specialisations if empty
    const specCount = await prisma.specialisation.count();
    if (specCount === 0) {
      console.log('Seeding default Specialisations...');
      await prisma.specialisation.createMany({
        data: [
          { name: 'Consulting', description: 'Strategy and operations consulting' },
          { name: 'HR', description: 'Human resource management' },
          { name: 'Marketing', description: 'Digital marketing, sales, brand management' },
          { name: 'Finance', description: 'Corporate finance, investment banking' },
          { name: 'Sales', description: 'Business development and sales engineering' }
        ]
      });
    }

    console.log('✅ Database initialized successfully (Supabase PostgreSQL).');
  } catch (error) {
    console.error('❌ Failed to initialize database:', error);
    throw error;
  }
}

// ─── USER ACCOUNTS ────────────────────────────────────────────────────────────

export async function findUserByEmail(email: string): Promise<any | null> {
  const normalizedEmail = email.toLowerCase().trim();
  const row = await prisma.userAccount.findUnique({ where: { email: normalizedEmail } });
  if (!row) return null;
  return {
    userId: row.userId,
    email: row.email,
    passwordHash: row.passwordHash,
    role: row.role,
    displayName: row.displayName,
    emailVerified: row.emailVerified,
    accountStatus: row.accountStatus,
    lastLogin: row.lastLogin ? row.lastLogin.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : '',
    createdAt: row.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })
  };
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
  const row = await prisma.userAccount.create({
    data: {
      userId: data.userId,
      email: data.email.toLowerCase().trim(),
      passwordHash: data.passwordHash,
      role: data.role,
      displayName: data.displayName,
      emailVerified: data.emailVerified,
      accountStatus: data.accountStatus
    }
  });
  syncToSheet('User_Accounts', {
    User_ID: row.userId, Email: row.email, Password_Hash: row.passwordHash,
    Role: row.role, Display_Name: row.displayName,
    Email_Verified: row.emailVerified ? 'TRUE' : 'FALSE',
    Account_Status: row.accountStatus, Last_Login: '', Created_At: getISTTimestamp()
  }, 'User_ID', row.userId);
}

export async function updateUserLogin(email: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();
  await prisma.userAccount.update({
    where: { email: normalizedEmail },
    data: { lastLogin: now }
  });
  syncToSheet('User_Accounts', {
    Last_Login: now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })
  }, 'Email', normalizedEmail, true);
}

export async function updatePassword(userId: string, newHash: string): Promise<void> {
  const row = await prisma.userAccount.findFirst({ where: { userId } });
  if (!row) throw new Error('User not found to update password.');
  await prisma.userAccount.update({
    where: { userId },
    data: { passwordHash: newHash }
  });
  syncToSheet('User_Accounts', { Password_Hash: newHash }, 'User_ID', userId, true);
}

export async function markEmailVerified(userId: string): Promise<void> {
  await prisma.userAccount.update({
    where: { userId },
    data: { emailVerified: true, accountStatus: 'active' }
  });
  syncToSheet('User_Accounts', {
    Email_Verified: 'TRUE', Account_Status: 'active'
  }, 'User_ID', userId, true);
}

// ─── STUDENTS ─────────────────────────────────────────────────────────────────

export async function getFacultyMasterMap(): Promise<Map<string, {name: string, email: string}>> {
  const rows = await prisma.facultyMaster.findMany();
  const map = new Map<string, {name: string, email: string}>();
  for (const r of rows) {
    map.set(r.facultyId, { name: r.facultyName, email: r.facultyEmail });
  }
  return map;
}

function dbStudentToApi(row: any, facultyMap?: Map<string, {name: string, email: string}>) {
  return {
    studentId: row.studentId,
    name: row.name,
    rollNo: row.rollNo,
    email: row.email,
    mobile: row.mobile,
    program: row.program,
    admissionYear: row.admissionYear,
    section: row.section,
    specialisation: row.specialisation,
    company: row.company,
    designation: row.designation,
    sourceOfInternship: row.sourceOfInternship,
    offerLetterUrl: row.offerLetterUrl,
    startDate: row.startDate,
    endDate: row.endDate,
    reportingFrequency: row.reportingFrequency,
    registrationStatus: row.registrationStatus,
    assignedFacultyId: row.assignedFacultyId,
    assignedFacultyName: facultyMap?.get(row.assignedFacultyId)?.name || '',
    assignedFacultyEmail: facultyMap?.get(row.assignedFacultyId)?.email || '',
    submittedAfterDeadline: row.submittedAfterDeadline,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : row.createdAt,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : row.updatedAt,
    finalSignOff: (row.finalSignOff === 'completed' || row.finalSignOff === 'Completed' || row.finalSignOff === 'Approved') ? 'completed' : 'pending',
    selfDeclaration: row.selfDeclaration
  };
}

export async function findStudentByEmail(email: string): Promise<any | null> {
  const normalizedEmail = email.toLowerCase().trim();
  const row = await prisma.student.findUnique({ where: { email: normalizedEmail } });
  if (!row) return null;
  const facultyMap = await getFacultyMasterMap();
  return dbStudentToApi(row, facultyMap);
}

export async function findStudentById(id: string): Promise<any | null> {
  const row = await prisma.student.findUnique({ where: { studentId: id } });
  if (!row) return null;
  const facultyMap = await getFacultyMasterMap();
  return dbStudentToApi(row, facultyMap);
}

export async function createStudent(data: any): Promise<void> {
  const row = await prisma.student.create({
    data: {
      studentId: data.studentId,
      name: data.name,
      rollNo: data.rollNo,
      email: data.email.toLowerCase().trim(),
      mobile: data.mobile,
      program: data.program,
      admissionYear: data.admissionYear,
      section: data.section,
      specialisation: data.specialisation,
      company: data.company,
      designation: data.designation,
      offerLetterUrl: data.offerLetterUrl || '',
      startDate: data.startDate,
      endDate: data.endDate,
      reportingFrequency: data.reportingFrequency,
      registrationStatus: data.registrationStatus || 'Review_Pending',
      assignedFacultyId: data.assignedFacultyId || '',
      submittedAfterDeadline: !!data.submittedAfterDeadline,
      finalSignOff: data.finalSignOff || 'pending',
      sourceOfInternship: data.sourceOfInternship || '',
      selfDeclaration: !!data.selfDeclaration
    }
  });
  syncToSheet('Students', {
    Student_ID: row.studentId, Name: row.name, Roll_No: row.rollNo,
    Email: row.email, Mobile: row.mobile, Program: row.program,
    Admission_Year: row.admissionYear, Section: row.section,
    Specialisation: row.specialisation, Company: row.company,
    Designation: row.designation, Offer_Letter_URL: row.offerLetterUrl,
    Start_Date: row.startDate, End_Date: row.endDate,
    Reporting_Frequency: row.reportingFrequency,
    Registration_Status: row.registrationStatus,
    Assigned_Faculty_ID: row.assignedFacultyId,
    Submitted_After_Deadline: row.submittedAfterDeadline ? 'Yes' : 'No',
    Created_At: getISTTimestamp(), Updated_At: getISTTimestamp(),
    Final_Sign_Off: row.finalSignOff,
    Source_Of_Internship: row.sourceOfInternship,
    Self_Declaration: row.selfDeclaration ? 'TRUE' : 'FALSE'
  }, 'Student_ID', row.studentId);
}

export async function registerStudentAtomic(data: {
  studentId: string; name: string; rollNo: string; email: string;
  mobile: string; program: string; admissionYear: string; section: string;
  specialisation: string; company: string; designation: string;
  offerLetterUrl: string; startDate: string; endDate: string;
  reportingFrequency: string; registrationStatus?: string;
  submittedAfterDeadline: boolean; finalSignOff?: string;
  sourceOfInternship: string; selfDeclaration: boolean;
  managerName?: string; managerDesignation?: string;
  managerEmail?: string; managerPhone?: string; detailsProvided: boolean;
  hrName?: string; hrEmail?: string; hrPhone?: string;
  passwordHash: string;
}): Promise<void> {
  // Check duplicates
  const existingRoll = await prisma.student.findUnique({ where: { rollNo: data.rollNo.toLowerCase().trim() } });
  if (existingRoll) {
    const err = new Error('Roll number is already registered.');
    (err as any).code = 'DUPLICATE_ROLL';
    throw err;
  }
  const existingUser = await prisma.userAccount.findUnique({ where: { email: data.email.toLowerCase().trim() } });
  if (existingUser) {
    const err = new Error('Email address is already registered.');
    (err as any).code = 'DUPLICATE_EMAIL';
    throw err;
  }

  // Use transaction
  await prisma.$transaction(async (tx) => {
    // 1. Student
    await tx.student.create({
      data: {
        studentId: data.studentId, name: data.name, rollNo: data.rollNo,
        email: data.email.toLowerCase().trim(), mobile: data.mobile,
        program: data.program, admissionYear: data.admissionYear,
        section: data.section, specialisation: data.specialisation,
        company: data.company, designation: data.designation,
        offerLetterUrl: data.offerLetterUrl, startDate: data.startDate,
        endDate: data.endDate, reportingFrequency: data.reportingFrequency,
        registrationStatus: data.registrationStatus || 'Review_Pending',
        submittedAfterDeadline: data.submittedAfterDeadline,
        finalSignOff: data.finalSignOff || 'pending',
        sourceOfInternship: data.sourceOfInternship,
        selfDeclaration: data.selfDeclaration
      }
    });
    // 2. Manager Details
    await tx.managerDetail.create({
      data: {
        studentId: data.studentId,
        managerName: data.managerName || '',
        managerDesignation: data.managerDesignation || '',
        managerEmail: (data.managerEmail || '').toLowerCase().trim(),
        managerPhone: data.managerPhone || '',
        detailsProvided: data.detailsProvided,
        updatedBy: 'Student'
      }
    });
    // 3. HR Details
    await tx.hRDetail.create({
      data: {
        studentId: data.studentId,
        hrName: data.hrName || '',
        hrEmail: (data.hrEmail || '').toLowerCase().trim(),
        hrPhone: data.hrPhone || ''
      }
    });
    // 4. User Account
    await tx.userAccount.create({
      data: {
        userId: data.studentId,
        email: data.email.toLowerCase().trim(),
        passwordHash: data.passwordHash,
        role: 'student',
        displayName: data.name,
        emailVerified: false,
        accountStatus: 'pending_verification'
      }
    });
  });

  // Background sync to Sheets
  const ts = getISTTimestamp();
  syncToSheet('Students', {
    Student_ID: data.studentId, Name: data.name, Roll_No: data.rollNo,
    Email: data.email.toLowerCase().trim(), Mobile: data.mobile,
    Program: data.program, Admission_Year: data.admissionYear,
    Section: data.section, Specialisation: data.specialisation,
    Company: data.company, Designation: data.designation,
    Offer_Letter_URL: data.offerLetterUrl, Start_Date: data.startDate,
    End_Date: data.endDate, Reporting_Frequency: data.reportingFrequency,
    Registration_Status: data.registrationStatus || 'Review_Pending',
    Assigned_Faculty_ID: '', Submitted_After_Deadline: data.submittedAfterDeadline ? 'Yes' : 'No',
    Created_At: ts, Updated_At: ts, Final_Sign_Off: data.finalSignOff || 'pending',
    Source_Of_Internship: data.sourceOfInternship, Self_Declaration: data.selfDeclaration ? 'TRUE' : 'FALSE'
  }, 'Student_ID', data.studentId);
  syncToSheet('Manager_Details', {
    Student_ID: data.studentId, Manager_Name: data.managerName || '',
    Manager_Designation: data.managerDesignation || '',
    Manager_Email: (data.managerEmail || '').toLowerCase().trim(),
    Manager_Phone: data.managerPhone || '',
    Details_Provided: data.detailsProvided ? 'TRUE' : 'FALSE',
    Updated_By: 'Student', Updated_At: ts
  }, 'Student_ID', data.studentId);
  syncToSheet('HR_Details', {
    Student_ID: data.studentId, HR_Name: data.hrName || '',
    HR_Email: (data.hrEmail || '').toLowerCase().trim(),
    HR_Phone: data.hrPhone || '', Created_At: ts
  }, 'Student_ID', data.studentId);
  syncToSheet('User_Accounts', {
    User_ID: data.studentId, Email: data.email.toLowerCase().trim(),
    Password_Hash: data.passwordHash, Role: 'student', Display_Name: data.name,
    Email_Verified: 'FALSE', Account_Status: 'pending_verification',
    Last_Login: '', Created_At: ts
  }, 'User_ID', data.studentId);
}

export async function updateStudentField(studentId: string, field: string, value: string): Promise<void> {
  // Map sheet column names to Prisma field names
  const fieldMap: Record<string, string> = {
    'Name': 'name', 'Roll_No': 'rollNo', 'Email': 'email', 'Mobile': 'mobile',
    'Program': 'program', 'Admission_Year': 'admissionYear', 'Section': 'section',
    'Specialisation': 'specialisation', 'Company': 'company', 'Designation': 'designation',
    'Offer_Letter_URL': 'offerLetterUrl', 'Start_Date': 'startDate', 'End_Date': 'endDate',
    'Reporting_Frequency': 'reportingFrequency', 'Registration_Status': 'registrationStatus',
    'Assigned_Faculty_ID': 'assignedFacultyId', 'Final_Sign_Off': 'finalSignOff',
    'Source_Of_Internship': 'sourceOfInternship',
    'Submitted_After_Deadline': 'submittedAfterDeadline',
    'Self_Declaration': 'selfDeclaration'
  };
  const prismaField = fieldMap[field] || field;
  let prismaValue: any = value;
  if (prismaField === 'submittedAfterDeadline' || prismaField === 'selfDeclaration') {
    prismaValue = value === 'TRUE' || value === 'true' || value === 'Yes';
  }
  await prisma.student.update({
    where: { studentId },
    data: { [prismaField]: prismaValue, updatedAt: new Date() }
  });
  syncToSheet('Students', { [field]: value, Updated_At: getISTTimestamp() }, 'Student_ID', studentId, true);
}

// ─── MANAGER DETAILS ──────────────────────────────────────────────────────────

export async function createManagerDetails(data: any): Promise<void> {
  await prisma.managerDetail.upsert({
    where: { studentId: data.studentId },
    create: {
      studentId: data.studentId,
      managerName: data.managerName || '',
      managerDesignation: data.managerDesignation || '',
      managerEmail: (data.managerEmail || '').toLowerCase().trim(),
      managerPhone: data.managerPhone || '',
      detailsProvided: !!data.detailsProvided,
      updatedBy: data.updatedBy || 'Student'
    },
    update: {
      managerName: data.managerName || '',
      managerDesignation: data.managerDesignation || '',
      managerEmail: (data.managerEmail || '').toLowerCase().trim(),
      managerPhone: data.managerPhone || '',
      detailsProvided: !!data.detailsProvided,
      updatedBy: data.updatedBy || 'Student',
      updatedAt: new Date()
    }
  });
  syncToSheet('Manager_Details', {
    Student_ID: data.studentId, Manager_Name: data.managerName || '',
    Manager_Designation: data.managerDesignation || '',
    Manager_Email: (data.managerEmail || '').toLowerCase().trim(),
    Manager_Phone: data.managerPhone || '',
    Details_Provided: data.detailsProvided ? 'TRUE' : 'FALSE',
    Updated_By: data.updatedBy || 'Student', Updated_At: getISTTimestamp()
  }, 'Student_ID', data.studentId);
}

export async function findManagerDetails(studentId: string): Promise<any | null> {
  const row = await prisma.managerDetail.findUnique({ where: { studentId } });
  if (!row) return null;
  return {
    studentId: row.studentId,
    managerName: row.managerName,
    managerDesignation: row.managerDesignation,
    managerEmail: row.managerEmail,
    managerPhone: row.managerPhone,
    detailsProvided: row.detailsProvided,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : row.updatedAt
  };
}

// ─── HR DETAILS ───────────────────────────────────────────────────────────────

export async function createHRDetails(data: any): Promise<void> {
  await prisma.hRDetail.upsert({
    where: { studentId: data.studentId },
    create: {
      studentId: data.studentId, hrName: data.hrName || '',
      hrEmail: (data.hrEmail || '').toLowerCase().trim(),
      hrPhone: data.hrPhone || ''
    },
    update: {
      hrName: data.hrName || '',
      hrEmail: (data.hrEmail || '').toLowerCase().trim(),
      hrPhone: data.hrPhone || ''
    }
  });
  syncToSheet('HR_Details', {
    Student_ID: data.studentId, HR_Name: data.hrName || '',
    HR_Email: (data.hrEmail || '').toLowerCase().trim(),
    HR_Phone: data.hrPhone || '', Created_At: getISTTimestamp()
  }, 'Student_ID', data.studentId);
}

export async function findHRDetails(studentId: string): Promise<any | null> {
  const row = await prisma.hRDetail.findUnique({ where: { studentId } });
  if (!row) return null;
  return {
    studentId: row.studentId, hrName: row.hrName,
    hrEmail: row.hrEmail, hrPhone: row.hrPhone,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : row.createdAt
  };
}

// ─── VERIFICATION STATUS ──────────────────────────────────────────────────────

export async function getVerificationStatus(studentId: string): Promise<any | null> {
  const row = await prisma.verificationStatus.findUnique({ where: { studentId } });
  if (!row) return null;
  let rejectedFields: string[] = [];
  try { rejectedFields = JSON.parse(row.rejectedFields || '[]'); } catch (e) { /* ignore */ }
  return {
    verificationId: row.verificationId, studentId: row.studentId,
    facultyId: row.facultyId, status: row.status,
    rejectedFields, rejectionComments: row.rejectionComments,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : '',
    resubmittedAt: row.resubmittedAt ? row.resubmittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : ''
  };
}

export async function updateVerificationStatus(data: {
  studentId: string; facultyId: string; status: string;
  rejectedFields: string[]; rejectionComments: string;
}): Promise<void> {
  await prisma.verificationStatus.upsert({
    where: { studentId: data.studentId },
    create: {
      verificationId: crypto.randomUUID(), studentId: data.studentId,
      facultyId: data.facultyId, status: data.status,
      rejectedFields: JSON.stringify(data.rejectedFields),
      rejectionComments: data.rejectionComments, reviewedAt: new Date()
    },
    update: {
      status: data.status,
      rejectedFields: JSON.stringify(data.rejectedFields),
      rejectionComments: data.rejectionComments,
      reviewedAt: new Date(), facultyId: data.facultyId
    }
  });
  syncToSheet('Verification_Status', {
    Verification_ID: crypto.randomUUID(), Student_ID: data.studentId,
    Faculty_ID: data.facultyId, Status: data.status,
    Rejected_Fields: JSON.stringify(data.rejectedFields),
    Rejection_Comments: data.rejectionComments,
    Reviewed_At: getISTTimestamp(), Resubmitted_At: ''
  }, 'Student_ID', data.studentId);
}

// ─── FORM SETTINGS ────────────────────────────────────────────────────────────

export async function getFormSettings(): Promise<Record<string, string>> {
  const rows = await prisma.formSetting.findMany();
  const settings: Record<string, string> = {};
  for (const r of rows) { settings[r.settingKey] = r.settingValue; }
  return settings;
}

export async function updateFormSetting(key: string, value: string, updatedBy: string): Promise<void> {
  await prisma.formSetting.upsert({
    where: { settingKey: key },
    create: { settingKey: key, settingValue: value, lastUpdatedBy: updatedBy },
    update: { settingValue: value, lastUpdatedBy: updatedBy }
  });
  syncToSheet('Form_Settings', {
    Setting_Key: key, Setting_Value: value,
    Last_Updated_By: updatedBy, Last_Updated_At: getISTTimestamp()
  }, 'Setting_Key', key);
}

// ─── SPECIALISATIONS ──────────────────────────────────────────────────────────

export async function getSpecialisations(): Promise<any[]> {
  const rows = await prisma.specialisation.findMany();
  return rows.map(r => ({
    name: r.name, description: r.description,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.createdAt
  }));
}

export async function addSpecialisation(name: string, description: string): Promise<void> {
  await prisma.specialisation.create({ data: { name, description: description || '' } });
  syncToSheet('Specialisations', {
    Name: name, Description: description || '', Created_At: getISTTimestamp()
  }, 'Name', name);
}

export async function deleteSpecialisation(name: string): Promise<boolean> {
  try {
    await prisma.specialisation.delete({ where: { name: name.toLowerCase().trim() } });
    syncDeleteToSheet('Specialisations', 'Name', name);
    return true;
  } catch { return false; }
}

// ─── EMAIL VERIFICATION / PASSWORD RESET TOKENS ─────────────────────────────

export async function storeVerificationToken(token: string, userId: string, email: string): Promise<void> {
  const expiresAt = new Date(Date.now() + 24 * 3600000);
  await prisma.emailVerification.create({
    data: { token, userId, email: email.toLowerCase().trim(), expiresAt }
  });
  syncToSheet('Email_Verification', {
    Token: token, User_ID: userId, Email: email.toLowerCase().trim(),
    Expires_At: expiresAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    Used: 'FALSE', Created_At: getISTTimestamp()
  }, 'Token', token);
}

export async function verifyEmailToken(token: string): Promise<string | null> {
  // 1. Update the token ONLY if it matches all criteria in a single atomic step
  const updateResult = await prisma.emailVerification.updateMany({
    where: { token, used: false, expiresAt: { gt: new Date() } },
    data: { used: true }
  });

  // 2. If count is 0, the token was either invalid, expired, or already used by request #1
  if (updateResult.count === 0) {
    // Optional check: if it was just used, fetch the row anyway to return the userId
    const existing = await prisma.emailVerification.findUnique({ where: { token } });
    return existing ? existing.userId : null;
  }

  // 3. This block only executes for the absolute first request that won the race
  const row = await prisma.emailVerification.findUnique({ where: { token } });
  if (!row) return null;

  syncToSheet('Email_Verification', { Used: 'TRUE' }, 'Token', token, true);
  return row.userId;
}

export async function storePasswordResetToken(token: string, userId: string, email: string): Promise<void> {
  const expiresAt = new Date(Date.now() + 3600000);
  await prisma.passwordReset.create({
    data: { token, userId, email: email.toLowerCase().trim(), expiresAt }
  });
  syncToSheet('Password_Reset', {
    Token: token, User_ID: userId, Email: email.toLowerCase().trim(),
    Expires_At: expiresAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    Used: 'FALSE', Created_At: getISTTimestamp()
  }, 'Token', token);
}

export async function verifyPasswordResetToken(token: string): Promise<string | null> {
  const row = await prisma.passwordReset.findFirst({
    where: { token, used: false, expiresAt: { gt: new Date() } }
  });
  if (!row) return null;
  await prisma.passwordReset.update({ where: { token }, data: { used: true } });
  syncToSheet('Password_Reset', { Used: 'TRUE' }, 'Token', token, true);
  return row.userId;
}

// ─── TASK LOG & PERFORMANCE REVIEW ──────────────────────────────────────────

export async function getStudentReports(studentId: string): Promise<{ taskLogs: any[]; reviews: any[]; finalEvaluations: any[] }> {
  const taskRows = await prisma.coreTaskLog.findMany({ where: { studentId } });
  const taskLogs = taskRows.map(r => ({
    logId: r.logId, studentId: r.studentId, reportNumber: r.reportNumber,
    dateRange: r.dateRange, taskDetails: r.taskDetails,
    managerName: r.managerName, managerEmail: r.managerEmail,
    companyName: r.companyName,
    submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.submittedAt
  }));

  const reviewRows = await prisma.performanceReview.findMany({ where: { studentId } });
  const reviews = reviewRows.map(r => ({
    reviewId: r.reviewId, studentId: r.studentId, reportNumber: r.reportNumber,
    dateRange: r.dateRange, reviewDetails: r.reviewDetails,
    q1OverallPerformance: r.q1OverallPerformance,
    q2LikelyToHire: r.q2LikelyToHire,
    q3AreasOfImprovement: r.q3AreasOfImprovement,
    managerName: r.managerName, managerEmail: r.managerEmail,
    submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.submittedAt
  }));

  const evalRows = await prisma.finalEvaluation.findMany({ where: { studentId } });
  const finalEvaluations = evalRows.map(r => ({
    evaluationId: r.evaluationId, studentId: r.studentId, facultyId: r.facultyId,
    fileUrl: r.fileUrl, attemptNumber: r.attemptNumber, status: r.status,
    marks: r.marks, feedback: r.feedback,
    submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.submittedAt,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : ''
  }));

  return { taskLogs, reviews, finalEvaluations };
}

// ─── ADMIN PAGINATED LISTS ────────────────────────────────────────────────────

export async function getAllStudents(page = 1, limit = 25, filters?: any): Promise<any> {
  const where: any = {};
  if (filters) {
    if (filters.program) where.program = filters.program;
    if (filters.status) where.registrationStatus = filters.status;
    if (filters.specialisation) where.specialisation = filters.specialisation;
    if (filters.signOff) where.finalSignOff = filters.signOff;
    if (filters.source) where.sourceOfInternship = filters.source;
    if (filters.search) {
     where.OR = [
        { name: { contains: filters.search } }, 
        { email: { contains: filters.search } },
        { rollNo: { contains: filters.search } }
      ];
    }
  }

  const [total, rows] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: 'desc' } })
  ]);

  const facultyMap = await getFacultyMasterMap();
  const data = rows.map(r => dbStudentToApi(r, facultyMap));
  return { data, total, page, totalPages: Math.ceil(total / limit) };
}

// ─── EMAIL QUEUE ──────────────────────────────────────────────────────────────

export async function queueEmail(to: string, subject: string, htmlBody: string): Promise<boolean> {
  try {
    const id = crypto.randomUUID();
    await prisma.emailQueue.create({
      data: { queueId: id, to, subject, body: htmlBody, status: 'Pending' }
    });
    syncToSheet('Email_Queue', {
      Queue_ID: id, To: to, Subject: subject, Body: htmlBody,
      Status: 'Pending', Error_Message: '', Created_At: getISTTimestamp(), Processed_At: ''
    }, 'Queue_ID', id);
    return true;
  } catch (error) {
    console.error('❌ Failed to queue email:', error);
    return false;
  }
}

// ─── RE-EXPORT getDoc for routes that still need direct sheet access ─────────
export { getDoc } from './sheets-sync.service';
