import { useEffect, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { GuestOnly, HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { PublicLayout } from './components/layout/PublicLayout';
import { AdminHome } from './pages/admin/AdminHome';
import { VerificationQueue } from './pages/admin/VerificationQueue';
import { AddressBook } from './pages/donor/AddressBook';
import { DonateWizard } from './pages/donor/donate/DonateWizard';
import { DonationDetail } from './pages/donor/DonationDetail';
import { DonorHome } from './pages/donor/DonorHome';
import { DonorProfile } from './pages/donor/DonorProfile';
import { MyDonations } from './pages/donor/MyDonations';
import { NgoHome } from './pages/ngo/NgoHome';
import { Onboarding } from './pages/ngo/Onboarding';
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
import { NotificationsPage } from './pages/shared/NotificationsPage';
import { Welcome } from './pages/shared/Welcome';
import type { Role } from './types';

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

        <Route path="ngo" element={only(['ngo'], <NgoHome />)} />
        <Route path="ngo/onboarding" element={only(['ngo'], <Onboarding />)} />
        <Route path="ngo/status" element={only(['ngo'], <VerificationStatus />)} />
        <Route path="ngo/requests" element={only(['ngo'], <RequestsInbox />)} />
        <Route path="ngo/requests/:id" element={only(['ngo'], <RequestDetail />)} />

        <Route path="admin" element={only(['admin'], <AdminHome />)} />
        <Route path="admin/verifications" element={only(['admin'], <VerificationQueue />)} />

        <Route path="notifications" element={<NotificationsPage />} />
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
