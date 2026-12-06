import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User';
import { connectDatabase } from '../config/db';

dotenv.config();

async function promoteAdmin(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Provide the email address of an existing account.');
  }

  await connectDatabase();
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role: 'admin' } },
    { new: true },
  ).select('email role');

  if (!user) {
    throw new Error('No account exists for that email. Register the account before promoting it.');
  }

  console.info('Administrator role granted.');
}

promoteAdmin()
  .catch((error: unknown) => {
    console.error('Admin provisioning failed:', error instanceof Error ? error.name : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
