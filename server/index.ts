import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import cors from 'cors';
import { google } from 'googleapis';
import { JWT } from 'google-auth-library';
import * as dotenv from 'dotenv';
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';


// Ensure sensitive environment variables are loaded
const SENSITIVE_KEYS = ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'GOOGLE_SHEET_ID', 'JWT_SECRET'];
for (const key of SENSITIVE_KEYS) {
  if (process.env[`VITE_${key}`]) {
    console.error(`SECURITY WARNING: ${key} is prefixed with VITE_ and will be exposed to the client bundle! Remove the VITE_ prefix immediately.`);
    process.exit(1);
  }
}

const CRITICAL_VARS = ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'GOOGLE_SHEET_ID', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];
for (const varName of CRITICAL_VARS) {
  if (!process.env[varName]) {
    console.error(`🔴 Critical environment variable ${varName} is missing. Exiting.`);
    process.exit(1);
  }
}

import { initializeSheets, isGoogleSheetsConfigured } from './services/db.service';
import { apiLimiter, readLimiter, writeLimiter } from './middleware/rateLimit';
import authRoutes from './routes/auth.routes';
import studentRoutes from './routes/student.routes';
import adminRoutes from './routes/admin.routes';
import facultyRoutes from './routes/faculty.routes';
import managerRoutes from './routes/manager.routes';
import csvRoutes from './routes/csv.routes';
import cronRoutes from './routes/cron.routes';
import activityRoutes from './routes/activity.routes';

