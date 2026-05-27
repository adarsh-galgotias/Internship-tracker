import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { parseCSV, stringifyCSV } from '../utils/csvParser';
import {
  getISTTimestamp,
  registerStudentAtomic,
  createUserAccount,
  addSpecialisation,
  getSpecialisations,
  findUserByEmail,
  prisma,
  clearUsersCache
} from '../services/db.service';
import { syncToSheet } from '../services/sheets-sync.service';
import { hashPassword } from '../services/auth.service';
import crypto from 'crypto';

const router = Router();

// Secure all CSV import/export endpoints to admin or master_admin roles
router.use(authenticate);
router.use(authorize('admin', 'master_admin'));

// ─── 1. EXPORT ENDPOINTS ───────────────────────────────────────────────────────

// GET /api/csv/export/students
router.get('/export/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [students, managers, hrs, faculty] = await Promise.all([
      prisma.student.findMany(),
      prisma.managerDetail.findMany(),
      prisma.hRDetail.findMany(),
      prisma.facultyMaster.findMany()
    ]);

    const headers = [
      'Student_ID', 'Name', 'Roll_No', 'Email', 'Mobile', 'Program', 'Admission_Year',
      'Section', 'Specialisation', 'Company', 'Designation', 'Offer_Letter_URL',
      'Start_Date', 'End_Date', 'Reporting_Frequency', 'Source_Of_Internship', 'Registration_Status',
      'Assigned_Faculty_ID', 'Assigned_Faculty_Name', 'Assigned_Faculty_Email', 'Submitted_After_Deadline', 'Faculty Sign-off Status', 'Manager_Name',
      'Manager_Designation', 'Manager_Email', 'Manager_Phone', 'HR_Name',
      'HR_Email', 'HR_Phone', 'Created_At', 'Updated_At'
    ];

    const csvRows = [headers];

    for (const s of students) {
      const studentId = s.studentId;
      const mgr = managers.find(m => m.studentId === studentId);
      const hr = hrs.find(h => h.studentId === studentId);
      const facultyId = s.assignedFacultyId;
      const fac = faculty.find(f => f.facultyId === facultyId);

      csvRows.push([
        studentId || '',
        s.name || '',
        s.rollNo || '',
        s.email || '',
        s.mobile || '',
        s.program || '',
        s.admissionYear || '',
        s.section || '',
        s.specialisation || '',
        s.company || '',
        s.designation || '',
        s.offerLetterUrl || '',
        s.startDate || '',
        s.endDate || '',
        s.reportingFrequency || '',
        s.sourceOfInternship || '',
        s.registrationStatus || '',
        facultyId || '',
        fac ? (fac.facultyName || '') : '',
        fac ? (fac.facultyEmail || '') : '',
        s.submittedAfterDeadline ? 'Yes' : 'No',
        (s.finalSignOff === 'completed' || s.finalSignOff === 'Completed' || s.finalSignOff === 'Approved') ? 'Completed' : 'Pending',
        mgr ? (mgr.managerName || '') : '',
        mgr ? (mgr.managerDesignation || '') : '',
        mgr ? (mgr.managerEmail || '') : '',
        mgr ? (mgr.managerPhone || '') : '',
        hr ? (hr.hrName || '') : '',
        hr ? (hr.hrEmail || '') : '',
        hr ? (hr.hrPhone || '') : '',
        s.createdAt instanceof Date ? s.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : s.createdAt,
        s.updatedAt instanceof Date ? s.updatedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : s.updatedAt
      ]);
    }

    const csvContent = stringifyCSV(csvRows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=students_export.csv');
    return res.send(csvContent);

  } catch (error) {
    console.error('CSV Student Export Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to export student CSV.' });
  }
});

// GET /api/csv/export/faculty
router.get('/export/faculty', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.facultyMaster.findMany();

    const headers = ['Faculty_ID', 'Faculty_Name', 'Faculty_Email', 'Contact_Number', 'Specialisation', 'Account_Status', 'Created_By', 'Created_At'];
    const csvRows = [headers];

    for (const r of rows) {
      csvRows.push([
        r.facultyId || '',
        r.facultyName || '',
        r.facultyEmail || '',
        r.contactNumber || '',
        r.specialisation || '',
        r.accountStatus || '',
        r.createdBy || '',
        r.createdAt instanceof Date ? r.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.createdAt
      ]);
    }

    const csvContent = stringifyCSV(csvRows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=faculty_export.csv');
    return res.send(csvContent);

  } catch (error) {
    console.error('CSV Faculty Export Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to export faculty CSV.' });
  }
});

