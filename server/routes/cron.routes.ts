import { Router, Request, Response } from 'express';
import { getDoc, getFormSettings } from '../services/db.service';
import { sendNotification, getBaseUrl } from '../services/email.service';

const router = Router();

function parseSafeDate(dateStr: string): Date {
  if (!dateStr) return new Date(NaN);
  if (dateStr.includes('-')) return new Date(dateStr);
  const parts = dateStr.split('/');
  if (parts.length === 3) {
    const [dd, mm, yyyy] = parts;
    return new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`);
  }
  return new Date(NaN);
}

// Security: require ?secret= configured in env
router.get('/daily', async (req: Request, res: Response) => {
  const secret = req.query.secret;
  const configuredSecret = process.env.CRON_SECRET;

  if (configuredSecret && secret !== configuredSecret) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron access.' });
  }

  try {
    const doc = await getDoc();
    const settings = await getFormSettings();
    const formOpen = settings['Form_Open'] === 'Yes';
    
    if (!formOpen) {
       return res.json({ success: true, message: 'Form is closed. No cron executed.' });
    }

    const studentsSheet = doc.sheetsByTitle['Students'];
    const tasksSheet = doc.sheetsByTitle['Core_Task_Log'];
    
    const students = await studentsSheet.getRows();
    const tasks = await tasksSheet.getRows();

    let emailsSent = 0;
    const now = new Date();

    for (const student of students) {
       const status = student.get('Registration_Status');
       if (status !== 'Approved') continue;

       const isCampus = student.get('Source_Of_Internship') !== 'Self Sourced';
       const studentEmail = student.get('Email');
       const studentName = student.get('Name');
       
       // Calculate end date proximity
       const endDateStr = student.get('End_Date');
       const endDate = parseSafeDate(endDateStr);

       if (!isNaN(endDate.getTime())) {
         const diffTime = endDate.getTime() - now.getTime();
         const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

         // Final report deadline reminder
         if (diffDays === 7 || diffDays === 1) {
            const finalSignOff = student.get('Final_Sign_Off');
            if (finalSignOff !== 'completed' && finalSignOff !== 'Completed' && finalSignOff !== 'Approved') {
               const subject = `Reminder: Final Internship Report Deadline Approaching - ${diffDays} day(s) left`;
               const html = `<p>Dear ${studentName},</p><p>Your internship end date is approaching (${endDateStr}). Please ensure you submit your Final Internship Report on the portal.</p>`;
               await sendNotification(studentEmail, subject, html);
               emailsSent++;
            }
         }
       }
    }

    return res.json({ success: true, message: `Cron executed. Sent ${emailsSent} reminder emails.` });
  } catch (error) {
    console.error('Cron Error:', error);
    return res.status(500).json({ success: false, message: 'Cron execution failed.' });
  }
});

router.get('/sync-email-queue', async (req: Request, res: Response) => {
  const secret = req.query.secret;
  const configuredSecret = process.env.CRON_SECRET;

  if (configuredSecret && secret !== configuredSecret) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron access.' });
  }

  try {
    const { prisma } = await import('../services/db.service');
    const doc = await getDoc();
    const queueSheet = doc.sheetsByTitle['Email_Queue'];
    const rows = await queueSheet.getRows();

    // Find emails in Prisma that are currently Pending
    const pendingEmails = await prisma.emailQueue.findMany({ where: { status: 'Pending' } });

    const debugInfo: any[] = [];

    let syncedCount = 0;
    for (const pendingEmail of pendingEmails) {
      const sheetRow = rows.find(r => {
        const idVal = r.get('ID') || r.get('Queue_ID');
        return idVal && String(idVal).trim() === pendingEmail.queueId;
      });
      
      const rowStatus = sheetRow ? sheetRow.get('Status') : null;
      debugInfo.push({
        queueId: pendingEmail.queueId,
        foundInSheet: !!sheetRow,
        rowStatus
      });
      
      if (sheetRow && String(rowStatus).trim() === 'Sent') {
        const processedAtStr = sheetRow.get('Processed_At');
        const processedAt = processedAtStr ? new Date(processedAtStr) : new Date();

        await prisma.emailQueue.update({
          where: { queueId: pendingEmail.queueId },
          data: {
            status: 'Sent',
            processedAt,
          }
        });
        syncedCount++;
      }
    }

    return res.json({ 
      success: true, 
      message: `Synced ${syncedCount} emails from Google Sheets to database.`,
      debug: {
        pendingEmailsInDB: pendingEmails.length,
        totalSheetRows: rows.length,
        details: debugInfo
      }
    });
  } catch (error) {
    console.error('Error syncing email queue:', error);
    return res.status(500).json({ success: false, message: 'Email queue sync failed.' });
  }
});

export default router;
