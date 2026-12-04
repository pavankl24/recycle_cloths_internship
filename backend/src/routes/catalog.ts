/**
 * The route catalog: one entry per endpoint, with who may call it, the zod
 * schemas it validates and an example body.
 *
 * It is the single source for
 *   - tests/authz.test.ts — fails if any registered route is missing here (or
 *     listed here but not registered), then calls EVERY route without a token
 *     (401), with each wrong role (403) and, for owned resources, as another
 *     user of the same role (404);
 *   - scripts/gen-api-docs.ts — docs/API.md and docs/openapi.json.
 *
 * It is never imported by the Worker itself, so it adds nothing to the bundle.
 */
import type { z } from 'zod';
import { addressSchema } from '../schemas/addresses';
import {
  adminComplaintsQuery,
  adminDonationsQuery,
  adminDonorsQuery,
  categoryActiveSchema,
  complaintActionSchema,
  createCategorySchema,
  createComplaintSchema,
  kpiQuery,
  reorderCategoriesSchema,
  suspendSchema,
  timeseriesQuery,
  updateCategorySchema,
} from '../schemas/admin';
import { loginSchema, refreshSchema, registerSchema } from '../schemas/auth';
import {
  acceptSchema,
  cancelSchema,
  donationSchema,
  donorListQuery,
  ngoListQuery,
  rejectSchema,
  requestSchema,
  suggestQuery,
} from '../schemas/donations';
import { deleteAccountSchema, updateDonorProfileSchema } from '../schemas/donor';
import { adminListQuery, organizationSchema, publicListQuery, verifySchema } from '../schemas/organizations';
import {
  collectedSchema,
  declineSlotSchema,
  distributedSchema,
  historyQuery,
  ngoCancelSchema,
  ratingSchema,
  rescheduleSchema,
  slotSchema,
} from '../schemas/scheduling';
import { changePasswordSchema, notificationListQuery, updateMeSchema, verifyOtpSchema } from '../schemas/users';
import type { Role } from '../types';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** "public": no token. "auth": any logged-in role. Otherwise the allowed roles. */
export type Access = 'public' | 'auth' | readonly Role[];

export interface RouteSpec {
  method: Method;
  /** Hono path, e.g. /donations/:id */
  path: string;
  tag: string;
  summary: string;
  access: Access;
  body?: z.ZodType;
  query?: z.ZodType;
  /** A valid request body (docs, and the IDOR checks in the authz test). */
  example?: unknown;
  /** Success status and what comes back. */
  ok: number;
  returns: string;
  /**
   * The resource in the path (or body) belongs to one user or organization:
   * anyone else of the same role gets 404 (never a hint that it exists).
   */
  owned?: boolean;
  /** Rate-limit bucket: auth (per IP), write (per user), public (per IP). */
  limit?: 'auth' | 'write' | 'public';
  notes?: string;
}

const DONOR = ['donor'] as const;
const NGO = ['ngo'] as const;
const ADMIN = ['admin'] as const;
const PARTY = ['donor', 'ngo'] as const;

const U = '3f9a8b62-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const SLOT = { slotStart: '2026-12-10T10:00:00+05:30', slotEnd: '2026-12-10T12:00:00+05:30', note: 'Ring the bell twice.' };

