import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { writeQueue } from '../utils/writeQueue';
import {
  validateRegistrationData,
  validateLoginData
} from '../utils/validation';
import {
  createUserAccount,
  findUserByEmail,
  registerStudentAtomic,
  getDoc,
  getFormSettings,
  storeVerificationToken,
  verifyEmailToken,
  storePasswordResetToken,
  verifyPasswordResetToken,
  updatePassword,
  markEmailVerified,
  updateUserLogin
} from '../services/sheets.service';
import {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  generateVerificationToken,
  generateResetToken
} from '../services/auth.service';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendManagerSetupEmail,
  getBaseUrl
} from '../services/email.service';
import { logAudit } from '../services/audit.service';
import { authLimiter } from '../middleware/rateLimit';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

// Student registration
router.post('/register', authLimiter, async (req: Request, res: Response) => {
  try {
    const data = req.body;

    // 1. Check Deadline Settings
    const settings = await getFormSettings();
    const formOpen = settings['Form_Open'] === 'Yes';
    const deadlineDate = new Date(`${settings['Deadline_Date']}T${settings['Deadline_Time'] || '23:59'}:00`);
    const now = new Date();
    const isPastDeadline = now.getTime() > deadlineDate.getTime();
    const acceptAfterDeadline = settings['Accept_After_Deadline'] === 'Yes';

    if (!formOpen) {
      return res.status(403).json({
        success: false,
        message: 'Registration is currently closed by the administrator.'
      });
    }

    if (isPastDeadline && !acceptAfterDeadline) {
      return res.status(403).json({
        success: false,
        message: 'The registration deadline has passed. Late submissions are not accepted.'
      });
    }

    // 2. Validate registration payload
    const validation = validateRegistrationData(data);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    // 3. Hash password
    const hashed = await hashPassword(data.password);
    const studentId = crypto.randomUUID();
    const isLate = isPastDeadline && acceptAfterDeadline;

    // 4. Create Student, Manager, HR and User records atomically
    try {
      await registerStudentAtomic({
        studentId,
        name: data.name,
        rollNo: data.rollNo,
        email: data.email,
        mobile: data.mobile,
        program: data.program,
        admissionYear: data.admissionYear,
        section: data.section,
        specialisation: data.specialisation,
        company: data.company,
        designation: data.designation,
        offerLetterUrl: data.offerLetterUrl,
        startDate: data.startDate,
        endDate: data.endDate,
        reportingFrequency: data.frequency,
        registrationStatus: 'Review_Pending',
        submittedAfterDeadline: isLate,
        sourceOfInternship: data.sourceOfInternship || 'Campus Placement',
        selfDeclaration: Boolean(data.selfDeclaration),
        managerName: data.managerName,
        managerDesignation: data.managerDesignation,
        managerEmail: data.managerEmail,
        managerPhone: data.managerPhone,
        detailsProvided: !data.managerProvidedDetailsLater,
        hrName: data.sourceOfInternship === 'Self Sourced' ? data.hrName : '',
        hrEmail: data.sourceOfInternship === 'Self Sourced' ? data.hrEmail : '',
        hrPhone: data.sourceOfInternship === 'Self Sourced' ? data.hrPhone : '',
        passwordHash: hashed
      });
    } catch (err: any) {
      if (err.code === 'DUPLICATE_ROLL') {
        return res.status(400).json({ success: false, message: 'Roll number is already registered.' });
      }
      if (err.code === 'DUPLICATE_EMAIL') {
        return res.status(400).json({ success: false, message: 'Email address is already registered.' });
      }
      throw err;
    }

    let devManagerLink: string | undefined = undefined;
    // 10. Manager account setup (if manager email provided, not "provided details later", and it's Campus Placement)
    if (data.managerEmail && !data.managerProvidedDetailsLater && data.sourceOfInternship !== 'Self Sourced') {
      const mgrEmail = data.managerEmail.toLowerCase().trim();
      const existingMgr = await findUserByEmail(mgrEmail);
      if (!existingMgr) {
        const managerId = crypto.randomUUID();
        // Generate placeholder hash that manager can reset via token
        const placeholderHash = await hashPassword(crypto.randomBytes(16).toString('hex'));
        
        await createUserAccount({
          userId: managerId,
          email: mgrEmail,
          passwordHash: placeholderHash,
          role: 'manager',
          displayName: data.managerName || 'Reporting Manager',
          emailVerified: true, // Auto-verified since it comes from verified student submission
          accountStatus: 'pending_verification'
        });

        // Store reset token to invite manager to set password
        const managerToken = generateResetToken();
        await storePasswordResetToken(managerToken, managerId, mgrEmail);
        
        const baseUrl = getBaseUrl(req);
        // Send email
        const mgrEmailSent = await sendManagerSetupEmail(mgrEmail, data.managerName, data.name, managerToken, baseUrl);
        if (!mgrEmailSent) {
          devManagerLink = `${baseUrl}/reset-password?token=${managerToken}`;
        }
      }
    }
    // Check if this manager is assigned to multiple students
    if (data.managerEmail && data.sourceOfInternship !== 'Self Sourced') {
      try {
        const doc = await getDoc();
        const managerSheet = doc.sheetsByTitle['Manager_Details'];
        const managerRows = await managerSheet.getRows();
        const existingStudentsForMgr = managerRows.filter(
          r => r.get('Manager_Email')?.toLowerCase().trim() === data.managerEmail.toLowerCase().trim()
        );

        const studentsSheet = doc.sheetsByTitle['Students'];
        const studentRows = await studentsSheet.getRows();

        const activeMappings = existingStudentsForMgr.filter(mr => {
          const stdId = mr.get('Student_ID');
          const stdRow = studentRows.find(sr => sr.get('Student_ID') === stdId);
          return stdRow && stdRow.get('Source_Of_Internship') !== 'Self Sourced';
        });

        if (activeMappings.length > 1) {
          const mappedStudentsList = activeMappings.map(mr => {
            const stdId = mr.get('Student_ID');
            const stdRow = studentRows.find(sr => sr.get('Student_ID') === stdId);
            return {
              name: stdRow ? stdRow.get('Name') : 'Unknown Student',
              rollNo: stdRow ? stdRow.get('Roll_No') : 'N/A',
              company: stdRow ? stdRow.get('Company') : 'N/A'
            };
          });

          const { sendManagerMultipleStudentsNotification } = await import('../services/email.service');
          sendManagerMultipleStudentsNotification(
            data.managerEmail.toLowerCase().trim(),
            data.managerName || 'Reporting Manager',
            mappedStudentsList
          ).catch(err => console.error('Error sending multiple students notification to manager:', err));
        }
      } catch (e) {
        console.error('Error checking/notifying multiple students for manager:', e);
      }
    }

    const baseUrl = getBaseUrl(req);

    // 11. Send Student verification email
    const verifyToken = generateVerificationToken();
    await storeVerificationToken(verifyToken, studentId, data.email);
    const emailSent = await sendVerificationEmail(data.email, data.name, verifyToken, baseUrl);

    // 12. Log audit
    logAudit({
      recordId: studentId,
      userRole: 'student',
      userName: data.name,
      userEmail: data.email,
      actionType: 'STUDENT_REGISTERED',
      reasonComment: isLate ? 'Registration submitted after deadline (late approval allowed)' : 'Normal registration'
    });

      const isDev = process.env.NODE_ENV !== 'production' && process.env.RENDER !== 'true';

      res.status(201).json({
        success: true,
        message: 'Registration successful! Please check your email to verify your account.',
        devVerificationLink: (!emailSent && isDev) ? `${baseUrl}/verify-email?token=${verifyToken}` : undefined,
        devManagerLink: isDev ? devManagerLink : undefined
      });

  } catch (error: any) {
    console.error('Registration error:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred during registration. Please try again.'
    });
  }
});

