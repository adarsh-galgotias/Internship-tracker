import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  validateRegistrationData,
  validateLoginData
} from '../utils/validation';
import {
  createUserAccount,
  findUserByEmail,
  registerStudentAtomic,
  getFormSettings,
  storeVerificationToken,
  verifyEmailToken,
  storePasswordResetToken,
  verifyPasswordResetToken,
  updatePassword,
  markEmailVerified,
  updateUserLogin,
  prisma,
  clearUsersCache,
  getISTTimestamp
} from '../services/db.service';
import { syncToSheet } from '../services/sheets-sync.service';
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
    // 10. Manager account setup
    if (data.managerEmail && !data.managerProvidedDetailsLater && data.sourceOfInternship !== 'Self Sourced') {
      const mgrEmail = data.managerEmail.toLowerCase().trim();
      const existingMgr = await findUserByEmail(mgrEmail);
      if (!existingMgr) {
        const managerId = crypto.randomUUID();
        const placeholderHash = await hashPassword(crypto.randomBytes(16).toString('hex'));
        
        await createUserAccount({
          userId: managerId,
          email: mgrEmail,
          passwordHash: placeholderHash,
          role: 'manager',
          displayName: data.managerName || 'Reporting Manager',
          emailVerified: true,
          accountStatus: 'pending_verification'
        });

        const managerToken = generateResetToken();
        await storePasswordResetToken(managerToken, managerId, mgrEmail);
        
        const baseUrl = getBaseUrl(req);
        const mgrEmailSent = await sendManagerSetupEmail(mgrEmail, data.managerName, data.name, managerToken, baseUrl);
        if (!mgrEmailSent) {
          devManagerLink = `${baseUrl}/reset-password?token=${managerToken}`;
        }
      }
    }
    
    // Check if this manager is assigned to multiple students
    if (data.managerEmail && data.sourceOfInternship !== 'Self Sourced') {
      try {
        const managerEmailNorm = data.managerEmail.toLowerCase().trim();
        const existingStudentsForMgr = await prisma.managerDetail.findMany({
          where: { managerEmail: managerEmailNorm },
          include: { student: true }
        });

        const activeMappings = existingStudentsForMgr.filter(mr => 
          mr.student && mr.student.sourceOfInternship !== 'Self Sourced'
        );

        if (activeMappings.length > 1) {
          const mappedStudentsList = activeMappings.map(mr => ({
            name: mr.student?.name || 'Unknown Student',
            rollNo: mr.student?.rollNo || 'N/A',
            company: mr.student?.company || 'N/A'
          }));

          const { sendManagerMultipleStudentsNotification } = await import('../services/email.service');
          sendManagerMultipleStudentsNotification(
            managerEmailNorm,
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
      const student = await prisma.student.findUnique({ where: { rollNo: input } });
      if (student) {
        user = await findUserByEmail(student.email);
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Account does not exist.'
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
    const userRow = await prisma.userAccount.findUnique({ where: { userId } });
    if (userRow) {
      logAudit({
        recordId: userId,
        userRole: userRow.role,
        userName: userRow.displayName,
        userEmail: userRow.email,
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

    // Get user details for audit and status activation
    const userRow = await prisma.userAccount.findUnique({ where: { userId } });

    if (userRow) {
      if (userRow.role === 'manager' && userRow.accountStatus === 'pending_verification') {
        await prisma.userAccount.update({ where: { userId }, data: { accountStatus: 'active' } });
        syncToSheet('User_Accounts', { Account_Status: 'active' }, 'User_ID', userId, true);
      }

      logAudit({
        recordId: userId,
        userRole: userRow.role,
        userName: userRow.displayName,
        userEmail: userRow.email,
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
    const row = await prisma.userAccount.findUnique({ where: { userId: decoded.userId } });

    if (!row || row.accountStatus === 'disabled') {
      return res.status(401).json({
        success: false,
        message: 'User account disabled or not found.'
      });
    }

    const newAccessToken = generateAccessToken({
      userId: row.userId,
      email: row.email,
      role: row.role,
      name: row.displayName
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

// GET specialisations
router.get('/specialisations', async (req: Request, res: Response) => {
  try {
    const { getSpecialisations } = await import('../services/db.service');
    const specs = await getSpecialisations();
    res.json({
      success: true,
      data: specs
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve specialisations.' });
  }
});

// GET current authenticated user dynamically
router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated.' });
    }

    const row = await prisma.userAccount.findUnique({ where: { userId: req.user.userId } });

    if (!row || row.accountStatus === 'disabled') {
      return res.status(401).json({ success: false, message: 'User account disabled or not found.' });
    }

    const currentRole = row.role;
    const tokenRole = req.user.role;

    let newAccessToken = null;
    if (currentRole !== tokenRole) {
      newAccessToken = generateAccessToken({
        userId: row.userId,
        email: row.email,
        role: currentRole,
        name: row.displayName
      });
    }

    res.json({
      success: true,
      data: {
        user: {
          id: row.userId,
          userId: row.userId,
          email: row.email,
          role: currentRole,
          name: row.displayName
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
    const userRow = await prisma.userAccount.findUnique({ where: { userId } });

    if (!userRow) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const isMatch = await comparePassword(currentPassword, userRow.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const hashed = await hashPassword(newPassword);
    
    await prisma.userAccount.update({
      where: { userId },
      data: { 
        passwordHash: hashed,
        accountStatus: (userRow.role === 'manager' && userRow.accountStatus === 'pending_verification') ? 'active' : userRow.accountStatus 
      }
    });

    syncToSheet('User_Accounts', {
      Password_Hash: hashed,
      Account_Status: (userRow.role === 'manager' && userRow.accountStatus === 'pending_verification') ? 'active' : userRow.accountStatus
    }, 'User_ID', userId, true);

    clearUsersCache();

    logAudit({
      recordId: userId,
      userRole: userRow.role,
      userName: userRow.displayName,
      userEmail: userRow.email,
      actionType: 'PASSWORD_CHANGED_BY_USER'
    });

    res.json({ success: true, message: 'Password updated successfully.' });

  } catch (error: any) {
    console.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

// For moodle sso 


router.get('/moodle', async (req, res) => {
  const token = req.query.token as string;
  const portalFrontendUrl = process.env.APP_URL || "http://localhost:3000";
  const moodleSecret = "galgotias-internship-portal-jwt-secret-2026-secure-key";

  console.log("=========================================");
  console.log("🚀 Moodle SSO Request Received!");
  console.log("=========================================");

  if (!token) {
    return res.redirect(`${portalFrontendUrl}/login?error=no_token`);
  }

  try {
    // 1. Moodle ke incoming JWT token ko verify aur decode karo
    const decodedMoodleUser = jwt.verify(token, moodleSecret) as any;

    console.log(decodedMoodleUser);
    const email = decodedMoodleUser.email;
    const name = decodedMoodleUser.firstname || email.split('@')[0];
    const phone = decodedMoodleUser.phone;
    const rollNo = decodedMoodleUser.username;
    const department = decodedMoodleUser.department;
    

    console.log(`🔍 Checking user in Database: ${email}`);

    // 2. Database mein check karo kya user registered hai
    const userAccount = await prisma.userAccount.findUnique({
      where: { email: email }
    });

  // ─── CASE 1: USER DB MEIN HAI -> LOGIN JWT GENERATE KARO ─────────────────
    // ─── CASE 1: USER DB MEIN HAI -> LOGIN JWT GENERATE KARO ─────────────────
    if (userAccount) {
      console.log(`⚡ User [${email}] exists. Generating Secure Portal Session JWT...`);
      
      // 1. Setup payload with all parameters required by your AuthUser structure
      const tokenPayload = {
        userId: userAccount.userId,
        email: userAccount.email,
        role: userAccount.role,
        name: userAccount.displayName || userAccount.email.split('@')[0]
      };

      // 2. 🌟 CRITICAL: Use your app's standard services to sign the tokens!
      const portalSessionToken = generateAccessToken(tokenPayload);
      const portalRefreshToken = generateRefreshToken({ userId: userAccount.userId });

      console.log("🎟️ System-matched Access and Refresh tokens generated successfully.");
      console.log("=========================================");
      
      // 3. Send BOTH tokens via URL parameters back to the frontend dashboard route
      return res.redirect(`${portalFrontendUrl}/dashboard?session_token=${portalSessionToken}&refresh_token=${portalRefreshToken}`);
    }

    // ─── CASE 2: USER DB MEIN NAHI HAI -> DATA KO JWT MEIN PACK KARKE REGISTER PAR BHEJO ───
    console.log(`✨ User [${email}] NOT found. Creating a secure prefill token...`);
    
    // Data ko khule aam URL mein bhejne ki jagah hum use ek temporary JWT mein pack kar rahe hain
    const prefillToken = jwt.sign(
      { email: email, name: name, phone: phone, rollNo:rollNo, department: department, sso: true },
      process.env.JWT_SECRET!,
      { expiresIn: '15m' } // Yeh token sirf 15 minute ke liye valid rahega
    );

    console.log("📦 Data packed into secure JWT. Redirecting to registration form...");
    console.log("=========================================");
    
    return res.redirect(`${portalFrontendUrl}/register?prefill_token=${prefillToken}`);

  } catch (error: any) {
    console.error("❌ Moodle SSO Authentication Failed:", error.message);
    console.log("=========================================");
    return res.redirect(`${portalFrontendUrl}/login?error=invalid_token`);
  }
});

// router.get('/moodle', async (req, res) => {
//   const token = req.query.token as string;
//   const portalFrontendUrl = process.env.APP_URL || "http://localhost:3000";
//   const moodleSecret = "galgotias-internship-portal-jwt-secret-2026-secure-key";

//   console.log("=========================================");
//   console.log("🚀 Moodle SSO Hit Detected!");
//   console.log("=========================================");

//   if (!token) {
//     return res.redirect(`${portalFrontendUrl}/login?error=no_token`);
//   }

//   try {
//     const decodedMoodleUser = jwt.verify(token, moodleSecret) as any;
//     const email = decodedMoodleUser.email;

//     console.log("✅ SUCCESS: User authenticated successfully from Moodle!");
//     console.log(`👤 Logged In User Email: ${email}`);

//     // ─── SESSION GENERATION FOR PORTAL ─────────────────────────────────────
//     // Aapke portal ke env mein jo main JWT_SECRET hai, usse naya token banao
//     // Taaki portal ka frontend ise as a valid login session accept kare
//     const portalSessionToken = jwt.sign(
//       { 
//         email: email, 
//         role: 'student' // Moodle se aane wale mostly students honge
//       },
//       process.env.JWT_SECRET!, // Portal ka main secret key
//       { expiresIn: '24h' }
//     );

//     console.log("🎟️ Generated Portal Session Token for Frontend.");
//     console.log("=========================================");

//     // Naye session_token ko URL ke sath frontend par bhej do
//     return res.redirect(`${portalFrontendUrl}/dashboard?session_token=${portalSessionToken}`);

//   } catch (error: any) {
//     console.error("❌ JWT Verification Failed:", error.message);
//     console.log("=========================================");
//     return res.redirect(`${portalFrontendUrl}/login?error=invalid_token`);
//   }
// });

export default router;
