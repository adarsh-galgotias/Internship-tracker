import { getDoc } from './server/services/sheets-sync.service.ts';
import { prisma } from './server/services/db.service.ts';
import 'dotenv/config';

async function syncMissingLogs() {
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
  console.log(`Synced ${taskCount} missing task logs.`);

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
  console.log(`Synced ${reviewCount} missing performance reviews.`);
}

syncMissingLogs().catch(console.error);