// GET /api/csv/export/specialisations
router.get('/export/specialisations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.specialisation.findMany();

    const headers = ['Name', 'Description'];
    const csvRows = [headers];

    for (const r of rows) {
      csvRows.push([
        r.name || '',
        r.description || ''
      ]);
    }

    const csvContent = stringifyCSV(csvRows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=specialisations_export.csv');
    return res.send(csvContent);

  } catch (error) {
    console.error('CSV Specialisations Export Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to export specialisations CSV.' });
  }
});

// GET /api/csv/export/allocations
router.get('/export/allocations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const students = await prisma.student.findMany();
    const faculty = await prisma.facultyMaster.findMany();

    const headers = ['Student_ID', 'Student_Name', 'Roll_No', 'Student_Email', 'Specialisation', 'Assigned_Faculty_ID', 'Faculty_Name', 'Faculty_Email', 'Faculty Sign-off Status'];
    const csvRows = [headers];

    for (const s of students) {
      const facultyId = s.assignedFacultyId || '';
      const fac = faculty.find(f => f.facultyId === facultyId);

      csvRows.push([
        s.studentId || '',
        s.name || '',
        s.rollNo || '',
        s.email || '',
        s.specialisation || '',
        facultyId,
        fac ? (fac.facultyName || '') : '',
        fac ? (fac.facultyEmail || '') : '',
        (s.finalSignOff === 'completed' || s.finalSignOff === 'Completed' || s.finalSignOff === 'Approved') ? 'Completed' : 'Pending'
      ]);
    }

    const csvContent = stringifyCSV(csvRows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=allocations_export.csv');
    return res.send(csvContent);

  } catch (error) {
    console.error('CSV Allocation Export Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to export allocations CSV.' });
  }
});


// ─── 2. IMPORT ENDPOINTS ───────────────────────────────────────────────────────

// POST /api/csv/import/students
router.post('/import/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { csvText } = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ success: false, message: 'csvText parameter is required.' });
    }

    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      return res.status(400).json({ success: false, message: 'CSV has no data rows.' });
    }

    const headers = parsed[0].map(h => h.toLowerCase());
    const dataRows = parsed.slice(1);

    // Map headers to column index
    const colIndex = (name: string) => headers.indexOf(name.toLowerCase());

    const defaultHashed = await hashPassword('Galgotias@2026');
    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (row.length < 5 || !row.join('').trim()) continue; // Skip empty rows

      const getValByHeader = (name: string) => {
        const idx = colIndex(name);
        return idx !== -1 ? row[idx] : undefined;
      };

      const name = getValByHeader('name');
      const rollNo = getValByHeader('roll_no');
      const email = getValByHeader('email');
      const mobile = getValByHeader('mobile');
      const program = getValByHeader('program');
      const admissionYear = getValByHeader('admission_year');
      const section = getValByHeader('section');
      const specialisation = getValByHeader('specialisation');
      const company = getValByHeader('company');
      const designation = getValByHeader('designation');
      const offerLetterUrl = getValByHeader('offer_letter_url');
      const startDate = getValByHeader('start_date');
      const endDate = getValByHeader('end_date');
      const reportingFrequency = getValByHeader('reporting_frequency');
      const managerName = getValByHeader('manager_name') || '';
      const managerDesignation = getValByHeader('manager_designation') || '';
      const managerEmail = getValByHeader('manager_email') || '';
      const managerPhone = getValByHeader('manager_phone') || '';
      const hrName = getValByHeader('hr_name') || '';
      const hrEmail = getValByHeader('hr_email') || '';
      const hrPhone = getValByHeader('hr_phone') || '';
      const sourceOfInternship = getValByHeader('source_of_internship') || getValByHeader('sourceOfInternship') || 'Campus Placement';
      const selfDeclaration = (getValByHeader('self_declaration') || getValByHeader('selfDeclaration') || '').toLowerCase() === 'true';

      if (!name || !rollNo || !email || !mobile) {
        errors.push(`Row ${i + 2}: Missing required fields (name, rollNo, email, mobile).`);
        skipped++;
        continue;
      }

      try {
        const studentId = crypto.randomUUID();
        await registerStudentAtomic({
          studentId,
          name,
          rollNo,
          email,
          mobile,
          program: program || 'MBA',
          admissionYear: admissionYear || '2026',
          section: section || 'A',
          specialisation: specialisation || 'General',
          company: company || 'N/A',
          designation: designation || 'Trainee',
          offerLetterUrl: offerLetterUrl || 'http://placeholder.url',
          startDate: startDate || getISTTimestamp().split(' ')[0],
          endDate: endDate || getISTTimestamp().split(' ')[0],
          reportingFrequency: reportingFrequency || 'Bi-Weekly',
          registrationStatus: 'Approved', // Auto-approved on admin import
          submittedAfterDeadline: false,
          finalSignOff: (() => {
            const rawStatus = getValByHeader('Faculty Sign-off Status') || getValByHeader('faculty_signoff_status') || getValByHeader('faculty_sign_off_status') || '';
            return (rawStatus.toLowerCase() === 'completed' || rawStatus.toLowerCase() === 'approved') ? 'completed' : 'pending';
          })(),
          managerName,
          managerDesignation,
          managerEmail,
          managerPhone,
          detailsProvided: !!managerEmail,
          hrName,
          hrEmail,
          hrPhone,
          sourceOfInternship,
          selfDeclaration,
          passwordHash: defaultHashed
        });
        imported++;
      } catch (err: any) {
        errors.push(`Row ${i + 2}: ${err.message || 'Duplicate roll number or email.'}`);
        skipped++;
      }
    }

    return res.json({
      success: true,
      message: `Import complete. Imported: ${imported}, Skipped/Failed: ${skipped}`,
      errors
    });

  } catch (error: any) {
    console.error('CSV Student Import Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to import student CSV.' });
  }
});

