import { Navigate, Route, Routes } from 'react-router';
import { useAuth } from './auth/AuthContext';
import { GuestOnly, ProtectedRoute } from './auth/ProtectedRoute';
import { Layout } from './components/Layout';
import { AdminDashboard, DonorDashboard, NgoDashboard } from './pages/dashboards/Dashboards';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Register } from './pages/Register';
import { dashboardPath } from './types';

/** /dashboard sends each user to their own role's dashboard. */
function DashboardRedirect() {
  const { user } = useAuth();
  return user ? <Navigate to={dashboardPath[user.role]} replace /> : null;
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />

        <Route path="dashboard" element={<ProtectedRoute><DashboardRedirect /></ProtectedRoute>} />
        <Route path="dashboard/donor" element={<ProtectedRoute roles={['donor']}><DonorDashboard /></ProtectedRoute>} />
        <Route path="dashboard/ngo" element={<ProtectedRoute roles={['ngo']}><NgoDashboard /></ProtectedRoute>} />
        <Route path="dashboard/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
