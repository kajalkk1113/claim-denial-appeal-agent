import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User';
import { connectDatabase } from '../config/db';
import { AdminCliError, promptLine, promptSecret, reportCliError } from './prompts';

dotenv.config();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_MAX_BYTES = 72;

async function diagnoseAdminAuth(): Promise<void> {
  const email = (await promptLine('Email used on the Admin Login page: ')).trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new AdminCliError('Enter a valid email address.');
  }

  await connectDatabase();
  const user = await User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('+password')
    .lean();

  const diagnostics = {
    databaseConnected: mongoose.connection.readyState === 1,
    collection: User.collection.name,
    accountFound: Boolean(user),
    emailNormalizedInDatabase: user
      ? typeof user.email === 'string' && user.email === user.email.trim().toLowerCase()
      : null,
    roleIsAdmin: user ? user.role === 'admin' : null,
    accountActive: user ? user.isActive !== false : null,
    activeFlagExplicitlyTrue: user ? user.isActive === true : null,
    passwordWithinLoginLimit: null as boolean | null,
    passwordComparisonSucceeded: null as boolean | null,
  };

  if (user?.role === 'admin' && user.isActive !== false) {
    const password = await promptSecret('Current password (input is hidden): ');
    diagnostics.passwordWithinLoginLimit =
      password.length >= 1 && Buffer.byteLength(password, 'utf8') <= BCRYPT_MAX_BYTES;
    if (diagnostics.passwordWithinLoginLimit) {
      diagnostics.passwordComparisonSucceeded = await bcrypt.compare(password, user.password);
    }
  }

  console.info('[admin-auth] Read-only account diagnostic', diagnostics);
}

diagnoseAdminAuth()
  .catch((error: unknown) => {
    reportCliError('Admin diagnostic failed', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
