import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, USER_ROLES } from '../models/User';
import {
  authenticate,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../middleware/auth';
import { recordAuditLog } from '../services/auditService';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(USER_ROLES).optional().default('Analyst'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: body.email.toLowerCase() });
    if (existing) {
      throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
    }

    const hashedPassword = await bcrypt.hash(body.password, 10);
    // Restrict self-registration to non-Admin roles unless there are no users yet
    const userCount = await User.countDocuments();
    const assignedRole = userCount === 0 ? 'Admin' : body.role === 'Admin' ? 'Analyst' : body.role;

    const user = await User.create({
      name: body.name,
      email: body.email.toLowerCase(),
      password: hashedPassword,
      role: assignedRole,
      isActive: true,
    });

    const payload = {
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    user.refreshTokenHash = await bcrypt.hash(refreshToken, 8);
    await user.save();

    await recordAuditLog({
      user: payload,
      action: 'REGISTER',
      resource: 'User',
      resourceId: payload.userId,
    });

    sendSuccess(
      res,
      {
        user: {
          id: payload.userId,
          name: user.name,
          email: user.email,
          role: user.role,
          profileImage: user.profileImage,
        },
        accessToken,
        refreshToken,
      },
      201,
      'User registered successfully'
    );
  })
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await User.findOne({ email: body.email.toLowerCase() }).select(
      '+password +refreshTokenHash'
    );
    if (!user || !user.isActive) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(body.password, user.password);
    if (!valid) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const payload = {
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    user.refreshTokenHash = await bcrypt.hash(refreshToken, 8);
    await user.save();

    await recordAuditLog({
      user: payload,
      action: 'LOGIN',
      resource: 'User',
      resourceId: payload.userId,
    });

    sendSuccess(res, {
      user: {
        id: payload.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        profileImage: user.profileImage,
      },
      accessToken,
      refreshToken,
    });
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = z.object({ refreshToken: z.string().min(1) }).parse(req.body).refreshToken;
    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }
    const user = await User.findById(decoded.userId).select('+refreshTokenHash');
    if (!user || !user.isActive || !user.refreshTokenHash) {
      throw new AppError('Session invalidated', 401, 'INVALID_REFRESH_TOKEN');
    }
    const matches = await bcrypt.compare(token, user.refreshTokenHash);
    if (!matches) {
      throw new AppError('Refresh token mismatch', 401, 'INVALID_REFRESH_TOKEN');
    }

    const payload = {
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const accessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);
    user.refreshTokenHash = await bcrypt.hash(newRefreshToken, 8);
    await user.save();

    sendSuccess(res, { accessToken, refreshToken: newRefreshToken });
  })
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.user) {
      await User.findByIdAndUpdate(req.user.userId, { $unset: { refreshTokenHash: 1 } });
      await recordAuditLog({
        user: req.user,
        action: 'LOGOUT',
        resource: 'User',
        resourceId: req.user.userId,
      });
    }
    sendSuccess(res, { loggedOut: true });
  })
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user!.userId);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    sendSuccess(res, {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      profileImage: user.profileImage,
      isActive: user.isActive,
      createdAt: user.createdAt,
    });
  })
);
