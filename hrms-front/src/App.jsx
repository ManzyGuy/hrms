import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import SignIn from './pages/SignIn.jsx';
import CompanySelect from './pages/CompanySelect.jsx';
import Shell from './layouts/Shell.jsx';
import Portal from './pages/Portal.jsx';
import Profile from './pages/Profile.jsx';
import TimeOff from './pages/TimeOff.jsx';
import Documents from './pages/Documents.jsx';
import Announcements from './pages/Announcements.jsx';
import HRDashboard from './pages/HRDashboard.jsx';
import HREmployees from './pages/HREmployees.jsx';
import HREmployeeForm from './pages/HREmployeeForm.jsx';
import HRLeaveReports from './pages/HRLeaveReports.jsx';
import HROrganisation from './pages/HROrganisation.jsx';

function ProtectedLayout() {
  return <Shell><Outlet /></Shell>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SignIn />} />
      <Route path="/company-select" element={<CompanySelect />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/portal" element={<Portal />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/time-off" element={<TimeOff />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route path="/hr/dashboard" element={<HRDashboard />} />
        <Route path="/hr/employees" element={<HREmployees />} />
        <Route path="/hr/employees/new" element={<HREmployeeForm />} />
        <Route path="/hr/employees/:publicId/edit" element={<HREmployeeForm />} />
        <Route path="/hr/leave-reports" element={<HRLeaveReports />} />
        <Route path="/hr/organisation" element={<HROrganisation />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
