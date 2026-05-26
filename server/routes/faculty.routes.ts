import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  getDoc,
  getISTTimestamp,
  updateVerificationStatus,
  findStudentById,
  findManagerDetails,
  findHRDetails,
  getVerificationStatus,
  clearUsersCache
} from '../services/sheets.service';
import { logAudit } from '../services/audit.service';
import crypto from 'crypto';
import { writeQueue } from '../utils/writeQueue';

const router = Router();

// Apply auth + faculty role check to all endpoints in this file
router.use(authenticate);
router.use(authorize('faculty'));

import { getDoc, findManagerDetails, findHRDetails, getVerificationStatus, getFacultyMasterMap } from '../services/sheets.service';

// Helper to convert sheet row to student model (similar to rowToStudent in sheets.service.ts)
function rowToStudent(row: any, facultyMap?: Map<string, {name: string, email: string}>) {
  return {
    id: row.get('Student_ID'),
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
    selfDeclaration: row.get('Self_Declaration') === 'TRUE' || row.get('Self_Declaration') === 'true',
    offerLetterUrl: row.get('Offer_Letter_URL'),
    startDate: row.get('Start_Date'),
    endDate: row.get('End_Date'),
    reportingFrequency: row.get('Reporting_Frequency'),
    registrationStatus: row.get('Registration_Status'),
    assignedFacultyId: row.get('Assigned_Faculty_ID'),
    assignedFacultyName: facultyMap?.get(row.get('Assigned_Faculty_ID'))?.name || '',
    assignedFacultyEmail: facultyMap?.get(row.get('Assigned_Faculty_ID'))?.email || '',
    submittedAfterDeadline: row.get('Submitted_After_Deadline') === 'Yes' || row.get('Submitted_After_Deadline') === 'true' || row.get('Submitted_After_Deadline') === 'TRUE',
    createdAt: row.get('Created_At'),
    updatedAt: row.get('Updated_At'),
    finalSignOff: (row.get('Final_Sign_Off') === 'completed' || row.get('Final_Sign_Off') === 'Completed' || row.get('Final_Sign_Off') === 'Approved') ? 'completed' : 'pending'
  };
}