async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || '3000');

  // Trust proxy for rate limiting correctness behind reverse proxies
  app.set('trust proxy', 1);

  // 1. Basic security headers via helmet
  app.use(
    helmet({
      contentSecurityPolicy:
        isProduction
          ? undefined
          : false
    })
  );

  // 2. CORS setup
  const corsOptionsDelegate = (req: any, callback: any) => {
    const origin = req.header('Origin');
    const host = req.header('Host');
    const corsOptions: any = { credentials: true };

    const allowedOrigins = [
      'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:10000'
    ];
    if (process.env.APP_URL) {
      allowedOrigins.push(process.env.APP_URL);
      if (process.env.APP_URL.endsWith('/')) {
        allowedOrigins.push(process.env.APP_URL.slice(0, -1));
      }
    }

    if (!origin) {
      corsOptions.origin = true;
    } else {
      const isAllowedExplicitly = allowedOrigins.includes(origin);
      const isSameOrigin = host && (origin === `https://${host}` || origin === `http://${host}`);

      if (isAllowedExplicitly || isSameOrigin || !isProduction) {
        corsOptions.origin = true;
      } else {
        console.warn(`CORS blocked origin: ${origin} (Host: ${host})`);
        corsOptions.origin = false;
      }
    }
    callback(null, corsOptions);
  };
  app.use(cors(corsOptionsDelegate));

  // 3. Request body parsing
  app.use(express.json({ limit: '10mb' }));

  // 4. Rate limiting for all API routes
  app.use('/api', apiLimiter);
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET') {
      return readLimiter(req, res, next);
    } else {
      return writeLimiter(req, res, next);
    }
  });

  // 5. Auth / reset password fallback check
  const GOOGLE_SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const GOOGLE_PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY;
  function getAuthClient() {
    if (!GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY) return null;
    return new JWT({
      email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: GOOGLE_PRIVATE_KEY.split(String.raw`\n`).join('\n'),
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive'
      ],
    });
  }

  // 6. Logo gif retrieval and caching (unchanged functionality)
  let logoCache: Buffer | null = null;
  app.get('/api/logo.gif', async (req, res) => {
    if (logoCache) {
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(logoCache);
    }

    const fileId = '1f39sGu1bBUYtw6WDBzHPG0dH6fZmnsX7';

    // Try public fetch first
    try {
      const url = `https://docs.google.com/uc?export=download&id=${fileId}`;
      const response = await fetch(url);
      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        logoCache = buffer;
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buffer);
      }
    } catch (err) {
      console.warn("Public logo fetch failed. Attempting authenticated retrieval:", err);
    }

    // Try Authenticated Drive API fetch
    try {
      const authClient = getAuthClient();
      if (authClient) {
        const drive = google.drive({ version: 'v3', auth: authClient });
        const driveRes = await drive.files.get(
          { fileId: fileId, alt: 'media' },
          { responseType: 'arraybuffer' }
        );
        const buffer = Buffer.from(driveRes.data as ArrayBuffer);
        logoCache = buffer;
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buffer);
      }
    } catch (err) {
      console.error("Authenticated Drive API logo fetch failed:", err);
    }

    // Local fallback
    try {
      const localPath = path.join(process.cwd(), 'public', 'logo.gif');
      return res.sendFile(localPath);
    } catch (err) {
      res.status(404).send('Logo not found');
    }
  });

  // Logo png retrieval
  app.get('/api/logo.png', (req, res) => {
    try {
      const localPath = path.join(process.cwd(), 'public', 'logo.png');
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(localPath);
    } catch (err) {
      res.status(404).send('Logo not found');
    }
  });

  // Health endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      sheetsConfigured: isGoogleSheetsConfigured(),
      timestamp: new Date().toISOString()
    });
  });

  // Mount modular route files
  app.use('/api/auth', authRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/faculty', facultyRoutes);
  app.use('/api/manager', managerRoutes);
  app.use('/api/csv', csvRoutes);
  app.use('/api/cron', cronRoutes);
  app.use('/api/activity', activityRoutes);

  // Initialize sheets database schemas
  await initializeSheets();

  // Create admin account row automatically on first run if configured, or synchronize its password
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    try {
      const { findUserByEmail, createUserAccount, updatePassword } = await import('./services/db.service');
      const { hashPassword, comparePassword } = await import('./services/auth.service');
      
      const adminExists = await findUserByEmail(adminEmail);
      const adminPassword = process.env.ADMIN_PASSWORD!;
      const hashed = await hashPassword(adminPassword);
      
      if (!adminExists) {
        console.log(`🔑 Auto-creating default administrator account: [${adminEmail}]`);
        await createUserAccount({
          userId: 'ADMIN-MASTER-ID',
          email: adminEmail,
          passwordHash: hashed,
          role: 'master_admin',
          displayName: 'Portal Administrator',
          emailVerified: true,
          accountStatus: 'active'
        });
        console.log('✅ Default administrator account created successfully.');
      } else {
        // Synchronize the password if it exists but the password hash in the sheet might be different/out of sync
        console.log(`🔑 Admin account exists, ensuring password matches environment config.`);
        const isMatch = await comparePassword(adminPassword, adminExists.passwordHash);
        if (!isMatch) {
          console.log(`🔄 Updating admin password hash in database to match environment password...`);
          await updatePassword(adminExists.userId, hashed);
          console.log(`✅ Admin password hash updated successfully!`);
        } else {
          console.log(`✅ Admin password hash is already in sync.`);
        }

        // Dynamic seed upgrade if the role is not 'master_admin'
        if (adminExists.role !== 'master_admin') {
          console.log(`🔄 Upgrading default admin role to master_admin in database...`);
          const { prisma } = await import('./services/db.service');
          const { syncToSheet } = await import('./services/sheets-sync.service');
          await prisma.userAccount.update({
            where: { userId: adminExists.userId },
            data: { role: 'master_admin' }
          });
          syncToSheet('User_Accounts', { Role: 'master_admin' }, 'User_ID', adminExists.userId, true);
          console.log(`✅ Default admin role upgraded to master_admin.`);
        }
      }
    } catch (adminErr) {
      console.error('⚠️ Failed to seed or sync default admin account:', adminErr);
    }
  }

  // 6b. Serve scroll_transition animation frames as static assets (both dev and production)
  const scrollTransitionPath = path.join(process.cwd(), 'scroll_transition');
  app.use('/scroll_transition', express.static(scrollTransitionPath, {
    maxAge: '7d',
    immutable: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    }
  }));

  // 7. Serves SPA client bundle or handles development Vite middleware
  if (!isProduction) {
    console.log('🚀 Running in DEVELOPMENT mode. Starting Vite middleware...');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);

    // Wildcard fallback to serve index.html via Vite transform for SPA routing in dev
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      const url = req.originalUrl;
      try {
        let template = await fs.promises.readFile(
          path.resolve(process.cwd(), 'index.html'),
          'utf-8'
        );
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    console.log('📦 Running in PRODUCTION mode. Serving static assets...');
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`✨ Server running on port ${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('🔴 Critical server startup failure:', error);
  process.exit(1);
});
