import { Router, Response } from 'express';
import crypto from 'crypto';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { writeQueue } from '../utils/writeQueue';
import { authorize } from '../middleware/rbac';
import {
  findStudentById,
  findManagerDetails,
  findHRDetails,
  getVerificationStatus,
  getStudentReports,
  updateStudentField,
  getDoc,
  getISTTimestamp,
  clearUsersCache,
  getFormSettings
} from '../services/sheets.service';
import { logAudit } from '../services/audit.service';

const router = Router();

// Apply auth + student role check to all endpoints in this file
router.use(authenticate);
router.use(authorize('student'));

// Get own profile (joined student + manager + HR + verification status)
router.get('/profile', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const student = await findStudentById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    const manager = await findManagerDetails(studentId);
    const hr = await findHRDetails(studentId);
    const verification = await getVerificationStatus(studentId);

    res.json({
      success: true,
      data: {
        student,
        manager,
        hr,
        verification
      }
    });

  } catch (error: any) {
    console.error('Error fetching student profile:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve profile data.',
      error: error?.message
    });
  }
});

// Get own periodic logs and performance reviews
router.get('/reports', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const reports = await getStudentReports(studentId);
    const settings = await getFormSettings();
    const publishResults = settings['Publish_Final_Results'] === 'Yes';

    if (!publishResults && reports.finalEvaluations) {
      reports.finalEvaluations = reports.finalEvaluations.map((evalRecord: any) => ({
        ...evalRecord,
        marks: null,
        feedback: null
      }));
    }

    res.json({
      success: true,
      data: reports
    });

  } catch (error: any) {
    console.error('Error fetching student reports:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve reports.',
      error: error?.message
    });
  }
});

