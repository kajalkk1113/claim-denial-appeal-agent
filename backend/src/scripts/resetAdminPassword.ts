import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User';
import { connectDatabase } from '../config/db';
import { AdminCliError, promptLine, promptSecret, reportCliError } from './prompts';

dotenv.config();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;
const BCRYPT_MAX_BYTES = 72;

async function resetAdminPassword(): Promise<void> {
  const email = (await promptLine('Email of the existing Admin account: ')).trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new AdminCliError('Enter a valid email address.');
  }

  await connectDatabase();
  const user = await User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('_id role isActive');
  if (!user || user.role !== 'admin') {
    throw new AdminCliError('No existing Admin account matched; no changes made.');
  }
  if (user.isActive === false) {
    throw new AdminCliError('The Admin account is inactive; no changes made.');
  }

  const password = await promptSecret('New password (input is hidden): ');
  const confirmation = await promptSecret('Confirm new password (input is hidden): ');
  if (password !== confirmation) {
    throw new AdminCliError('The passwords did not match; no changes made.');
  }
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    throw new AdminCliError('The new password must be at least 8 characters and no more than 72 bytes.');
  }

  const confirmationPhrase = await promptLine('Type RESET to confirm this Admin password reset: ');
  if (confirmationPhrase !== 'RESET') {
    throw new AdminCliError('Confirmation did not match; no changes made.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const result = await User.updateOne(
    { _id: user._id, role: 'admin', isActive: { $ne: false } },
    {
      $set: { password: passwordHash, mustChangePassword: true },
      $inc: { tokenVersion: 1 },
    },
  );
  if (result.matchedCount !== 1) {
    throw new AdminCliError('The account changed during reset; no changes made.');
  }
  console.info('Admin password reset. The next login will require a password change.');
}

resetAdminPassword()
  .catch((error: unknown) => {
    reportCliError('Admin password reset failed', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
