import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { parseCSV, stringifyCSV } from '../utils/csvParser';
import {
  getDoc,
  getISTTimestamp,
  registerStudentAtomic,
  createUserAccount,
  addSpecialisation,
  getSpecialisations,
  findUserByEmail
} from '../services/sheets.service';
import { hashPassword } from '../services/auth.service';
import { writeQueue } from '../utils/writeQueue';
import crypto from 'crypto';

const router = Router();

// Secure all CSV import/export endpoints to admin or master_admin roles
router.use(authenticate);
router.use(authorize('admin', 'master_admin'));

// ─── 1. EXPORT ENDPOINTS ───────────────────────────────────────────────────────

// GET /api/csv/export/students
router.get('/export/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const managersSheet = doc.sheetsByTitle['Manager_Details'];
    const hrSheet = doc.sheetsByTitle['HR_Details'];

    const [students, managers, hrs] = await Promise.all([
      studentsSheet.getRows(),
      managersSheet.getRows(),
      hrSheet.getRows()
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

    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
    const facultyRows = await facultySheet.getRows();

    for (const s of students) {
      const studentId = s.get('Student_ID');
      const mgr = managers.find(m => m.get('Student_ID') === studentId);
      const hr = hrs.find(h => h.get('Student_ID') === studentId);
      const facultyId = s.get('Assigned_Faculty_ID');
      const fac = facultyRows.find(f => f.get('Faculty_ID') === facultyId);

      csvRows.push([
        studentId || '',
        s.get('Name') || '',
        s.get('Roll_No') || '',
        s.get('Email') || '',
        s.get('Mobile') || '',
        s.get('Program') || '',
        s.get('Admission_Year') || '',
        s.get('Section') || '',
        s.get('Specialisation') || '',
        s.get('Company') || '',
        s.get('Designation') || '',
        s.get('Offer_Letter_URL') || '',
        s.get('Start_Date') || '',
        s.get('End_Date') || '',
        s.get('Reporting_Frequency') || '',
        s.get('Source_Of_Internship') || '',
        s.get('Registration_Status') || '',
        facultyId || '',
        fac ? (fac.get('Faculty_Name') || '') : '',
        fac ? (fac.get('Faculty_Email') || '') : '',
        s.get('Submitted_After_Deadline') || '',
        (s.get('Final_Sign_Off') === 'completed' || s.get('Final_Sign_Off') === 'Completed' || s.get('Final_Sign_Off') === 'Approved') ? 'Completed' : 'Pending',
        mgr ? (mgr.get('Manager_Name') || '') : '',
        mgr ? (mgr.get('Manager_Designation') || '') : '',
        mgr ? (mgr.get('Manager_Email') || '') : '',
        mgr ? (mgr.get('Manager_Phone') || '') : '',
        hr ? (hr.get('HR_Name') || '') : '',
        hr ? (hr.get('HR_Email') || '') : '',
        hr ? (hr.get('HR_Phone') || '') : '',
        s.get('Created_At') || '',
        s.get('Updated_At') || ''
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
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Faculty_Master'];
    const rows = await sheet.getRows();

    const headers = ['Faculty_ID', 'Faculty_Name', 'Faculty_Email', 'Contact_Number', 'Specialisation', 'Account_Status', 'Created_By', 'Created_At'];
    const csvRows = [headers];

    for (const r of rows) {
      csvRows.push([
        r.get('Faculty_ID') || '',
        r.get('Faculty_Name') || '',
        r.get('Faculty_Email') || '',
        r.get('Contact_Number') || '',
        r.get('Specialisation') || '',
        r.get('Account_Status') || '',
        r.get('Created_By') || '',
        r.get('Created_At') || ''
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
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Specialisations'];
    const rows = await sheet.getRows();

    const headers = ['Name', 'Description'];
    const csvRows = [headers];

    for (const r of rows) {
      csvRows.push([
        r.get('Name') || '',
        r.get('Description') || ''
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
    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];

    const [students, faculty] = await Promise.all([
      studentsSheet.getRows(),
      facultySheet.getRows()
    ]);

    const headers = ['Student_ID', 'Student_Name', 'Roll_No', 'Student_Email', 'Specialisation', 'Assigned_Faculty_ID', 'Faculty_Name', 'Faculty_Email', 'Faculty Sign-off Status'];
    const csvRows = [headers];

    for (const s of students) {
      const facultyId = s.get('Assigned_Faculty_ID') || '';
      const fac = faculty.find(f => f.get('Faculty_ID') === facultyId);

      csvRows.push([
        s.get('Student_ID') || '',
        s.get('Name') || '',
        s.get('Roll_No') || '',
        s.get('Email') || '',
        s.get('Specialisation') || '',
        facultyId,
        fac ? (fac.get('Faculty_Name') || '') : '',
        fac ? (fac.get('Faculty_Email') || '') : '',
        (s.get('Final_Sign_Off') === 'completed' || s.get('Final_Sign_Off') === 'Completed' || s.get('Final_Sign_Off') === 'Approved') ? 'Completed' : 'Pending'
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

    const doc = await getDoc();
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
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
        
        // Use writeQueue for atomic row insertion
        await createUserAccount({
          userId: facultyId,
          email: email,
          passwordHash: defaultHashed,
          role: 'faculty',
          displayName: name,
          emailVerified: true,
          accountStatus: 'active'
        });

        await writeQueue.enqueue(() => facultySheet.addRow({
          Faculty_ID: facultyId,
          Faculty_Name: name,
          Faculty_Email: email.toLowerCase().trim(),
          Contact_Number: contactNumber,
          Specialisation: specialisation,
          Account_Status: 'Active',
          Created_By: req.user?.email || 'Admin',
          Created_At: getISTTimestamp()
        }), 'importFacultyRow');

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

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
    const allocationSheet = doc.sheetsByTitle['Faculty_Allocation'];

    const [students, faculty] = await Promise.all([
      studentsSheet.getRows(),
      facultySheet.getRows()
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

      const student = students.find(s => s.get('Roll_No')?.toLowerCase().trim() === studentRoll.toLowerCase().trim());
      if (!student) {
        errors.push(`Row ${i + 2}: Student with Roll No "${studentRoll}" not found.`);
        skipped++;
        continue;
      }

      const fac = faculty.find(f => f.get('Faculty_Email')?.toLowerCase().trim() === facultyEmail.toLowerCase().trim());
      if (!fac) {
        errors.push(`Row ${i + 2}: Faculty with email "${facultyEmail}" not found.`);
        skipped++;
        continue;
      }

      try {
        const studentId = student.get('Student_ID');
        const facultyId = fac.get('Faculty_ID');

        // Update student assigned faculty
        student.set('Assigned_Faculty_ID', facultyId);
        student.set('Updated_At', getISTTimestamp());
        await writeQueue.enqueue(() => student.save(), 'importAllocationStudentSave');

        // Log to allocation tab
        await writeQueue.enqueue(() => allocationSheet.addRow({
          Allocation_ID: crypto.randomUUID(),
          Faculty_ID: facultyId,
          Student_ID: studentId,
          Specialisation: student.get('Specialisation') || 'General',
          Allocation_Status: 'Approved',
          Approved_By: req.user?.email || 'Admin',
          Approved_At: getISTTimestamp(),
          Created_At: getISTTimestamp()
        }), 'importAllocationRowAdd');

        // Notify Faculty on Student Allotment
        try {
          const facultyName = fac.get('Faculty_Name');
          const facultyEmail = fac.get('Faculty_Email');
          const { sendStudentAllotmentNotification } = await import('../services/email.service');
          sendStudentAllotmentNotification(
            facultyEmail,
            facultyName,
            student.get('Name'),
            student.get('Roll_No'),
            student.get('Company') || 'N/A'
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
    const { clearUsersCache } = await import('../services/sheets.service');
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