// POST /api/csv/import/faculty
router.post('/import/faculty', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { csvText } = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ success: false, message: 'csvText parameter is required.' });
    }

    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      return res.status(400).json({ success: false, message: 'CSV has no data rows.' });
    }

    const headers = parsed[0].map(h => h.toLowerCase());
    const dataRows = parsed.slice(1);
    const colIndex = (name: string) => headers.indexOf(name.toLowerCase());

    const defaultHashed = await hashPassword('Faculty@123');

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (row.length < 2 || !row.join('').trim()) continue;

      const name = row[colIndex('faculty_name')] || row[colIndex('name')];
      const email = row[colIndex('faculty_email')] || row[colIndex('email')];
      const contactNumber = row[colIndex('contact_number')] || row[colIndex('phone')] || '0000000000';
      const specialisation = row[colIndex('specialisation')] || 'General';

      if (!name || !email) {
        errors.push(`Row ${i + 2}: Missing name or email.`);
        skipped++;
        continue;
      }

      try {
        const existing = await findUserByEmail(email);
        if (existing) {
          errors.push(`Row ${i + 2}: Email ${email} is already in use.`);
          skipped++;
          continue;
        }

        const facultyId = 'FAC-' + crypto.randomUUID().substring(0, 8).toUpperCase();
        
        await createUserAccount({
          userId: facultyId,
          email: email,
          passwordHash: defaultHashed,
          role: 'faculty',
          displayName: name,
          emailVerified: true,
          accountStatus: 'active'
        });

        await prisma.facultyMaster.create({
          data: {
            facultyId, facultyName: name, facultyEmail: email.toLowerCase().trim(),
            contactNumber, specialisation, accountStatus: 'Active', createdBy: req.user?.email || 'Admin'
          }
        });

        syncToSheet('Faculty_Master', {
          Faculty_ID: facultyId, Faculty_Name: name, Faculty_Email: email.toLowerCase().trim(),
          Contact_Number: contactNumber, Specialisation: specialisation, Account_Status: 'Active',
          Created_By: req.user?.email || 'Admin', Created_At: getISTTimestamp()
        }, 'Faculty_ID', facultyId, false);

        imported++;
      } catch (err: any) {
        errors.push(`Row ${i + 2}: ${err.message || 'Onboarding failed.'}`);
        skipped++;
      }
    }

    return res.json({
      success: true,
      message: `Import complete. Imported: ${imported}, Skipped/Failed: ${skipped}`,
      errors
    });

  } catch (error: any) {
    console.error('CSV Faculty Import Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to import faculty CSV.' });
  }
});

