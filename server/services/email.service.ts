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
  const configAppUrl = cleanEnvValue(process.env.APP_URL);
  if (configAppUrl && !configAppUrl.includes('localhost') && !configAppUrl.includes('127.0.0.1')) {
    return cleanBaseUrl(configAppUrl);
  }
  // Fallback to request host dynamically
  if (req) {
    const protocol = req.protocol || 'http';
    const host = req.get ? req.get('host') : (req.headers?.host || '');
    if (host) {
      return `${protocol}://${host}`;
    }
  }
  return cleanBaseUrl(configAppUrl) || 'http://localhost:3000';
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

export async function sendNotification(to: string, subject: string, htmlBody: string): Promise<boolean> {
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
