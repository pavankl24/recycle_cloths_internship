/** Mirrors the backend's PublicUser (never contains password data). */
export type Role = 'donor' | 'ngo' | 'admin';
export type OrgType = 'ngo' | 'orphanage' | 'individual';

export interface User {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone: string | null;
  status: 'active' | 'suspended';
  createdAt: string;
  organization: {
    id: string;
    type: OrgType;
    name: string;
    registrationNo: string | null;
    city: string;
    verificationStatus: 'pending' | 'verified' | 'rejected';
    verifiedAt: string | null;
  } | null;
  donorProfile: { defaultAddressId: string | null } | null;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: User;
}

export type RegisterPayload =
  | { role: 'donor'; name: string; email: string; phone: string; password: string }
  | {
      role: 'ngo';
      name: string;
      email: string;
      phone: string;
      password: string;
      organization: { type: OrgType; name: string; registrationNo?: string; city: string };
    };

export const dashboardPath: Record<Role, string> = {
  donor: '/dashboard/donor',
  ngo: '/dashboard/ngo',
  admin: '/dashboard/admin',
};
