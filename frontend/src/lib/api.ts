import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'claim-appeal-token';
const configuredApiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const API_BASE_URL = configuredApiUrl.replace(/\/claims$/, '');

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20_000,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      typeof window !== 'undefined' &&
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !/(?:admin\/)?auth\/(?:login|register)(?:[?#]|$)/.test(error.config?.url ?? '') &&
      window.localStorage.getItem(TOKEN_STORAGE_KEY)
    ) {
      window.dispatchEvent(new Event('claim-appeal:unauthorized'));
    }
    return Promise.reject(error);
  },
);

export function getApiError(error: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export interface ClaimRecord {
  _id: string;
  claimNumber: string;
  patientName: string;
  patientId: string;
  providerName: string;
  insuranceProvider: string;
  policyNumber?: string;
  serviceDate: string;
  submissionDate: string;
  appealDate?: string | null;
  recoveryDate?: string | null;
  recoveryAmount?: number | null;
  claimAmount: number;
  deniedAmount: number;
  denialCode: string;
  denialReason: string;
  diagnosisCode: string;
  status: ClaimStatus;
  uploadedDocument?: {
    originalName: string;
    mimeType: string;
    size: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface AdminClaimActivity {
  id: string;
  action: 'created' | 'updated' | 'status_changed';
  fromStatus?: ClaimStatus;
  toStatus?: ClaimStatus;
  actorRole: 'user' | 'admin';
  actorName: string;
  createdAt?: string;
}

export interface AdminClaimRecord extends ClaimRecord {
  createdBy: {
    id: string;
    name: string;
    email: string;
  } | null;
  activityHistory: AdminClaimActivity[];
}

export type AdminClaimListItem = Omit<AdminClaimRecord, 'activityHistory'>;

export type AppealStatus = 'Draft' | 'Pending Review' | 'Submitted' | 'Approved' | 'Rejected';

export const APPEAL_STATUSES: AppealStatus[] = [
  'Draft',
  'Pending Review',
  'Submitted',
  'Approved',
  'Rejected',
];

export interface AppealClaimReference {
  id: string;
  claimNumber: string;
  patientName: string;
  patientId: string;
  insuranceProvider: string;
  denialCode: string;
  status: ClaimStatus;
}

export interface AdminAppealClaim extends AppealClaimReference {
  providerName: string;
  denialReason: string;
  claimAmount: number;
  deniedAmount: number;
}

export interface AppealReviewEvent {
  id: string;
  action: 'created' | 'edited' | 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'marked_submitted';
  actorRole: 'user' | 'admin';
  actorName: string;
  note?: string;
  createdAt?: string;
}

export interface UserAppealRecord {
  _id: string;
  title: string;
  content: string;
  status: AppealStatus;
  reviewerNote?: string;
  claim: AppealClaimReference | null;
  createdAt: string;
  updatedAt: string;
  reviewHistory: AppealReviewEvent[];
}

export type UserAppealListItem = Omit<UserAppealRecord, 'content' | 'reviewHistory'>;

export interface AdminAppealRecord extends UserAppealRecord {
  claim: AdminAppealClaim | null;
  owner: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export type AdminAppealListItem = Omit<AdminAppealRecord, 'content' | 'reviewHistory' | 'claim'> & {
  claim: AppealClaimReference | null;
};

export type AIAnalysisStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type AIHumanReviewStatus = 'not_ready' | 'required' | 'reviewed';

export interface AdminAIAnalysisClaim extends AppealClaimReference {
  providerName: string;
  denialReason: string;
}

export interface AdminAIAnalysisRecord {
  _id: string;
  sourceId: string;
  provider: 'Gemini';
  model: string;
  status: AIAnalysisStatus;
  denialCode?: string;
  denialExplanation?: string;
  recommendations: string[];
  missingDocuments: string[];
  humanReviewStatus: AIHumanReviewStatus;
  humanReviewedBy: { id: string; name: string } | null;
  humanReviewedAt?: string;
  reviewNote?: string;
  claim: AdminAIAnalysisClaim | null;
  owner: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export type AdminAIAnalysisListItem = Omit<
  AdminAIAnalysisRecord,
  'humanReviewedBy' | 'reviewNote' | 'owner' | 'claim'
> & { claim: AppealClaimReference | null };

export type ClaimStatus =
  | 'Submitted'
  | 'Denied'
  | 'Under Review'
  | 'Appeal Drafted'
  | 'Appealed'
  | 'Approved'
  | 'Recovered';

export const CLAIM_STATUSES: ClaimStatus[] = [
  'Submitted',
  'Denied',
  'Under Review',
  'Appeal Drafted',
  'Appealed',
  'Approved',
  'Recovered',
];

export interface ClaimStats {
  totalClaims: number;
  deniedClaims: number;
  pendingClaims: number;
  totalClaimAmount: number;
  totalDeniedAmount: number;
  statusCounts: Partial<Record<ClaimStatus, number>>;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  isSuperAdmin?: boolean;
  mustChangePassword?: boolean;
}

export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  role: 'admin';
  isSuperAdmin: boolean;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminDashboardOverview {
  summary: {
    registeredUsers: number;
    totalClaims: number;
    pendingClaims: number;
    approvedClaims: number;
    rejectedClaims: number;
    recoveredClaims: number;
    appealsGenerated: number | null;
    totalRecoveryAmount: number | null;
  };
  monthlyClaims: Array<{
    key: string;
    label: string;
    total: number;
    approved: number;
    rejected: number;
  }>;
  recentUsers: Array<{
    id: string;
    name: string;
    email: string;
    role: 'user';
    isActive: boolean;
    createdAt: string;
  }>;
  recentClaims: Array<{
    id: string;
    claimNumber: string;
    insuranceProvider: string;
    status: ClaimStatus;
    updatedAt: string;
  }>;
  pendingAppeals: Array<{
    id: string;
    title: string;
    claimNumber: string | null;
    insuranceProvider: string | null;
    status: AppealStatus;
    updatedAt: string;
  }>;
}

export interface AdminReportsOverview {
  generatedAt: string;
  claims: {
    total: number;
    pending: number;
    approved: number;
    denied: number;
    recovered: number;
    totalClaimAmount: number;
    totalDeniedAmount: number;
    recoveryAmount: number | null;
    recoveryAmountRecords: number;
  };
  monthlyClaims: Array<{
    key: string;
    label: string;
    total: number;
    approved: number;
    denied: number;
  }>;
  monthlyRecovery: {
    rows: Array<{
      key: string;
      label: string;
      recoveredClaims: number;
      recoveryAmountRecords: number;
      recoveryAmount: number;
    }>;
    missingRecoveryDate: number;
  };
  appeals: {
    total: number;
    counts: Partial<Record<AppealStatus, number>>;
    pendingReview: number;
    adminReviewDecisions: number;
    adminReviewApprovalRate: number | null;
    payerOutcomesRecorded: number;
    payerApprovalRate: number | null;
  };
  providers: Array<{
    insuranceProvider: string;
    claims: number;
    approved: number;
    denied: number;
    recovered: number;
    claimAmount: number;
    deniedAmount: number;
    recoveryAmount: number | null;
    recoveryAmountRecords: number;
  }>;
  userActivity: Array<{
    id: string;
    name: string;
    email: string;
    registeredAt: string;
    claimCount: number;
    appealCount: number;
    lastActivityAt: string | null;
  }>;
  userActivityScope: string;
}

export interface AdminNotificationItem {
  id: string;
  type: 'user_registration' | 'claim_submission' | 'appeal_update';
  title: string;
  description: string;
  href: string;
  createdAt: string;
  isRead: boolean;
}

export interface AdminActivityLogEntry {
  id: string;
  actorName: string;
  action: string;
  entityType: 'user' | 'claim' | 'appeal' | 'ai_analysis';
  entityId: string;
  entityLabel: string;
  summary: string;
  createdAt: string;
}

export interface AdminActivityPagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface AdminSettingsData {
  profile: {
    id: string;
    name: string;
    email: string;
    role: 'admin';
    createdAt: string;
    isSuperAdmin: boolean;
    mustChangePassword: boolean;
  };
  system: {
    applicationName: string;
    environment: 'Production' | 'Development';
    apiStatus: string;
    databaseStatus: string;
    aiAnalysisIngestionConfigured: boolean;
    passwordPolicy: string;
  };
}

export interface ClaimInput {
  claimNumber?: string;
  patientName: string;
  patientId: string;
  providerName: string;
  insuranceProvider: string;
  policyNumber: string;
  serviceDate: string;
  submissionDate: string;
  claimAmount: string;
  deniedAmount: string;
  denialCode: string;
  denialReason: string;
  diagnosisCode: string;
  status: ClaimStatus;
  document?: File;
}

export function toClaimFormData(values: ClaimInput): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (key === 'document') continue;
    if (value !== undefined) formData.append(key, String(value));
  }
  if (values.document) formData.append('document', values.document);
  return formData;
}
