import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import ProvisioningState from '../models/ProvisioningState';
import User from '../models/User';

const INITIAL_ADMIN_PROVISIONING_KEY = 'initial-super-admin-v1';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INITIAL_PASSWORD_MIN_LENGTH = 1;
const BCRYPT_MAX_BYTES = 72;

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

async function findInitialAdmin(email: string) {
  return User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('_id role isSuperAdmin')
    .lean();
}

async function promoteExistingAccount(user: NonNullable<Awaited<ReturnType<typeof findInitialAdmin>>>): Promise<boolean> {
  if (user.role === 'admin' && user.isSuperAdmin === true) return false;

  const updated = await User.updateOne(
    { _id: user._id },
    {
      $set: { role: 'admin', isSuperAdmin: true },
      $inc: { tokenVersion: 1 },
    },
  );
  if (updated.matchedCount !== 1) {
    throw new Error('The configured initial Admin account changed during provisioning.');
  }
  return true;
}

async function recordProvisioning(userId: Types.ObjectId) {
  try {
    await ProvisioningState.updateOne(
      { key: INITIAL_ADMIN_PROVISIONING_KEY },
      { $setOnInsert: { key: INITIAL_ADMIN_PROVISIONING_KEY, completedAt: new Date(), userId } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error) || !(await ProvisioningState.exists({ key: INITIAL_ADMIN_PROVISIONING_KEY }))) {
      throw error;
    }
  }
}

export async function provisionInitialSuperAdmin(): Promise<void> {
  if (await ProvisioningState.exists({ key: INITIAL_ADMIN_PROVISIONING_KEY })) {
    console.info('Initial Super Admin provisioning already completed; no changes made.');
    return;
  }

  const configuredEmail = process.env.ADMIN;
  const password = process.env.ADMIN_PASSWORD;
  if (!configuredEmail && !password) {
    console.info('Initial Super Admin provisioning is not configured; skipped.');
    return;
  }
  if (!configuredEmail || !password) {
    throw new Error('ADMIN and ADMIN_PASSWORD must both be configured for initial Super Admin provisioning.');
  }

  const email = configuredEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new Error('ADMIN must be a valid email address.');
  }
  if (
    password.length < INITIAL_PASSWORD_MIN_LENGTH ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES
  ) {
    throw new Error('ADMIN_PASSWORD must be between 1 and 72 UTF-8 bytes.');
  }

  await Promise.all([User.createIndexes(), ProvisioningState.createIndexes()]);
  if (await ProvisioningState.exists({ key: INITIAL_ADMIN_PROVISIONING_KEY })) {
    console.info('Initial Super Admin provisioning already completed; no changes made.');
    return;
  }

  const existing = await findInitialAdmin(email);
  let userId: Types.ObjectId;
  if (existing) {
    userId = existing._id;
    const promoted = await promoteExistingAccount(existing);
    console.info(promoted
      ? 'Existing account promoted to Super Admin; its password and active status were preserved.'
      : 'Existing Super Admin account is already provisioned; no account changes made.');
  } else {
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const created = await User.create({
        name: 'Super Admin',
        email,
        password: passwordHash,
        role: 'admin',
        isSuperAdmin: true,
        isActive: true,
        mustChangePassword: true,
      });
      userId = created._id;
      console.info('Initial Super Admin account created; change its password after first login.');
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const concurrent = await findInitialAdmin(email);
      if (!concurrent) throw error;
      userId = concurrent._id;
      const promoted = await promoteExistingAccount(concurrent);
      console.info(promoted
        ? 'Existing account promoted to Super Admin; its password and active status were preserved.'
        : 'Existing Super Admin account is already provisioned; no account changes made.');
    }
  }

  await recordProvisioning(userId);
  console.info('Initial Super Admin provisioning completed.');
}
