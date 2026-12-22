import { pathToFileURL } from 'node:url';
import { createLogger } from '@/common/logger.js';
import { loadConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { TenantMembershipModel } from '@/modules/auth/membership.model.js';
import { hashPassword } from '@/modules/auth/password.js';
import { UserModel } from '@/modules/auth/user.model.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

interface SeedAccount {
  email: string;
  password: string;
  name: string;
  avatarUrl: string;
  role: 'admin' | 'faculty';
  status: 'Active' | 'Deactivated';
  employeeId: string;
  title: string;
  department?: string;
  facultyId?: string;
}

const DEFAULT_TENANT = {
  tenantId: 'INST-UNIV-01',
  name: 'College Attendance Platform',
  campus: 'University Campus',
  timezone: 'UTC+05:30 (IST)',
  status: 'Active' as const,
  config: {
    attendanceThresholdPercent: 75,
    inactivityTimeoutMinutes: 30,
    creditTrackingEnabled: true,
  },
};

const SEED_ACCOUNTS: SeedAccount[] = [
  {
    email: 'admin.james.thornton@college.edu',
    password: 'admin2026',
    name: 'James Thornton',
    avatarUrl: '/src/assets/images/admin_profile_avatar_1797432324839.jpg',
    role: 'admin',
    status: 'Active',
    employeeId: 'EMP-ADM-01',
    title: 'Academic Registrar & Admin',
  },
  {
    email: 'prof.elena.vance@college.edu',
    password: 'campus2026',
    name: 'Dr. Elena Vance',
    avatarUrl: '/src/assets/images/faculty_profile_avatar_1797432325720.jpg',
    role: 'faculty',
    status: 'Active',
    employeeId: 'FAC-101',
    title: 'Associate Professor',
    department: 'Computer Science',
    facultyId: 'fac-1',
  },
  {
    email: 'prof.marcus.chen@college.edu',
    password: 'campus2026',
    name: 'Prof. Marcus Chen',
    avatarUrl: '/src/assets/images/faculty_profile_avatar_1797432325720.jpg',
    role: 'faculty',
    status: 'Active',
    employeeId: 'FAC-102',
    title: 'Assistant Professor',
    department: 'Computer Science',
    facultyId: 'fac-2',
  },
  {
    email: 'prof.priya.nair@college.edu',
    password: 'campus2026',
    name: 'Dr. Priya Nair',
    avatarUrl: '/src/assets/images/faculty_profile_avatar_1797432325720.jpg',
    role: 'faculty',
    status: 'Active',
    employeeId: 'FAC-103',
    title: 'Professor',
    department: 'Information Technology',
    facultyId: 'fac-3',
  },
  {
    email: 'prof.arjun.mehta@college.edu',
    password: 'campus2026',
    name: 'Prof. Arjun Mehta',
    avatarUrl: '/src/assets/images/faculty_profile_avatar_1797432325720.jpg',
    role: 'faculty',
    status: 'Deactivated',
    employeeId: 'FAC-104',
    title: 'Visiting Lecturer',
    department: 'Computer Science',
    facultyId: 'fac-4',
  },
];

/**
 * Idempotently seeds the baseline institution, admin, and faculty accounts for Module 1.
 */
export async function seedModule1Baseline(): Promise<{
  tenantId: string;
  usersSeeded: number;
}> {
  const tenant = await tenantRepository.upsertTenant(DEFAULT_TENANT);
  let usersSeeded = 0;

  for (const account of SEED_ACCOUNTS) {
    let user = await UserModel.findOne({ email: account.email.toLowerCase() }).exec();
    if (!user) {
      const passwordHash = await hashPassword(account.password);
      user = await UserModel.create({
        email: account.email.toLowerCase(),
        passwordHash,
        name: account.name,
        avatarUrl: account.avatarUrl,
        status: account.status === 'Active' ? 'Active' : 'Deactivated',
      });
      usersSeeded += 1;
    }

    await TenantMembershipModel.findOneAndUpdate(
      { tenantId: tenant.tenantId, userId: user._id },
      {
        $setOnInsert: {
          tenantId: tenant.tenantId,
          userId: user._id,
          role: account.role,
          status: account.status,
          employeeId: account.employeeId,
          title: account.title,
          ...(account.department ? { department: account.department } : {}),
          ...(account.facultyId ? { facultyId: account.facultyId } : {}),
        },
      },
      { upsert: true, new: true },
    ).exec();
  }

  return {
    tenantId: tenant.tenantId,
    usersSeeded,
  };
}

async function runCli(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger({
    level: config.logLevel,
    serviceName: config.appName,
    environment: config.nodeEnv,
  });

  await connectDatabase(config, logger);

  try {
    const result = await seedModule1Baseline();
    logger.info(result, 'Module 1 baseline seed complete');
  } finally {
    await disconnectDatabase(logger);
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli().catch((error: unknown) => {
    console.error('Database seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
