import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  getDoc,
  getISTTimestamp,
  findStudentById,
  getVerificationStatus,
  prisma
} from '../services/db.service';
import { logAudit } from '../services/audit.service';
import crypto from 'crypto';
import { writeQueue } from '../utils/writeQueue';

const router = Router();

// Apply auth + manager role check to all endpoints in this file
router.use(authenticate);
router.use(authorize('manager'));

// GET all students mapped to this manager
router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const managerEmail = req.user?.email?.toLowerCase().trim();
    if (!managerEmail) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const doc = await getDoc();
    
    // 1. Find student IDs from Manager_Details sheet
    const managerSheet = doc.sheetsByTitle['Manager_Details'];
    const managerRows = await managerSheet.getRows();
    
    const mappedStudentIds = managerRows
      .filter(r => r.get('Manager_Email')?.toLowerCase().trim() === managerEmail)
      .map(r => r.get('Student_ID'));

    if (mappedStudentIds.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const dataList = [];
    const studentsSheet = doc.sheetsByTitle['Students'];
    const studentRows = await studentsSheet.getRows();
    const hrSheet = doc.sheetsByTitle['HR_Details'];
    const hrRows = await hrSheet.getRows();
    const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
    const tasksRows = await tasksSheet.getRows();
    const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
    const reviewsRows = await reviewsSheet.getRows();

    for (const studentId of mappedStudentIds) {
      const studentRow = studentRows.find(r => r.get('Student_ID') === studentId);
      if (!studentRow) continue;

      const student = {
        id: studentRow.get('Student_ID'),
        studentId: studentRow.get('Student_ID'),
        name: studentRow.get('Name'),
        rollNo: studentRow.get('Roll_No'),
        email: studentRow.get('Email'),
        mobile: studentRow.get('Mobile'),
        program: studentRow.get('Program'),
        admissionYear: studentRow.get('Admission_Year'),
        section: studentRow.get('Section'),
        specialisation: studentRow.get('Specialisation'),
        company: studentRow.get('Company'),
        designation: studentRow.get('Designation'),
        sourceOfInternship: studentRow.get('Source_Of_Internship'),
        selfDeclaration: studentRow.get('Self_Declaration') === 'TRUE' || studentRow.get('Self_Declaration') === 'true',
        offerLetterUrl: studentRow.get('Offer_Letter_URL'),
        startDate: studentRow.get('Start_Date'),
        endDate: studentRow.get('End_Date'),
        reportingFrequency: studentRow.get('Reporting_Frequency'),
        registrationStatus: studentRow.get('Registration_Status'),
        assignedFacultyId: studentRow.get('Assigned_Faculty_ID'),
        submittedAfterDeadline: studentRow.get('Submitted_After_Deadline') === 'Yes' || studentRow.get('Submitted_After_Deadline') === 'true',
        createdAt: studentRow.get('Created_At'),
        updatedAt: studentRow.get('Updated_At'),
        finalSignOff: (studentRow.get('Final_Sign_Off') === 'completed' || studentRow.get('Final_Sign_Off') === 'Completed' || studentRow.get('Final_Sign_Off') === 'Approved') ? 'completed' : 'pending'
      };

      // Find HR Details
      const hrRow = hrRows.find(r => r.get('Student_ID') === studentId);
      const hr = hrRow ? {
        studentId: hrRow.get('Student_ID'),
        hrName: hrRow.get('HR_Name'),
        hrEmail: hrRow.get('HR_Email'),
        hrPhone: hrRow.get('HR_Phone')
      } : null;

      // Find Verification Status
      const verification = await getVerificationStatus(studentId);

      // Find Reports (Task Logs + Reviews)
      const taskLogs = tasksRows
        .filter(t => t.get('Student_ID') === studentId)
        .map(t => ({
          logId: t.get('Log_ID'),
          reportNumber: parseInt(t.get('Report_Number')),
          dateRange: t.get('Date_Range'),
          taskDetails: t.get('Task_Details'),
          managerName: t.get('Manager_Name'),
          submittedAt: t.get('Submitted_At')
        }));

      const reviews = reviewsRows
        .filter(pr => pr.get('Student_ID') === studentId)
        .map(pr => ({
          reviewId: pr.get('Review_ID'),
          reportNumber: parseInt(pr.get('Report_Number')),
          dateRange: pr.get('Date_Range'),
          reviewDetails: pr.get('Review_Details'),
          q1OverallPerformance: parseInt(pr.get('Q1_Overall_Performance')),
          q2LikelyToHire: parseInt(pr.get('Q2_Likely_To_Hire')),
          q3AreasOfImprovement: pr.get('Q3_Areas_Of_Improvement'),
          submittedAt: pr.get('Submitted_At')
        }));

      dataList.push({
        student,
        hr,
        verification,
        reports: {
          taskLogs,
          reviews
        }
      });
    }

    res.json({
      success: true,
      data: dataList
    });

  } catch (error: any) {
    console.error('Error fetching manager mapped students:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve students list.', error: error?.message });
  }
});