// POST /api/csv/import/specialisations
router.post('/import/specialisations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { csvText } = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ success: false, message: 'csvText parameter is required.' });
    }

    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      return res.status(400).json({ success: false, message: 'CSV has no data rows.' });
    }

    const headers = parsed[0].map(h => h.toLowerCase());
    const dataRows = parsed.slice(1);
    const colIndex = (name: string) => headers.indexOf(name.toLowerCase());

    const specs = await getSpecialisations();
    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (row.length < 1 || !row.join('').trim()) continue;

      const name = row[colIndex('name')];
      const description = row[colIndex('description')] || '';

      if (!name) {
        errors.push(`Row ${i + 2}: Missing name.`);
        skipped++;
        continue;
      }

      const cleanName = name.trim();
      if (specs.some(s => s.name.toLowerCase() === cleanName.toLowerCase())) {
        errors.push(`Row ${i + 2}: Specialisation "${cleanName}" already exists.`);
        skipped++;
        continue;
      }

      try {
        await addSpecialisation(cleanName, description);
        imported++;
      } catch (err: any) {
        errors.push(`Row ${i + 2}: ${err.message || 'Creation failed.'}`);
        skipped++;
      }
    }

    return res.json({
      success: true,
      message: `Import complete. Imported: ${imported}, Skipped/Failed: ${skipped}`,
      errors
    });

  } catch (error: any) {
    console.error('CSV Specialisations Import Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to import specialisations CSV.' });
  }
});

// POST /api/csv/import/allocations
router.post('/import/allocations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { csvText } = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ success: false, message: 'csvText parameter is required.' });
    }

    const parsed = parseCSV(csvText);
    if (parsed.length <= 1) {
      return res.status(400).json({ success: false, message: 'CSV has no data rows.' });
    }

    const headers = parsed[0].map(h => h.toLowerCase());
    const dataRows = parsed.slice(1);
    const colIndex = (name: string) => headers.indexOf(name.toLowerCase());

    const [students, faculty] = await Promise.all([
      prisma.student.findMany(),
      prisma.facultyMaster.findMany()
    ]);

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (row.length < 2 || !row.join('').trim()) continue;

      const studentRoll = row[colIndex('roll_no')] || row[colIndex('student_roll')];
      const facultyEmail = row[colIndex('faculty_email')] || row[colIndex('email')];

      if (!studentRoll || !facultyEmail) {
        errors.push(`Row ${i + 2}: Missing student roll number or faculty email.`);
        skipped++;
        continue;
      }

      const student = students.find(s => s.rollNo?.toLowerCase().trim() === studentRoll.toLowerCase().trim());
      if (!student) {
        errors.push(`Row ${i + 2}: Student with Roll No "${studentRoll}" not found.`);
        skipped++;
        continue;
      }

      const fac = faculty.find(f => f.facultyEmail?.toLowerCase().trim() === facultyEmail.toLowerCase().trim());
      if (!fac) {
        errors.push(`Row ${i + 2}: Faculty with email "${facultyEmail}" not found.`);
        skipped++;
        continue;
      }

      try {
        const studentId = student.studentId;
        const facultyId = fac.facultyId;

        // Update student assigned faculty
        await prisma.student.update({
          where: { studentId },
          data: { assignedFacultyId: facultyId, updatedAt: new Date() }
        });

        syncToSheet('Students', {
          Assigned_Faculty_ID: facultyId, Updated_At: getISTTimestamp()
        }, 'Student_ID', studentId, true);

        // Log to allocation tab
        const allocationId = crypto.randomUUID();
        await prisma.facultyAllocation.create({
          data: {
            allocationId, facultyId, studentId, specialisation: student.specialisation || 'General',
            allocationStatus: 'Approved', approvedBy: req.user?.email || 'Admin'
          }
        });

        syncToSheet('Faculty_Allocation', {
          Allocation_ID: allocationId, Faculty_ID: facultyId, Student_ID: studentId,
          Specialisation: student.specialisation || 'General', Allocation_Status: 'Approved',
          Approved_By: req.user?.email || 'Admin', Approved_At: getISTTimestamp(), Created_At: getISTTimestamp()
        }, 'Allocation_ID', allocationId, false);

        // Notify Faculty on Student Allotment
        try {
          const { sendStudentAllotmentNotification } = await import('../services/email.service');
          sendStudentAllotmentNotification(
            fac.facultyEmail,
            fac.facultyName,
            student.name,
            student.rollNo,
            student.company || 'N/A'
          ).catch(err => console.error('Error sending allotment email to faculty from CSV:', err));
        } catch (e) {
          console.error('Error triggering allotment email from CSV:', e);
        }

        imported++;
      } catch (err: any) {
        errors.push(`Row ${i + 2}: ${err.message || 'Allocation failed.'}`);
        skipped++;
      }
    }

    // Invalidate student caches
    clearUsersCache(); // Invalidate all

    return res.json({
      success: true,
      message: `Import complete. Imported: ${imported}, Skipped/Failed: ${skipped}`,
      errors
    });

  } catch (error: any) {
    console.error('CSV Allocation Import Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to import allocations CSV.' });
  }
});

export default router;