// Resubmit rejected registration details
router.put('/resubmit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    const { updatedFields } = req.body; // e.g. { company: "Google", designation: "Software Engineer Intern" }
    
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    // 1. Check current verification status
    const verification = await getVerificationStatus(studentId);
    if (!verification || verification.status !== 'Rejected') {
      return res.status(400).json({
        success: false,
        message: 'You can only resubmit if your profile has been formally Rejected by a reviewer.'
      });
    }

    // 2. Ensure only allowed rejected fields are being resubmitted
    const rejectedFields: string[] = verification.rejectedFields;
    const updateKeys = Object.keys(updatedFields);

    for (const key of updateKeys) {
      if (!rejectedFields.includes(key)) {
        return res.status(400).json({
          success: false,
          message: `You are not permitted to edit the field [${key}]. You can only edit: [${rejectedFields.join(', ')}].`
        });
      }
    }

    // 3. Update the student sheet row
    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    // Map frontend keys to spreadsheet column headers if they are different
    // e.g. company -> Company, designation -> Designation, specialisation -> Specialisation
    const fieldMapping: Record<string, string> = {
      name: 'Name',
      rollNo: 'Roll_No',
      mobile: 'Mobile',
      program: 'Program',
      admissionYear: 'Admission_Year',
      section: 'Section',
      specialisation: 'Specialisation',
      company: 'Company',
      designation: 'Designation',
      offerLetterUrl: 'Offer_Letter_URL',
      startDate: 'Start_Date',
      endDate: 'End_Date',
      frequency: 'Reporting_Frequency',
      selfDeclaration: 'Self_Declaration'
    };

    for (const key of updateKeys) {
      if (key === 'selfDeclaration') {
        const val = updatedFields[key];
        const isTrue = val === 'true' || val === true || val === 'TRUE';
        studentRow.set('Self_Declaration', isTrue ? 'TRUE' : 'FALSE');
      } else {
        const sheetField = fieldMapping[key];
        if (sheetField) {
          studentRow.set(sheetField, updatedFields[key]);
        }
      }
    }

    studentRow.set('Registration_Status', 'Review_Pending');
    studentRow.set('Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => studentRow.save(), 'studentResubmitSave');

    // Handle manager updates if any manager fields are updated
    const managerKeys = ['managerName', 'managerDesignation', 'managerEmail', 'managerPhone'];
    const hasManagerUpdates = updateKeys.some(k => managerKeys.includes(k));
    if (hasManagerUpdates) {
      const managerSheet = doc.sheetsByTitle['Manager_Details'];
      const managerRows = await managerSheet.getRows();
      let managerRow = managerRows.find(r => r.get('Student_ID') === studentId);

      const mName = updatedFields['managerName'] !== undefined ? updatedFields['managerName'] : (managerRow ? managerRow.get('Manager_Name') : '');
      const mDesg = updatedFields['managerDesignation'] !== undefined ? updatedFields['managerDesignation'] : (managerRow ? managerRow.get('Manager_Designation') : '');
      const mEmail = updatedFields['managerEmail'] !== undefined ? updatedFields['managerEmail'] : (managerRow ? managerRow.get('Manager_Email') : '');
      const mPhone = updatedFields['managerPhone'] !== undefined ? updatedFields['managerPhone'] : (managerRow ? managerRow.get('Manager_Phone') : '');

      const emailClean = mEmail ? mEmail.toLowerCase().trim() : '';

      if (managerRow) {
        if (updatedFields['managerName'] !== undefined) managerRow.set('Manager_Name', mName);
        if (updatedFields['managerDesignation'] !== undefined) managerRow.set('Manager_Designation', mDesg);
        if (updatedFields['managerEmail'] !== undefined) managerRow.set('Manager_Email', emailClean);
        if (updatedFields['managerPhone'] !== undefined) managerRow.set('Manager_Phone', mPhone);
        managerRow.set('Details_Provided', 'true');
        managerRow.set('Updated_By', 'Student');
        managerRow.set('Updated_At', getISTTimestamp());
        await writeQueue.enqueue(() => managerRow.save(), 'studentResubmitUpdateManagerSave');
      } else {
        await writeQueue.enqueue(() => managerSheet.addRow({
          Student_ID: studentId,
          Manager_Name: mName,
          Manager_Designation: mDesg,
          Manager_Email: emailClean,
          Manager_Phone: mPhone,
          Details_Provided: 'true',
          Updated_By: 'Student',
          Updated_At: getISTTimestamp()
        }), 'studentResubmitAddManagerRow');
      }

      if (studentRow.get('Source_Of_Internship') === 'Campus Placement' && emailClean) {
        const { findUserByEmail, createUserAccount, storePasswordResetToken } = await import('../services/sheets.service');
        const { hashPassword, generateResetToken } = await import('../services/auth.service');
        const { sendManagerSetupEmail, getBaseUrl } = await import('../services/email.service');

        const existingMgr = await findUserByEmail(emailClean);
        if (!existingMgr) {
          const mUserId = 'MGR_' + Math.random().toString(36).substr(2, 9).toUpperCase();
          const placeholderPassword = Math.random().toString(36).slice(-8);
          const hashed = await hashPassword(placeholderPassword);
          await createUserAccount({
            User_ID: mUserId,
            Email: emailClean,
            Password_Hash: hashed,
            Role: 'manager',
            Display_Name: mName || 'Reporting Manager',
            Created_At: getISTTimestamp(),
            Is_Approved: 'TRUE'
          });

          const token = generateResetToken();
          const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
          await storePasswordResetToken(mUserId, token, expires.toISOString());

          const baseUrl = getBaseUrl(req);
          const resetLink = `${baseUrl}/reset-password?token=${token}`;
          sendManagerSetupEmail(emailClean, mName || 'Reporting Manager', studentRow.get('Name'), resetLink)
            .catch(err => console.error('Failed to send manager setup email:', err));
        }
      }
    }

    // 4. Update Verification_Status record to Review_Pending
    const verSheet = doc.sheetsByTitle['Verification_Status'];
    const verRows = await verSheet.getRows();
    const verRow = verRows.find(r => r.get('Student_ID') === studentId);
    if (verRow) {
      verRow.set('Status', 'Review_Pending');
      verRow.set('Rejected_Fields', '');
      verRow.set('Resubmitted_At', getISTTimestamp());
      await writeQueue.enqueue(() => verRow.save(), 'studentResubmitVerificationStatusSave');
    }

    // 5. Clear cache to fix staleness on dashboard
    clearUsersCache();

    // Notify assigned Faculty
    try {
      const facultyId = studentRow.get('Assigned_Faculty_ID');
      if (facultyId) {
        const usersSheet = doc.sheetsByTitle['User_Accounts'];
        const usersRows = await usersSheet.getRows();
        const facultyRow = usersRows.find(r => r.get('User_ID') === facultyId);
        if (facultyRow) {
          const facultyEmail = facultyRow.get('Email');
          const facultyName = facultyRow.get('Display_Name');
          const { sendStudentProfileUpdateNotification, getBaseUrl } = await import('../services/email.service');
          sendStudentProfileUpdateNotification(
            facultyEmail,
            facultyName,
            studentRow.get('Name'),
            studentRow.get('Roll_No'),
            getBaseUrl(req)
          ).catch(err => console.error('Error sending profile update email:', err));
        }
      }
    } catch (e) {
      console.error('Error triggering profile resubmit email:', e);
    }

    // 6. Log audit
    logAudit({
      recordId: studentId,
      userRole: 'student',
      userName: req.user?.name || 'Student',
      userEmail: req.user?.email || 'N/A',
      actionType: 'STUDENT_RESUBMITTED',
      reasonComment: `Resubmitted fields: ${updateKeys.join(', ')}`
    });

    res.json({
      success: true,
      message: 'Profile resubmitted successfully. Your assigned faculty has been notified.'
    });

  } catch (error: any) {
    console.error('Error during resubmission:', error);
    res.status(500).json({
      success: false,
      message: 'Resubmission failed.',
      error: error?.message
    });
  }
});

