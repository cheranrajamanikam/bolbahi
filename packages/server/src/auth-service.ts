import crypto from 'crypto';
import { Request } from 'express';
import { WorkerProfile, WorkerRole, SupportedLanguage } from '@bolbahi/core';

export interface StoredWorker extends WorkerProfile {
  pinHash: string;
}

export interface WorkerTokenPayload {
  sub: string;
  name: string;
  role: WorkerRole;
  exp: number;
}

function getSigningSecret(): string {
  const secret = process.env.BOLBAHI_AUTH_SECRET;
  if (secret && !secret.includes('CHANGE_THIS')) {
    return secret;
  }
  const accessCode = process.env.BOLBAHI_ACCESS_CODE;
  if (accessCode && accessCode !== 'CHANGE_THIS_TO_A_STRONG_SECRET') {
    return accessCode;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('BOLBAHI_AUTH_SECRET or strong BOLBAHI_ACCESS_CODE must be set in production.');
  }
  return 'bolbahi-local-dev-signing-key';
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(pin, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function signWorkerToken(worker: WorkerProfile, ttlSeconds = 60 * 60 * 24 * 7): string {
  const payload: WorkerTokenPayload = {
    sub: worker.id,
    name: worker.name,
    role: worker.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyWorkerToken(token: string): WorkerTokenPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as WorkerTokenPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function verifyAccessCodeConstantTime(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export interface WorkspaceSessionPayload {
  scope: 'workspace';
  iat: number;
  exp: number;
}

export function signWorkspaceSessionToken(ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: WorkspaceSessionPayload = {
    scope: 'workspace',
    iat: now,
    exp: now + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`ws:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyWorkspaceSessionToken(token: string): WorkspaceSessionPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`ws:${encoded}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as WorkspaceSessionPayload;
    if (payload.scope !== 'workspace' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function extractWorkerId(req: Request): string {
  const headerToken =
    (req.headers['x-worker-token'] as string) ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '');
  if (headerToken) {
    const payload = verifyWorkerToken(headerToken);
    if (payload?.sub) return payload.sub;
  }
  return 'default';
}

export function toPublicWorker(worker: StoredWorker): WorkerProfile {
  return {
    id: worker.id,
    name: worker.name,
    phone: worker.phone,
    role: worker.role,
    village: worker.village,
    preferredLanguage: worker.preferredLanguage as SupportedLanguage,
    createdAt: worker.createdAt
  };
}
