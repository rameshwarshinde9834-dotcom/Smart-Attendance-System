/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AcademicSetupPage } from './components/AcademicSetupPage';
import { AdminDashboard } from './components/AdminDashboard';
import { AppShell } from './components/AppShell';
import { AttendanceMarksPage } from './components/AttendanceMarksPage';
import { AuditHistoryPage } from './components/AuditHistoryPage';
import { FacultyDashboard } from './components/FacultyDashboard';
import { FacultyHistoryPage } from './components/FacultyHistoryPage';
import { FacultyManagementPage } from './components/FacultyManagementPage';
import { ReportsOversightPage } from './components/ReportsOversightPage';
import { SignInPage } from './components/SignInPage';
import { StudentRosterPage } from './components/StudentRosterPage';
import { SubjectManagementPage } from './components/SubjectManagementPage';
import { TakeAttendancePage } from './components/TakeAttendancePage';
import { AttendanceProvider, useAttendance } from './store/AttendanceContext';

function WorkspaceRouter() {
  const { currentUser, authLoading, activeRoute } = useAttendance();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-container-low text-on-surface">
        <div className="flex flex-col items-center gap-3 text-center px-4">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-on-surface-variant">
            Verifying institutional session...
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <SignInPage />;
  }

  const renderPage = () => {
    if (currentUser.role === 'admin') {
      switch (activeRoute) {
        case 'overview':
          return <AdminDashboard />;
        case 'academic-setup':
          return <AcademicSetupPage />;
        case 'students':
          return <StudentRosterPage />;
        case 'faculty':
          return <FacultyManagementPage />;
        case 'subjects':
          return <SubjectManagementPage />;
        case 'reports':
          return <ReportsOversightPage />;
        case 'audit':
          return <AuditHistoryPage />;
        default:
          return <AdminDashboard />;
      }
    }

    // Faculty role strictly scoped to faculty workspace routes (PRD FR-AUTH-02)
    switch (activeRoute) {
      case 'dashboard':
        return <FacultyDashboard />;
      case 'take-attendance':
        return <TakeAttendancePage />;
      case 'history':
        return <FacultyHistoryPage />;
      case 'attendance-marks':
        return <AttendanceMarksPage />;
      default:
        return <FacultyDashboard />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
}

export default function App() {
  return (
    <AttendanceProvider>
      <WorkspaceRouter />
    </AttendanceProvider>
  );
}
