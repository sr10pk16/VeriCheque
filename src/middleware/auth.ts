import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { systemSettings } from '../db/schema.ts';
import { getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface DbUserRecord {
  id: number;
  uid: string;
  username: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRecord;
  authMode?: 'firebase' | 'api_key';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.authMode = 'firebase';

    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? `${decoded.uid}@unknown.local`,
      typeof decoded.name === 'string' ? decoded.name : undefined,
    );

    if (!dbUser.isActive) {
      res.status(403).json({
        error: 'Account deactivated. Contact your system administrator.',
      });
      return;
    }

    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || req.dbUser.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Administrator role required' });
    return;
  }
  next();
};

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export const requireApiKeyOrAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const apiKeyHeader = req.headers['x-api-key'];
  if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim().length > 0) {
    try {
      const rows = await db
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.settingKey, 'external_api_key_hash'))
        .limit(1);

      const storedHash = rows[0]?.settingValue;
      if (storedHash && hashApiKey(apiKeyHeader.trim()) === storedHash) {
        req.authMode = 'api_key';
        next();
        return;
      }
      res.status(401).json({ error: 'Unauthorized: Invalid API key' });
      return;
    } catch (error) {
      console.error('API key lookup failed:', error);
      res.status(500).json({ error: 'Authentication check failed' });
      return;
    }
  }

  await requireAuth(req, res, next);
};
