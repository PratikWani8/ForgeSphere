import mongoose, { Document, Schema } from 'mongoose';

export const USER_ROLES = [
  'Admin',
  'Factory Manager',
  'Maintenance Engineer',
  'Production Manager',
  'Analyst',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  profileImage?: string;
  isActive: boolean;
  refreshTokenHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'Analyst',
      index: true,
    },
    profileImage: { type: String, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    refreshTokenHash: { type: String, select: false },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