// Student dashboard meta summary
router.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const student = await findStudentById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student details not found.' });
    }

    const reports = await getStudentReports(studentId);
    const verification = await getVerificationStatus(studentId);

    res.json({
      success: true,
      data: {
        status: student.registrationStatus,
        facultyId: student.assignedFacultyId,
        submittedReportsCount: reports.taskLogs.length,
        submittedReviewsCount: reviewsSheetCount(reports),
        verificationStatus: verification?.status || 'Review_Pending',
        rejectionComments: verification?.rejectionComments || ''
      }
    });

  } catch (error: any) {
    console.error('Error fetching student dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve dashboard stats.',
      error: error?.message
    });
  }
});

// Helper for review count
function reviewsSheetCount(reports: any) {
  return reports?.reviews?.length || 0;
}

// POST update manager details (for deferred assignment)
router.post('/manager', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    const { managerName, managerDesignation, managerEmail, managerPhone } = req.body;

    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    if (!managerName || !managerDesignation || !managerEmail || !managerPhone) {
      return res.status(400).json({ success: false, message: 'All manager fields are required.' });
    }

    const doc = await getDoc();

    // 1. Update Manager_Details sheet
    const managerSheet = doc.sheetsByTitle['Manager_Details'];
    const managerRows = await managerSheet.getRows();
    let managerRow = managerRows.find(r => r.get('Student_ID') === studentId);

    const emailClean = managerEmail.toLowerCase().trim();

    if (managerRow) {
      managerRow.set('Manager_Name', managerName);
      managerRow.set('Manager_Designation', managerDesignation);
      managerRow.set('Manager_Email', emailClean);
      managerRow.set('Manager_Phone', managerPhone);
      managerRow.set('Details_Provided', 'true');
      managerRow.set('Updated_By', 'Student');
      managerRow.set('Updated_At', getISTTimestamp());
      await writeQueue.enqueue(() => managerRow.save(), 'studentUpdateManagerSave');
    } else {
      await writeQueue.enqueue(() => managerSheet.addRow({
        Student_ID: studentId,
        Manager_Name: managerName,
        Manager_Designation: managerDesignation,
        Manager_Email: emailClean,
        Manager_Phone: managerPhone,
        Details_Provided: 'true',
        Updated_By: 'Student',
        Updated_At: getISTTimestamp()
      }), 'studentAddManagerRow');
    }

    // 2. Fetch student details to get the Name
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);
    if (studentRow) {
      studentRow.set('Updated_At', getISTTimestamp());
      await writeQueue.enqueue(() => studentRow.save(), 'studentUpdateUpdatedAtSave');
    }

    // 3. Create Manager User Account if it does not exist
    const { findUserByEmail, createUserAccount, storePasswordResetToken } = await import('../services/sheets.service');
    const { hashPassword, generateResetToken } = await import('../services/auth.service');
    const { sendManagerSetupEmail, getBaseUrl } = await import('../services/email.service');

    const isSelfSourced = studentRow?.get('Source_Of_Internship') === 'Self Sourced';
    const existingMgr = await findUserByEmail(emailClean);
    if (!existingMgr && !isSelfSourced) {
      const managerId = crypto.randomUUID();
      const placeholderHash = await hashPassword(crypto.randomBytes(16).toString('hex'));

      await createUserAccount({
        userId: managerId,
        email: emailClean,
        passwordHash: placeholderHash,
        role: 'manager',
        displayName: managerName,
        emailVerified: true,
        accountStatus: 'pending_verification'
      });

      const managerToken = generateResetToken();
      await storePasswordResetToken(managerToken, managerId, emailClean);
      
      const studentName = studentRow?.get('Name') || req.user?.name || 'Student';
      const baseUrl = getBaseUrl(req);
      await sendManagerSetupEmail(emailClean, managerName, studentName, managerToken, baseUrl);
    }

    // 4. Clear cache to fix staleness on dashboard
    clearUsersCache();

    // 5. Log audit
    logAudit({
      recordId: studentId,
      userRole: 'student',
      userName: req.user?.name || 'Student',
      userEmail: req.user?.email || 'N/A',
      actionType: 'STUDENT_ASSIGNED_MANAGER',
      reasonComment: `Assigned manager ${managerName} (${emailClean})`
    });

    res.json({
      success: true,
      message: 'Manager details successfully updated.'
    });

  } catch (error: any) {
    console.error('Error updating manager details:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update manager details.',
      error: error?.message
    });
  }
});

