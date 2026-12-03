import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { GuestOnly, HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { PublicLayout } from './components/layout/PublicLayout';
import { Landing } from './pages/public/Landing';
import { PageSkeleton } from './components/ui';
import type { Role } from './types';

/*
 * Route-level code splitting: the landing page ships in the main bundle (it is
 * what most first visits load); every other page is its own chunk, fetched
 * when it is first opened. Admin pages (with the charts) never reach donors.
 */
const AddressBook = lazy(() => import('./pages/donor/AddressBook').then((m) => ({ default: m.AddressBook })));
const DonateWizard = lazy(() => import('./pages/donor/donate/DonateWizard').then((m) => ({ default: m.DonateWizard })));
const DonationDetail = lazy(() => import('./pages/donor/DonationDetail').then((m) => ({ default: m.DonationDetail })));
const DonorHome = lazy(() => import('./pages/donor/DonorHome').then((m) => ({ default: m.DonorHome })));
const DonorProfile = lazy(() => import('./pages/donor/DonorProfile').then((m) => ({ default: m.DonorProfile })));
const MyDonations = lazy(() => import('./pages/donor/MyDonations').then((m) => ({ default: m.MyDonations })));
const NgoHome = lazy(() => import('./pages/ngo/NgoHome').then((m) => ({ default: m.NgoHome })));
const Onboarding = lazy(() => import('./pages/ngo/Onboarding').then((m) => ({ default: m.Onboarding })));
const Pickups = lazy(() => import('./pages/ngo/Pickups').then((m) => ({ default: m.Pickups })));
const RequestDetail = lazy(() => import('./pages/ngo/RequestDetail').then((m) => ({ default: m.RequestDetail })));
const RequestsInbox = lazy(() => import('./pages/ngo/RequestsInbox').then((m) => ({ default: m.RequestsInbox })));
const VerificationStatus = lazy(() => import('./pages/ngo/VerificationStatus').then((m) => ({ default: m.VerificationStatus })));
const Directory = lazy(() => import('./pages/public/Directory').then((m) => ({ default: m.Directory })));
const Login = lazy(() => import('./pages/public/Login').then((m) => ({ default: m.Login })));
const NotFound = lazy(() => import('./pages/public/NotFound').then((m) => ({ default: m.NotFound })));
const OrganizationDetail = lazy(() => import('./pages/public/OrganizationDetail').then((m) => ({ default: m.OrganizationDetail })));
const Register = lazy(() => import('./pages/public/Register').then((m) => ({ default: m.Register })));
const AccountPage = lazy(() => import('./pages/shared/AccountPage').then((m) => ({ default: m.AccountPage })));
const HistoryPage = lazy(() => import('./pages/shared/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const MyComplaints = lazy(() => import('./pages/shared/MyComplaints').then((m) => ({ default: m.MyComplaints })));
const NotificationsPage = lazy(() => import('./pages/shared/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const Welcome = lazy(() => import('./pages/shared/Welcome').then((m) => ({ default: m.Welcome })));
const Dashboard = lazy(() => import('./pages/admin/Dashboard').then((m) => ({ default: m.Dashboard })));
const Donations = lazy(() => import('./pages/admin/Donations').then((m) => ({ default: m.Donations })));
const Complaints = lazy(() => import('./pages/admin/Complaints').then((m) => ({ default: m.Complaints })));
const Categories = lazy(() => import('./pages/admin/Categories').then((m) => ({ default: m.Categories })));
const VerificationQueue = lazy(() => import('./pages/admin/VerificationQueue').then((m) => ({ default: m.VerificationQueue })));
const admin = (el: ReactNode) => <ProtectedRoute roles={['admin']}>{el}</ProtectedRoute>;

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
    <Suspense fallback={<PageSkeleton />}>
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
    </Suspense>
    </>
  );
}
