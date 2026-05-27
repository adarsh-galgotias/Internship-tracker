import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  prisma,
  getISTTimestamp,
  updateVerificationStatus,
  updateStudentField,
  findStudentById,
  findManagerDetails,
  findHRDetails,
  getVerificationStatus,
  getFacultyMasterMap,
  clearUsersCache
} from '../services/db.service';
import { logAudit } from '../services/audit.service';
import crypto from 'crypto';
import { writeQueue } from '../utils/writeQueue';

const router = Router();

// Apply auth + faculty role check to all endpoints in this file
router.use(authenticate);
router.use(authorize('faculty'));

// Helper to format date
function formatDate(date: Date | string | null | undefined): string {
  if (!date) return '';
  if (date instanceof Date) return date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  return date;
}

// GET all assigned students
router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const facultyId = req.user?.userId;
    if (!facultyId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const studentsDb = await prisma.student.findMany({
      where: { assignedFacultyId: facultyId },
      orderBy: { createdAt: 'desc' }
    });

    const facultyMap = await getFacultyMasterMap();

    const dataList = [];
    for (const row of studentsDb) {
      const student = {
        id: row.studentId, // frontend compatibility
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
        createdAt: formatDate(row.createdAt),
        updatedAt: formatDate(row.updatedAt),
        finalSignOff: (row.finalSignOff === 'completed' || row.finalSignOff === 'Completed' || row.finalSignOff === 'Approved') ? 'completed' : 'pending',
        selfDeclaration: row.selfDeclaration
      };

      const manager = await findManagerDetails(row.studentId);
      const hr = await findHRDetails(row.studentId);
      const verification = await getVerificationStatus(row.studentId);

      // Fetch reports
      const tasksDb = await prisma.coreTaskLog.findMany({ where: { studentId: row.studentId }, orderBy: { reportNumber: 'asc' } });
      const taskLogs = tasksDb.map(t => ({
        logId: t.logId,
        reportNumber: t.reportNumber,
        dateRange: t.dateRange,
        taskDetails: t.taskDetails,
        managerName: t.managerName,
        submittedAt: formatDate(t.submittedAt)
      }));

      const reviewsDb = await prisma.performanceReview.findMany({ where: { studentId: row.studentId }, orderBy: { reportNumber: 'asc' } });
      const reviews = reviewsDb.map(pr => ({
        reviewId: pr.reviewId,
        reportNumber: pr.reportNumber,
        dateRange: pr.dateRange,
        reviewDetails: pr.reviewDetails,
        q1OverallPerformance: pr.q1OverallPerformance,
        q2LikelyToHire: pr.q2LikelyToHire,
        submittedAt: formatDate(pr.submittedAt)
      }));

      const finalEvalsDb = await prisma.finalEvaluation.findMany({ where: { studentId: row.studentId }, orderBy: { attemptNumber: 'asc' } });
      const finalEvaluations = finalEvalsDb.map(fe => ({
        evaluationId: fe.evaluationId,
        studentId: fe.studentId,
        facultyId: fe.facultyId,
        fileUrl: fe.fileUrl,
        attemptNumber: fe.attemptNumber,
        status: fe.status,
        marks: fe.marks,
        feedback: fe.feedback,
        submittedAt: formatDate(fe.submittedAt),
        reviewedAt: formatDate(fe.reviewedAt)
      }));

      dataList.push({
        student,
        manager,
        hr,
        verification,
        reports: {
          taskLogs,
          reviews,
          finalEvaluations
        }
      });
    }

    res.json({
      success: true,
      data: dataList
    });

  } catch (error: any) {
    console.error('Error fetching faculty assigned students:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve students list.' });
  }
});

