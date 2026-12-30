import type { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'editor'
  | 'reporter'
  | 'content_manager'
  | 'reader';

export type ArticleStatus = 'draft' | 'published' | 'scheduled' | 'archived';

export type AdPosition =
  | 'homepage_top'
  | 'homepage_middle'
  | 'sidebar'
  | 'article_top'
  | 'article_middle'
  | 'article_bottom'
  | 'footer';

export type HomepageLayoutType =
  | 'hero'
  | 'latest'
  | 'trending'
  | 'regional'
  | 'national'
  | 'grid'
  | 'video'
  | 'gallery'
  | 'special';

export type UserAccountStatus = 'active' | 'inactive' | 'revoked';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  role: UserRole;
  isActive: boolean;
  status?: UserAccountStatus;
  invitedBy?: string;
  invitedAt?: Timestamp;
  invitationId?: string;
  updatedBy?: string;
  lastAuditLogId?: string;
  roleChangedAt?: Timestamp;
  lastLoginAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type RbacGuardOperation = 'bootstrap' | 'promote' | 'claim' | 'demote';

export interface RbacGuard {
  id: 'rbac';
  activeSuperAdminCount: number;
  activeSuperAdminUids: string[];
  foundingEmail: string;
  lastOperation: RbacGuardOperation;
  lastChangedUid: string;
  lastAuditLogId?: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface StaffInvitation {
  id: string;
  email: string;
  displayName?: string;
  role: UserRole;
  status: InvitationStatus;
  note?: string;
  invitedBy: string;
  invitedByName?: string;
  acceptedByUid?: string;
  acceptedAt?: Timestamp;
  acceptedLogId?: string;
  lastAuditLogId?: string;
  revokedBy?: string;
  revokedAt?: Timestamp;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateInfo {
  email: string;
  phone?: string;
  address?: string;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  nameHi: string;
  nameEn: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  order: number;
  showInNav: boolean;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  nameHi: string;
  nameEn: string;
  slug: string;
  order: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Reporter {
  id: string;
  name: string;
  nameEn?: string;
  slug: string;
  photoURL?: string;
  designation: string;
  district?: string;
  bio?: string;
  twitterUrl?: string;
  facebookUrl?: string;
  userId?: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReporterPrivateContact {
  email?: string;
  phone?: string;
  address?: string;
  pressId?: string;
  updatedAt?: Timestamp;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  categoryIds: string[];
  primaryCategoryId: string;
  subcategoryId?: string;
  district?: string;
  featuredImage?: string;
  featuredImageCaption?: string;
  featuredImageAlt?: string;
  gallery?: string[];
  videoUrl?: string;
  reporterId: string;
  reporterName?: string;
  reporterPhoto?: string;
  authorId: string;
  tags?: string[];
  seoTitle?: string;
  seoDescription?: string;
  focusKeywords?: string;
  canonicalUrl?: string;
  originalBloggerId?: string;
  originalPermalink?: string;
  status: ArticleStatus;
  isFeatured: boolean;
  featuredOrder?: number;
  isBreaking: boolean;
  isTrending: boolean;
  isExclusive?: boolean;
  views: number;
  readingTimeMinutes?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  publishedAt?: Timestamp | null;
}

export interface UrlRedirect {
  id: string;
  originalPath: string;
  targetSlug: string;
  articleId: string;
  originalBloggerId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MediaAsset {
  id: string;
  title: string;
  url: string;
  type: 'image' | 'video';
  caption?: string;
  altText?: string;
  category?: string;
  uploadedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BreakingNewsItem {
  id: string;
  headline: string;
  articleId?: string;
  articleSlug?: string;
  order: number;
  isActive: boolean;
  expiresAt?: Timestamp | null;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Advertisement {
  id: string;
  advertiserName: string;
  title: string;
  position: AdPosition;
  imageUrl?: string;
  destinationUrl?: string;
  adSenseSlot?: string;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  clicks: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HomepageSection {
  id: string;
  key: string;
  titleHi: string;
  titleEn: string;
  categoryId?: string;
  layoutType: HomepageLayoutType;
  order: number;
  itemLimit: number;
  isVisible: boolean;
  updatedAt?: Timestamp;
}

export interface StaticPage {
  slug: string;
  titleHi: string;
  titleEn: string;
  content: string;
  seoTitle?: string;
  seoDescription?: string;
  isPublished: boolean;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface SiteSettings {
  siteName: string;
  taglineHi?: string;
  taglineEn?: string;
  websiteUrl: string;
  facebookUrl?: string;
  twitterUrl?: string;
  youtubeUrl?: string;
  instagramUrl?: string;
  whatsappChannelUrl?: string;
  epaperUrl?: string;
  epaperNotice?: string;
  contactEmail?: string;
  editorialDeskInfo?: string;
  grievanceOfficerInfo?: string;
  ownershipDetails?: string;
  defaultSeoTitle?: string;
  defaultSeoDescription?: string;
  adSensePublisherId?: string;
  maintenanceMode: boolean;
  updatedAt?: Timestamp;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  targetUid?: string;
  previousRole?: string;
  newRole?: string;
  summary: string;
  createdAt?: Timestamp;
}

export type RbacAuditAction =
  | 'ACCEPT_INVITATION'
  | 'INVITE_USER'
  | 'UPDATE_INVITATION'
  | 'REVOKE_INVITATION'
  | 'RESET_INVITATION'
  | 'DELETE_INVITATION'
  | 'UPDATE_USER_ROLE'
  | 'ACTIVATE_USER'
  | 'DEACTIVATE_USER'
  | 'REVOKE_USER_ACCESS'
  | 'REMOVE_USER'
  | 'INIT_RBAC_GUARD';

export interface RbacAuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: RbacAuditAction;
  targetCollection: 'users' | 'staffInvitations' | 'systemGuards';
  targetId: string;
  targetUid?: string;
  targetEmail: string;
  previousRole: string;
  newRole: string;
  summary: string;
  createdAt?: Timestamp;
}

/**
 * Synchronized validation limits matching firebase-blueprint.json & firestore.rules
 */
export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  SLUG_MAX: 180,
  TITLE_MAX: 320,
  EXCERPT_MAX: 600,
  CONTENT_MAX: 120000,
  CATEGORY_IDS_MAX: 5,
  GALLERY_MAX: 10,
  TAGS_MAX: 15,
  SEO_TITLE_MAX: 160,
  SEO_DESC_MAX: 320,
  URL_MAX: 600,
  CAPTION_MAX: 300,
  NAME_MAX: 120,
  BIO_MAX: 1500,
} as const;

export const BRAND_LOGO_URL =
  '/assets/aistudio/746842263_1048765390856660_1266031163149504308_n_5b9062c8.png';
