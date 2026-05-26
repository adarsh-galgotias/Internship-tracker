import { Router, Request, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  getAllStudents,
  findStudentById,
  findManagerDetails,
  findHRDetails,
  getFormSettings,
  updateFormSetting,
  getSpecialisations,
  addSpecialisation,
  deleteSpecialisation,
  getDoc,
  getISTTimestamp,
  createUserAccount,
  getManagersList,
  findUserByEmail,
  storeVerificationToken,
  storePasswordResetToken
} from '../services/sheets.service';
import { logAudit } from '../services/audit.service';
import { hashPassword, generateVerificationToken, generateResetToken } from '../services/auth.service';
import { sendFacultyAccountEmail, sendAdminAccountEmail, getBaseUrl, sendVerificationEmail, sendManagerSetupEmail, sendPasswordResetEmail } from '../services/email.service';
import crypto from 'crypto';
import { writeQueue } from '../utils/writeQueue';

const router = Router();

// Apply auth + admin role checks
router.use(authenticate);
router.use(authorize('admin', 'master_admin'));

// Diagnostic test endpoint
router.get('/test', (req, res) => {
  res.json({ success: true, message: 'Admin routes loaded successfully!' });
});

// GET all students (paginated, with search and filters)
router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string || '1');
    const limit = parseInt(req.query.limit as string || '25');
    const program = req.query.program as string;
    const status = req.query.status as string;
    const specialisation = req.query.specialisation as string;
    const search = req.query.search as string;
    const signOff = req.query.signOff as string;
    const source = req.query.source as string;

    const result = await getAllStudents(page, limit, {
      program,
      status,
      specialisation,
      search,
      signOff,
      source
    });

    res.json({
      success: true,
      ...result
    });

  } catch (error: any) {
    console.error('Error fetching students list:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve students list.' });
  }
});

// GET single student detail by ID
router.get('/students/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.params.id;
    const student = await findStudentById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const manager = await findManagerDetails(studentId);
    const hr = await findHRDetails(studentId);

    // Fetch reports
    const doc = await getDoc();
    const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
    const tasksRows = await tasksSheet.getRows();
    const taskLogs = tasksRows
      .filter(r => r.get('Student_ID') === studentId)
      .map(r => ({
        logId: r.get('Log_ID'),
        reportNumber: parseInt(r.get('Report_Number')),
        dateRange: r.get('Date_Range'),
        taskDetails: r.get('Task_Details'),
        managerName: r.get('Manager_Name'),
        submittedAt: r.get('Submitted_At')
      }));

    const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
    const reviewsRows = await reviewsSheet.getRows();
    const reviews = reviewsRows
      .filter(r => r.get('Student_ID') === studentId)
      .map(r => ({
        reviewId: r.get('Review_ID'),
        reportNumber: parseInt(r.get('Report_Number')),
        dateRange: r.get('Date_Range'),
        reviewDetails: r.get('Review_Details'),
        q1OverallPerformance: parseInt(r.get('Q1_Overall_Performance')),
        q2LikelyToHire: parseInt(r.get('Q2_Likely_To_Hire')),
        submittedAt: r.get('Submitted_At')
      }));

    res.json({
      success: true,
      data: {
        student,
        manager,
        hr,
        reports: {
          taskLogs,
          reviews
        }
      }
    });

  } catch (error: any) {
    console.error('Error fetching student details:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve student details.' });
  }
});

// GET form settings
router.get('/settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const settings = await getFormSettings();
    res.json({
      success: true,
      data: settings
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to retrieve settings.' });
  }
});

