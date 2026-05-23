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
  getISTTimestamp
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
      frequency: 'Reporting_Frequency'
    };

    for (const key of updateKeys) {
      const sheetField = fieldMapping[key] || key;
      studentRow.set(sheetField, updatedFields[key]);
    }

    studentRow.set('Registration_Status', 'Review_Pending');
    studentRow.set('Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => studentRow.save(), 'studentResubmitSave');

    // 4. Update Verification_Status record to Review_Pending
    const verSheet = doc.sheetsByTitle['Verification_Status'];
    const verRows = await verSheet.getRows();
    const verRow = verRows.find(r => r.get('Student_ID') === studentId);
    if (verRow) {
      verRow.set('Status', 'Review_Pending');
      verRow.set('Resubmitted_At', getISTTimestamp());
      await writeQueue.enqueue(() => verRow.save(), 'studentResubmitVerificationStatusSave');
    }

    // 5. Log audit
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

    const existingMgr = await findUserByEmail(emailClean);
    if (!existingMgr) {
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

    // 4. Log audit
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

export default router;

