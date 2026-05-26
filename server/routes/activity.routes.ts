import { Router, Response } from 'express';
import { AuthenticatedRequest, authenticate } from '../middleware/auth';
import { getDoc } from '../services/sheets.service';

const router = Router();

// All authenticated users can access their own activity logs
router.use(authenticate);

// GET /api/activity/my-logs — returns audit logs filtered to current user's email
router.get('/my-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userEmail = req.user?.email;
    if (!userEmail) {
      return res.status(400).json({ success: false, message: 'Invalid token payload.' });
    }

    const page = parseInt(req.query.page as string || '1');
    const limit = parseInt(req.query.limit as string || '25');

    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Audit_Logs'];
    if (!sheet) {
      return res.json({ success: true, data: [], total: 0, page: 1, totalPages: 0 });
    }

    const rows = await sheet.getRows();

    // Filter logs where the user's email matches as actor OR as the record target
    let logs = rows
      .map(r => ({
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
        timestamp: r.get('Timestamp')
      }))
      .filter(l =>
        l.userEmail?.toLowerCase() === userEmail.toLowerCase() ||
        l.recordId?.toLowerCase() === req.user?.userId?.toLowerCase()
      );

    // Sort newest first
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
    console.error('Error fetching user activity logs:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve activity logs.' });
  }
});

export default router;
