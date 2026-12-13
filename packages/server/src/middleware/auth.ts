import { Request, Response, NextFunction } from 'express';
import {
  parseCookieHeader,
  verifyAccessCodeConstantTime,
  verifyWorkspaceSessionToken
} from '../auth-service.js';

export const WORKSPACE_SESSION_COOKIE = 'bolbahi_session';

export function isRequestWorkspaceAuthenticated(req: Request, expectedCode?: string): boolean {
  if (!expectedCode) {
    return true;
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[WORKSPACE_SESSION_COOKIE];
  if (cookieToken && verifyWorkspaceSessionToken(cookieToken)) {
    return true;
  }

  const headerSession = req.headers['x-bolbahi-session'];
  if (typeof headerSession === 'string' && verifyWorkspaceSessionToken(headerSession)) {
    return true;
  }

  const rawCode = (req.headers['x-bolbahi-access-code'] || req.query.access_code) as string | undefined;
  if (typeof rawCode === 'string' && verifyAccessCodeConstantTime(rawCode, expectedCode)) {
    return true;
  }

  return false;
}

export function createAuthMiddleware(expectedCode?: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Allow health checks, workspace unlock/session endpoints, and static assets without prior unlock
    if (
      req.path === '/api/health' ||
      req.path === '/api/health/integrations' ||
      req.path === '/api/auth/session' ||
      req.path === '/api/auth/unlock' ||
      req.path === '/api/auth/lock' ||
      !req.path.startsWith('/api')
    ) {
      return next();
    }

    if (isRequestWorkspaceAuthenticated(req, expectedCode)) {
      return next();
    }

    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Workspace locked. Enter the BolBahi access code once to unlock (or provide x-bolbahi-access-code header).'
      }
    });
  };
}