// UPDATE form settings
router.put('/settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { settings } = req.body; // e.g. { Form_Open: "Yes", Deadline_Date: "2026-06-30" }
    if (!settings || typeof settings !== 'object') {
      return res.status(400).json({ success: false, message: 'Invalid payload.' });
    }

    const adminName = req.user?.name || 'Administrator';
    const SETTING_KEYS_WHITELIST = ['Form_Open', 'Deadline_Date', 'Deadline_Time', 'Accept_After_Deadline', 'Publish_Final_Results'];
    
    const currentSettings = await getFormSettings();
    const oldPublishVal = currentSettings['Publish_Final_Results'];

    for (const [key, value] of Object.entries(settings)) {
      if (!SETTING_KEYS_WHITELIST.includes(key)) {
        return res.status(400).json({ success: false, message: `Invalid setting key: ${key}` });
      }
      await updateFormSetting(key, String(value), adminName);
      
      logAudit({
        recordId: 'SYSTEM',
        userRole: 'admin',
        userName: adminName,
        userEmail: req.user?.email || 'N/A',
        actionType: 'ADMIN_CHANGED_SETTING',
        fieldChanged: key,
        newValue: String(value)
      });

      if (key === 'Publish_Final_Results' && String(value) === 'Yes' && oldPublishVal !== 'Yes') {
        // Send email notifications to all students with evaluated reports
        try {
          const doc = await getDoc();
          const studentsSheet = doc.sheetsByTitle['Students'];
          const studentRows = await studentsSheet.getRows();
          
          const evalSheet = doc.sheetsByTitle['Final_Evaluations'];
          const evalRows = await evalSheet.getRows();
          
          const evaluatedStudentIds = new Set(
            evalRows
              .filter(r => r.get('Status') === 'Approved')
              .map(r => r.get('Student_ID'))
          );

          const { sendStudentResultsPublishedNotification, getBaseUrl } = await import('../services/email.service');
          
          for (const sRow of studentRows) {
            const studentId = sRow.get('Student_ID');
            if (evaluatedStudentIds.has(studentId)) {
              const studentEmail = sRow.get('Email');
              const studentName = sRow.get('Name');
              if (studentEmail) {
                sendStudentResultsPublishedNotification(studentEmail, studentName, getBaseUrl(req))
                  .catch(err => console.error(`Error sending results publish email to ${studentEmail}:`, err));
              }
            }
          }
        } catch (mailErr) {
          console.error('Error triggering results published emails:', mailErr);
        }
      }
    }

    res.json({
      success: true,
      message: 'Form settings updated successfully.'
    });

  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to update settings.' });
  }
});

// GET specialisations
router.get('/specialisations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const specs = await getSpecialisations();
    res.json({
      success: true,
      data: specs
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve specialisations.' });
  }
});

// POST add specialisation
router.post('/specialisations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ success: false, message: 'Specialisation name is required.' });
    }

    const specName = name.trim();
    const specs = await getSpecialisations();
    if (specs.some(s => s.name.toLowerCase() === specName.toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Specialisation already exists.' });
    }

    await addSpecialisation(specName, description || '');
    
    logAudit({
      recordId: specName,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_ADDED_SPECIALISATION',
      newValue: specName
    });

    res.status(201).json({
      success: true,
      message: `Specialisation [${specName}] added successfully.`
    });

  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to add specialisation.' });
  }
});

// DELETE specialisation
router.delete('/specialisations/:name', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const specName = req.params.name;
    const deleted = await deleteSpecialisation(specName);
    
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Specialisation not found.' });
    }
    
    logAudit({
      recordId: specName,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_DELETED_SPECIALISATION',
      previousValue: specName
    });

    res.json({
      success: true,
      message: `Specialisation [${specName}] removed successfully.`
    });

  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete specialisation.' });
  }
});

// GET audit logs
router.get('/audit-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string || '1');
    const limit = parseInt(req.query.limit as string || '50');
    const search = req.query.search as string;

    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Audit_Logs'];
    const rows = await sheet.getRows();
    
    let logs = rows.map(r => ({
      logId: r.get('Log_ID'),
      recordId: r.get('Record_ID'),
      userRole: r.get('User_Role'),
      userName: r.get('User_Name'),
      userEmail: r.get('User_Email'),
      actionType: r.get('Action_Type'),
      fieldChanged: r.get('Field_Changed'),
      previousValue: r.get('Previous_Value'),
      newValue: r.get('New_Value'),
      reasonComment: r.get('Reason_Comment'),
      ipAddress: r.get('IP_Address'),
      userAgent: r.get('User_Agent'),
      timestamp: r.get('Timestamp')
    }));

    // Filter
    if (search) {
      const q = search.toLowerCase();
      logs = logs.filter(l => 
        l.userEmail.toLowerCase().includes(q) || 
        l.actionType.toLowerCase().includes(q) ||
        l.userName.toLowerCase().includes(q)
      );
    }

    // Sort descending by timestamp/index
    logs.reverse();

    const total = logs.length;
    const totalPages = Math.ceil(total / limit);
    const offset = (page - 1) * limit;
    const paginatedData = logs.slice(offset, offset + limit);

    res.json({
      success: true,
      data: paginatedData,
      total,
      page,
      totalPages
    });

  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve audit logs.' });
  }
});