export const ROUTES: RouteSpec[] = [
  // ── Health ────────────────────────────────────────────────────────────────
  { method: 'GET', path: '/health/live', tag: 'Health', summary: 'Liveness (no database). Use this for uptime monitors.', access: 'public', ok: 200, returns: '{ status, version }' },
  { method: 'GET', path: '/health', tag: 'Health', summary: 'Readiness: also runs SELECT 1 (wakes the database).', access: 'public', ok: 200, returns: '{ status, version, database: { status, latencyMs } } — 503 when the database is unreachable' },

  // ── Auth ──────────────────────────────────────────────────────────────────
  {
    method: 'POST', path: '/auth/register', tag: 'Auth', summary: 'Create a donor or NGO account and sign in.', access: 'public', limit: 'auth',
    body: registerSchema, ok: 201, returns: 'Session: { token, expiresAt, refreshToken, refreshExpiresAt, user }',
    example: { role: 'donor', name: 'Asha Rao', email: 'asha@example.com', phone: '+919876543210', password: 'a-long-passphrase' },
    notes: 'Admins cannot self-register. 409 when the email is taken (a documented, rate-limited enumeration trade-off).',
  },
  {
    method: 'POST', path: '/auth/login', tag: 'Auth', summary: 'Sign in with email and password.', access: 'public', limit: 'auth',
    body: loginSchema, ok: 200, returns: 'Session', example: { email: 'asha@example.com', password: 'a-long-passphrase' },
    notes: '401 INVALID_CREDENTIALS for a wrong email OR password (same message, same timing). 429 LOGIN_LOCKED after repeated failures.',
  },
  {
    method: 'POST', path: '/auth/refresh', tag: 'Auth', summary: 'Rotate a refresh token for a new access token.', access: 'public', limit: 'public',
    body: refreshSchema, ok: 200, returns: '{ token, expiresAt, refreshToken, refreshExpiresAt }', example: { refreshToken: 'opaque-token-from-login-xxxxxxxx' },
    notes: 'Reusing an already-rotated token ends the whole session family (401 INVALID_REFRESH_TOKEN).',
  },
  { method: 'POST', path: '/auth/logout', tag: 'Auth', summary: 'End the session that owns this refresh token.', access: 'public', limit: 'public', body: refreshSchema, ok: 204, returns: 'nothing', example: { refreshToken: 'opaque-token-from-login-xxxxxxxx' } },

  // ── Account (any role) ────────────────────────────────────────────────────
  { method: 'GET', path: '/users/me', tag: 'Account', summary: 'The signed-in user.', access: 'auth', ok: 200, returns: '{ user }' },
  { method: 'PUT', path: '/users/me', tag: 'Account', summary: 'Change name or mobile number.', access: 'auth', limit: 'write', body: updateMeSchema, ok: 200, returns: '{ user }', example: { name: 'Asha R.', phone: '+919876543210' }, notes: 'A new number must be verified again. Password fields are rejected here.' },
  { method: 'POST', path: '/users/me/password', tag: 'Account', summary: 'Change password; signs out every other device.', access: 'auth', limit: 'write', body: changePasswordSchema, ok: 200, returns: 'A new session (old access and refresh tokens stop working)', example: { currentPassword: 'a-long-passphrase', newPassword: 'another-long-passphrase' }, notes: '403 DEMO_ACCOUNT for shared demo logins.' },
  { method: 'POST', path: '/users/me/phone/send-otp', tag: 'Account', summary: 'Send a 6-digit code to the saved mobile number.', access: 'auth', limit: 'write', ok: 200, returns: '{ sentTo (masked), expiresInSeconds, resendInSeconds }' },
  { method: 'POST', path: '/users/me/phone/verify', tag: 'Account', summary: 'Verify the mobile number with the code.', access: 'auth', limit: 'write', body: verifyOtpSchema, ok: 200, returns: '{ user }', example: { code: '123456' } },
  { method: 'GET', path: '/dashboards/donor', tag: 'Account', summary: 'Role check for the donor dashboard.', access: DONOR, ok: 200, returns: '{ message }' },
  { method: 'GET', path: '/dashboards/ngo', tag: 'Account', summary: 'Role check for the NGO dashboard.', access: NGO, ok: 200, returns: '{ message }' },
  { method: 'GET', path: '/dashboards/admin', tag: 'Account', summary: 'Role check for the admin dashboard.', access: ADMIN, ok: 200, returns: '{ message }' },

  // ── Donor profile and data rights ─────────────────────────────────────────
  { method: 'GET', path: '/donor/profile', tag: 'Donor', summary: 'Donor profile with default address.', access: DONOR, ok: 200, returns: '{ profile }' },
  { method: 'PUT', path: '/donor/profile', tag: 'Donor', summary: 'Update name, phone or default address.', access: DONOR, limit: 'write', body: updateDonorProfileSchema, ok: 200, returns: '{ profile }', example: { defaultAddressId: U }, owned: true, notes: 'defaultAddressId must be one of the caller\'s addresses (422 otherwise).' },
  { method: 'GET', path: '/donor/export', tag: 'Donor', summary: 'Download everything stored about me (JSON).', access: DONOR, ok: 200, returns: 'JSON attachment: account, addresses, donations, ratings, complaints, notifications' },
  { method: 'DELETE', path: '/donor/account', tag: 'Donor', summary: 'Delete my account (personal data removed, donations kept anonymized).', access: DONOR, limit: 'write', body: deleteAccountSchema, ok: 204, returns: 'nothing', example: { password: 'a-long-passphrase', confirm: 'DELETE' }, notes: '409 ACTIVE_DONATIONS while a donation is requested, accepted, scheduled or disputed.' },

  // ── Addresses ─────────────────────────────────────────────────────────────
  { method: 'GET', path: '/addresses', tag: 'Addresses', summary: 'My saved pickup addresses.', access: DONOR, ok: 200, returns: '{ addresses }' },
  { method: 'POST', path: '/addresses', tag: 'Addresses', summary: 'Add an address (max 10).', access: DONOR, limit: 'write', body: addressSchema, ok: 201, returns: '{ address }', example: { label: 'Home', line1: '12, 3rd Cross, Indiranagar', landmark: 'Near the park', city: 'Bengaluru', pincode: '560038', isDefault: true } },
  { method: 'PUT', path: '/addresses/:id', tag: 'Addresses', summary: 'Replace an address.', access: DONOR, limit: 'write', body: addressSchema, ok: 200, returns: '{ address }', owned: true, example: { label: 'Home', line1: '12, 3rd Cross, Indiranagar', landmark: null, city: 'Bengaluru', pincode: '560038' } },
  { method: 'PATCH', path: '/addresses/:id/default', tag: 'Addresses', summary: 'Make an address the default.', access: DONOR, limit: 'write', ok: 200, returns: '{ address }', owned: true },
  { method: 'DELETE', path: '/addresses/:id', tag: 'Addresses', summary: 'Delete an address (archived if a past donation uses it).', access: DONOR, limit: 'write', ok: 200, returns: '{ deleted: true, ... }', owned: true },

  // ── Organizations ─────────────────────────────────────────────────────────
  { method: 'POST', path: '/organizations', tag: 'Organizations', summary: 'NGO onboarding: submit the organization for verification.', access: NGO, limit: 'write', body: organizationSchema, ok: 201, returns: '{ organization }', example: { type: 'ngo', name: 'Helping Hands Trust', registrationNo: 'KA/2019/0234567', description: 'We collect clothes and household items for families in need across the city.', contactPerson: 'Ravi Kumar', contactPhone: '+919812345678', address: { line1: '45, MG Road', landmark: null, pincode: '560001' }, city: 'Bengaluru', serviceCities: ['Mysuru'], website: null, documentUrl: null, categoryIds: [1, 2] } },
  { method: 'GET', path: '/organizations/me', tag: 'Organizations', summary: 'My organization, including private fields.', access: NGO, ok: 200, returns: '{ organization }' },
  { method: 'PUT', path: '/organizations/me', tag: 'Organizations', summary: 'Update my organization (re-verification may be needed).', access: NGO, limit: 'write', body: organizationSchema, ok: 200, returns: '{ organization, ... }' },
  { method: 'GET', path: '/organizations/suggest', tag: 'Organizations', summary: 'Verified organizations that fit one of my donations.', access: DONOR, query: suggestQuery, ok: 200, returns: '{ organizations } with match reasons', owned: true, notes: 'donationId must be the caller\'s donation (404 otherwise).' },
  { method: 'GET', path: '/organizations', tag: 'Organizations', summary: 'Public directory of verified organizations.', access: 'public', limit: 'public', query: publicListQuery, ok: 200, returns: 'Page of public organizations (no phone, registration number, document or street address)' },
  { method: 'GET', path: '/organizations/:id', tag: 'Organizations', summary: 'One public organization.', access: 'public', limit: 'public', ok: 200, returns: '{ organization } (public fields only)' },

  // ── Donations (donor) ─────────────────────────────────────────────────────
  { method: 'POST', path: '/donations', tag: 'Donations', summary: 'Create a draft donation.', access: DONOR, limit: 'write', body: donationSchema, ok: 201, returns: 'Donation detail', owned: true, example: { items: [{ categoryId: 3, quantity: 4, condition: 'good', notes: 'Winter jackets, size M' }], pickupAddressId: U, preferredNote: 'Weekday mornings are best.' }, notes: 'pickupAddressId must be one of the caller\'s addresses (422 otherwise).' },
  { method: 'GET', path: '/donations', tag: 'Donations', summary: 'My donations.', access: DONOR, query: donorListQuery, ok: 200, returns: 'Page of donations' },
  { method: 'GET', path: '/donations/history', tag: 'Donations', summary: 'My donation history with filters.', access: DONOR, query: historyQuery, ok: 200, returns: 'Page of history rows' },
  { method: 'GET', path: '/donations/history/export.csv', tag: 'Donations', summary: 'My history as CSV (max 5000 rows).', access: DONOR, query: historyQuery, ok: 200, returns: 'text/csv attachment (formula-safe cells)' },
  { method: 'GET', path: '/donations/:id', tag: 'Donations', summary: 'One of my donations, with timeline.', access: DONOR, ok: 200, returns: 'Donation detail', owned: true },
  { method: 'PUT', path: '/donations/:id', tag: 'Donations', summary: 'Edit a draft.', access: DONOR, limit: 'write', body: donationSchema, ok: 200, returns: 'Donation detail', owned: true, example: { items: [{ categoryId: 3, quantity: 2, condition: 'like_new' }], pickupAddressId: null, preferredNote: null } },
  { method: 'DELETE', path: '/donations/:id', tag: 'Donations', summary: 'Delete a draft.', access: DONOR, limit: 'write', ok: 200, returns: '{ deleted: true }', owned: true },
  { method: 'POST', path: '/donations/:id/request', tag: 'Donations', summary: 'Send the donation to one verified organization.', access: DONOR, limit: 'write', body: requestSchema, ok: 200, returns: 'Donation detail (REQUESTED)', owned: true, example: { orgId: U } },
  { method: 'POST', path: '/donations/:id/cancel', tag: 'Donations', summary: 'Cancel (reason required once accepted).', access: DONOR, limit: 'write', body: cancelSchema, ok: 200, returns: 'Donation detail (CANCELLED)', owned: true, example: { reason: 'Gave the items to a neighbour.' } },
  { method: 'POST', path: '/donations/:id/rating', tag: 'Donations', summary: 'Rate the organization after distribution.', access: DONOR, limit: 'write', body: ratingSchema, ok: 201, returns: 'Donation detail with the rating', owned: true, example: { score: 5, comment: 'Quick and friendly pickup.' } },
  { method: 'POST', path: '/donations/:id/slots', tag: 'Scheduling', summary: 'Propose a pickup slot (donor or the accepting NGO).', access: PARTY, limit: 'write', body: slotSchema, ok: 201, returns: '{ slotId }', owned: true, example: SLOT },
  { method: 'POST', path: '/donations/:id/reschedule', tag: 'Scheduling', summary: 'Move a scheduled pickup (reason required).', access: PARTY, limit: 'write', body: rescheduleSchema, ok: 201, returns: '{ slotId }', owned: true, example: { ...SLOT, reason: 'Out of town that day.' } },
  { method: 'POST', path: '/donations/:id/slots/:slotId/accept', tag: 'Scheduling', summary: 'Accept the other party\'s slot (donation becomes SCHEDULED).', access: PARTY, limit: 'write', ok: 200, returns: '{ accepted: true }', owned: true },
  { method: 'POST', path: '/donations/:id/slots/:slotId/decline', tag: 'Scheduling', summary: 'Decline a proposed slot.', access: PARTY, limit: 'write', body: declineSlotSchema, ok: 200, returns: '{ declined: true }', owned: true, example: { reason: 'Not home then.' } },

  // ── NGO ───────────────────────────────────────────────────────────────────
  { method: 'GET', path: '/ngo/requests', tag: 'NGO', summary: 'Incoming requests by tab.', access: NGO, query: ngoListQuery, ok: 200, returns: 'Page of requests (donor first name and area only)' },
  { method: 'GET', path: '/ngo/requests/:donationId', tag: 'NGO', summary: 'One request; donor phone and street address only after accepting.', access: NGO, ok: 200, returns: 'Request detail', owned: true },
  { method: 'POST', path: '/ngo/requests/:donationId/accept', tag: 'NGO', summary: 'Accept a pending request.', access: NGO, limit: 'write', body: acceptSchema, ok: 200, returns: 'Request detail', owned: true, example: { note: 'We can come this week.' } },
  { method: 'POST', path: '/ngo/requests/:donationId/reject', tag: 'NGO', summary: 'Reject a pending request (reason required).', access: NGO, limit: 'write', body: rejectSchema, ok: 200, returns: 'Request detail', owned: true, example: { reason: 'We do not collect furniture right now.' } },
  { method: 'GET', path: '/ngo/pickups', tag: 'NGO', summary: 'Scheduled and collected pickups.', access: NGO, ok: 200, returns: '{ pickups }' },
  { method: 'POST', path: '/ngo/donations/:id/collected', tag: 'NGO', summary: 'Mark a scheduled pickup as collected.', access: NGO, limit: 'write', body: collectedSchema, ok: 200, returns: 'Donation state', owned: true, example: { note: 'Collected 2 bags.' } },
  { method: 'POST', path: '/ngo/donations/:id/distributed', tag: 'NGO', summary: 'Record distribution and people helped.', access: NGO, limit: 'write', body: distributedSchema, ok: 200, returns: 'Donation state', owned: true, example: { note: 'Given out at the winter drive.', beneficiariesHelped: 6 } },
  { method: 'POST', path: '/ngo/donations/:id/cancel', tag: 'NGO', summary: 'Cancel an accepted donation (reason required).', access: NGO, limit: 'write', body: ngoCancelSchema, ok: 200, returns: 'Donation state', owned: true, example: { reason: 'Our van is out of service.' } },
  { method: 'GET', path: '/ngo/history', tag: 'NGO', summary: 'Donations handled by my organization.', access: NGO, query: historyQuery, ok: 200, returns: 'Page of history rows' },
  { method: 'GET', path: '/ngo/history/export.csv', tag: 'NGO', summary: 'History as CSV (max 5000 rows).', access: NGO, query: historyQuery, ok: 200, returns: 'text/csv attachment' },

  // ── Notifications ─────────────────────────────────────────────────────────
  { method: 'GET', path: '/notifications', tag: 'Notifications', summary: 'My notifications.', access: 'auth', query: notificationListQuery, ok: 200, returns: 'Page of notifications + unreadCount' },
  { method: 'GET', path: '/notifications/unread-count', tag: 'Notifications', summary: 'Unread count for the bell.', access: 'auth', ok: 200, returns: '{ unreadCount }' },
  { method: 'PATCH', path: '/notifications/read-all', tag: 'Notifications', summary: 'Mark all as read.', access: 'auth', limit: 'write', ok: 200, returns: '{ updated, unreadCount: 0 }' },
  { method: 'PATCH', path: '/notifications/:id/read', tag: 'Notifications', summary: 'Mark one as read.', access: 'auth', limit: 'write', ok: 200, returns: '{ id, read: true }', owned: true },

  // ── Complaints ────────────────────────────────────────────────────────────
  { method: 'POST', path: '/complaints', tag: 'Complaints', summary: 'Report a problem with a donation I am part of.', access: PARTY, limit: 'write', body: createComplaintSchema, ok: 201, returns: '{ complaint }', owned: true, example: { donationId: U, type: 'no_show', description: 'Nobody came during the agreed slot.' } },
  { method: 'GET', path: '/complaints/mine', tag: 'Complaints', summary: 'Complaints I raised.', access: PARTY, ok: 200, returns: 'My complaints' },

  // ── Admin ─────────────────────────────────────────────────────────────────
  { method: 'GET', path: '/admin/stats', tag: 'Admin', summary: 'Verification queue counts.', access: ADMIN, ok: 200, returns: 'Counts' },
  { method: 'GET', path: '/admin/organizations', tag: 'Admin', summary: 'Organizations by verification status.', access: ADMIN, query: adminListQuery, ok: 200, returns: 'Page of organizations (private fields)' },
  { method: 'GET', path: '/admin/organizations/:id', tag: 'Admin', summary: 'Organization detail with verification log.', access: ADMIN, ok: 200, returns: 'Organization, account, log' },
  { method: 'PATCH', path: '/admin/organizations/:id/verify', tag: 'Admin', summary: 'Approve, reject or revoke verification.', access: ADMIN, limit: 'write', body: verifySchema, ok: 200, returns: 'Decision result', example: { decision: 'approve' } },
  { method: 'PATCH', path: '/admin/organizations/:id/suspend', tag: 'Admin', summary: 'Suspend an organization (reason required).', access: ADMIN, limit: 'write', body: suspendSchema, ok: 200, returns: 'Organization detail', example: { reason: 'Several confirmed no-show complaints.' } },
  { method: 'PATCH', path: '/admin/organizations/:id/unsuspend', tag: 'Admin', summary: 'Lift a suspension.', access: ADMIN, limit: 'write', body: suspendSchema, ok: 200, returns: 'Organization detail', example: { reason: 'Issue resolved after a call with the team.' } },
  { method: 'GET', path: '/admin/donations', tag: 'Admin', summary: 'Donation monitor with filters.', access: ADMIN, query: adminDonationsQuery, ok: 200, returns: 'Page of donations + totals' },
  { method: 'GET', path: '/admin/donations/:id', tag: 'Admin', summary: 'Full donation detail for support.', access: ADMIN, ok: 200, returns: 'Donation, donor contact, address, requests, complaints, history' },
  { method: 'PATCH', path: '/admin/donations/:id/clear-flag', tag: 'Admin', summary: 'Clear the "flagged" marker.', access: ADMIN, limit: 'write', ok: 200, returns: 'Result' },
  { method: 'GET', path: '/admin/donors', tag: 'Admin', summary: 'Donor accounts with activity.', access: ADMIN, query: adminDonorsQuery, ok: 200, returns: 'Page of donors' },
  { method: 'GET', path: '/admin/complaints', tag: 'Admin', summary: 'Complaint queue.', access: ADMIN, query: adminComplaintsQuery, ok: 200, returns: 'Page of complaints' },
  { method: 'GET', path: '/admin/complaints/:id', tag: 'Admin', summary: 'Complaint with both parties\' contacts.', access: ADMIN, ok: 200, returns: 'Complaint detail' },
  { method: 'PATCH', path: '/admin/complaints/:id', tag: 'Admin', summary: 'Start review, resolve (restore/cancel) or dismiss.', access: ADMIN, limit: 'write', body: complaintActionSchema, ok: 200, returns: 'Complaint result', example: { action: 'resolve', resolutionNote: 'Pickup rescheduled with both parties.', donationOutcome: 'restore' } },
  { method: 'GET', path: '/admin/categories', tag: 'Admin', summary: 'All categories including inactive.', access: ADMIN, ok: 200, returns: '{ categories }' },
  { method: 'POST', path: '/admin/categories', tag: 'Admin', summary: 'Add a category.', access: ADMIN, limit: 'write', body: createCategorySchema, ok: 201, returns: '{ id, categories }', example: { name: 'School Bags', parentId: 2, description: null } },
  { method: 'PATCH', path: '/admin/categories/reorder', tag: 'Admin', summary: 'Reorder siblings.', access: ADMIN, limit: 'write', body: reorderCategoriesSchema, ok: 200, returns: '{ categories }', example: { parentId: null, orderedIds: [2, 1] } },
  { method: 'PUT', path: '/admin/categories/:id', tag: 'Admin', summary: 'Rename or describe a category.', access: ADMIN, limit: 'write', body: updateCategorySchema, ok: 200, returns: '{ categories }', example: { name: 'Winter Wear', description: 'Jackets, sweaters, blankets' } },
  { method: 'PATCH', path: '/admin/categories/:id/active', tag: 'Admin', summary: 'Activate or deactivate.', access: ADMIN, limit: 'write', body: categoryActiveSchema, ok: 200, returns: '{ categories }', example: { active: false } },
  { method: 'DELETE', path: '/admin/categories/:id', tag: 'Admin', summary: 'Delete an unused category.', access: ADMIN, limit: 'write', ok: 200, returns: '{ categories }' },
  { method: 'GET', path: '/admin/kpis', tag: 'Admin', summary: 'KPI cards for a period.', access: ADMIN, query: kpiQuery, ok: 200, returns: 'KPI values (cached 60 s)' },
  { method: 'GET', path: '/admin/kpis/timeseries', tag: 'Admin', summary: 'KPI time series.', access: ADMIN, query: timeseriesQuery, ok: 200, returns: 'Series (cached 60 s)' },
  { method: 'GET', path: '/admin/kpis/breakdowns', tag: 'Admin', summary: 'By city, category and organization.', access: ADMIN, query: kpiQuery, ok: 200, returns: 'Breakdowns (cached 60 s)' },
  { method: 'GET', path: '/admin/reports/donations.csv', tag: 'Admin', summary: 'Donations report (streamed CSV).', access: ADMIN, query: adminDonationsQuery, ok: 200, returns: 'text/csv attachment' },
  { method: 'GET', path: '/admin/reports/organizations.csv', tag: 'Admin', summary: 'Organization performance (CSV).', access: ADMIN, query: kpiQuery, ok: 200, returns: 'text/csv attachment' },
  { method: 'GET', path: '/admin/reports/kpis.csv', tag: 'Admin', summary: 'KPI summary (CSV).', access: ADMIN, query: kpiQuery, ok: 200, returns: 'text/csv attachment' },

  // ── Public ────────────────────────────────────────────────────────────────
  { method: 'GET', path: '/categories', tag: 'Public', summary: 'Active category tree.', access: 'public', limit: 'public', ok: 200, returns: '{ categories }' },
  { method: 'GET', path: '/stats/public', tag: 'Public', summary: 'Landing-page impact numbers.', access: 'public', limit: 'public', ok: 200, returns: 'Totals' },
];

export const routeKey = (method: string, path: string) => `${method.toUpperCase()} ${path}`;
