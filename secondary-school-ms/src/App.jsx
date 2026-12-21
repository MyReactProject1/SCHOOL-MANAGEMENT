import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/layout/ProtectedRoute';
import DashboardLayout from './components/layout/DashboardLayout';

import LandingPage from './pages/public/LandingPage';
import LoginPage from './pages/public/LoginPage';
import ForcePasswordChange from './pages/public/ForcePasswordChange';
import ForgotPassword from './pages/public/ForgotPassword';
import ResetPassword from './pages/public/ResetPassword';

import PrincipalDashboard from './pages/principal/PrincipalDashboard';
import SuperAdminDashboard from './pages/super-admin/SuperAdminDashboard';
import FinanceRecords from './pages/super-admin/FinanceRecords';
import AccountRecovery from './pages/super-admin/AccountRecovery';
import FinancePaymentApprovals from './pages/principal/FinancePaymentApprovals';
import WebsiteBuilder from './pages/super-admin/WebsiteBuilder';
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
import TeacherPerformance from './pages/teacher/TeacherPerformance';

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
import FinancialAuditTrail from './pages/finance-admin/FinancialAuditTrail';

import StudentDashboard from './pages/student/StudentDashboard';
import StudentResults from './pages/student/StudentResults';
import StudentAttendance from './pages/student/StudentAttendance';
import StudentFees from './pages/student/StudentFees';
import StudentAnnouncements from './pages/student/StudentAnnouncements';

import MyPayslips from './pages/common/MyPayslips';
import EmployeeDashboard from './pages/common/EmployeeDashboard';
import StaffMessages from './pages/common/StaffMessages';
import LearningHub from './pages/common/LearningHub';
import SchoolTimetable from './pages/common/SchoolTimetable';
import StaffOrganogram from './pages/principal/StaffOrganogram';
import StaffRoster from './pages/principal/StaffRoster';
import AcademicJourney from './pages/student/AcademicJourney';
import MyProfile from './pages/common/MyProfile';
import StaffDirectory from './pages/common/StaffDirectory';
import PeopleOperations from './pages/common/PeopleOperations';
import DocumentCentre from './pages/common/DocumentCentre';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<ForcePasswordChange />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/my-profile" element={<ProtectedRoute allowedRoles={['super_admin','principal','teacher','student_admin','finance_admin','staff','student']}><DashboardLayout /></ProtectedRoute>}><Route index element={<MyProfile />} /></Route>
      <Route path="/documents" element={<ProtectedRoute allowedRoles={['super_admin','principal']}><DashboardLayout /></ProtectedRoute>}><Route index element={<DocumentCentre />} /></Route>
      <Route path="/people-operations" element={<ProtectedRoute allowedRoles={['super_admin','principal','teacher','student_admin','finance_admin','staff']}><DashboardLayout /></ProtectedRoute>}><Route index element={<PeopleOperations />} /></Route>
      <Route path="/staff-directory" element={<ProtectedRoute allowedRoles={['super_admin','principal','teacher','student_admin','finance_admin','staff','student']}><DashboardLayout /></ProtectedRoute>}>
        <Route index element={<StaffDirectory />} />
        <Route path=":id" element={<StaffDirectory />} />
      </Route>

      <Route path="/super-admin" element={<ProtectedRoute allowedRoles={['super_admin']}><DashboardLayout /></ProtectedRoute>}>
        <Route index element={<SuperAdminDashboard />} />
        <Route path="website" element={<WebsiteBuilder />} />
        <Route path="finance" element={<FinanceRecords />} />
        <Route path="finance-audit" element={<FinancialAuditTrail />} />
        <Route path="account-recovery" element={<AccountRecovery />} />
        <Route path="staff-messages" element={<StaffMessages />} />
        <Route path="learning" element={<LearningHub />} />
        <Route path="timetable" element={<SchoolTimetable />} />
      </Route>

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
        <Route path="finance-approvals" element={<FinancePaymentApprovals />} />
        <Route path="finance-audit" element={<FinancialAuditTrail />} />
        <Route path="staff-messages" element={<StaffMessages />} />
        <Route path="teacher-assignments" element={<TeacherAssignments />} />
        <Route path="student-courses" element={<StudentCourseAssignment />} />
        <Route path="score-approvals" element={<ScoreEditApprovals />} />
        <Route path="remarks" element={<PrincipalRemarks />} />
        <Route path="school-config" element={<SchoolConfigCenter />} />
        <Route path="academic-config" element={<AcademicConfig />} />
        <Route path="grading" element={<GradingAndAssessment />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="learning" element={<LearningHub />} />
        <Route path="timetable" element={<SchoolTimetable />} />
        <Route path="staff-roster" element={<StaffRoster />} />
        <Route path="organogram" element={<StaffOrganogram />} />
      </Route>

      <Route
        path="/teacher"
        element={
          <ProtectedRoute allowedRoles={['teacher']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<TeacherDashboard />} />
        <Route path="gradebook" element={<TeacherGradebook />} />
        <Route path="performance" element={<TeacherPerformance />} />
        <Route path="form-class" element={<FormMasterClassView />} />
        <Route path="messages" element={<StaffMessages />} />
        <Route path="learning" element={<LearningHub />} />
        <Route path="timetable" element={<SchoolTimetable />} />
      </Route>

      <Route path="/principal/students" element={<ProtectedRoute allowedRoles={['principal']}><DashboardLayout /></ProtectedRoute>}>
        <Route index element={<StudentDirectory />} />
        <Route path="new" element={<StudentRegistration />} />
        <Route path=":id" element={<StudentProfile />} />
      </Route>

      <Route
        path="/student-admin"
        element={
          <ProtectedRoute allowedRoles={['student_admin']}>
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
        <Route path="staff-messages" element={<StaffMessages />} />
        <Route path="learning" element={<LearningHub />} />
        <Route path="timetable" element={<SchoolTimetable />} />
      </Route>

      <Route
        path="/finance"
        element={
          <ProtectedRoute allowedRoles={['finance_admin']}>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<FinanceDashboard />} />
        <Route path="fees" element={<FeeConfiguration />} />
        <Route path="invoices" element={<InvoiceManager />} />
        <Route path="payments" element={<PaymentCollection />} />
        <Route path="salaries" element={<StaffPayroll />} />
        <Route path="staff-messages" element={<StaffMessages />} />
        <Route path="reports" element={<FinancialReports />} />
        <Route path="audit-trail" element={<FinancialAuditTrail />} />
      </Route>

      <Route path="/staff" element={<ProtectedRoute allowedRoles={['staff']}><DashboardLayout /></ProtectedRoute>}>
        <Route index element={<EmployeeDashboard />} />
        <Route path="messages" element={<StaffMessages />} />
        <Route path="learning" element={<LearningHub />} />
      </Route>

      <Route
        path="/my-payslips"
        element={
          <ProtectedRoute allowedRoles={['principal', 'teacher', 'student_admin', 'finance_admin', 'staff']}>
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
        <Route path="messages" element={<StaffMessages />} />
        <Route path="journey" element={<AcademicJourney />} />
        <Route path="timetable" element={<SchoolTimetable />} />
        <Route path="learning" element={<LearningHub />} />
      </Route>

      <Route path="/timetable" element={<ProtectedRoute allowedRoles={['principal','teacher','student','super_admin']}><DashboardLayout /></ProtectedRoute>}><Route index element={<SchoolTimetable />} /></Route>
      <Route path="/learning" element={<ProtectedRoute allowedRoles={['principal','teacher','student_admin','finance_admin','staff','student','super_admin']}><DashboardLayout /></ProtectedRoute>}><Route index element={<LearningHub />} /></Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
