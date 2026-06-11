import rateLimit from 'express-rate-limit';

const isDev = process.env.NODE_ENV !== 'production' && process.env.RENDER !== 'true';

// Helper to determine if an IP or Host header is local
const isLocalIp = (ip: string, host?: string): boolean => {
  const ipStr = ip || '';
  const hostStr = host || '';
  
  // RFC 1918: 172.16.0.0 to 172.31.255.255
  const match172 = ipStr.match(/^(?:::ffff:)?172\.(\d+)\./);
  const is172Private = match172 ? (parseInt(match172[1], 10) >= 16 && parseInt(match172[1], 10) <= 31) : false;

  return (
    ipStr === '127.0.0.1' ||
    ipStr === '::1' ||
    ipStr.includes('localhost') ||
    ipStr.includes('::ffff:127.0.0.1') ||
    ipStr.startsWith('192.168.') ||
    ipStr.startsWith('10.') ||
    is172Private ||
    ipStr.startsWith('::ffff:192.168.') ||
    ipStr.startsWith('::ffff:10.') ||
    hostStr.includes('localhost') ||
    hostStr.includes('127.0.0.1') ||
    hostStr.includes('::1')
  );
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50, // Strictly 5 attempts per 15 minutes per IP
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

export const readLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: isDev ? 10000 : 30, // 30 requests per minute per IP for reads
  message: {
    success: false,
    message: 'Too many read requests. Please try again in a minute.'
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

export const writeLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: isDev ? 10000 : 10, // 10 requests per minute per IP for writes
  message: {
    success: false,
    message: 'Too many write requests. Please try again in a minute.'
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



