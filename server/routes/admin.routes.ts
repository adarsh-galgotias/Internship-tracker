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
  getISTTimestamp,
  createUserAccount,
  findUserByEmail,
  storeVerificationToken,
  storePasswordResetToken,
  prisma,
  clearUsersCache
} from '../services/db.service';
import { syncToSheet, syncDeleteToSheet } from '../services/sheets-sync.service';
import { logAudit } from '../services/audit.service';
import { hashPassword, generateVerificationToken, generateResetToken } from '../services/auth.service';
import { sendFacultyAccountEmail, sendAdminAccountEmail, getBaseUrl, sendVerificationEmail, sendManagerSetupEmail, sendPasswordResetEmail } from '../services/email.service';
import crypto from 'crypto';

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

    // Fetch reports from PostgreSQL
    const tasksRows = await prisma.coreTaskLog.findMany({ where: { studentId } });
    const taskLogs = tasksRows.map(r => ({
      logId: r.logId,
      reportNumber: r.reportNumber,
      dateRange: r.dateRange,
      taskDetails: r.taskDetails,
      managerName: r.managerName,
      submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.submittedAt
    }));

    const reviewsRows = await prisma.performanceReview.findMany({ where: { studentId } });
    const reviews = reviewsRows.map(r => ({
      reviewId: r.reviewId,
      reportNumber: r.reportNumber,
      dateRange: r.dateRange,
      reviewDetails: r.reviewDetails,
      q1OverallPerformance: r.q1OverallPerformance,
      q2LikelyToHire: r.q2LikelyToHire,
      submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.submittedAt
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
    const { settings } = req.body;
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
          const evalRows = await prisma.finalEvaluation.findMany({ where: { status: 'Approved' } });
          const evaluatedStudentIds = new Set(evalRows.map(r => r.studentId));

          const studentRows = await prisma.student.findMany({
            where: { studentId: { in: Array.from(evaluatedStudentIds) } }
          });

          const { sendStudentResultsPublishedNotification, getBaseUrl } = await import('../services/email.service');
          
          for (const sRow of studentRows) {
            if (sRow.email) {
              sendStudentResultsPublishedNotification(sRow.email, sRow.name, getBaseUrl(req))
                .catch(err => console.error(`Error sending results publish email to ${sRow.email}:`, err));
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
    
    const where: any = {};
    if (search) {
      const q = search.toLowerCase();
      where.OR = [
        { userEmail: { contains: q, mode: 'insensitive' } },
        { actionType: { contains: q, mode: 'insensitive' } },
        { userName: { contains: q, mode: 'insensitive' } }
      ];
    }

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      })
    ]);
    
    const paginatedData = rows.map(r => ({
      logId: r.logId, recordId: r.recordId, userRole: r.userRole,
      userName: r.userName, userEmail: r.userEmail, actionType: r.actionType,
      fieldChanged: r.fieldChanged, previousValue: r.previousValue,
      newValue: r.newValue, reasonComment: r.reasonComment,
      ipAddress: r.ipAddress, userAgent: r.userAgent,
      timestamp: r.timestamp instanceof Date ? r.timestamp.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.timestamp
    }));

    res.json({
      success: true,
      data: paginatedData,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    });

  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve audit logs.' });
  }
});

