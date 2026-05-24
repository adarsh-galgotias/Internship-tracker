import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import * as dotenv from 'dotenv';

dotenv.config();

const debugKeys = ['JWT_SECRET', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_SHEET_ID', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'EMAIL_USER'];
debugKeys.forEach(k => {
  const val = process.env[k];
  console.log(`🔍 env.${k}: exists=${val !== undefined}, type=${typeof val}, length=${val ? val.length : 0}`);
});

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('❌ JWT_SECRET env variable is required. Exiting.');
  process.exit(1);
}

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  type?: 'access';
}

export interface RefreshPayload {
  userId: string;
  type?: 'refresh';
}

export async function hashPassword(password: string): Promise<string> {
  // Use a cost factor of 10 or 12. 12 balances safety and free-tier CPU constraints nicely.
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateAccessToken(payload: JWTPayload): string {
  return jwt.sign({ ...payload, type: 'access' }, JWT_SECRET, { expiresIn: '1h' });
}

export function generateRefreshToken(payload: { userId: string }): string {
  return jwt.sign({ ...payload, type: 'refresh' }, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): JWTPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;
    if (decoded.type !== 'access') {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): { userId: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as RefreshPayload;
    if (decoded.type !== 'refresh') {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateResetToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

