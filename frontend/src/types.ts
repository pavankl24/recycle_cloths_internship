/** Types mirroring the backend's JSON (never contains password data). */
export type Role = 'donor' | 'ngo' | 'admin';
export type OrgType = 'ngo' | 'orphanage' | 'individual';
export type OrgStatus = 'pending' | 'verified' | 'rejected';

export interface User {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone: string | null;
  status: 'active' | 'suspended';
  /** Mobile number confirmed with a one-time code. */
  phoneVerified: boolean;
  /** Shared demo login: password change and account deletion are disabled. */
  demoAccount: boolean;
  createdAt: string;
  organization: {
    id: string;
    type: OrgType;
    name: string;
    registrationNo: string | null;
    city: string;
    verificationStatus: OrgStatus;
    verifiedAt: string | null;
  } | null;
  donorProfile: { defaultAddressId: string | null } | null;
}

/** Login, register and password change: a session plus the user. */
export interface AuthResponse {
  token: string;
  expiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: User;
}

export type RegisterPayload =
  | { role: 'donor'; name: string; email: string; phone: string; password: string }
  | { role: 'ngo'; name: string; email: string; phone: string; password: string };

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type AddressLabel = 'Home' | 'Work' | 'Other';

export interface Address {
  id: string;
  label: AddressLabel;
  line1: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AddressInput {
  label: AddressLabel;
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
  isDefault?: boolean;
  /** Set when the address came from the device location. */
  lat?: number | null;
  lng?: number | null;
}

export interface DonorProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  defaultAddress: Address | null;
  addressCount: number;
}

export interface CategoryRef {
  id: number;
  name: string;
  parentId: number | null;
}

export interface CategoryNode {
  id: number;
  name: string;
  children: { id: number; name: string }[];
}