// GET admin dashboard stats
router.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.student.findMany();
    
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
      if (r.registrationStatus === 'Pending') stats.pending++;
      else if (r.registrationStatus === 'Review_Pending') stats.reviewPending++;
      else if (r.registrationStatus === 'Approved') stats.approved++;
      else if (r.registrationStatus === 'Rejected') stats.rejected++;

      if (r.submittedAfterDeadline) {
        stats.submittedAfterDeadline++;
      }

      if (r.finalSignOff === 'completed' || r.finalSignOff === 'Completed' || r.finalSignOff === 'Approved') {
        stats.signOffCompleted++;
      } else {
        stats.signOffPending++;
      }

      if (r.sourceOfInternship === 'Campus Placement') {
        stats.campusPlacement++;
      } else if (r.sourceOfInternship === 'Self Sourced') {
        stats.selfSourced++;
      }

      if (r.program) {
        stats.programDistribution[r.program] = (stats.programDistribution[r.program] || 0) + 1;
      }

      if (r.specialisation) {
        stats.specialisationDistribution[r.specialisation] = (stats.specialisationDistribution[r.specialisation] || 0) + 1;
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
    const rows = await prisma.facultyMaster.findMany();
    const userRows = await prisma.userAccount.findMany({ where: { role: 'faculty' } });

    const result = rows.map(r => {
      const u = userRows.find(ur => ur.email.toLowerCase() === r.facultyEmail.toLowerCase());
      return {
        facultyId: r.facultyId,
        id: r.facultyId,
        facultyName: r.facultyName,
        name: r.facultyName,
        facultyEmail: r.facultyEmail,
        email: r.facultyEmail,
        contactNumber: r.contactNumber,
        phone: r.contactNumber,
        mobile: r.contactNumber,
        specialisation: r.specialisation,
        accountStatus: r.accountStatus,
        createdBy: r.createdBy,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.createdAt,
        emailVerified: u ? u.emailVerified : false,
        userAccountStatus: u ? u.accountStatus : 'unknown'
      };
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
    const userRows = await prisma.userAccount.findMany({ where: { role: 'manager' } });
    
    const managers = userRows.map(r => ({
      id: r.userId,
      name: r.displayName,
      email: r.email,
      accountStatus: r.accountStatus,
      emailVerified: r.emailVerified,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.createdAt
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

    const emailClean = email.toLowerCase().trim();
    const exists = await prisma.userAccount.findUnique({ where: { email: emailClean } });
    if (exists) {
      return res.status(400).json({ success: false, message: 'A user account with this email already exists.' });
    }

    const facultyId = 'FAC-' + crypto.randomUUID().substring(0, 8).toUpperCase();
    const tempPassword = Math.random().toString(36).slice(-10); // Generate 10 character temporary password
    const passwordHash = await hashPassword(tempPassword);

    // 1. Create User Account
    await createUserAccount({
      userId: facultyId, email: emailClean, passwordHash, role: 'faculty',
      displayName: name, emailVerified: true, accountStatus: 'active'
    });

    // 2. Add to Faculty_Master
    await prisma.facultyMaster.create({
      data: {
        facultyId, facultyName: name, facultyEmail: emailClean,
        contactNumber: finalContact, specialisation: specialisation || 'General',
        accountStatus: 'Active', createdBy: req.user?.email || 'Admin'
      }
    });

    syncToSheet('Faculty_Master', {
      Faculty_ID: facultyId, Faculty_Name: name, Faculty_Email: emailClean,
      Contact_Number: finalContact, Specialisation: specialisation || 'General',
      Account_Status: 'Active', Created_By: req.user?.email || 'Admin', Created_At: getISTTimestamp()
    }, 'Faculty_ID', facultyId, false);

    // 3. Send setup email
    const baseUrl = getBaseUrl(req);
    await sendFacultyAccountEmail(emailClean, name, tempPassword, baseUrl);

    // 4. Log Audit Trail
    logAudit({
      recordId: facultyId,
      userRole: 'admin',
      userName: req.user?.name || 'Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_ONBOARDED_FACULTY',
      reasonComment: `Onboarded faculty member: ${name} (${emailClean})`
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

    // 1. Verify student exists
    const studentRow = await prisma.student.findUnique({ where: { studentId } });
    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    // 2. Verify faculty exists
    const facultyRow = await prisma.facultyMaster.findUnique({ where: { facultyId } });
    if (!facultyRow) {
      return res.status(404).json({ success: false, message: 'Faculty member not found.' });
    }

    // 3. Update student assigned faculty
    await prisma.student.update({
      where: { studentId },
      data: { assignedFacultyId: facultyId, updatedAt: new Date() }
    });

    syncToSheet('Students', {
      Assigned_Faculty_ID: facultyId, Updated_At: getISTTimestamp()
    }, 'Student_ID', studentId, true);

    // 4. Log to Faculty_Allocation sheet
    const allocationId = crypto.randomUUID();
    await prisma.facultyAllocation.create({
      data: {
        allocationId, facultyId, studentId, specialisation: studentRow.specialisation || 'General',
        allocationStatus: 'Approved', approvedBy: req.user?.email || 'Admin'
      }
    });

    syncToSheet('Faculty_Allocation', {
      Allocation_ID: allocationId, Faculty_ID: facultyId, Student_ID: studentId,
      Specialisation: studentRow.specialisation || 'General', Allocation_Status: 'Approved',
      Approved_By: req.user?.email || 'Admin', Approved_At: getISTTimestamp(), Created_At: getISTTimestamp()
    }, 'Allocation_ID', allocationId, false);

    // Notify Faculty on Student Allotment
    try {
      const { sendStudentAllotmentNotification } = await import('../services/email.service');
      sendStudentAllotmentNotification(
        facultyRow.facultyEmail, facultyRow.facultyName, studentRow.name,
        studentRow.rollNo, studentRow.company || 'N/A'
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
      reasonComment: `Allocated student ${studentRow.name} to reviewer ${facultyRow.facultyName}`
    });

    res.json({
      success: true,
      message: `Student [${studentRow.name}] successfully allocated to [${facultyRow.facultyName}].`
    });

  } catch (error: any) {
    console.error('Error allocating faculty:', error);
    res.status(500).json({ success: false, message: 'Failed to allocate faculty.' });
  }
});

// GET all system admins
router.get('/admins', authorize('master_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await prisma.userAccount.findMany({
      where: { role: { in: ['admin', 'master_admin'] } }
    });
    const admins = rows.map(r => ({
      userId: r.userId, id: r.userId, email: r.email, role: r.role,
      displayName: r.displayName, emailVerified: r.emailVerified,
      accountStatus: r.accountStatus,
      lastLogin: r.lastLogin instanceof Date ? r.lastLogin.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.lastLogin,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) : r.createdAt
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

    const emailClean = email.toLowerCase().trim();
    const exists = await prisma.userAccount.findUnique({ where: { email: emailClean } });
    if (exists) {
      return res.status(400).json({ success: false, message: 'A user account with this email already exists.' });
    }

    const adminId = 'ADM-' + crypto.randomUUID().substring(0, 8).toUpperCase();
    const passwordHash = await hashPassword(password);

    await createUserAccount({
      userId: adminId, email: emailClean, passwordHash, role: targetRole,
      displayName: finalName, emailVerified: true, accountStatus: 'active'
    });

    logAudit({
      recordId: adminId, userRole: 'master_admin', userName: req.user?.name || 'Master Admin',
      userEmail: req.user?.email || 'N/A', actionType: 'ADMIN_CREATED_NEW_ADMIN',
      reasonComment: `Created new admin account (${targetRole}): ${finalName} (${emailClean})`
    });

    try {
      const baseUrl = getBaseUrl(req);
      await sendAdminAccountEmail(emailClean, finalName, password, targetRole, baseUrl);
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

    const row = await prisma.userAccount.findUnique({ where: { userId: targetAdminId } });
    if (!row) {
      return res.status(404).json({ success: false, message: 'Admin account not found.' });
    }

    if (row.role !== 'admin' && row.role !== 'master_admin') {
      return res.status(400).json({ success: false, message: 'This user is not an administrator.' });
    }

    await prisma.userAccount.delete({ where: { userId: targetAdminId } });
    syncDeleteToSheet('User_Accounts', 'User_ID', targetAdminId);

    // Clear user cache
    const { clearUsersCache } = await import('../services/db.service');
    clearUsersCache();

    logAudit({
      recordId: targetAdminId,
      userRole: 'master_admin',
      userName: req.user?.name || 'Master Admin',
      userEmail: req.user?.email || 'N/A',
      actionType: 'ADMIN_REVOKED_ADMIN',
      reasonComment: `Revoked ${row.role === 'master_admin' ? 'Master Admin' : 'Admin'} privileges and deleted account for ${row.displayName} (${row.email})`
    });

    res.json({
      success: true,
      message: `Admin account [${row.displayName}] revoked successfully.`
    });

  } catch (error: any) {
    console.error('Error deleting admin:', error);
    res.status(500).json({ success: false, message: 'Failed to delete admin account.' });
  }
});

export default router;