// ─── FINAL REPORT ──────────────────────────────────────────────────────────────

router.post('/final-report', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.user?.userId;
    const { fileUrl } = req.body;
    
    if (!studentId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    if (!fileUrl) return res.status(400).json({ success: false, message: 'File URL is required.' });

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);
    if (!studentRow) return res.status(404).json({ success: false, message: 'Student not found.' });

    const facultyId = studentRow.get('Assigned_Faculty_ID');
    if (!facultyId) return res.status(400).json({ success: false, message: 'Faculty not assigned yet.' });

    const evalsSheet = doc.sheetsByTitle['Final_Evaluations'];
    const evalsRows = await evalsSheet.getRows();
    const studentEvals = evalsRows.filter(r => r.get('Student_ID') === studentId);
    const attemptNumber = studentEvals.length + 1;

    if (attemptNumber > 3) {
      return res.status(400).json({ success: false, message: 'Maximum of 3 attempts reached.' });
    }

    const { randomUUID } = await import('crypto');
    const evaluationId = randomUUID();
    
    await writeQueue.enqueue(() => evalsSheet.addRow({
      Evaluation_ID: evaluationId,
      Student_ID: studentId,
      Faculty_ID: facultyId,
      File_URL: fileUrl,
      Attempt_Number: attemptNumber,
      Status: 'Pending',
      Marks: '',
      Feedback: '',
      Submitted_At: getISTTimestamp(),
      Reviewed_At: ''
    }), 'studentSubmitFinalReport');

    // Notify assigned Faculty
    try {
      if (facultyId) {
        const usersSheet = doc.sheetsByTitle['User_Accounts'];
        const usersRows = await usersSheet.getRows();
        const facultyRow = usersRows.find(r => r.get('User_ID') === facultyId);
        if (facultyRow) {
          const facultyEmail = facultyRow.get('Email');
          const facultyName = facultyRow.get('Display_Name');
          const { sendStudentFinalReportNotification, getBaseUrl } = await import('../services/email.service');
          sendStudentFinalReportNotification(
            facultyEmail,
            facultyName,
            studentRow.get('Name'),
            studentRow.get('Roll_No'),
            attemptNumber,
            getBaseUrl(req)
          ).catch(err => console.error('Error sending final report email:', err));
        }
      }
    } catch (e) {
      console.error('Error triggering final report submit email:', e);
    }

    logAudit({
      recordId: studentId,
      userRole: 'student',
      userName: studentRow.get('Name'),
      userEmail: studentRow.get('Email'),
      actionType: 'FINAL_REPORT_SUBMITTED',
      reasonComment: `Submitted final report attempt ${attemptNumber}`
    });

    res.json({ success: true, message: 'Final report submitted successfully.' });
  } catch (error: any) {
    console.error('Error submitting final report:', error);
    res.status(500).json({ success: false, message: 'Server error.', error: error?.message });
  }
});

export default router;
