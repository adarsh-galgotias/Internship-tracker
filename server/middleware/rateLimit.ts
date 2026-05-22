import rateLimit from 'express-rate-limit';

const isDev = process.env.NODE_ENV !== 'production';

// Helper to determine if an IP or Host header is local
const isLocalIp = (ip: string, host?: string): boolean => {
  const ipStr = ip || '';
  const hostStr = host || '';
  return (
    ipStr === '127.0.0.1' ||
    ipStr === '::1' ||
    ipStr.includes('localhost') ||
    ipStr.includes('::ffff:127.0.0.1') ||
    ipStr.startsWith('192.168.') ||
    ipStr.startsWith('10.') ||
    ipStr.startsWith('172.') ||
    ipStr.startsWith('::ffff:192.168.') ||
    ipStr.startsWith('::ffff:10.') ||
    ipStr.startsWith('::ffff:172.') ||
    hostStr.includes('localhost') ||
    hostStr.includes('127.0.0.1') ||
    hostStr.includes('::1')
  );
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Strictly 5 attempts per 15 minutes per IP
  message: {
    success: false,
    message: 'Too many authentication attempts from this IP. Please try again after 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

export const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: isDev ? 10000 : 150, // High threshold for local dev, 150 for production
  message: {
    success: false,
    message: 'Rate limit exceeded. Too many requests. Please slow down.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    if (isDev) return true;
    const ip = req.ip || req.connection?.remoteAddress || '';
    const host = req.get('host') || '';
    return isLocalIp(ip, host);
  }
});