// Login
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const data = req.body;
    const validation = validateLoginData(data);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const input = data.emailOrRollNo.toLowerCase().trim();
    let user: any = null;

    // A. Check if the input is an email
    if (input.includes('@')) {
      user = await findUserByEmail(input);
    } else {
      // B. Input is Roll No, find student roll row
      const doc = await getDoc();
      const studentsSheet = doc.sheetsByTitle['Students'];
      const studentRows = await studentsSheet.getRows();
      const studentRow = studentRows.find(
        r => r.get('Roll_No')?.toLowerCase().trim() === input
      );
      if (studentRow) {
        const studentEmail = studentRow.get('Email');
        user = await findUserByEmail(studentEmail);
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email/roll number or password.'
      });
    }

    // C. Check account status
    if (user.accountStatus === 'disabled') {
      return res.status(403).json({
        success: false,
        message: 'Your account has been disabled. Please contact the administrator.'
      });
    }

    if (user.accountStatus === 'pending_verification') {
      return res.status(403).json({
        success: false,
        message: 'Please verify your email address to activate your account.'
      });
    }

    // D. Compare password
    const match = await comparePassword(data.password, user.passwordHash);
    if (!match) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email/roll number or password.'
      });
    }

    // E. Generate tokens
    const payload = {
      userId: user.userId,
      email: user.email,
      role: user.role,
      name: user.displayName
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken({ userId: user.userId });

    // F. Update login timestamp
    await updateUserLogin(user.email);

    // G. Audit Log
    logAudit({
      recordId: user.userId,
      userRole: user.role,
      userName: user.displayName,
      userEmail: user.email,
      actionType: `${user.role.toUpperCase()}_LOGIN`
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.userId,
          userId: user.userId,
          email: user.email,
          role: user.role,
          name: user.displayName
        }
      }
    });

  } catch (error: any) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred during login.'
    });
  }
});

