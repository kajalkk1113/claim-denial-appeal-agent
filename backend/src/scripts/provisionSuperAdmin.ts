import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User';
import { connectDatabase } from '../config/db';

dotenv.config();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INITIAL_ADMIN_PASSWORD_MIN_LENGTH = 1;
const BCRYPT_MAX_BYTES = 72;

class ProvisioningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProvisioningError';
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

async function provisionSuperAdmin(): Promise<void> {
  const name = process.env.INITIAL_ADMIN_NAME?.trim() ?? '';
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  const password = process.env.INITIAL_ADMIN_PASSWORD ?? '';

  if (name.length < 2 || name.length > 100) {
    throw new ProvisioningError('INITIAL_ADMIN_NAME must be between 2 and 100 characters.');
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new ProvisioningError('INITIAL_ADMIN_EMAIL must be a valid email address.');
  }
  if (
    password.length < INITIAL_ADMIN_PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    throw new ProvisioningError('INITIAL_ADMIN_PASSWORD must be between 1 and 72 bytes.');
  }

  await connectDatabase();

  const existing = await User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('_id role isSuperAdmin');
  if (existing) {
    if (existing.role === 'admin' && existing.isSuperAdmin) {
      console.info('Initial Super Admin is already provisioned; no changes made.');
      return;
    }
    throw new ProvisioningError(
      'An account already uses INITIAL_ADMIN_EMAIL. Resolve it before provisioning the Super Admin.',
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await User.create({
      name,
      email,
      password: passwordHash,
      role: 'admin',
      isSuperAdmin: true,
      isActive: true,
      mustChangePassword: true,
    });
    console.info('Initial Super Admin account provisioned. Change its password after the first login.');
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const concurrentAccount = await User.findOne({ email })
        .collation({ locale: 'en', strength: 2 })
        .select('_id role isSuperAdmin');
      if (concurrentAccount?.role === 'admin' && concurrentAccount.isSuperAdmin) {
        console.info('Initial Super Admin is already provisioned; no changes made.');
        return;
      }
    }
    throw error;
  }
}

async function main(): Promise<void> {
  try {
    await provisionSuperAdmin();
  } catch (error) {
    if (error instanceof ProvisioningError) {
      console.error(`Super Admin provisioning failed: ${error.message}`);
    } else {
      console.error('Super Admin provisioning failed. Check MongoDB connectivity and server configuration.');
    }
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void main();