export interface PrivateOrg {
  id: string;
  userId: string;
  type: OrgType;
  name: string;
  registrationNo: string | null;
  description: string | null;
  contactPerson: string | null;
  contactPhone: string | null;
  city: string;
  serviceCities: string[];
  website: string | null;
  documentUrl: string | null;
  address: { id: string; line1: string; landmark: string | null; city: string; pincode: string } | null;
  categories: CategoryRef[];
  verificationStatus: OrgStatus;
  rejectionReason: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  suspended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrg {
  id: string;
  type: OrgType;
  name: string;
  description: string | null;
  city: string;
  serviceCities: string[];
  website: string | null;
  categories: CategoryRef[];
  verifiedAt: string | null;
}

export interface OrganizationInput {
  type: OrgType;
  name: string;
  registrationNo: string;
  description: string;
  contactPerson: string;
  contactPhone: string;
  address: { line1: string; landmark: string; pincode: string };
  city: string;
  serviceCities: string[];
  website: string;
  documentUrl: string;
  categoryIds: number[];
}

export interface AdminOrgListItem {
  id: string;
  type: OrgType;
  name: string;
  city: string;
  registrationNo: string | null;
  contactPerson: string | null;
  accountEmail: string;
  verificationStatus: OrgStatus;
  rejectionReason: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  suspended: boolean;
  /** Phase 5 activity counts. */
  activity?: { requests: number; accepted: number; active: number; distributed: number; flagged: number; avgRating: number | null } | null;
}

export interface VerificationLogEntry {
  id: number;
  decision: 'approve' | 'reject' | 'revoke' | 'reopen';
  reason: string | null;
  createdAt: string;
  admin: { id: string; name: string } | null;
}

export interface AdminOrgDetail {
  organization: PrivateOrg;
  account: { id: string; name: string; email: string; phone: string | null; createdAt: string } | null;
  history: VerificationLogEntry[];
}

export interface AppNotification {
  id: string;
  message: string;
  link: string | null;
  type: string;
  donationId: string | null;
  read: boolean;
  createdAt: string;
}

export const orgTypeLabel: Record<OrgType, string> = {
  ngo: 'NGO',
  orphanage: 'Orphanage',
  individual: 'Individual in need',
};

/** Each role's home inside the app shell. */
export const homePath: Record<Role, string> = {
  donor: '/donor',
  ngo: '/ngo',
  admin: '/admin',
};

// ── Phase 3: donations ──────────────────────────────────────────────────────

export type DonationStatus =
  | 'DRAFT'
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'SCHEDULED'
  | 'COLLECTED'
  | 'DISTRIBUTED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'DISPUTED';
export type ItemCondition = 'new' | 'like_new' | 'good' | 'fair';
export type RequestStatus = 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled';

export const conditionLabel: Record<ItemCondition, string> = {
  new: 'New',
  like_new: 'Like new',
  good: 'Good',
  fair: 'Fair (usable)',
};

export interface DonationItem {
  id: string;
  categoryId: number;
  categoryName: string;
  parentName: string | null;
  quantity: number;
  condition: ItemCondition;
  notes: string | null;
}

export interface DonationItemInput {
  categoryId: number;
  quantity: number;
  condition: ItemCondition;
  notes: string | null;
}

export interface DonationInput {
  items: DonationItemInput[];
  pickupAddressId: string | null;
  preferredNote: string | null;
}

export interface OrgSummary {
  id: string;
  name: string;
  type: OrgType;
  city: string;
}

export interface DonationListItem {
  id: string;
  status: DonationStatus;
  statusReason: string | null;
  itemCount: number;
  categories: string[];
  pickupCity: string | null;
  organization: OrgSummary | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface HistoryEntry {
  id: number;
  fromStatus: DonationStatus | null;
  toStatus: DonationStatus;
  reason: string | null;
  createdAt: string;
  actor: 'donor' | 'ngo' | 'admin' | 'system';
  actorName: string | null;
}

export interface DonationRequestEntry {
  id: string;
  organization: { id: string; name: string };
  status: RequestStatus;
  note: string | null;
  rejectionReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface DonationDetail extends PickupInfo {
  id: string;
  status: DonationStatus;
  statusReason: string | null;
  preferredNote: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  respondedAt: string | null;
  items: DonationItem[];
  pickupAddress: Address | null;
  organization: (OrgSummary & { serviceCities: string[]; description: string | null; website: string | null }) | null;
  history: HistoryEntry[];
  requests: DonationRequestEntry[];
  actions: {
    edit: boolean;
    delete: boolean;
    request: boolean;
    cancel: boolean;
    cancelReasonRequired: boolean;
    proposeSlot: boolean;
    reschedule: boolean;
    rate: boolean;
  };
}

export interface DonationPage extends Page<DonationListItem> {
  counts: Partial<Record<DonationStatus, number>>;
}

export interface OrgSuggestion extends PublicOrg {
  homeCity: boolean;
  matchedCategories: string[];
  matchReason: string;
}

export interface NgoRequestListItem {
  donationId: string;
  requestStatus: RequestStatus;
  donorFirstName: string;
  area: { city: string; pincode: string } | null;
  itemCount: number;
  categories: string[];
  requestedAt: string;
  respondedAt: string | null;
  expiresAt: string | null;
}

export interface NgoRequestDetail extends NgoRequestListItem, Partial<PickupInfo> {
  /** The donation's own status while it is with this organization; otherwise null. */
  donationStatus: DonationStatus | null;
  actions: {
    accept: boolean;
    reject: boolean;
    proposeSlot: boolean;
    reschedule: boolean;
    cancelPickup: boolean;
    markCollected: boolean;
    markDistributed: boolean;
  };
  items: DonationItem[];
  preferredNote: string | null;
  responseNote: string | null;
  rejectionReason: string | null;
  contact: {
    donorName: string;
    phone: string | null;
    address: { line1: string; landmark: string | null; city: string; pincode: string; lat: number | null; lng: number | null } | null;
  } | null;
  history: HistoryEntry[];
}

export interface NgoRequestPage extends Page<NgoRequestListItem> {
  counts: Record<RequestStatus, number>;
}

// ── Phase 4: scheduling, outcome, history ──────────────────────────────────

export interface SlotProposal {
  id: string;
  proposedRole: 'donor' | 'ngo';
  kind: 'initial' | 'reschedule';
  slotStart: string;
  slotEnd: string;
  status: 'pending' | 'accepted' | 'declined' | 'superseded';
  note: string | null;
  reason: string | null;
  declineReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface PickupInfo {
  scheduledStart: string | null;
  scheduledEnd: string | null;
  rescheduleCount: number;
  collectedAt: string | null;
  collectedNote: string | null;
  distributedAt: string | null;
  distributionNote: string | null;
  beneficiariesHelped: number | null;
  slots: SlotProposal[];
  rating: { score: number; comment: string | null; createdAt: string } | null;
}

export interface PickupRow {
  donationId: string;
  status: 'SCHEDULED' | 'COLLECTED';
  donorName: string;
  phone: string | null;
  address: { line1: string; landmark: string | null; city: string; pincode: string } | null;
  itemCount: number;
  categories: string[];
  scheduledStart: string;
  scheduledEnd: string;
  collectedAt: string | null;
  overdue: boolean;
}

export interface HistoryRow {
  id: string;
  status: DonationStatus;
  itemCount: number;
  itemsSummary: string;
  counterpart: string | null;
  city: string | null;
  createdAt: string;
  requestedAt: string | null;
  scheduledStart: string | null;
  collectedAt: string | null;
  distributedAt: string | null;
  beneficiariesHelped: number | null;
  rating: number | null;
}

// ── Phase 5: complaints, admin monitoring, KPIs ────────────────────────────

export type ComplaintType = 'no_show' | 'item_mismatch' | 'behaviour' | 'other';
export type ComplaintStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';

export const complaintTypeLabel: Record<ComplaintType, string> = {
  no_show: 'No-show',
  item_mismatch: 'Items didn’t match',
  behaviour: 'Behaviour',
  other: 'Something else',
};

export interface Complaint {
  id: string;
  donationId: string;
  type: ComplaintType;
  description: string;
  status: ComplaintStatus;
  raisedByRole: 'donor' | 'ngo';
  raisedBy: { id: string; name: string } | null;
  organization: { id: string; name: string } | null;
  donorName: string;
  donationStatus: DonationStatus;
  previousDonationStatus: DonationStatus | null;
  donationOutcome: 'restore' | 'cancel' | null;
  resolutionNote: string | null;
  admin: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface AdminComplaintDetail {
  complaint: Complaint;
  donor: { id: string; name: string; email: string; phone: string | null };
  organization: { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null } | null;
  related: Complaint[];
}

export interface AdminDonationRow {
  id: string;
  status: DonationStatus;
  createdAt: string;
  updatedAt: string;
  scheduledStart: string | null;
  collectedAt: string | null;
  distributedAt: string | null;
  beneficiariesHelped: number | null;
  flaggedAt: string | null;
  flagReason: string | null;
  donor: { id: string; name: string; email?: string; phone?: string | null };
  organization: { id: string; name: string } | null;
  city: string | null;
  itemCount: number;
  itemsSummary: string;
  rating: number | null;
  openComplaints: number;
}

export interface AdminDonationDetail extends Omit<AdminDonationRow, 'rating'>, PickupInfo {
  preferredNote: string | null;
  statusReason: string | null;
  items: DonationItem[];
  pickupAddress: { line1: string; landmark: string | null; city: string; pincode: string } | null;
  requests: { id: string; orgName: string; status: RequestStatus; rejectionReason: string | null; note: string | null; createdAt: string; respondedAt: string | null }[];
  history: HistoryEntry[];
  complaints: Complaint[];
}

export interface PeriodMetrics {
  donations: { created: number; collected: number; distributed: number };
  items: { created: number; collected: number; distributed: number };
  repeatDonationRate: { rate: number | null; repeatDonors: number; donors: number };
  satisfaction: { average: number | null; ratings: number; distribution: Record<'1' | '2' | '3' | '4' | '5', number> };
  collectionTimeHours: { mean: number | null; median: number | null; donations: number };
  responseTimeHours: { mean: number | null; median: number | null; responses: number };
  acceptanceRate: { rate: number | null; accepted: number; rejected: number };
  newDonors: number;
}

export interface Kpis {
  period: { from: string; to: string; city: string | null; previous: { from: string; to: string } };
  registered: { donors: number; ngos: { verified: number; pending: number; rejected: number; suspended: number } };
  current: PeriodMetrics;
  previous: PeriodMetrics;
  generatedAt: string;
}

export interface Breakdowns {
  itemsByCategory: { name: string; items: number; donations: number }[];
  itemsBySubcategory: { name: string; parent: string | null; items: number }[];
  donationsByCity: { city: string; donations: number; items: number; distributed: number }[];
  funnel: { stage: 'requested' | 'accepted' | 'scheduled' | 'collected' | 'distributed'; count: number; ofTotal: number | null; dropOff: number | null }[];
  topNgos: { id: string; name: string; city: string; distributed: number; items: number; avgRating: number | null }[];
}

export interface AdminCategory {
  id: number;
  name: string;
  description: string | null;
  parentId: number | null;
  active: boolean;
  sortOrder: number;
  usage: { donationItems: number; donations: number; organizations: number };
  children: AdminCategory[];
}
