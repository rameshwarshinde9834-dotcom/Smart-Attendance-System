import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { createLogger } from '@/common/logger.js';
import { loadConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { AcademicPeriodModel } from '@/modules/academic/academicPeriod.model.js';
import { ClassDivisionModel } from '@/modules/academic/classDivision.model.js';
import { SubjectModel } from '@/modules/academic/subject.model.js';
import { AttendanceRecordModel } from '@/modules/attendance/attendanceRecord.model.js';
import { LectureSessionModel } from '@/modules/attendance/lectureSession.model.js';
import { AuditEventModel } from '@/modules/audit/audit.model.js';
import { TenantMembershipModel } from '@/modules/auth/membership.model.js';
import { RecoveryTokenModel } from '@/modules/auth/recoveryToken.model.js';
import { SessionModel } from '@/modules/auth/session.model.js';
import { UserModel } from '@/modules/auth/user.model.js';
import { FacultyAssignmentModel } from '@/modules/faculty/facultyAssignment.model.js';
import { StudentModel } from '@/modules/students/student.model.js';
import { SupportTicketModel } from '@/modules/support/supportTicket.model.js';
import { TenantModel } from '@/modules/tenant/tenant.model.js';

export interface Migration {
  id: string;
  name: string;
  up: (db: mongoose.mongo.Db) => Promise<void>;
}

export interface MigrationRecord {
  id: string;
  name: string;
  appliedAt: Date;
}

const MIGRATIONS_COLLECTION = '_migrations';

/**
 * Foundation migration registry.
 * Intentionally empty until business modules introduce domain collections/indexes.
 */
export const foundationMigrations: Migration[] = [
  {
    id: '001-module1-auth-tenant-indexes',
    name: 'Ensure indexes for tenants, users, memberships, sessions, recovery tokens, and audit events',
    up: async () => {
      await Promise.all([
        TenantModel.createIndexes(),
        UserModel.createIndexes(),
        TenantMembershipModel.createIndexes(),
        SessionModel.createIndexes(),
        RecoveryTokenModel.createIndexes(),
        AuditEventModel.createIndexes(),
      ]);
    },
  },
  {
    id: '002-module2-academic-setup-indexes',
    name: 'Ensure indexes for academicPeriods, classDivisions, and subjects',
    up: async () => {
      await Promise.all([
        AcademicPeriodModel.createIndexes(),
        ClassDivisionModel.createIndexes(),
        SubjectModel.createIndexes(),
      ]);
    },
  },
  {
    id: '003-module3-faculty-assignments-indexes',
    name: 'Ensure indexes for faculty memberships and facultyAssignments',
    up: async () => {
      await Promise.all([
        TenantMembershipModel.createIndexes(),
        FacultyAssignmentModel.createIndexes(),
      ]);
    },
  },
  {
    id: '004-module4-students-attendance-support-indexes',
    name: 'Ensure indexes for students, lectureSessions, attendanceRecords, and supportTickets',
    up: async () => {
      await Promise.all([
        StudentModel.createIndexes(),
        LectureSessionModel.createIndexes(),
        AttendanceRecordModel.createIndexes(),
        SupportTicketModel.createIndexes(),
      ]);
    },
  },
];

export async function getMigrationStatus(
  db: mongoose.mongo.Db,
  migrations: Migration[] = foundationMigrations,
): Promise<{ applied: MigrationRecord[]; pending: Migration[] }> {
  const applied = await db
    .collection<MigrationRecord>(MIGRATIONS_COLLECTION)
    .find({})
    .sort({ appliedAt: 1 })
    .toArray();

  const appliedIds = new Set(applied.map((record) => record.id));
  const pending = migrations.filter((migration) => !appliedIds.has(migration.id));

  return { applied, pending };
}

export async function runMigrations(
  db: mongoose.mongo.Db,
  migrations: Migration[] = foundationMigrations,
): Promise<{ appliedCount: number; totalMigrations: number }> {
  const { pending } = await getMigrationStatus(db, migrations);

  for (const migration of pending) {
    await migration.up(db);
    await db.collection<MigrationRecord>(MIGRATIONS_COLLECTION).insertOne({
      id: migration.id,
      name: migration.name,
      appliedAt: new Date(),
    });
  }

  return {
    appliedCount: pending.length,
    totalMigrations: migrations.length,
  };
}

async function runCli(): Promise<void> {
  const command = process.argv[2] ?? 'status';
  const config = loadConfig();
  const logger = createLogger({
    level: config.logLevel,
    serviceName: config.appName,
    environment: config.nodeEnv,
  });

  await connectDatabase(config, logger);

  try {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB database handle is unavailable after connection');
    }

    if (command === 'up') {
      const result = await runMigrations(db);
      logger.info(result, 'Database migrations completed');
    } else if (command === 'status') {
      const status = await getMigrationStatus(db);
      logger.info(
        {
          applied: status.applied.map((m) => m.id),
          pending: status.pending.map((m) => m.id),
        },
        'Database migration status',
      );
    } else {
      throw new Error(`Unknown migration command "${command}". Supported: status, up`);
    }
  } finally {
    await disconnectDatabase(logger);
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli().catch((error: unknown) => {
    console.error('Migration command failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
