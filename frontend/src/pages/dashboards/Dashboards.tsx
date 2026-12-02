import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui';
import { DashboardShell } from './DashboardShell';

export function DonorDashboard() {
  return <DashboardShell role="donor" title="Donor dashboard" />;
}

const verificationCopy = {
  pending: { tone: 'info', text: 'Your organization is waiting for verification. We will let you know once it is approved.' },
  verified: { tone: 'success', text: 'Your organization is verified. Donors can now choose you.' },
  rejected: { tone: 'error', text: 'Your verification was not approved. Please contact support.' },
} as const;

export function NgoDashboard() {
  const { user } = useAuth();
  const org = user?.organization;
  return (
    <DashboardShell role="ngo" title="Organization dashboard">
      {org && (
        <Alert tone={verificationCopy[org.verificationStatus].tone}>
          <strong>{org.name}</strong> ({org.city}) — {verificationCopy[org.verificationStatus].text}
        </Alert>
      )}
    </DashboardShell>
  );
}

export function AdminDashboard() {
  return <DashboardShell role="admin" title="Admin dashboard" />;
}