// GET all assigned students
router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const facultyId = req.user?.userId;
    if (!facultyId) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();

    // Filter students assigned to this faculty
    const assignedRows = studentRows.filter(r => r.get('Assigned_Faculty_ID') === facultyId);
    
    const facultyMap = await getFacultyMasterMap();

    const dataList = [];
    for (const r of assignedRows) {
      const student = rowToStudent(r, facultyMap);
      const manager = await findManagerDetails(student.id);
      const hr = await findHRDetails(student.id);
      const verification = await getVerificationStatus(student.id);

      // Fetch reports
      const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
      const tasksRows = await tasksSheet.getRows();
      const taskLogs = tasksRows
        .filter(t => t.get('Student_ID') === student.id)
        .map(t => ({
          logId: t.get('Log_ID'),
          reportNumber: parseInt(t.get('Report_Number')),
          dateRange: t.get('Date_Range'),
          taskDetails: t.get('Task_Details'),
          managerName: t.get('Manager_Name'),
          submittedAt: t.get('Submitted_At')
        }));

      const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
      const reviewsRows = await reviewsSheet.getRows();
      const reviews = reviewsRows
        .filter(pr => pr.get('Student_ID') === student.id)
        .map(pr => ({
          reviewId: pr.get('Review_ID'),
          reportNumber: parseInt(pr.get('Report_Number')),
          dateRange: pr.get('Date_Range'),
          reviewDetails: pr.get('Review_Details'),
          q1OverallPerformance: parseInt(pr.get('Q1_Overall_Performance')),
          q2LikelyToHire: parseInt(pr.get('Q2_Likely_To_Hire')),
          submittedAt: pr.get('Submitted_At')
        }));

      const finalEvalsSheet = doc.sheetsByTitle['Final_Evaluations'];
      const finalEvalsRows = await finalEvalsSheet.getRows();
      const finalEvaluations = finalEvalsRows
        .filter(fe => fe.get('Student_ID') === student.id)
        .map(fe => ({
          evaluationId: fe.get('Evaluation_ID'),
          studentId: fe.get('Student_ID'),
          facultyId: fe.get('Faculty_ID'),
          fileUrl: fe.get('File_URL'),
          attemptNumber: parseInt(fe.get('Attempt_Number')),
          status: fe.get('Status'),
          marks: fe.get('Marks'),
          feedback: fe.get('Feedback'),
          submittedAt: fe.get('Submitted_At'),
          reviewedAt: fe.get('Reviewed_At')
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

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.get('Assigned_Faculty_ID') !== facultyId) {
      return res.status(403).json({ success: false, message: 'You are not authorised to verify this student.' });
    }

    // 1. Update verification row
    const finalRejectedFields = status === 'Rejected' ? (rejectedFields || []) : [];
    const finalComments = status === 'Rejected' ? (rejectionComments || '') : '';

    await updateVerificationStatus({
      studentId,
      facultyId,
      status,
      rejectedFields: finalRejectedFields,
      rejectionComments: finalComments
    });

    // 2. Update Students sheet status
    studentRow.set('Registration_Status', status);
    studentRow.set('Updated_At', getISTTimestamp());
    await writeQueue.enqueue(() => studentRow.save(), 'facultyUpdateStudentStatus');
    clearUsersCache();

    // Trigger email notification to student
    try {
      const studentEmail = studentRow.get('Email');
      const studentName = studentRow.get('Name');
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

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.get('Assigned_Faculty_ID') !== facultyId) {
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
      const managerSheet = doc.sheetsByTitle['Manager_Details'];
      const managerRows = await managerSheet.getRows();
      let managerRow = managerRows.find(r => r.get('Student_ID') === studentId);
      
      if (!managerRow) {
        return res.status(404).json({ success: false, message: 'Manager details not found for this student.' });
      }
      
      originalValue = managerRow.get(sheetField) || '';
      if (originalValue === newValue) {
        return res.json({ success: true, message: 'No changes detected.' });
      }
      
      managerRow.set(sheetField, newValue);
      managerRow.set('Updated_At', getISTTimestamp());
      managerRow.set('Updated_By', 'Faculty');
      await writeQueue.enqueue(() => managerRow.save(), 'facultyEditManagerField');
      clearUsersCache();

    } else if (fieldMapping[fieldName]) {
      const sheetField = fieldMapping[fieldName];
      originalValue = studentRow.get(sheetField) || '';
      if (originalValue === newValue) {
        return res.json({ success: true, message: 'No changes detected.' });
      }
      
      studentRow.set(sheetField, newValue);
      studentRow.set('Updated_At', getISTTimestamp());
      await writeQueue.enqueue(() => studentRow.save(), 'facultyEditStudentField');
      clearUsersCache();
    } else {
      return res.status(400).json({ success: false, message: 'Invalid field name.' });
    }

    // 2. Add history log to Field_Edit_History sheet
    const historySheet = doc.sheetsByTitle['Field_Edit_History'];
    await writeQueue.enqueue(() => historySheet.addRow({
      Edit_ID: crypto.randomUUID(),
      Student_ID: studentId,
      Field_Name: fieldName,
      Original_Value: originalValue,
      New_Value: newValue,
      Edited_By_Role: 'Faculty',
      Edited_By_Name: req.user?.name || 'Faculty Member',
      Edited_By_ID: facultyId,
      Edited_At: getISTTimestamp()
    }), 'addFieldIndexHistory');

    // 3. Log to audit trail
    logAudit({
      recordId: studentId,
      userRole: 'faculty',
      userName: req.user?.name || 'Faculty',
      userEmail: req.user?.email || 'N/A',
      actionType: 'FACULTY_EDITED_STUDENT_FIELD',
      fieldChanged: fieldName,
      previousValue: originalValue,
      newValue: newValue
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

    const doc = await getDoc();
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);

    if (!studentRow) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (studentRow.get('Assigned_Faculty_ID') !== facultyId) {
      return res.status(403).json({ success: false, message: 'You are not authorised to evaluate this student.' });
    }

    const evalsSheet = doc.sheetsByTitle['Final_Evaluations'];
    const evalsRows = await evalsSheet.getRows();
    const evalRow = evalsRows.find(r => r.get('Evaluation_ID') === evaluationId);

    if (!evalRow) {
      return res.status(404).json({ success: false, message: 'Evaluation record not found.' });
    }

    // Update evaluation record
    evalRow.set('Status', status);
    evalRow.set('Marks', marks || '');
    evalRow.set('Feedback', feedback || '');
    evalRow.set('Reviewed_At', getISTTimestamp());
    await writeQueue.enqueue(() => evalRow.save(), 'facultyEvaluateFinalReport');

    // If approved, update student's final sign-off status
    if (status === 'Approved') {
      studentRow.set('Final_Sign_Off', 'completed');
      studentRow.set('Updated_At', getISTTimestamp());
      await writeQueue.enqueue(() => studentRow.save(), 'facultyFinalSignOffCompleted');
    }

    clearUsersCache();

    // Notify Student
    try {
      const studentEmail = studentRow.get('Email');
      const studentName = studentRow.get('Name');
      const facultyName = req.user?.name || 'Faculty Advisor';
      const { sendFacultyReportEvaluationNotification, getBaseUrl } = await import('../services/email.service');
      const { getFormSettings } = await import('../services/sheets.service');
      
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