// POST submit task log and performance review
router.post('/report', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const managerEmail = req.user?.email?.toLowerCase().trim();
    const managerName = req.user?.name || 'Manager';
    const {
      studentId,
      reportNumber,
      dateRange,
      task,
      performanceReview,
      q1OverallPerformance,
      q2LikelyToHire,
      q3AreasOfImprovement
    } = req.body;

    if (!studentId || !reportNumber || !dateRange || !task || !performanceReview) {
      return res.status(400).json({
        success: false,
        message: 'Student ID, Report Number, Date Range, Task completed, and Performance Review details are required.'
      });
    }

    const doc = await getDoc();

    // 1. Verify student exists and is mapped to this manager
    const student = await findStudentById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    const managerSheet = doc.sheetsByTitle['Manager_Details'];
    const managerRows = await managerSheet.getRows();
    const isMapped = managerRows.some(
      r => r.get('Student_ID') === studentId && r.get('Manager_Email')?.toLowerCase().trim() === managerEmail
    );

    if (!isMapped) {
      return res.status(403).json({ success: false, message: 'You are not authorised to submit reports for this student.' });
    }

    // 2. Prevent duplicate report submission for same student + report slot
    const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
    const tasksRows = await tasksSheet.getRows();
    const duplicateReport = tasksRows.some(
      r => r.get('Student_ID') === studentId && parseInt(r.get('Report_Number')) === parseInt(reportNumber)
    );

    if (duplicateReport) {
      return res.status(400).json({
        success: false,
        message: `Report #${reportNumber} has already been submitted for this student.`
      });
    }

    // 3. Insert into Core_Task_Log (Sheets + Prisma)
    const timestamp = getISTTimestamp();
    const logId = crypto.randomUUID();
    await writeQueue.enqueue(() => tasksSheet.addRow({
      Log_ID: logId,
      Student_ID: studentId,
      Report_Number: String(reportNumber),
      Date_Range: dateRange,
      Task_Details: task,
      Manager_Name: managerName,
      Manager_Email: managerEmail,
      Company_Name: student.company || 'N/A',
      Submitted_At: timestamp
    }), 'managerSubmitTaskLog');
    
    // Save Task Log to Prisma
    await prisma.coreTaskLog.create({
      data: {
        logId,
        studentId,
        reportNumber: parseInt(reportNumber),
        dateRange,
        taskDetails: task,
        managerName,
        managerEmail,
        companyName: student.company || 'N/A',
        submittedAt: new Date()
      }
    });

    // 4. Insert into Performance_Review (Sheets + Prisma)
    const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
    const reviewId = crypto.randomUUID();
    await writeQueue.enqueue(() => reviewsSheet.addRow({
      Review_ID: reviewId,
      Student_ID: studentId,
      Report_Number: String(reportNumber),
      Date_Range: dateRange,
      Review_Details: performanceReview,
      Q1_Overall_Performance: q1OverallPerformance ? String(q1OverallPerformance) : '',
      Q2_Likely_To_Hire: q2LikelyToHire ? String(q2LikelyToHire) : '',
      Q3_Areas_Of_Improvement: q3AreasOfImprovement || '',
      Manager_Name: managerName,
      Manager_Email: managerEmail,
      Submitted_At: timestamp
    }), 'managerSubmitPerformanceReview');

    // Save Performance Review to Prisma
    await prisma.performanceReview.create({
      data: {
        reviewId,
        studentId,
        reportNumber: parseInt(reportNumber),
        dateRange,
        reviewDetails: performanceReview,
        q1OverallPerformance: q1OverallPerformance ? parseInt(q1OverallPerformance) : 0,
        q2LikelyToHire: q2LikelyToHire ? parseInt(q2LikelyToHire) : 0,
        q3AreasOfImprovement: q3AreasOfImprovement || '',
        managerName,
        managerEmail,
        submittedAt: new Date()
      }
    });

    // Notify Student
    try {
      const studentEmail = student.email;
      const studentName = student.name;
      const weekLabel = `Report #${reportNumber} (${dateRange})`;
      const { sendManagerLogActionNotification, getBaseUrl } = await import('../services/email.service');
      
      sendManagerLogActionNotification(
        studentEmail,
        studentName,
        managerName,
        weekLabel,
        'Approved',
        performanceReview,
        getBaseUrl(req)
      ).catch(err => console.error('Error sending manager log action email:', err));
    } catch (e) {
      console.error('Error triggering manager log action email:', e);
    }

    // 5. Log audit trail
    logAudit({
      recordId: studentId,
      userRole: 'manager',
      userName: managerName,
      userEmail: managerEmail,
      actionType: 'MANAGER_SUBMITTED_REPORT',
      reasonComment: `Submitted report #${reportNumber} for student ${student.name} (${student.rollNo})`
    });

    res.status(201).json({
      success: true,
      message: `Report #${reportNumber} successfully submitted.`
    });

  } catch (error: any) {
    console.error('Error submitting manager report:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while submitting the report.',
      error: error?.message
    });
  }
});

