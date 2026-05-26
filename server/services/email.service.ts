import nodemailer from 'nodemailer';
import * as dotenv from 'dotenv';
import path from 'path';
import { logAudit } from './audit.service';
import { queueEmail } from './sheets.service';

// Force load env from the absolute path of the workspace root to avoid any cwd issues
const envPath = path.resolve(process.cwd(), '.env');
dotenv.config({ path: envPath });

// Helper to strip quotes and trim whitespaces from environment variables
function cleanEnvValue(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]|['"]$/g, '');
}

function cleanBaseUrl(url: string): string {
  if (!url) return '';
  return url.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
}

const APP_URL = cleanBaseUrl(process.env.APP_URL) || 'http://localhost:3000';
const EMAIL_FROM = cleanEnvValue(process.env.EMAIL_FROM) || 'GU_SOB Internship Portal <noreply.gusob@gmail.com>';

function escapeHtml(unsafe: string): string {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function getBaseUrl(req: any): string {
  // 1. If we have a request context, prioritize it to guarantee accuracy based on user's current session
  if (req) {
    const protocol = req.protocol || 'http';
    const host = req.get ? req.get('host') : (req.headers?.host || '');
    if (host) {
      return `${protocol}://${host}`;
    }
  }

  // 2. Fallback to configured APP_URL
  const configAppUrl = cleanEnvValue(process.env.APP_URL);
  if (configAppUrl) {
    return cleanBaseUrl(configAppUrl);
  }

  return 'http://localhost:3000';
}

function getTransporter() {
  const EMAIL_HOST = cleanEnvValue(process.env.EMAIL_HOST);
  const EMAIL_PORT = parseInt(cleanEnvValue(process.env.EMAIL_PORT) || '587', 10);
  const EMAIL_USER = cleanEnvValue(process.env.EMAIL_USER);
  const EMAIL_PASS = cleanEnvValue(process.env.EMAIL_PASS);

  if (process.env.DEBUG_EMAIL === 'true') {
    console.log('📧 [SMTP Debug] Transporter configuration evaluation:', {
      cwd: process.cwd(),
      envPath,
      EMAIL_HOST,
      EMAIL_PORT,
      EMAIL_USER: EMAIL_USER || 'undefined',
      EMAIL_PASS: EMAIL_PASS ? '********' : 'undefined',
      EMAIL_FROM
    });
  }

  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) {
    console.warn('⚠️ [SMTP Debug] Missing SMTP environment variables in process.env. getTransporter returning null.');
    return null;
  }
  return nodemailer.createTransport({
    host: EMAIL_HOST,
    port: EMAIL_PORT,
    secure: EMAIL_PORT === 465, // true for 465, false for others
    auth: {
      user: EMAIL_USER,
      pass: EMAIL_PASS,
    },
  });
}

async function sendImmediate(to: string, subject: string, htmlBody: string): Promise<boolean> {
  const isProduction = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
  if (isProduction) {
    console.log(`✉️ Running in production on Render. Queueing email [${subject}] to [${to}] in Google Sheets.`);
    return queueEmail(to, subject, htmlBody);
  }

  const transporter = getTransporter();
  if (!transporter) {
    console.warn(`⚠️ SMTP not configured. Fallback: Queueing email [${subject}] to [${to}] in Google Sheets.`);
    logAudit({
      recordId: 'SMTP_CONFIG_ERROR',
      userRole: 'system',
      userName: 'System Emailer',
      userEmail: to,
      actionType: 'EMAIL_SEND_FAILED',
      reasonComment: `SMTP not configured. Fallback queueing email: ${subject}`
    });
    return queueEmail(to, subject, htmlBody);
  }

  try {
    await transporter.sendMail({
      from: EMAIL_FROM,
      to,
      subject,
      html: htmlBody,
    });
    console.log(`📧 Email [${subject}] sent successfully to [${to}]`);
    return true;
  } catch (error: any) {
    console.error(`❌ Failed to send email [${subject}] to [${to}] via SMTP:`, error);
    logAudit({
      recordId: 'SMTP_SEND_ERROR',
      userRole: 'system',
      userName: 'System Emailer',
      userEmail: to,
      actionType: 'EMAIL_SEND_FAILED',
      reasonComment: `SMTP Error: ${error?.message || String(error)}. Fallback queueing email.`
    });
    console.log(`✉️ Fallback: Queueing email in Google Sheets...`);
    return queueEmail(to, subject, htmlBody);
  }
}

