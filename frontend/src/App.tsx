import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { GuestOnly, HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { PublicLayout } from './components/layout/PublicLayout';
import { AddressBook } from './pages/donor/AddressBook';
import { DonateWizard } from './pages/donor/donate/DonateWizard';
import { DonationDetail } from './pages/donor/DonationDetail';
import { DonorHome } from './pages/donor/DonorHome';
import { DonorProfile } from './pages/donor/DonorProfile';
import { MyDonations } from './pages/donor/MyDonations';
import { NgoHome } from './pages/ngo/NgoHome';
import { Onboarding } from './pages/ngo/Onboarding';
import { Pickups } from './pages/ngo/Pickups';
import { RequestDetail } from './pages/ngo/RequestDetail';
import { RequestsInbox } from './pages/ngo/RequestsInbox';
import { VerificationStatus } from './pages/ngo/VerificationStatus';
import { Directory } from './pages/public/Directory';
import { Landing } from './pages/public/Landing';
import { Login } from './pages/public/Login';
import { NotFound } from './pages/public/NotFound';
import { OrganizationDetail } from './pages/public/OrganizationDetail';
import { Register } from './pages/public/Register';
import { AccountPage } from './pages/shared/AccountPage';
import { HistoryPage } from './pages/shared/HistoryPage';
import { MyComplaints } from './pages/shared/MyComplaints';
import { NotificationsPage } from './pages/shared/NotificationsPage';
import { Welcome } from './pages/shared/Welcome';
import { PageSkeleton } from './components/ui';
import type { Role } from './types';

// Admin pages (dashboard charts included) load only when an admin opens them.
const Dashboard = lazy(() => import('./pages/admin/Dashboard').then((m) => ({ default: m.Dashboard })));
const Donations = lazy(() => import('./pages/admin/Donations').then((m) => ({ default: m.Donations })));
const Complaints = lazy(() => import('./pages/admin/Complaints').then((m) => ({ default: m.Complaints })));
const Categories = lazy(() => import('./pages/admin/Categories').then((m) => ({ default: m.Categories })));
const VerificationQueue = lazy(() => import('./pages/admin/VerificationQueue').then((m) => ({ default: m.VerificationQueue })));
const admin = (el: ReactNode) => <ProtectedRoute roles={['admin']}><Suspense fallback={<PageSkeleton />}>{el}</Suspense></ProtectedRoute>;

const only = (roles: Role[], el: ReactNode) => <ProtectedRoute roles={roles}>{el}</ProtectedRoute>;

/** New page → start at the top (query-string changes like filters keep the position). */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
    <ScrollToTop />
    <Routes>
      {/* Public site */}
      <Route element={<PublicLayout />}>
        <Route index element={<Landing />} />
        <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="organizations" element={<Directory />} />
        <Route path="organizations/:id" element={<OrganizationDetail />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      {/* Signed-in app (sidebar / bottom tabs) */}
      <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
        <Route path="donor" element={only(['donor'], <DonorHome />)} />
        <Route path="donor/addresses" element={only(['donor'], <AddressBook />)} />
        <Route path="donor/profile" element={only(['donor'], <DonorProfile />)} />
        <Route path="donor/donate" element={only(['donor'], <DonateWizard />)} />
        <Route path="donor/donate/:id" element={only(['donor'], <DonateWizard />)} />
        <Route path="donor/donations" element={only(['donor'], <MyDonations />)} />
        <Route path="donor/donations/:id" element={only(['donor'], <DonationDetail />)} />
        <Route path="donor/history" element={only(['donor'], <HistoryPage viewer="donor" />)} />

        <Route path="ngo" element={only(['ngo'], <NgoHome />)} />
        <Route path="ngo/onboarding" element={only(['ngo'], <Onboarding />)} />
        <Route path="ngo/status" element={only(['ngo'], <VerificationStatus />)} />
        <Route path="ngo/requests" element={only(['ngo'], <RequestsInbox />)} />
        <Route path="ngo/requests/:id" element={only(['ngo'], <RequestDetail />)} />
        <Route path="ngo/pickups" element={only(['ngo'], <Pickups />)} />
        <Route path="ngo/history" element={only(['ngo'], <HistoryPage viewer="ngo" />)} />

        <Route path="admin" element={admin(<Dashboard />)} />
        <Route path="admin/donations" element={admin(<Donations />)} />
        <Route path="admin/complaints" element={admin(<Complaints />)} />
        <Route path="admin/categories" element={admin(<Categories />)} />
        <Route path="admin/verifications" element={admin(<VerificationQueue />)} />

        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="complaints" element={only(['donor', 'ngo'], <MyComplaints />)} />
        <Route path="welcome" element={<Welcome />} />
        <Route path="account" element={<AccountPage />} />

        {/* Phase 1 URLs keep working */}
        <Route path="dashboard" element={<HomeRedirect />} />
        <Route path="dashboard/:role" element={<HomeRedirect />} />
      </Route>
    </Routes>
    </>
  );
}