// POST review registration details (Approve / Reject)
router.post('/verify', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const facultyId = req.user?.userId;
    const { studentId, status, rejectedFields, rejectionComments } = req.body;

    if (!studentId || !status) {
      return res.status(400).json({ success: false, message: 'Student ID and Status are required.' });
    }

    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Approved or Rejected.' });
    }

    const studentRow = await prisma.student.findUnique({ where: { studentId } });

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.assignedFacultyId !== facultyId) {
      return res.status(403).json({ success: false, message: 'You are not authorised to verify this student.' });
    }

    // 1. Update verification row
    const finalRejectedFields = status === 'Rejected' ? (rejectedFields || []) : [];
    const finalComments = status === 'Rejected' ? (rejectionComments || '') : '';

    await updateVerificationStatus({
      studentId,
      facultyId: facultyId || '',
      status,
      rejectedFields: finalRejectedFields,
      rejectionComments: finalComments
    });

    // 2. Update Students sheet status
    await updateStudentField(studentId, 'Registration_Status', status);
    clearUsersCache();

    // Trigger email notification to student
    try {
      const studentEmail = studentRow.email;
      const studentName = studentRow.name;
      if (studentEmail) {
        const { sendStudentProfileStatusNotification, getBaseUrl } = await import('../services/email.service');
        sendStudentProfileStatusNotification(
          studentEmail,
          studentName,
          status,
          finalComments,
          finalRejectedFields,
          getBaseUrl(req)
        ).catch(err => console.error('Error sending profile status email to student:', err));
      }
    } catch (e) {
      console.error('Failed to trigger profile status email notification:', e);
    }

    // 3. Log audit trail
    logAudit({
      recordId: studentId,
      userRole: 'faculty',
      userName: req.user?.name || 'Faculty',
      userEmail: req.user?.email || 'N/A',
      actionType: status === 'Approved' ? 'FACULTY_APPROVED_REGISTRATION' : 'FACULTY_REJECTED_REGISTRATION',
      reasonComment: status === 'Rejected' ? `Rejected fields: ${finalRejectedFields.join(', ')}. Comments: ${finalComments}` : 'Registration approved.'
    });

    res.json({
      success: true,
      message: `Student registration has been successfully ${status.toLowerCase()}d.`
    });

  } catch (error: any) {
    console.error('Error during student verification:', error);
    res.status(500).json({ success: false, message: 'Failed to record verification status.' });
  }
});

// POST faculty edit student field directly
router.post('/edit-student-field', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const facultyId = req.user?.userId;
    const { studentId, fieldName, newValue } = req.body;

    if (!studentId || !fieldName || newValue === undefined) {
      return res.status(400).json({ success: false, message: 'Student ID, Field Name and New Value are required.' });
    }

    const studentRow = await prisma.student.findUnique({ where: { studentId } });

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.assignedFacultyId !== facultyId) {
      return res.status(403).json({ success: false, message: 'You are not authorised to modify this student.' });
    }

    // Map keys to spreadsheet headers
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

    const managerMapping: Record<string, string> = {
      managerName: 'Manager_Name',
      managerDesignation: 'Manager_Designation',
      managerEmail: 'Manager_Email',
      managerPhone: 'Manager_Phone'
    };

    let originalValue = '';
    
    if (managerMapping[fieldName]) {
      const sheetField = managerMapping[fieldName];
      const managerRow = await prisma.managerDetail.findUnique({ where: { studentId } });
      
      if (!managerRow) {
        return res.status(404).json({ success: false, message: 'Manager details not found for this student.' });
      }
      
      // We map the incoming fieldName to the corresponding prisma manager field
      const prismaManagerField = fieldName as keyof typeof managerRow;
      originalValue = String(managerRow[prismaManagerField] || '');

      if (originalValue === String(newValue)) {
        return res.json({ success: true, message: 'No changes detected.' });
      }
      
      await prisma.managerDetail.update({
        where: { studentId },
        data: { [prismaManagerField]: newValue, updatedBy: 'Faculty' }
      });
      // Import syncToSheet dynamically if we want or it is exported from db.service
      const { syncToSheet } = await import('../services/db.service');
      syncToSheet('Manager_Details', { [sheetField]: newValue, Updated_At: getISTTimestamp(), Updated_By: 'Faculty' }, 'Student_ID', studentId, true);
      clearUsersCache();

    } else if (fieldMapping[fieldName]) {
      const sheetField = fieldMapping[fieldName];
      const prismaField = fieldName as keyof typeof studentRow;
      originalValue = String(studentRow[prismaField] || '');
      
      if (originalValue === String(newValue)) {
        return res.json({ success: true, message: 'No changes detected.' });
      }
      
      await updateStudentField(studentId, sheetField, newValue);
      clearUsersCache();
    } else {
      return res.status(400).json({ success: false, message: 'Invalid field name.' });
    }

    // 2. Add history log to Field_Edit_History
    const editId = crypto.randomUUID();
    await prisma.fieldEditHistory.create({
      data: {
        editId,
        studentId,
        fieldName,
        originalValue,
        newValue: String(newValue),
        editedByRole: 'Faculty',
        editedByName: req.user?.name || 'Faculty Member',
        editedById: facultyId || '',
      }
    });

    const { syncToSheet } = await import('../services/db.service');
    syncToSheet('Field_Edit_History', {
      Edit_ID: editId,
      Student_ID: studentId,
      Field_Name: fieldName,
      Original_Value: originalValue,
      New_Value: String(newValue),
      Edited_By_Role: 'Faculty',
      Edited_By_Name: req.user?.name || 'Faculty Member',
      Edited_By_ID: facultyId,
      Edited_At: getISTTimestamp()
    }, 'Edit_ID', editId);

    // 3. Log to audit trail
    logAudit({
      recordId: studentId,
      userRole: 'faculty',
      userName: req.user?.name || 'Faculty',
      userEmail: req.user?.email || 'N/A',
      actionType: 'FACULTY_EDITED_STUDENT_FIELD',
      fieldChanged: fieldName,
      previousValue: originalValue,
      newValue: String(newValue)
    });

    res.json({
      success: true,
      message: `Field [${fieldName}] updated successfully.`,
      data: { originalValue, newValue }
    });

  } catch (error: any) {
    console.error('Error updating student field:', error);
    res.status(500).json({ success: false, message: 'Failed to update student field.' });
  }
});

