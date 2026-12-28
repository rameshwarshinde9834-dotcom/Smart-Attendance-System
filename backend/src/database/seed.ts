import { pathToFileURL } from 'node:url';
import { createLogger } from '@/common/logger.js';
import { loadConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import type { AcademicPeriodStatus } from '@/modules/academic/academicPeriod.model.js';
import type { ActiveStatus } from '@/modules/academic/classDivision.model.js';
import {
  attendanceRepository,
  type CreateSessionInput,
} from '@/modules/attendance/attendance.repository.js';
import { TenantMembershipModel } from '@/modules/auth/membership.model.js';
import { hashPassword } from '@/modules/auth/password.js';
import { UserModel } from '@/modules/auth/user.model.js';
import { facultyRepository } from '@/modules/faculty/faculty.repository.js';
import type { StudentStatus } from '@/modules/students/student.model.js';
import { studentRepository } from '@/modules/students/student.repository.js';
import { supportRepository } from '@/modules/support/support.repository.js';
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

const SEED_PERIODS: Array<{
  id: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  status: AcademicPeriodStatus;
}> = [
  {
    id: 'per-2026-fall',
    name: 'Fall Semester 2026-27',
    code: '2026-FALL',
    startDate: '2026-08-01',
    endDate: '2026-12-20',
    status: 'Active',
  },
  {
    id: 'per-2026-spring',
    name: 'Spring Semester 2025-26',
    code: '2026-SPRING',
    startDate: '2026-01-10',
    endDate: '2026-05-25',
    status: 'Closed',
  },
  {
    id: 'per-2025-fall',
    name: 'Fall Semester 2025-26',
    code: '2025-FALL',
    startDate: '2025-08-01',
    endDate: '2025-12-18',
    status: 'Archived',
  },
];

const SEED_CLASSES: Array<{
  id: string;
  periodId: string;
  name: string;
  division: string;
  department: string;
  academicYear: string;
  coordinatorName: string;
  status: ActiveStatus;
}> = [
  {
    id: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    name: 'B.Tech CSE 3rd Year',
    division: 'Div A',
    department: 'Computer Science',
    academicYear: '2026 - 2027',
    coordinatorName: 'Dr. Elena Vance',
    status: 'Active',
  },
  {
    id: 'cls-cse-3b',
    periodId: 'per-2026-fall',
    name: 'B.Tech CSE 3rd Year',
    division: 'Div B',
    department: 'Computer Science',
    academicYear: '2026 - 2027',
    coordinatorName: 'Dr. Alan Grant',
    status: 'Active',
  },
  {
    id: 'cls-ece-2a',
    periodId: 'per-2026-fall',
    name: 'B.Tech ECE 2nd Year',
    division: 'Div A',
    department: 'Electronics & Comm.',
    academicYear: '2026 - 2027',
    coordinatorName: 'Dr. Emily Chen',
    status: 'Active',
  },
  {
    id: 'cls-mech-4a',
    periodId: 'per-2026-fall',
    name: 'B.Tech MECH 4th Year',
    division: 'Div A',
    department: 'Mechanical Eng.',
    academicYear: '2026 - 2027',
    coordinatorName: 'Prof. Marcus Thorne',
    status: 'Active',
  },
  {
    id: 'cls-civil-2a',
    periodId: 'per-2026-fall',
    name: 'B.Tech CIVIL 2nd Year',
    division: 'Div A',
    department: 'Civil Engineering',
    academicYear: '2026 - 2027',
    coordinatorName: 'Prof. David Miller',
    status: 'Active',
  },
  {
    id: 'cls-cse-1c-hist',
    periodId: 'per-2026-spring',
    name: 'B.Tech CSE 1st Year',
    division: 'Div C',
    department: 'Computer Science',
    academicYear: '2025 - 2026',
    coordinatorName: 'Dr. Clara Lin',
    status: 'Inactive',
  },
];

const SEED_SUBJECTS: Array<{
  id: string;
  periodId: string;
  code: string;
  name: string;
  department: string;
  credits: number;
  plannedLectures: number;
  status: ActiveStatus;
}> = [
  {
    id: 'sub-cs302',
    periodId: 'per-2026-fall',
    code: 'CS-302',
    name: 'Computer Networks',
    department: 'Computer Science',
    credits: 4,
    plannedLectures: 48,
    status: 'Active',
  },
  {
    id: 'sub-cs402',
    periodId: 'per-2026-fall',
    code: 'CS-402',
    name: 'Advanced Data Structures & Algorithms',
    department: 'Computer Science',
    credits: 4,
    plannedLectures: 45,
    status: 'Active',
  },
  {
    id: 'sub-cs601',
    periodId: 'per-2026-fall',
    code: 'CS-601',
    name: 'Artificial Intelligence & Neural Networks',
    department: 'Computer Science',
    credits: 3,
    plannedLectures: 36,
    status: 'Active',
  },
  {
    id: 'sub-cs205',
    periodId: 'per-2026-fall',
    code: 'CS-205',
    name: 'Database Management Systems',
    department: 'Computer Science',
    credits: 4,
    plannedLectures: 44,
    status: 'Active',
  },
  {
    id: 'sub-ece204',
    periodId: 'per-2026-fall',
    code: 'ECE-204',
    name: 'Digital Logic Design',
    department: 'Electronics & Comm.',
    credits: 3,
    plannedLectures: 38,
    status: 'Active',
  },
  {
    id: 'sub-mech401',
    periodId: 'per-2026-fall',
    code: 'ME-401',
    name: 'Thermodynamics & Kinetics',
    department: 'Mechanical Eng.',
    credits: 3,
    plannedLectures: 36,
    status: 'Active',
  },
  {
    id: 'sub-hist110',
    periodId: 'per-2026-spring',
    code: 'HIST-110',
    name: 'World Civilizations',
    department: 'History & Humanities',
    credits: 2,
    plannedLectures: 24,
    status: 'Inactive',
  },
];

/**
 * Idempotently seeds baseline academic periods, classes, and subjects for Module 2.
 */
export async function seedModule2Baseline(
  tenantId = DEFAULT_TENANT.tenantId,
): Promise<{ periods: number; classes: number; subjects: number }> {
  const ctx = { tenantId };
  for (const period of SEED_PERIODS) {
    await academicRepository.upsertSeedPeriod(ctx, period);
  }
  for (const cls of SEED_CLASSES) {
    await academicRepository.upsertSeedClass(ctx, cls);
  }
  for (const subject of SEED_SUBJECTS) {
    await academicRepository.upsertSeedSubject(ctx, subject);
  }

  return {
    periods: SEED_PERIODS.length,
    classes: SEED_CLASSES.length,
    subjects: SEED_SUBJECTS.length,
  };
}

const SEED_ASSIGNMENTS = [
  {
    id: 'asg-1',
    periodId: 'per-2026-fall',
    facultyId: 'fac-1',
    subjectId: 'sub-cs302',
    classId: 'cls-cse-3a',
    room: 'Hall 302, Science Block',
    timeSlot: '10:00 AM - 11:30 AM',
    status: 'Active' as const,
    effectiveDate: '2026-08-01',
  },
  {
    id: 'asg-2',
    periodId: 'per-2026-fall',
    facultyId: 'fac-1',
    subjectId: 'sub-cs402',
    classId: 'cls-cse-3b',
    room: 'Lab 4, Tech Wing',
    timeSlot: '01:30 PM - 03:00 PM',
    status: 'Active' as const,
    effectiveDate: '2026-08-01',
  },
  {
    id: 'asg-3',
    periodId: 'per-2026-fall',
    facultyId: 'fac-1',
    subjectId: 'sub-cs205',
    classId: 'cls-cse-3a',
    room: 'Hall 105, Main Building',
    timeSlot: '03:30 PM - 05:00 PM',
    status: 'Active' as const,
    effectiveDate: '2026-08-01',
  },
  {
    id: 'asg-4',
    periodId: 'per-2026-fall',
    facultyId: 'fac-2',
    subjectId: 'sub-cs601',
    classId: 'cls-cse-3a',
    room: 'Auditorium B',
    timeSlot: '09:00 AM - 10:00 AM',
    status: 'Active' as const,
    effectiveDate: '2026-08-01',
  },
  {
    id: 'asg-5',
    periodId: 'per-2026-fall',
    facultyId: 'fac-3',
    subjectId: 'sub-ece204',
    classId: 'cls-ece-2a',
    room: 'ECE Block 201',
    timeSlot: '11:00 AM - 12:30 PM',
    status: 'Active' as const,
    effectiveDate: '2026-08-01',
  },
];

/**
 * Idempotently seeds baseline faculty teaching assignments for Module 3.
 */
export async function seedModule3Baseline(
  tenantId = DEFAULT_TENANT.tenantId,
): Promise<{ assignments: number }> {
  const ctx = { tenantId };
  for (const asg of SEED_ASSIGNMENTS) {
    await facultyRepository.upsertSeedAssignment(ctx, asg);
  }
  return { assignments: SEED_ASSIGNMENTS.length };
}

const SEED_STUDENTS: Array<{
  id: string;
  rollNo: string;
  name: string;
  email: string;
  classId: string;
  periodId: string;
  status: StudentStatus;
  statusNote: string;
  effectiveDate: string;
}> = [
  {
    id: 'stu-01',
    rollNo: 'CS2026001',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-02',
    rollNo: 'CS2026002',
    name: 'Diya Patel',
    email: 'diya.patel@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-03',
    rollNo: 'CS2026003',
    name: 'Rohan Verma',
    email: 'rohan.verma@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Transferred',
    statusNote: 'Transferred to IT Dept effective Dec 10, 2026',
    effectiveDate: '2026-12-10',
  },
  {
    id: 'stu-04',
    rollNo: 'CS2026004',
    name: 'Ananya Iyer',
    email: 'ananya.iyer@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-05',
    rollNo: 'CS2026005',
    name: 'Kabir Malhotra',
    email: 'kabir.m@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Inactive',
    statusNote: 'Medical withdrawal',
    effectiveDate: '2026-11-15',
  },
  {
    id: 'stu-06',
    rollNo: 'CS2026006',
    name: 'Sneha Nair',
    email: 'sneha.nair@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-07',
    rollNo: 'CS2026007',
    name: 'Vikramaditya Rao',
    email: 'vikram.rao@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-08',
    rollNo: 'CS2026008',
    name: 'Meera Krishnan',
    email: 'meera.krishnan@university.edu',
    classId: 'cls-cse-3a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-11',
    rollNo: 'CS2026101',
    name: 'Arjun Deshmukh',
    email: 'arjun.d@university.edu',
    classId: 'cls-cse-3b',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-12',
    rollNo: 'CS2026102',
    name: 'Neha Joshi',
    email: 'neha.joshi@university.edu',
    classId: 'cls-cse-3b',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-13',
    rollNo: 'CS2026103',
    name: 'Siddharth Menon',
    email: 'siddharth.m@university.edu',
    classId: 'cls-cse-3b',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-16',
    rollNo: 'EC2026001',
    name: 'Aditi Kulkarni',
    email: 'aditi.kulkarni@university.edu',
    classId: 'cls-ece-2a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-17',
    rollNo: 'EC2026002',
    name: 'Karan Malhotra',
    email: 'karan.malhotra@university.edu',
    classId: 'cls-ece-2a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
  {
    id: 'stu-20',
    rollNo: 'ME2026001',
    name: 'Harshvardhan Singh',
    email: 'harsh.singh@university.edu',
    classId: 'cls-mech-4a',
    periodId: 'per-2026-fall',
    status: 'Active',
    statusNote: 'Regular enrollment',
    effectiveDate: '2026-08-01',
  },
];

const SEED_SESSIONS: CreateSessionInput[] = [
  {
    id: 'ses-1001',
    sessionKey: 'per-2026-fall::cls-cse-3a::sub-cs302::2026-12-14::10:00 AM - 11:30 AM',
    idempotencyKey: 'IDEMP-1001',
    periodId: 'per-2026-fall',
    assignmentId: 'asg-1',
    facultyId: 'fac-1',
    facultyName: 'Dr. Elena Vance',
    subjectId: 'sub-cs302',
    subjectCode: 'CS-302',
    subjectName: 'Computer Networks',
    classId: 'cls-cse-3a',
    className: 'B.Tech CSE 3rd Year - Div A',
    date: '2026-12-14',
    timeSlot: '10:00 AM - 11:30 AM',
    room: 'Hall 302, Science Block',
    status: 'Saved',
    submittedAt: '2026-12-14T06:02:15.000Z',
    updatedAtIso: '2026-12-14T06:02:15.000Z',
    rosterSnapshot: [
      {
        studentId: 'stu-01',
        rollNo: 'CS2026001',
        studentName: 'Aarav Sharma',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-02',
        rollNo: 'CS2026002',
        studentName: 'Diya Patel',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-04',
        rollNo: 'CS2026004',
        studentName: 'Ananya Iyer',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-06',
        rollNo: 'CS2026006',
        studentName: 'Sneha Nair',
        studentStatusAtTime: 'Active',
        outcome: 'Absent',
      },
      {
        studentId: 'stu-07',
        rollNo: 'CS2026007',
        studentName: 'Vikramaditya Rao',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-08',
        rollNo: 'CS2026008',
        studentName: 'Meera Krishnan',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
    ],
  },
  {
    id: 'ses-1002',
    sessionKey: 'per-2026-fall::cls-cse-3a::sub-cs302::2026-12-11::10:00 AM - 11:30 AM',
    idempotencyKey: 'IDEMP-1002',
    periodId: 'per-2026-fall',
    assignmentId: 'asg-1',
    facultyId: 'fac-1',
    facultyName: 'Dr. Elena Vance',
    subjectId: 'sub-cs302',
    subjectCode: 'CS-302',
    subjectName: 'Computer Networks',
    classId: 'cls-cse-3a',
    className: 'B.Tech CSE 3rd Year - Div A',
    date: '2026-12-11',
    timeSlot: '10:00 AM - 11:30 AM',
    room: 'Hall 302, Science Block',
    status: 'Corrected',
    submittedAt: '2026-12-11T06:10:00.000Z',
    updatedAtIso: '2026-12-12T09:32:18.000Z',
    rosterSnapshot: [
      {
        studentId: 'stu-01',
        rollNo: 'CS2026001',
        studentName: 'Aarav Sharma',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-02',
        rollNo: 'CS2026002',
        studentName: 'Diya Patel',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-03',
        rollNo: 'CS2026003',
        studentName: 'Rohan Verma',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-04',
        rollNo: 'CS2026004',
        studentName: 'Ananya Iyer',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-06',
        rollNo: 'CS2026006',
        studentName: 'Sneha Nair',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-07',
        rollNo: 'CS2026007',
        studentName: 'Vikramaditya Rao',
        studentStatusAtTime: 'Active',
        outcome: 'Absent',
      },
      {
        studentId: 'stu-08',
        rollNo: 'CS2026008',
        studentName: 'Meera Krishnan',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
    ],
  },
  {
    id: 'ses-1003',
    sessionKey: 'per-2026-fall::cls-cse-3b::sub-cs402::2026-12-15::01:30 PM - 03:00 PM',
    idempotencyKey: 'IDEMP-1003',
    periodId: 'per-2026-fall',
    assignmentId: 'asg-2',
    facultyId: 'fac-1',
    facultyName: 'Dr. Elena Vance',
    subjectId: 'sub-cs402',
    subjectCode: 'CS-402',
    subjectName: 'Advanced Data Structures & Algorithms',
    classId: 'cls-cse-3b',
    className: 'B.Tech CSE 3rd Year - Div B',
    date: '2026-12-15',
    timeSlot: '01:30 PM - 03:00 PM',
    room: 'Lab 4, Tech Wing',
    status: 'Saved',
    submittedAt: '2026-12-15T09:35:00.000Z',
    updatedAtIso: '2026-12-15T09:35:00.000Z',
    rosterSnapshot: [
      {
        studentId: 'stu-11',
        rollNo: 'CS2026101',
        studentName: 'Arjun Deshmukh',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-12',
        rollNo: 'CS2026102',
        studentName: 'Neha Joshi',
        studentStatusAtTime: 'Active',
        outcome: 'Present',
      },
      {
        studentId: 'stu-13',
        rollNo: 'CS2026103',
        studentName: 'Siddharth Menon',
        studentStatusAtTime: 'Active',
        outcome: 'Absent',
      },
    ],
  },
];

/**
 * Idempotently seeds baseline students, lecture sessions, attendance records, and support tickets for Module 4.
 */
export async function seedModule4Baseline(
  tenantId = DEFAULT_TENANT.tenantId,
): Promise<{ students: number; sessions: number }> {
  const ctx = { tenantId };
  for (const stu of SEED_STUDENTS) {
    await studentRepository.upsertSeedStudent(ctx, stu);
  }
  for (const ses of SEED_SESSIONS) {
    await attendanceRepository.upsertSeedSession(ctx, ses);
  }
  await supportRepository.upsertSeedTicket(ctx, {
    id: 'SUP-401',
    actorId: 'fac-1',
    actorName: 'Dr. Elena Vance',
    role: 'faculty',
    category: 'Roster Discrepancy',
    description:
      'Student CS2026003 transferred out on Dec 10; confirmed excluded from Dec 14 roster.',
    status: 'Resolved',
    createdAtIso: '2026-12-13T10:15:00.000Z',
  });

  return {
    students: SEED_STUDENTS.length,
    sessions: SEED_SESSIONS.length,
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
    const module1 = await seedModule1Baseline();
    const module2 = await seedModule2Baseline(module1.tenantId);
    const module3 = await seedModule3Baseline(module1.tenantId);
    const module4 = await seedModule4Baseline(module1.tenantId);
    logger.info({ module1, module2, module3, module4 }, 'Baseline database seed complete');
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
