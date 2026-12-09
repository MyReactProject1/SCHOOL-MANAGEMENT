import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/layout/ProtectedRoute';
import DashboardLayout from './components/layout/DashboardLayout';

import LandingPage from './pages/public/LandingPage';
import LoginPage from './pages/public/LoginPage';
import ForcePasswordChange from './pages/public/ForcePasswordChange';

import PrincipalDashboard from './pages/principal/PrincipalDashboard';
import StaffManagement from './pages/principal/StaffManagement';
import TeacherAssignments from './pages/principal/TeacherAssignments';
import StudentCourseAssignment from './pages/principal/StudentCourseAssignment';
import PrincipalRemarks from './pages/principal/PrincipalRemarks';
import ScoreEditApprovals from './pages/principal/ScoreEditApprovals';
import SchoolConfigCenter from './pages/principal/SchoolConfigCenter';
import AcademicConfig from './pages/principal/AcademicConfig';
import GradingAndAssessment from './pages/principal/GradingAndAssessment';
import AuditLogs from './pages/principal/AuditLogs';

import TeacherDashboard from './pages/teacher/TeacherDashboard';
import TeacherGradebook from './pages/teacher/TeacherGradebook';
import FormMasterClassView from './pages/teacher/FormMasterClassView';

import StudentAdminDashboard from './pages/student-admin/StudentAdminDashboard';
import StudentDirectory from './pages/student-admin/StudentDirectory';
import StudentRegistration from './pages/student-admin/StudentRegistration';
import StudentProfile from './pages/student-admin/StudentProfile';
import StudentPromotion from './pages/student-admin/StudentPromotion';
import AttendanceManager from './pages/student-admin/AttendanceManager';
import ResultsManager from './pages/student-admin/ResultsManager';
import ReportCardCenter from './pages/student-admin/ReportCardCenter';

import FinanceDashboard from './pages/finance-admin/FinanceDashboard';
import FeeConfiguration from './pages/finance-admin/FeeConfiguration';
import InvoiceManager from './pages/finance-admin/InvoiceManager';
import PaymentCollection from './pages/finance-admin/PaymentCollection';
import StaffPayroll from './pages/finance-admin/StaffPayroll';
import FinancialReports from './pages/finance-admin/FinancialReports';

import StudentDashboard from './pages/student/StudentDashboard';
import StudentResults from './pages/student/StudentResults';
import StudentAttendance from './pages/student/StudentAttendance';
import StudentFees from './pages/student/StudentFees';
import StudentAnnouncements from './pages/student/StudentAnnouncements';

import MyPayslips from './pages/common/MyPayslips';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<ForcePasswordChange />} />

      <Route
        path="/principal"
        element={
          <ProtectedRoute allowedRoles={['principal']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PrincipalDashboard />} />
        <Route path="staff" element={<StaffManagement />} />
        <Route path="teacher-assignments" element={<TeacherAssignments />} />
        <Route path="student-courses" element={<StudentCourseAssignment />} />
        <Route path="score-approvals" element={<ScoreEditApprovals />} />
        <Route path="remarks" element={<PrincipalRemarks />} />
        <Route path="school-config" element={<SchoolConfigCenter />} />
        <Route path="academic-config" element={<AcademicConfig />} />
        <Route path="grading" element={<GradingAndAssessment />} />
        <Route path="audit-logs" element={<AuditLogs />} />
      </Route>

      <Route
        path="/teacher"
        element={
          <ProtectedRoute allowedRoles={['teacher', 'principal']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<TeacherDashboard />} />
        <Route path="gradebook" element={<TeacherGradebook />} />
        <Route path="form-class" element={<FormMasterClassView />} />
      </Route>

      <Route
        path="/student-admin"
        element={
          <ProtectedRoute allowedRoles={['principal', 'student_admin']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<StudentAdminDashboard />} />
        <Route path="students" element={<StudentDirectory />} />
        <Route path="students/new" element={<StudentRegistration />} />
        <Route path="students/:id" element={<StudentProfile />} />
        <Route path="promotions" element={<StudentPromotion />} />
        <Route path="attendance" element={<AttendanceManager />} />
        <Route path="results" element={<ResultsManager />} />
        <Route path="report-cards" element={<ReportCardCenter />} />
      </Route>

      <Route
        path="/finance"
        element={
          <ProtectedRoute allowedRoles={['principal', 'finance_admin']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<FinanceDashboard />} />
        <Route path="fees" element={<FeeConfiguration />} />
        <Route path="invoices" element={<InvoiceManager />} />
        <Route path="payments" element={<PaymentCollection />} />
        <Route path="salaries" element={<StaffPayroll />} />
        <Route path="reports" element={<FinancialReports />} />
      </Route>

      <Route
        path="/my-payslips"
        element={
          <ProtectedRoute allowedRoles={['principal', 'teacher', 'student_admin', 'finance_admin']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<MyPayslips />} />
      </Route>

      <Route
        path="/student"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<StudentDashboard />} />
        <Route path="results" element={<StudentResults />} />
        <Route path="attendance" element={<StudentAttendance />} />
        <Route path="fees" element={<StudentFees />} />
        <Route path="announcements" element={<StudentAnnouncements />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
