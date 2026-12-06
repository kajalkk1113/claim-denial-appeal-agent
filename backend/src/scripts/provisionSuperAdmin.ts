import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/db';
import { provisionInitialSuperAdmin } from '../services/initialAdminProvisioning';

dotenv.config();

async function main(): Promise<void> {
  try {
    await connectDatabase();
    await provisionInitialSuperAdmin();
  } catch (error) {
    console.error('Super Admin provisioning failed:', error instanceof Error ? error.name : 'Unknown error');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void main();
