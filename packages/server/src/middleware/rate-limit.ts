import { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

export function createRateLimiter(maxRequests: number = 200, windowMs: number = 60000) {
  const store = new Map<string, RateLimitEntry>();

  // Cleanup old entries every 5 minutes
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of store.entries()) {
      if (now > entry.resetTime) {
        store.delete(ip);
      }
    }
  }, 300000);
  cleanupTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/health' || req.path === '/healthz' || !req.path.startsWith('/api')) {
      return next();
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown_ip';
    const now = Date.now();

    const entry = store.get(ip);
    if (!entry || now > entry.resetTime) {
      store.set(ip, { count: 1, resetTime: now + windowMs });
      return next();
    }

    entry.count++;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down.'
        }
      });
    }

    next();
  };
}