// POST evaluate final report
router.post('/evaluate-final-report', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const facultyId = req.user?.userId;
    const { evaluationId, studentId, status, marks, feedback } = req.body;

    if (!evaluationId || !studentId || !status) {
      return res.status(400).json({ success: false, message: 'Evaluation ID, Student ID, and Status are required.' });
    }

    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Approved or Rejected.' });
    }

    const studentRow = await prisma.student.findUnique({ where: { studentId } });

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.assignedFacultyId !== facultyId) {
      return res.status(403).json({ success: false, message: 'You are not authorised to evaluate this student.' });
    }

    const evalRow = await prisma.finalEvaluation.findUnique({ where: { evaluationId } });

    if (!evalRow) {
      return res.status(404).json({ success: false, message: 'Evaluation record not found.' });
    }

    // Update evaluation record
    await prisma.finalEvaluation.update({
      where: { evaluationId },
      data: {
        status,
        marks: marks ? String(marks) : '',
        feedback: feedback || '',
        reviewedAt: new Date()
      }
    });

    const { syncToSheet } = await import('../services/db.service');
    syncToSheet('Final_Evaluations', {
      Status: status,
      Marks: marks ? String(marks) : '',
      Feedback: feedback || '',
      Reviewed_At: getISTTimestamp()
    }, 'Evaluation_ID', evaluationId, true);

    // If approved, update student's final sign-off status
    if (status === 'Approved') {
      await updateStudentField(studentId, 'Final_Sign_Off', 'completed');
    }

    clearUsersCache();

    // Notify Student
    try {
      const studentEmail = studentRow.email;
      const studentName = studentRow.name;
      const facultyName = req.user?.name || 'Faculty Advisor';
      const { sendFacultyReportEvaluationNotification, getBaseUrl } = await import('../services/email.service');
      const { getFormSettings } = await import('../services/db.service');
      
      const settings = await getFormSettings();
      const isPublished = settings['Publish_Final_Results'] === 'Yes';
      
      const emailMarks = (status === 'Approved' && !isPublished) ? undefined : marks;
      const emailFeedback = (status === 'Approved' && !isPublished) ? undefined : feedback;

      sendFacultyReportEvaluationNotification(
        studentEmail,
        studentName,
        facultyName,
        status,
        emailMarks,
        emailFeedback,
        getBaseUrl(req)
      ).catch(err => console.error('Error sending report evaluation email:', err));
    } catch (e) {
      console.error('Error triggering faculty action email to student:', e);
    }

    // Log audit trail
    logAudit({
      recordId: studentId,
      userRole: 'faculty',
      userName: req.user?.name || 'Faculty',
      userEmail: req.user?.email || 'N/A',
      actionType: 'FACULTY_EVALUATED_REPORT',
      reasonComment: `Final report ${status.toLowerCase()} with marks: ${marks}. Feedback: ${feedback}`
    });

    res.json({
      success: true,
      message: `Final report ${status.toLowerCase()} successfully.`
    });

  } catch (error: any) {
    console.error('Error during final report evaluation:', error);
    res.status(500).json({ success: false, message: 'Failed to evaluate final report.' });
  }
});

export default router;