// TEMPORARY ENDPOINT TO SYNC MISSING LOGS
router.get('/sync-missing', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const doc = await getDoc();

    // Sync Core Task Logs
    const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
    const tasksRows = await tasksSheet.getRows();
    let taskCount = 0;
    for (const row of tasksRows) {
      const logId = row.get('Log_ID');
      if (!logId) continue;
      
      const existing = await prisma.coreTaskLog.findUnique({ where: { logId } });
      if (!existing) {
        await prisma.coreTaskLog.create({
          data: {
            logId,
            studentId: row.get('Student_ID'),
            reportNumber: parseInt(row.get('Report_Number')) || 1,
            dateRange: row.get('Date_Range'),
            taskDetails: row.get('Task_Details'),
            managerName: row.get('Manager_Name'),
            managerEmail: row.get('Manager_Email'),
            companyName: row.get('Company_Name') || '',
            submittedAt: new Date(row.get('Submitted_At') || new Date())
          }
        });
        taskCount++;
      }
    }

    // Sync Performance Reviews
    const reviewsSheet = doc.sheetsByTitle['Performance_Review'];
    const reviewRows = await reviewsSheet.getRows();
    let reviewCount = 0;
    for (const row of reviewRows) {
      const reviewId = row.get('Review_ID');
      if (!reviewId) continue;

      const existing = await prisma.performanceReview.findUnique({ where: { reviewId } });
      if (!existing) {
        await prisma.performanceReview.create({
          data: {
            reviewId,
            studentId: row.get('Student_ID'),
            reportNumber: parseInt(row.get('Report_Number')) || 1,
            dateRange: row.get('Date_Range'),
            reviewDetails: row.get('Review_Details'),
            q1OverallPerformance: parseInt(row.get('Q1_Overall_Performance')) || 0,
            q2LikelyToHire: parseInt(row.get('Q2_Likely_To_Hire')) || 0,
            q3AreasOfImprovement: row.get('Q3_Areas_Of_Improvement') || '',
            managerName: row.get('Manager_Name'),
            managerEmail: row.get('Manager_Email'),
            submittedAt: new Date(row.get('Submitted_At') || new Date())
          }
        });
        reviewCount++;
      }
    }

    res.json({ success: true, message: `Synced ${taskCount} task logs and ${reviewCount} reviews.` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message });
  }
});

export default router;
