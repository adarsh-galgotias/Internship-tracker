import { Router, Response } from 'express';
import crypto from 'crypto';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  findStudentById,
  findManagerDetails,
  findHRDetails,
  getVerificationStatus,
  getStudentReports,
  getISTTimestamp,
  clearUsersCache,
  getFormSettings,
  prisma
} from '../services/db.service';
import { syncToSheet } from '../services/sheets-sync.service';
import { logAudit } from '../services/audit.service';

const router = Router();

// Apply auth + student role check to all endpoints in this file
router.use(authenticate);
router.use(authorize('student'));

// Get own profile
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
    const { updatedFields } = req.body;
    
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
    const rejectedFields: string[] = verification.rejectedFields || [];
    const updateKeys = Object.keys(updatedFields);

    for (const key of updateKeys) {
      if (!rejectedFields.includes(key)) {
        return res.status(400).json({
          success: false,
          message: `You are not permitted to edit the field [${key}]. You can only edit: [${rejectedFields.join(', ')}].`
        });
      }
    }

    // 3. Fetch Student
    const studentRow = await prisma.student.findUnique({ where: { studentId } });
    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    // Prepare update data for Student table
    const studentUpdateData: any = {
      registrationStatus: 'Review_Pending',
      updatedAt: new Date()
    };
    const studentSheetSyncData: any = {
      Registration_Status: 'Review_Pending',
      Updated_At: getISTTimestamp()
    };

    // Keep track of which fields map to sheet names
    const sheetFieldMapping: Record<string, string> = {
      name: 'Name', rollNo: 'Roll_No', mobile: 'Mobile', program: 'Program',
      admissionYear: 'Admission_Year', section: 'Section', specialisation: 'Specialisation',
      company: 'Company', designation: 'Designation', offerLetterUrl: 'Offer_Letter_URL',
      startDate: 'Start_Date', endDate: 'End_Date', frequency: 'Reporting_Frequency',
      selfDeclaration: 'Self_Declaration'
    };

    // DB field mapping for "frequency" to "reportingFrequency"
    for (const key of updateKeys) {
      const val = updatedFields[key];
      if (key === 'selfDeclaration') {
        const isTrue = val === 'true' || val === true || val === 'TRUE';
        studentUpdateData[key] = isTrue;
        studentSheetSyncData['Self_Declaration'] = isTrue ? 'TRUE' : 'FALSE';
      } else if (key === 'frequency') {
        studentUpdateData['reportingFrequency'] = val;
        studentSheetSyncData['Reporting_Frequency'] = val;
      } else if (sheetFieldMapping[key]) {
        studentUpdateData[key] = val;
        studentSheetSyncData[sheetFieldMapping[key]] = val;
      }
    }

    // Update Student Table
    await prisma.student.update({
      where: { studentId },
      data: studentUpdateData
    });
    syncToSheet('Students', studentSheetSyncData, 'Student_ID', studentId, true);

    // Handle manager updates
    const managerKeys = ['managerName', 'managerDesignation', 'managerEmail', 'managerPhone'];
    const hasManagerUpdates = updateKeys.some(k => managerKeys.includes(k));
    
    if (hasManagerUpdates) {
      const managerRow = await prisma.managerDetail.findUnique({ where: { studentId } });
      const mName = updatedFields['managerName'] !== undefined ? updatedFields['managerName'] : (managerRow ? managerRow.managerName : '');
      const mDesg = updatedFields['managerDesignation'] !== undefined ? updatedFields['managerDesignation'] : (managerRow ? managerRow.managerDesignation : '');
      const mEmail = updatedFields['managerEmail'] !== undefined ? updatedFields['managerEmail'] : (managerRow ? managerRow.managerEmail : '');
      const mPhone = updatedFields['managerPhone'] !== undefined ? updatedFields['managerPhone'] : (managerRow ? managerRow.managerPhone : '');
      const emailClean = mEmail ? mEmail.toLowerCase().trim() : '';

      await prisma.managerDetail.upsert({
        where: { studentId },
        update: {
          managerName: mName, managerDesignation: mDesg, managerEmail: emailClean,
          managerPhone: mPhone, detailsProvided: true, updatedBy: 'Student', updatedAt: new Date()
        },
        create: {
          studentId, managerName: mName, managerDesignation: mDesg, managerEmail: emailClean,
          managerPhone: mPhone, detailsProvided: true, updatedBy: 'Student'
        }
      });
      syncToSheet('Manager_Details', {
        Student_ID: studentId, Manager_Name: mName, Manager_Designation: mDesg,
        Manager_Email: emailClean, Manager_Phone: mPhone, Details_Provided: 'TRUE',
        Updated_By: 'Student', Updated_At: getISTTimestamp()
      }, 'Student_ID', studentId, !!managerRow);

      if (studentRow.sourceOfInternship === 'Campus Placement' && emailClean) {
        const { findUserByEmail, createUserAccount, storePasswordResetToken } = await import('../services/db.service');
        const { hashPassword, generateResetToken } = await import('../services/auth.service');
        const { sendManagerSetupEmail, getBaseUrl } = await import('../services/email.service');

        const existingMgr = await findUserByEmail(emailClean);
        if (!existingMgr) {
          const mUserId = 'MGR_' + Math.random().toString(36).substr(2, 9).toUpperCase();
          const placeholderPassword = Math.random().toString(36).slice(-8);
          const hashed = await hashPassword(placeholderPassword);
          await createUserAccount({
            userId: mUserId, email: emailClean, passwordHash: hashed, role: 'manager',
            displayName: mName || 'Reporting Manager', emailVerified: false, accountStatus: 'active'
          });

          const token = generateResetToken();
          await storePasswordResetToken(token, mUserId, emailClean);
          const baseUrl = getBaseUrl(req);
          sendManagerSetupEmail(emailClean, mName || 'Reporting Manager', studentRow.name, token, baseUrl)
            .catch(err => console.error('Failed to send manager setup email:', err));
        }
      }
    }

    // 4. Update Verification_Status
    const verRow = await prisma.verificationStatus.findUnique({ where: { studentId } });
    if (verRow) {
      await prisma.verificationStatus.update({
        where: { studentId },
        data: { status: 'Review_Pending', rejectedFields: '[]', resubmittedAt: new Date() }
      });
      syncToSheet('Verification_Status', {
        Status: 'Review_Pending', Rejected_Fields: '[]', Resubmitted_At: getISTTimestamp()
      }, 'Student_ID', studentId, true);
    }

    // 5. Clear cache
    clearUsersCache();

    // Notify assigned Faculty
    try {
      const facultyId = studentRow.assignedFacultyId;
      if (facultyId) {
        const facultyRow = await prisma.userAccount.findUnique({ where: { userId: facultyId } });
        if (facultyRow) {
          const { sendStudentProfileUpdateNotification, getBaseUrl } = await import('../services/email.service');
          sendStudentProfileUpdateNotification(
            facultyRow.email, facultyRow.displayName, studentRow.name, studentRow.rollNo, getBaseUrl(req)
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

    const emailClean = managerEmail.toLowerCase().trim();

    // 1. Update Manager_Details table
    const managerRow = await prisma.managerDetail.findUnique({ where: { studentId } });
    await prisma.managerDetail.upsert({
      where: { studentId },
      update: {
        managerName, managerDesignation, managerEmail: emailClean,
        managerPhone, detailsProvided: true, updatedBy: 'Student', updatedAt: new Date()
      },
      create: {
        studentId, managerName, managerDesignation, managerEmail: emailClean,
        managerPhone, detailsProvided: true, updatedBy: 'Student'
      }
    });
    
    syncToSheet('Manager_Details', {
      Student_ID: studentId, Manager_Name: managerName, Manager_Designation: managerDesignation,
      Manager_Email: emailClean, Manager_Phone: managerPhone, Details_Provided: 'TRUE',
      Updated_By: 'Student', Updated_At: getISTTimestamp()
    }, 'Student_ID', studentId, !!managerRow);

    // 2. Fetch student details to get the Name and update its timestamp
    const studentRow = await prisma.student.findUnique({ where: { studentId } });
    if (studentRow) {
      await prisma.student.update({ where: { studentId }, data: { updatedAt: new Date() } });
      syncToSheet('Students', { Updated_At: getISTTimestamp() }, 'Student_ID', studentId, true);
    }

    // 3. Create Manager User Account if it does not exist
    const { findUserByEmail, createUserAccount, storePasswordResetToken } = await import('../services/db.service');
    const { hashPassword, generateResetToken } = await import('../services/auth.service');
    const { sendManagerSetupEmail, getBaseUrl } = await import('../services/email.service');

    const isSelfSourced = studentRow?.sourceOfInternship === 'Self Sourced';
    const existingMgr = await findUserByEmail(emailClean);
    if (!existingMgr && !isSelfSourced) {
      const managerId = crypto.randomUUID();
      const placeholderHash = await hashPassword(crypto.randomBytes(16).toString('hex'));

      await createUserAccount({
        userId: managerId, email: emailClean, passwordHash: placeholderHash,
        role: 'manager', displayName: managerName, emailVerified: true, accountStatus: 'pending_verification'
      });

      const managerToken = generateResetToken();
      await storePasswordResetToken(managerToken, managerId, emailClean);
      
      const studentName = studentRow?.name || req.user?.name || 'Student';
      const baseUrl = getBaseUrl(req);
      await sendManagerSetupEmail(emailClean, managerName, studentName, managerToken, baseUrl);
    }

    // 4. Clear cache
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

    const studentRow = await prisma.student.findUnique({ where: { studentId } });
    if (!studentRow) return res.status(404).json({ success: false, message: 'Student not found.' });

    const facultyId = studentRow.assignedFacultyId;
    if (!facultyId) return res.status(400).json({ success: false, message: 'Faculty not assigned yet.' });

    const studentEvals = await prisma.finalEvaluation.findMany({ where: { studentId } });
    const attemptNumber = studentEvals.length + 1;

    if (attemptNumber > 3) {
      return res.status(400).json({ success: false, message: 'Maximum of 3 attempts reached.' });
    }

    const { randomUUID } = await import('crypto');
    const evaluationId = randomUUID();
    
    await prisma.finalEvaluation.create({
      data: {
        evaluationId, studentId, facultyId, fileUrl, attemptNumber, status: 'Pending',
        marks: '', feedback: ''
      }
    });

    syncToSheet('Final_Evaluations', {
      Evaluation_ID: evaluationId, Student_ID: studentId, Faculty_ID: facultyId,
      File_URL: fileUrl, Attempt_Number: attemptNumber, Status: 'Pending',
      Marks: '', Feedback: '', Submitted_At: getISTTimestamp(), Reviewed_At: ''
    }, 'Evaluation_ID', evaluationId, false);

    // Notify assigned Faculty
    try {
      if (facultyId) {
        const facultyRow = await prisma.userAccount.findUnique({ where: { userId: facultyId } });
        if (facultyRow) {
          const { sendStudentFinalReportNotification, getBaseUrl } = await import('../services/email.service');
          sendStudentFinalReportNotification(
            facultyRow.email, facultyRow.displayName, studentRow.name, studentRow.rollNo, attemptNumber, getBaseUrl(req)
          ).catch(err => console.error('Error sending final report email:', err));
        }
      }
    } catch (e) {
      console.error('Error triggering final report submit email:', e);
    }

    logAudit({
      recordId: studentId,
      userRole: 'student',
      userName: studentRow.name,
      userEmail: studentRow.email,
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
