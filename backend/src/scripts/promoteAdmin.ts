import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User';
import { connectDatabase } from '../config/db';
import { AdminCliError, promptLine, reportCliError } from './prompts';

dotenv.config();

async function promoteAdmin(): Promise<void> {
  const email = (await promptLine('Email of the existing account to promote: ')).trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminCliError('Provide the email address of an existing account.');
  }

  await connectDatabase();
  const user = await User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('_id role isActive');

  if (!user) {
    throw new AdminCliError('No existing account matched; no changes made.');
  }
  if (user.role === 'admin') {
    console.info('The existing account already has the Admin role; no changes made.');
    return;
  }
  if (user.role !== 'user') {
    throw new AdminCliError('The existing account has an unsupported role; no changes made.');
  }

  const confirmationPhrase = await promptLine('Type PROMOTE to grant this account the Admin role: ');
  if (confirmationPhrase !== 'PROMOTE') {
    throw new AdminCliError('Confirmation did not match; no changes made.');
  }

  const result = await User.updateOne(
    { _id: user._id, role: 'user' },
    { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } },
  );
  if (result.matchedCount !== 1) {
    throw new AdminCliError('The account changed during promotion; no changes made.');
  }

  console.info('Existing account promoted to Admin. Its active status was not changed.');
}

promoteAdmin()
  .catch((error: unknown) => {
    reportCliError('Admin promotion failed', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