// GET admin dashboard stats
router.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Students'];
    const rows = await sheet.getRows();
    
    const stats = {
      totalStudents: rows.length,
      pending: 0,
      reviewPending: 0,
      approved: 0,
      rejected: 0,
      submittedAfterDeadline: 0,
      signOffPending: 0,
      signOffCompleted: 0,
      campusPlacement: 0,
      selfSourced: 0,
      programDistribution: { BBA: 0, MBA: 0 } as Record<string, number>,
      specialisationDistribution: {} as Record<string, number>
    };

    for (const r of rows) {
      const status = r.get('Registration_Status');
      if (status === 'Pending') stats.pending++;
      else if (status === 'Review_Pending') stats.reviewPending++;
      else if (status === 'Approved') stats.approved++;
      else if (status === 'Rejected') stats.rejected++;

      if (r.get('Submitted_After_Deadline') === 'Yes') {
        stats.submittedAfterDeadline++;
      }

      const signOffVal = r.get('Final_Sign_Off');
      if (signOffVal === 'completed' || signOffVal === 'Completed' || signOffVal === 'Approved') {
        stats.signOffCompleted++;
      } else {
        stats.signOffPending++;
      }

      const source = r.get('Source_Of_Internship');
      if (source === 'Campus Placement') {
        stats.campusPlacement++;
      } else if (source === 'Self Sourced') {
        stats.selfSourced++;
      }

      const prog = r.get('Program');
      if (prog) {
        stats.programDistribution[prog] = (stats.programDistribution[prog] || 0) + 1;
      }

      const spec = r.get('Specialisation');
      if (spec) {
        stats.specialisationDistribution[spec] = (stats.specialisationDistribution[spec] || 0) + 1;
      }
    }

    res.json({
      success: true,
      data: stats
    });

  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve dashboard statistics.' });
  }
});

// GET all faculty members
router.get('/faculty', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Faculty_Master'];
    const rows = await sheet.getRows();
    const faculty = rows.map(r => ({
      facultyId: r.get('Faculty_ID'),
      id: r.get('Faculty_ID'),
      facultyName: r.get('Faculty_Name'),
      name: r.get('Faculty_Name'),
      facultyEmail: r.get('Faculty_Email'),
      email: r.get('Faculty_Email'),
      contactNumber: r.get('Contact_Number'),
      phone: r.get('Contact_Number'),
      mobile: r.get('Contact_Number'),
      specialisation: r.get('Specialisation'),
      accountStatus: r.get('Account_Status'),
      createdBy: r.get('Created_By'),
      createdAt: r.get('Created_At')
    }));
    
    // Add verification status from User_Accounts
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    const userRows = await usersSheet.getRows();
    const result = faculty.map(fac => {
      const u = userRows.find(ur => ur.get('Email').toLowerCase() === fac.email.toLowerCase());
      return { ...fac, emailVerified: u ? u.get('Email_Verified') === 'TRUE' : false, userAccountStatus: u ? u.get('Account_Status') : 'unknown' };
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Error fetching faculty members:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve faculty members.' });
  }
});

// GET all managers
router.get('/managers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    const userRows = await usersSheet.getRows();
    
    const managers = userRows
      .filter(r => r.get('Role') === 'manager')
      .map(r => ({
        id: r.get('User_ID'),
        name: r.get('Display_Name'),
        email: r.get('Email'),
        accountStatus: r.get('Account_Status'),
        emailVerified: r.get('Email_Verified') === 'TRUE',
        createdAt: r.get('Created_At') || ''
      }));

    res.json({ success: true, data: managers });
  } catch (error: any) {
    console.error('Error fetching managers:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve managers.' });
  }
});

// POST resend verification
router.post('/resend-verification', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { role, email, id, name } = req.body;
    if (!role || !email || !id || !name) {
      return res.status(400).json({ success: false, message: 'Missing required fields (role, email, id, name)' });
    }

    const baseUrl = getBaseUrl(req);

    if (role === 'student') {
      const verifyToken = generateVerificationToken();
      await storeVerificationToken(verifyToken, id, email);
      await sendVerificationEmail(email, name, verifyToken, baseUrl);
    } else if (role === 'manager') {
      const resetToken = generateResetToken();
      await storePasswordResetToken(resetToken, id, email);
      await sendManagerSetupEmail(email, name, 'Student', resetToken, baseUrl);
    } else if (role === 'faculty' || role === 'admin' || role === 'master_admin') {
      // Send password reset
      const resetToken = generateResetToken();
      await storePasswordResetToken(resetToken, id, email);
      await sendPasswordResetEmail(email, name, resetToken, baseUrl);
    }

    logAudit({
      recordId: id,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_RESEND_VERIFICATION',
      reasonComment: `Resent verification/setup email to ${role} (${email})`
    });

    res.json({ success: true, message: 'Verification link sent successfully.' });
  } catch (error: any) {
    console.error('Error resending verification:', error);
    res.status(500).json({ success: false, message: 'Failed to resend verification email.' });
  }
});

