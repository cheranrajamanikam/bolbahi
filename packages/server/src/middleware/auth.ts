import { Request, Response, NextFunction } from 'express';

export function createAuthMiddleware(expectedCode?: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Allow health check and static assets without access code
    if (req.path === '/api/health' || req.path === '/api/health/integrations' || !req.path.startsWith('/api')) {
      return next();
    }

    if (!expectedCode) {
      // If no code is configured, allow through
      return next();
    }

    const code = req.headers['x-bolbahi-access-code'] || req.query.access_code;

    if (!code || code !== expectedCode) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid or missing Bolbahi access code. Please provide x-bolbahi-access-code header.'
        }
      });
    }

    next();
  };
}