interface BatchedEmail {
  to: string;
  subject: string;
  htmlBody: string;
}

class EmailBatcher {
  private batches: Map<string, BatchedEmail[]> = new Map();
  private timers: Map<string, NodeJS.Timeout> = new Map();
  private batchWindowMs = 60000;

  async add(to: string, subject: string, htmlBody: string) {
    if (!this.batches.has(to)) {
      this.batches.set(to, []);
    }
    this.batches.get(to)!.push({ to, subject, htmlBody });

    if (this.timers.has(to)) {
      clearTimeout(this.timers.get(to)!);
    }

    this.timers.set(to, setTimeout(() => this.flush(to), this.batchWindowMs));
  }

  private async flush(to: string) {
    const emails = this.batches.get(to);
    this.batches.delete(to);
    this.timers.delete(to);

    if (!emails || emails.length === 0) return;

    if (emails.length === 1) {
      await sendImmediate(emails[0].to, emails[0].subject, emails[0].htmlBody);
    } else {
      const combinedSubject = "Multiple Notifications — Internship Portal";
      let combinedHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
          <h2 style="color: #B21B1C; text-align: center;">You have ${emails.length} new notifications</h2>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
      `;
      emails.forEach((e) => {
        combinedHtml += `
          <div style="margin-bottom: 20px; padding: 15px; background: #f9f9f9; border-left: 4px solid #B21B1C; border-radius: 4px;">
            <h3 style="margin-top: 0; color: #333;">${e.subject}</h3>
            <div>${e.htmlBody}</div>
          </div>
        `;
      });
      combinedHtml += `
          <p style="color: #666; font-size: 12px; text-align: center; margin-top: 30px;">
            &copy; ${new Date().getFullYear()} Galgotias University. All Rights Reserved.
          </p>
        </div>
      `;
      await sendImmediate(to, combinedSubject, combinedHtml);
    }
  }
}

export const emailBatcher = new EmailBatcher();

export async function sendNotification(to: string, subject: string, htmlBody: string): Promise<boolean> {
  // Batch emails directed to the same user
  emailBatcher.add(to, subject, htmlBody);
  return true;
}

export async function sendVerificationEmail(to: string, name: string, token: string, baseUrl?: string): Promise<boolean> {
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const verifyLink = `${finalBaseUrl}/verify-email?token=${token}`;
  const safeName = escapeHtml(name);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Verify Your Email Address</h2>
      <p>Dear ${safeName},</p>
      <p>Thank you for registering on the School of Business Internship Progress Report Portal. Please verify your email to activate your student account.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${verifyLink}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Verify Email Address</a>
      </div>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; color: #555;"><a href="${verifyLink}">${verifyLink}</a></p>
      <p>This verification link will expire in 24 hours.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Verify Your Email — Internship Portal', htmlBody);
}

export async function sendPasswordResetEmail(to: string, name: string, token: string, baseUrl?: string): Promise<boolean> {
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const resetLink = `${finalBaseUrl}/reset-password?token=${token}`;
  const safeName = escapeHtml(name);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Reset Your Password</h2>
      <p>Dear ${safeName},</p>
      <p>We received a request to reset your password for the Internship Progress Report Portal. Click the button below to set a new password:</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetLink}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Reset Password</a>
      </div>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; color: #555;"><a href="${resetLink}">${resetLink}</a></p>
      <p>This reset link will expire in 1 hour.</p>
      <p>If you did not request this, you can safely ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Reset Your Password — Internship Portal', htmlBody);
}

export async function sendFacultyAccountEmail(to: string, name: string, tempPassword: string, baseUrl?: string): Promise<boolean> {
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(to);
  const safePassword = escapeHtml(tempPassword);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Faculty Account Created</h2>
      <p>Dear Prof. ${safeName},</p>
      <p>An administrator has created your Faculty Account on the School of Business Internship Progress Report Portal.</p>
      <p>You can log in to the portal using these credentials:</p>
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Portal URL:</strong> <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
        <p style="margin: 5px 0;"><strong>Username / Email:</strong> ${safeEmail}</p>
        <p style="margin: 5px 0;"><strong>Temporary Password:</strong> <code style="font-size: 14px; background: #eee; padding: 2px 6px; border-radius: 3px;">${safePassword}</code></p>
      </div>
      <p style="color: #B21B1C;"><strong>Important:</strong> Please log in and change your password immediately from your account profile settings.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Faculty Account Created — Internship Portal', htmlBody);
}

export async function sendAdminAccountEmail(to: string, name: string, tempPassword: string, role: string, baseUrl?: string): Promise<boolean> {
  const roleDisplay = role === 'master_admin' ? 'Master Administrator' : 'Administrator';
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(to);
  const safePassword = escapeHtml(tempPassword);
  const safeRole = escapeHtml(roleDisplay);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">${safeRole} Account Created</h2>
      <p>Dear ${safeName},</p>
      <p>An administrator has created your <strong>${safeRole}</strong> Account on the School of Business Internship Progress Report Portal.</p>
      <p>You can log in to the portal using these credentials:</p>
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Portal URL:</strong> <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
        <p style="margin: 5px 0;"><strong>Role:</strong> ${safeRole}</p>
        <p style="margin: 5px 0;"><strong>Username / Email:</strong> ${safeEmail}</p>
        <p style="margin: 5px 0;"><strong>Temporary Password:</strong> <code style="font-size: 14px; background: #eee; padding: 2px 6px; border-radius: 3px;">${safePassword}</code></p>
      </div>
      <p style="color: #B21B1C;"><strong>Important:</strong> Please log in and change your password immediately from your account profile settings.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, `${roleDisplay} Account Created — Internship Portal`, htmlBody);
}

export async function sendManagerSetupEmail(to: string, managerName: string, studentName: string, token: string, baseUrl?: string): Promise<boolean> {
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const resetLink = `${finalBaseUrl}/reset-password?token=${token}`;
  const safeManagerName = escapeHtml(managerName);
  const safeStudentName = escapeHtml(studentName);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Manager Portal Access Setup</h2>
      <p>Dear ${safeManagerName},</p>
      <p>Your student, <strong>${safeStudentName}</strong>, has registered their internship details on the School of Business Internship Progress Report Portal and listed you as their Reporting Manager.</p>
      <p>To view their logs, submit periodic Task Logs, and perform Performance Reviews, please activate your account and set your password by clicking the button below:</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetLink}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Activate Account</a>
      </div>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; color: #555;"><a href="${resetLink}">${resetLink}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Activate Manager Account — Internship Portal', htmlBody);
}

export async function sendStudentProfileUpdateNotification(to: string, facultyName: string, studentName: string, rollNo: string, baseUrl?: string): Promise<boolean> {
  const safeFacultyName = escapeHtml(facultyName);
  const safeStudentName = escapeHtml(studentName);
  const safeRollNo = escapeHtml(rollNo);
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Student Profile Updated</h2>
      <p>Dear Prof. ${safeFacultyName},</p>
      <p>This is to inform you that your allotted student, <strong>${safeStudentName}</strong> (Roll No: ${safeRollNo}), has updated or resubmitted their internship profile details.</p>
      <p>Please log in to the Internship Portal to review and verify their details if required.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, `Student Profile Updated: ${safeStudentName} — Internship Portal`, htmlBody);
}

export async function sendStudentFinalReportNotification(to: string, facultyName: string, studentName: string, rollNo: string, attemptNumber: number, baseUrl?: string): Promise<boolean> {
  const safeFacultyName = escapeHtml(facultyName);
  const safeStudentName = escapeHtml(studentName);
  const safeRollNo = escapeHtml(rollNo);
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Final Internship Report Submitted</h2>
      <p>Dear Prof. ${safeFacultyName},</p>
      <p>Student <strong>${safeStudentName}</strong> (Roll No: ${safeRollNo}) has submitted their Final Internship Report (Attempt ${attemptNumber}) for your review and evaluation.</p>
      <p>Please log in to the Internship Portal, open the student's dossier, and evaluate their final report.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, `Final Report Submitted: ${safeStudentName} (Attempt ${attemptNumber}) — Internship Portal`, htmlBody);
}

export async function sendManagerLogActionNotification(to: string, studentName: string, managerName: string, weekLabel: string, status: string, feedback?: string, baseUrl?: string): Promise<boolean> {
  const safeStudentName = escapeHtml(studentName);
  const safeManagerName = escapeHtml(managerName);
  const safeWeekLabel = escapeHtml(weekLabel);
  const safeStatus = escapeHtml(status);
  const safeFeedback = escapeHtml(feedback || '');
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: ${status === 'Approved' ? '#2e7d32' : '#c62828'}; text-align: center;">Internship Progress Log ${safeStatus}</h2>
      <p>Dear ${safeStudentName},</p>
      <p>Your Reporting Manager, <strong>${safeManagerName}</strong>, has <strong>${safeStatus.toLowerCase()}</strong> your progress log for <strong>${safeWeekLabel}</strong>.</p>
      ${feedback ? `<div style="background-color: #f9f9f9; padding: 15px; border-left: 4px solid #B21B1C; margin: 20px 0;"><strong>Feedback / Remarks:</strong><br/>${safeFeedback}</div>` : ''}
      <p>Log in to the portal to view complete details.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, `Internship Log ${safeStatus}: ${safeWeekLabel} — Internship Portal`, htmlBody);
}

export async function sendFacultyReportEvaluationNotification(to: string, studentName: string, facultyName: string, status: string, marks?: number | string, feedback?: string, baseUrl?: string): Promise<boolean> {
  const safeStudentName = escapeHtml(studentName);
  const safeFacultyName = escapeHtml(facultyName);
  const safeStatus = escapeHtml(status);
  const safeMarks = escapeHtml(String(marks || ''));
  const safeFeedback = escapeHtml(feedback || '');
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const isApproved = status === 'Approved';
  
  const signOffHtml = isApproved ? `
    <div style="background-color: #e8f5e9; border: 1px solid #c8e6c9; padding: 15px; border-radius: 4px; margin: 20px 0;">
      <h3 style="color: #2e7d32; margin-top: 0;">Faculty Sign-Off Completed!</h3>
      <p style="margin-bottom: 0;">Congratulations! Prof. ${safeFacultyName} has completed the final sign-off for your internship portfolio. Your internship requirements have been fully verified and logged as complete.</p>
    </div>
  ` : '';

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: ${isApproved ? '#2e7d32' : '#c62828'}; text-align: center;">Final Report Evaluated: ${safeStatus}</h2>
      <p>Dear ${safeStudentName},</p>
      <p>Your assigned Faculty Advisor, <strong>Prof. ${safeFacultyName}</strong>, has evaluated your Final Internship Report and marked it as <strong>${safeStatus}</strong>.</p>
      
      ${signOffHtml}
      
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        ${marks ? `<p style="margin: 5px 0;"><strong>Marks Awarded:</strong> ${safeMarks} / 100</p>` : ''}
        ${feedback ? `<p style="margin: 5px 0;"><strong>Feedback / Comments:</strong><br/>${safeFeedback}</p>` : ''}
      </div>
      <p>Please log in to the portal for complete details.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  
  const subject = isApproved 
    ? `Final Report Evaluated: Approved & Internship Sign-Off Completed — Internship Portal` 
    : `Final Report Evaluated: ${safeStatus} — Internship Portal`;
    
  return sendNotification(to, subject, htmlBody);
}

export async function sendFacultySignOffNotification(to: string, studentName: string, facultyName: string): Promise<boolean> {
  const safeStudentName = escapeHtml(studentName);
  const safeFacultyName = escapeHtml(facultyName);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #2e7d32; text-align: center;">Faculty Sign-Off Completed</h2>
      <p>Dear ${safeStudentName},</p>
      <p>Congratulations! Your assigned Faculty Advisor, <strong>Prof. ${safeFacultyName}</strong>, has completed the final sign-off for your internship portfolio.</p>
      <p>Your internship requirements have been fully verified and logged as complete.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Internship Faculty Sign-Off Completed! — Internship Portal', htmlBody);
}

export async function sendStudentAllotmentNotification(to: string, facultyName: string, studentName: string, rollNo: string, companyName: string): Promise<boolean> {
  const safeFacultyName = escapeHtml(facultyName);
  const safeStudentName = escapeHtml(studentName);
  const safeRollNo = escapeHtml(rollNo);
  const safeCompany = escapeHtml(companyName);
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">New Student Allotment</h2>
      <p>Dear Prof. ${safeFacultyName},</p>
      <p>A new student has been allotted to you for internship supervision:</p>
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Student Name:</strong> ${safeStudentName}</p>
        <p style="margin: 5px 0;"><strong>Roll Number:</strong> ${safeRollNo}</p>
        <p style="margin: 5px 0;"><strong>Company:</strong> ${safeCompany}</p>
      </div>
      <p>Please log in to the portal to view their registration dossier and track their progress.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, `New Student Allotted: ${safeStudentName} — Internship Portal`, htmlBody);
}

export async function sendManagerMultipleStudentsNotification(to: string, managerName: string, studentsList: { name: string; rollNo: string; company: string }[]): Promise<boolean> {
  const safeManagerName = escapeHtml(managerName);
  const studentsRowsHtml = studentsList.map(s => `
    <tr style="border-bottom: 1px solid #eee;">
      <td style="padding: 10px; font-weight: bold;">${escapeHtml(s.name)}</td>
      <td style="padding: 10px;">${escapeHtml(s.rollNo)}</td>
      <td style="padding: 10px; font-style: italic;">${escapeHtml(s.company)}</td>
    </tr>
  `).join('');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #B21B1C; text-align: center;">Internship Supervision Update</h2>
      <p>Dear ${safeManagerName},</p>
      <p>This is to notify you that you are currently registered as the Reporting Manager for multiple students in our portal:</p>
      <table style="width: 100%; border-collapse: collapse; margin: 20px 0; text-align: left;">
        <thead>
          <tr style="background-color: #f2f2f2;">
            <th style="padding: 10px;">Student Name</th>
            <th style="padding: 10px;">Roll Number</th>
            <th style="padding: 10px;">Company</th>
          </tr>
        </thead>
        <tbody>
          ${studentsRowsHtml}
        </tbody>
      </table>
      <p>You can manage and submit progress reviews for all these students under your single login account.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;
  return sendNotification(to, 'Multiple Students Assigned — Internship Portal', htmlBody);
}

export async function sendStudentProfileStatusNotification(
  to: string,
  studentName: string,
  status: string,
  comments?: string,
  rejectedFields?: string[],
  baseUrl?: string
): Promise<boolean> {
  const safeName = escapeHtml(studentName || 'Student');
  const safeStatus = escapeHtml(status || 'N/A');
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);
  const isApproved = status === 'Approved';
  const statusColor = isApproved ? '#107C41' : '#B21B1C';

  let detailsHtml = '';
  if (!isApproved) {
    const fieldsText = rejectedFields && rejectedFields.length > 0
      ? `<p><strong>Flagged Fields Requiring Action:</strong></p>
         <ul>
           ${rejectedFields.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
         </ul>`
      : '';
    const commentsText = comments
      ? `<p><strong>Feedback from Faculty Reviewer:</strong></p>
         <blockquote style="border-left: 4px solid #B21B1C; margin: 10px 0; padding-left: 10px; color: #555;">${escapeHtml(comments)}</blockquote>`
      : '';
    detailsHtml = `
      <p>Please log in to your dashboard to correct the flagged details and resubmit your profile for verification.</p>
      ${fieldsText}
      ${commentsText}
    `;
  } else {
    detailsHtml = `<p>Your profile registration has been successfully verified. You can now access all internship reporting features on your dashboard.</p>`;
  }

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
      <h2 style="color: ${statusColor}; border-bottom: 2px solid ${statusColor}; pb-10;">Registration Profile ${safeStatus}</h2>
      <p>Dear ${safeName},</p>
      <p>Your internship registration profile status has been updated to: <strong style="color: ${statusColor}; font-size: 1.1em;">${safeStatus}</strong>.</p>
      ${detailsHtml}
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;

  return sendNotification(to, `Registration Profile ${safeStatus} — Internship Portal`, htmlBody);
}

export async function sendStudentResultsPublishedNotification(
  to: string,
  studentName: string,
  baseUrl?: string
): Promise<boolean> {
  const safeName = escapeHtml(studentName || 'Student');
  const finalBaseUrl = cleanBaseUrl(baseUrl || APP_URL);

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
      <h2 style="color: #107C41; border-bottom: 2px solid #107C41; pb-10;">Final Internship Results Published</h2>
      <p>Dear ${safeName},</p>
      <p>This is to inform you that your final internship evaluation marks and feedback have been published on the portal.</p>
      <p>Please log in to your student dashboard to view your final evaluation summary.</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${finalBaseUrl}" style="background-color: #B21B1C; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Log in to Portal</a>
      </div>
      <p style="word-break: break-all; color: #555; font-size: 14px;">Or copy and paste this link: <a href="${finalBaseUrl}">${finalBaseUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin-top: 30px;" />
      <p style="font-size: 12px; color: #888; text-align: center;">This is an automated message, please do not reply.</p>
    </div>
  `;

  return sendNotification(to, 'Final Internship Results Published — Internship Portal', htmlBody);
}