// Verify email
router.get('/verify-email', authLimiter, async (req: Request, res: Response) => {
  try {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Verification token is required.'
      });
    }

    const userId = await verifyEmailToken(token);
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token.'
      });
    }

    // Activate the user
    await markEmailVerified(userId);

    // Get verified user info for audit
    const doc = await getDoc();
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await usersSheet.getRows();
    const userRow = rows.find(r => r.get('User_ID') === userId);

    if (userRow) {
      logAudit({
        recordId: userId,
        userRole: userRow.get('Role'),
        userName: userRow.get('Display_Name'),
        userEmail: userRow.get('Email'),
        actionType: 'STUDENT_EMAIL_VERIFIED'
      });
    }

    res.json({
      success: true,
      message: 'Email verified successfully! You can now log in.'
    });

  } catch (error: any) {
    console.error('Email verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify email.'
    });
  }
});

// Forgot password
router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.'
      });
    }

    const user = await findUserByEmail(email);
    if (!user) {
      // Graceful response for security - don't leak account existence
      return res.json({
        success: true,
        message: 'If the email is registered, a password reset link has been sent.'
      });
    }

    const resetToken = generateResetToken();
    await storePasswordResetToken(resetToken, user.userId, user.email);
    const baseUrl = getBaseUrl(req);
    const emailSent = await sendPasswordResetEmail(user.email, user.displayName, resetToken, baseUrl);

    logAudit({
      recordId: user.userId,
      userRole: user.role,
      userName: user.displayName,
      userEmail: user.email,
      actionType: 'PASSWORD_RESET_REQUESTED'
    });

    res.json({
      success: true,
      message: 'If the email is registered, a password reset link has been sent.',
      devResetLink: (!emailSent && process.env.NODE_ENV !== 'production' && process.env.RENDER !== 'true') ? `${baseUrl}/reset-password?token=${resetToken}` : undefined
    });

  } catch (error: any) {
    console.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while requesting a password reset.'
    });
  }
});

// Reset password
router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;
    if (!token || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required.'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.'
      });
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword) || !/[!@#$%^&*(),.?":{}|<>]/.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Password must contain uppercase, lowercase, number, and a special character.'
      });
    }

    const userId = await verifyPasswordResetToken(token);
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token.'
      });
    }

    const hashed = await hashPassword(newPassword);
    await updatePassword(userId, hashed);

    // Get user details for audit and status activation (managers are pending password reset before they act)
    const doc = await getDoc();
    const usersSheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await usersSheet.getRows();
    const userRow = rows.find(r => r.get('User_ID') === userId);

    if (userRow) {
      // If a manager activates their account by setting a password, change state to active
      if (userRow.get('Role') === 'manager' && userRow.get('Account_Status') === 'pending_verification') {
        userRow.set('Account_Status', 'active');
        await writeQueue.enqueue(() => userRow.save(), 'updateUserAccountStatus');
      }

      logAudit({
        recordId: userId,
        userRole: userRow.get('Role'),
        userName: userRow.get('Display_Name'),
        userEmail: userRow.get('Email'),
        actionType: 'PASSWORD_RESET_COMPLETED'
      });
    }

    res.json({
      success: true,
      message: 'Password reset successfully. You can now log in.'
    });

  } catch (error: any) {
    console.error('Password reset error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reset password.'
    });
  }
});