// POST onboard a new faculty member
router.post('/faculty', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, email, contactNumber, phone, specialisation } = req.body;
    const finalContact = contactNumber || phone;
    if (!name || !email || !finalContact) {
      return res.status(400).json({ success: false, message: 'Name, email, and contact number are required.' });
    }

    const doc = await getDoc();
    
    // Check if user already exists
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    const userRows = await usersSheet.getRows();
    const exists = userRows.some(r => r.get('Email')?.toLowerCase().trim() === email.toLowerCase().trim());
    if (exists) {
      return res.status(400).json({ success: false, message: 'A user account with this email already exists.' });
    }

    const facultyId = 'FAC-' + crypto.randomUUID().substring(0, 8).toUpperCase();
    const tempPassword = Math.random().toString(36).slice(-10); // Generate 10 character temporary password
    const passwordHash = await hashPassword(tempPassword);

    // 1. Create User Account
    await createUserAccount({
      userId: facultyId,
      email: email,
      passwordHash: passwordHash,
      role: 'faculty',
      displayName: name,
      emailVerified: true,
      accountStatus: 'active'
    });

    // 2. Add to Faculty_Master
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
    await writeQueue.enqueue(() => facultySheet.addRow({
      Faculty_ID: facultyId,
      Faculty_Name: name,
      Faculty_Email: email.toLowerCase().trim(),
      Contact_Number: finalContact,
      Specialisation: specialisation || 'General',
      Account_Status: 'Active',
      Created_By: req.user?.email || 'Admin',
      Created_At: getISTTimestamp()
    }), 'addFacultyMaster');

    // 3. Send setup email
    const baseUrl = getBaseUrl(req);
    await sendFacultyAccountEmail(email, name, tempPassword, baseUrl);

    // 4. Log Audit Trail
    logAudit({
      recordId: facultyId,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_ONBOARDED_FACULTY',
      reasonComment: `Onboarded faculty member: ${name} (${email})`
    });

    res.status(201).json({
      success: true,
      message: `Faculty member [${name}] onboarded successfully. Setup email sent!`,
      data: { facultyId }
    });

  } catch (error: any) {
    console.error('Error onboarding faculty:', error);
    res.status(500).json({ success: false, message: 'Failed to onboard faculty member.' });
  }
});

// POST allocate student to faculty
router.post('/faculty/allocate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { studentId, facultyId } = req.body;
    if (!studentId || !facultyId) {
      return res.status(400).json({ success: false, message: 'Student ID and Faculty ID are required.' });
    }

    const doc = await getDoc();

    // 1. Verify student exists
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);
    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    // 2. Verify faculty exists
    const facultySheet = doc.sheetsByTitle['Faculty_Master'];
    const facultyRows = await facultySheet.getRows();
    const facultyRow = facultyRows.find(r => r.get('Faculty_ID') === facultyId);
    if (!facultyRow) {
      return res.status(404).json({ success: false, message: 'Faculty member not found.' });
    }

    const studentName = studentRow.get('Name');
    const facultyName = facultyRow.get('Faculty_Name');

    // 3. Update student assigned faculty
    studentRow.set('Assigned_Faculty_ID', facultyId);
    studentRow.set('Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => studentRow.save(), 'updateStudentFaculty');

    // 4. Log to Faculty_Allocation sheet
    const allocationSheet = doc.sheetsByTitle['Faculty_Allocation'];
    const allocationId = crypto.randomUUID();
    await writeQueue.enqueue(() => allocationSheet.addRow({
      Allocation_ID: allocationId,
      Faculty_ID: facultyId,
      Student_ID: studentId,
      Specialisation: studentRow.get('Specialisation') || 'General',
      Allocation_Status: 'Approved',
      Approved_By: req.user?.email || 'Admin',
      Approved_At: getISTTimestamp(),
      Created_At: getISTTimestamp()
    }), 'addAllocationSheet');

    // Notify Faculty on Student Allotment
    try {
      const facultyEmail = facultyRow.get('Faculty_Email');
      const { sendStudentAllotmentNotification } = await import('../services/email.service');
      sendStudentAllotmentNotification(
        facultyEmail,
        facultyName,
        studentName,
        studentRow.get('Roll_No'),
        studentRow.get('Company') || 'N/A'
      ).catch(err => console.error('Error sending allotment email to faculty:', err));
    } catch (e) {
      console.error('Error triggering allotment email:', e);
    }

    // 5. Log audit
    logAudit({
      recordId: studentId,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_ALLOCATED_FACULTY',
      reasonComment: `Allocated student ${studentName} to reviewer ${facultyName}`
    });

    res.json({
      success: true,
      message: `Student [${studentName}] successfully allocated to [${facultyName}].`
    });

  } catch (error: any) {
    console.error('Error allocating faculty:', error);
    res.status(500).json({ success: false, message: 'Failed to allocate faculty.' });
  }
});

