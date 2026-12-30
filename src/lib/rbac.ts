import type { StaffInvitation, UserAccountStatus, UserProfile, UserRole } from '../types/news';

/**
 * Single founding recovery bootstrap anchor.
 * All other staff (Admins, Editors, Content Managers, Reporters, and additional Super Admins)
 * are granted and revoked dynamically via /staffInvitations and /users/{uid}.
 */
export const FOUNDING_SUPER_ADMIN_EMAIL = 'bundelimenzo@gmail.com';

export const STAFF_ROLE_LIST: readonly UserRole[] = [
  'super_admin',
  'admin',
  'editor',
  'content_manager',
  'reporter',
];

export const ALL_ROLE_LIST: readonly UserRole[] = [
  'super_admin',
  'admin',
  'editor',
  'content_manager',
  'reporter',
  'reader',
];

export const INVITABLE_ROLE_LIST: readonly UserRole[] = [
  'admin',
  'editor',
  'content_manager',
  'reporter',
  'reader',
  'super_admin',
];

export interface RoleMeta {
  value: UserRole;
  label: string;
  labelHi: string;
  shortDesc: string;
  badgeClass: string;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  super_admin: {
    value: 'super_admin',
    label: 'Super Admin',
    labelHi: 'सुपर एडमिन',
    shortDesc: 'Full CMS, Users & Roles, Invitations, Settings & System Control',
    badgeClass: 'bg-[#6B0F1A] text-white border-[#6B0F1A]',
  },
  admin: {
    value: 'admin',
    label: 'Admin',
    labelHi: 'एडमिन',
    shortDesc: 'Full Editorial, Taxonomy, Ads, Settings, Analytics & Read-Only Users',
    badgeClass: 'bg-[#C41219]/10 text-[#9B0E14] border-[#C41219]/30',
  },
  editor: {
    value: 'editor',
    label: 'Editor',
    labelHi: 'संपादक',
    shortDesc: 'Create, Edit, Publish, Unpublish & Archive Articles, Media & Curation',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  content_manager: {
    value: 'content_manager',
    label: 'Content Manager',
    labelHi: 'कंटेंट मैनेजर',
    shortDesc: 'Homepage Sections, Breaking News Ticker, Featured & Trending Placement',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  reporter: {
    value: 'reporter',
    label: 'Reporter',
    labelHi: 'संवाददाता',
    shortDesc: 'Create & Edit Own Drafts and Upload Media Assets',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  reader: {
    value: 'reader',
    label: 'Reader',
    labelHi: 'पाठक',
    shortDesc: 'No CMS / Admin Panel Access',
    badgeClass: 'bg-stone-100 text-stone-600 border-stone-200',
  },
};

const GMAIL_REGEX = /^[a-z0-9._%+-]+@(gmail|googlemail)\.com$/;

export function normalizeEmail(email: string | null | undefined): string {
  return (email || '').trim().toLowerCase();
}

export function isValidGmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length >= 11 && normalized.length <= 200 && GMAIL_REGEX.test(normalized);
}

export function isFoundingSuperAdmin(
  email: string | null | undefined,
  emailVerified: boolean | undefined
): boolean {
  return Boolean(
    emailVerified === true && normalizeEmail(email) === FOUNDING_SUPER_ADMIN_EMAIL
  );
}

/**
 * Matches Firestore Security Rules `emailToInviteId(email)` byte-for-byte:
 *   'inv_' + hashing.sha256(email.lower().toUtf8()).toHexString().lower()
 */
export async function hashEmailToInviteId(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `inv_${hex}`;
}

export function getEffectiveUserStatus(profile: Pick<UserProfile, 'isActive' | 'status'> | null | undefined): UserAccountStatus {
  if (!profile) return 'inactive';
  if (profile.status === 'revoked') return 'revoked';
  if (profile.status === 'inactive') return 'inactive';
  if (profile.isActive === false) return 'inactive';
  return 'active';
}

export function isStaffRole(role: UserRole): boolean {
  return STAFF_ROLE_LIST.includes(role);
}

export function isInvitationExpired(invite: Pick<StaffInvitation, 'expiresAt'>, nowMs = Date.now()): boolean {
  if (!invite.expiresAt) return false;
  const expiresMs =
    typeof invite.expiresAt.toMillis === 'function'
      ? invite.expiresAt.toMillis()
      : Number(new Date(String(invite.expiresAt)));
  return Number.isFinite(expiresMs) && expiresMs <= nowMs;
}

export function isUserDocActiveSuperAdmin(
  profile: Pick<UserProfile, 'role' | 'isActive' | 'status'> | null | undefined
): boolean {
  return Boolean(profile && profile.role === 'super_admin' && getEffectiveUserStatus(profile) === 'active');
}

/**
 * Deterministic RBAC audit log summaries matching Firestore Security Rules byte-for-byte.
 * Prevents spoofed summary text on immutable /rbacAuditLogs entries.
 */
export const RBAC_AUDIT_SUMMARIES = {
  acceptInvitation: (targetEmail: string, newRole: string, previousRole: string) =>
    `${targetEmail} accepted ${newRole} invitation (from ${previousRole}).`,
  updateUserRole: (targetUid: string, previousRole: string, newRole: string) =>
    `Changed role for ${targetUid} from ${previousRole} to ${newRole}`,
  activateUser: (targetUid: string, role: string) =>
    `Activated account ${targetUid} (${role})`,
  deactivateUser: (targetUid: string, previousRole: string) =>
    `Deactivated account ${targetUid} (${previousRole})`,
  revokeUserAccess: (targetUid: string, previousRole: string) =>
    `Revoked access for ${targetUid} (from ${previousRole})`,
  removeUser: (targetUid: string, previousRole: string) =>
    `Removed user profile ${targetUid} (from ${previousRole})`,
  inviteUser: (targetEmail: string, newRole: string) =>
    `Invited ${targetEmail} as ${newRole}`,
  updateInvitation: (targetEmail: string, previousRole: string, newRole: string) =>
    `Updated invitation for ${targetEmail} from ${previousRole} to ${newRole}`,
  revokeInvitation: (targetEmail: string, previousRole: string) =>
    `Revoked invitation for ${targetEmail} (${previousRole})`,
  resetInvitation: (targetEmail: string, newRole: string) =>
    `Reset invitation for ${targetEmail} to pending (${newRole})`,
  deleteInvitation: (targetEmail: string, previousRole: string) =>
    `Deleted invitation for ${targetEmail} (${previousRole})`,
  initRbacGuard: (activeCount: number) =>
    `Initialized singleton RBAC guard with ${activeCount} active super_admin account(s)`,
} as const;

