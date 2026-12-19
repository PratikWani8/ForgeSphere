import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { timingSafeEqual } from 'crypto';
import { env } from '../config/env';
import { User, UserRole } from '../models/User';
import { AppError } from '../utils/apiResponse';

export interface AuthUserPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

export function signAccessToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: '14d',
  });
}

export function verifyAccessToken(token: string): AuthUserPayload {
  return jwt.verify(token, env.JWT_SECRET) as AuthUserPayload;
}

export function verifyRefreshToken(token: string): AuthUserPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as AuthUserPayload;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.userId).select('name email role isActive');
    if (!user || !user.isActive) {
      throw new AppError('User account inactive or not found', 401, 'UNAUTHORIZED');
    }
    req.user = {
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid or expired access token', 401, 'UNAUTHORIZED'));
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(
        new AppError(
          `Insufficient permissions. Required role: ${roles.join(', ')}`,
          403,
          'FORBIDDEN'
        )
      );
      return;
    }
    next();
  };
}

export function verifyAiServiceSecret(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const headerSecret = req.headers['x-ai-service-secret'];
  const provided = typeof headerSecret === 'string' ? headerSecret : '';
  const a = Buffer.from(provided);
  const b = Buffer.from(env.AI_SERVICE_SECRET);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    next(new AppError('Unauthorized internal service call', 401, 'UNAUTHORIZED'));
    return;
  }
  next();
}