// Refresh token
router.post('/refresh', authLimiter, async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token is required.'
      });
    }

    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token.'
      });
    }

    // Load user account
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const row = rows.find(r => r.get('User_ID') === decoded.userId);

    if (!row || row.get('Account_Status') === 'disabled') {
      return res.status(401).json({
        success: false,
        message: 'User account disabled or not found.'
      });
    }

    const newAccessToken = generateAccessToken({
      userId: row.get('User_ID'),
      email: row.get('Email'),
      role: row.get('Role'),
      name: row.get('Display_Name')
    });

    res.json({
      success: true,
      data: {
        accessToken: newAccessToken
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Token refresh failed.'
    });
  }
});

// GET specialisations (Public route for registration dropdown)
router.get('/specialisations', async (req: Request, res: Response) => {
  try {
    const { getSpecialisations } = await import('../services/sheets.service');
    const specs = await getSpecialisations();
    res.json({
      success: true,
      data: specs
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve specialisations.' });
  }
});

// GET current authenticated user dynamically from sheet (removes session caching stale issues)
router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated.' });
    }

    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const row = rows.find(r => r.get('User_ID') === req.user?.userId);

    if (!row || row.get('Account_Status') === 'disabled') {
      return res.status(401).json({ success: false, message: 'User account disabled or not found.' });
    }

    const currentRole = row.get('Role');
    const tokenRole = req.user.role;

    let newAccessToken = null;
    if (currentRole !== tokenRole) {
      newAccessToken = generateAccessToken({
        userId: row.get('User_ID'),
        email: row.get('Email'),
        role: currentRole,
        name: row.get('Display_Name')
      });
    }

    res.json({
      success: true,
      data: {
        user: {
          id: row.get('User_ID'),
          userId: row.get('User_ID'),
          email: row.get('Email'),
          role: currentRole,
          name: row.get('Display_Name')
        },
        accessToken: newAccessToken
      }
    });
  } catch (error: any) {
    console.error('Error fetching /me:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve current user info.' });
  }
});

// POST change password (authenticated)
router.post('/change-password', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized.' });
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New passwords do not match.' });
    }

    // Enforce password complexity rules on new password
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword) || !/[!@#$%^&*(),.?":{}|<>]/.test(newPassword)) {
      return res.status(400).json({ success: false, message: 'Password must contain uppercase, lowercase, number, and a special character.' });
    }

    // Load user account to verify current password
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['User_Accounts'];
    const rows = await sheet.getRows();
    const userRow = rows.find(r => r.get('User_ID') === userId);

    if (!userRow) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const isMatch = await comparePassword(currentPassword, userRow.get('Password_Hash'));
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const hashed = await hashPassword(newPassword);
    userRow.set('Password_Hash', hashed);
    
    // If manager, activate status
    if (userRow.get('Role') === 'manager' && userRow.get('Account_Status') === 'pending_verification') {
      userRow.set('Account_Status', 'active');
    }
    
    await writeQueue.enqueue(() => userRow.save(), 'changeUserPassword');

    // Invalidate user cache
    const { clearUsersCache } = await import('../services/sheets.service');
    clearUsersCache();

    logAudit({
      recordId: userId,
      userRole: userRow.get('Role'),
      userName: userRow.get('Display_Name'),
      userEmail: userRow.get('Email'),
      actionType: 'PASSWORD_CHANGED_BY_USER'
    });

    res.json({ success: true, message: 'Password updated successfully.' });

  } catch (error: any) {
    console.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

export default router;

