/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AcademicSetupPage } from './components/AcademicSetupPage';
import { AdminDashboard } from './components/AdminDashboard';
import { AppShell } from './components/AppShell';
import { AuditHistoryPage } from './components/AuditHistoryPage';
import { FacultyDashboard } from './components/FacultyDashboard';
import { FacultyHistoryPage } from './components/FacultyHistoryPage';
import { FacultyManagementPage } from './components/FacultyManagementPage';
import { ReportsOversightPage } from './components/ReportsOversightPage';
import { SignInPage } from './components/SignInPage';
import { StudentRosterPage } from './components/StudentRosterPage';
import { TakeAttendancePage } from './components/TakeAttendancePage';
import { AttendanceProvider, useAttendance } from './store/AttendanceContext';

function WorkspaceRouter() {
  const { currentUser, activeRoute } = useAttendance();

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