// GET all system admins
router.get('/admins', authorize('master_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const admins = rows
      .filter(r => r.get('Role') === 'admin' || r.get('Role') === 'master_admin')
      .map(r => ({
        userId: r.get('User_ID'),
        id: r.get('User_ID'),
        email: r.get('Email'),
        role: r.get('Role'),
        displayName: r.get('Display_Name'),
        emailVerified: r.get('Email_Verified'),
        accountStatus: r.get('Account_Status'),
        lastLogin: r.get('Last_Login'),
        createdAt: r.get('Created_At')
      }));
    res.json({ success: true, data: admins });
  } catch (error: any) {
    console.error('Error fetching administrators:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve administrators.' });
  }
});

// POST create new admin account
router.post('/admins', authorize('master_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, displayName, email, password, role } = req.body;
    const finalName = name || displayName;
    if (!finalName || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    const targetRole = role || 'admin';
    if (targetRole !== 'admin' && targetRole !== 'master_admin') {
      return res.status(400).json({ success: false, message: 'Invalid admin role selected. Must be admin or master_admin.' });
    }

    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const exists = rows.some(r => r.get('Email')?.toLowerCase().trim() === email.toLowerCase().trim());
    if (exists) {
      return res.status(400).json({ success: false, message: 'A user account with this email already exists.' });
    }

    const adminId = 'ADM-' + crypto.randomUUID().substring(0, 8).toUpperCase();
    const passwordHash = await hashPassword(password);

    await createUserAccount({
      userId: adminId,
      email: email,
      passwordHash: passwordHash,
      role: targetRole,
      displayName: finalName,
      emailVerified: true,
      accountStatus: 'active'
    });

    logAudit({
      recordId: adminId,
      userRole: 'master_admin',
      userName: req.user?.name || 'Master Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_CREATED_NEW_ADMIN',
      reasonComment: `Created new admin account (${targetRole}): ${finalName} (${email})`
    });

    // Send onboarding email to the new admin / master admin
    try {
      const baseUrl = getBaseUrl(req);
      await sendAdminAccountEmail(email, finalName, password, targetRole, baseUrl);
    } catch (emailErr) {
      console.error('⚠️ Failed to send onboarding email to newly created administrator:', emailErr);
    }

    res.status(201).json({
      success: true,
      message: `${targetRole === 'master_admin' ? 'Master Administrator' : 'Administrator'} account [${finalName}] created successfully.`
    });

  } catch (error: any) {
    console.error('Error creating admin:', error);
    res.status(500).json({ success: false, message: 'Failed to create admin account.' });
  }
});

// DELETE delete/revoke admin account
router.delete('/admins/:id', authorize('master_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetAdminId = req.params.id;
    const currentAdminId = req.user?.userId;

    if (targetAdminId === currentAdminId) {
      return res.status(400).json({ success: false, message: 'You cannot revoke your own administrator account.' });
    }

    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const row = rows.find(r => r.get('User_ID') === targetAdminId);

    if (!row) {
      return res.status(404).json({ success: false, message: 'Admin account not found.' });
    }

    const targetRole = row.get('Role');
    if (targetRole !== 'admin' && targetRole !== 'master_admin') {
      return res.status(400).json({ success: false, message: 'This user is not an administrator.' });
    }

    const adminName = row.get('Display_Name');
    const adminEmail = row.get('Email');

    await writeQueue.enqueue(() => row.delete(), 'deleteAdminAccount');

    // Clear user cache so sheets service reloads
    const { clearUsersCache } = await import('../services/sheets.service');
    clearUsersCache();

    logAudit({
      recordId: targetAdminId,
      userRole: 'master_admin',
      userName: req.user?.name || 'Master Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_REVOKED_ADMIN',
      reasonComment: `Revoked ${targetRole === 'master_admin' ? 'Master Admin' : 'Admin'} privileges and deleted account for ${adminName} (${adminEmail})`
    });

    res.json({
      success: true,
      message: `Admin account [${adminName}] revoked successfully.`
    });

  } catch (error: any) {
    console.error('Error deleting admin:', error);
    res.status(500).json({ success: false, message: 'Failed to delete admin account.' });
  }
});

export default router;
