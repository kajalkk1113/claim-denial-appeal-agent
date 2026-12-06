# Medical Billing Claim Denial Appeal Agent

A local development workspace for claim tracking with a Next.js App Router frontend and an Express, MongoDB, and Mongoose API. This phase includes registration/login, JWT-protected claims CRUD, ownership-based access, pagination and filtering, private PDF uploads, a manual appeal-draft and review workflow, and admin monitoring for AI-analysis results recorded by an internal processor. This repository does not call Gemini or generate AI analysis.

> **Development use only:** Do not upload real patient health information or production claim documents. This prototype has not undergone a HIPAA or production security/compliance review.

## Requirements

- Node.js 20+
- npm
- MongoDB Community Server or a MongoDB-compatible URI

## Setup

1. Start MongoDB locally, or obtain a development database URI.
2. Configure the API:

   ```bash
   cd backend
   cp .env.example .env
   ```

   Set `MONGO_URI` and provide a unique JWT signing secret of at least 32 characters. For local development, create one with:

   ```bash
   openssl rand -base64 32
   ```

3. Configure the frontend:

   ```bash
   cd ../frontend
   cp .env.example .env.local
   ```

4. Install dependencies in each app and run them in separate terminals:

   ```bash
   cd backend
   npm install
   npm run dev
   ```

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000), create an account, and add claims. The API health check is [http://localhost:5000/api/health](http://localhost:5000/api/health).

Uploaded claim PDFs are stored in `backend/uploads/claims` with generated filenames and are not served as public static files. They are only returned through an authenticated, ownership-checked document endpoint.

### Admin access

1. Set `ADMIN` and `ADMIN_PASSWORD` in the backend environment (including Render), then start the backend. On first startup, after connecting to MongoDB, the backend finds the account by `ADMIN` using a case-insensitive email match and promotes it to Admin and Super Admin without changing its password. If no matching account exists, it creates one with a bcrypt hash of `ADMIN_PASSWORD`, an active status, and a required first-login password change. A persistent marker prevents future restarts from re-promoting or recreating the account. Existing account active status is preserved.

   The same one-time operation can be explicitly run from the `backend` directory:

   ```bash
   npm run admin:provision
   ```

   The provisioner never logs either value, never resets an existing password, and does not create duplicates. Remove `ADMIN_PASSWORD` from the environment after the marker is recorded. Login accepts a non-empty password up to 72 UTF-8 bytes; newly created, reset, and changed passwords must be at least 8 characters and no more than 72 UTF-8 bytes.
2. Sign in at [http://localhost:3000/admin/login](http://localhost:3000/admin/login). Admin pages and APIs verify the current account role and active status from MongoDB. The initial Super Admin must change the provisioned password before using the dashboard; other admin APIs remain blocked until that change succeeds. Admin logout revokes that account's existing JWT sessions.

For production authentication diagnostics or account recovery, run these commands from the backend service shell so they use that service's `MONGO_URI`:

```bash
npm run admin:diagnose
npm run admin:promote
npm run admin:reset-password
```

The diagnostic prompts for the login email and, only for an active Admin, the current password without echoing it. It reports account, role, status, email-normalization, and bcrypt-comparison results without printing the email or password. If the role is not Admin, promotion requires an existing account and explicit confirmation; it does not activate the account or create a Super Admin. If the password comparison fails, reset requires an existing active Admin, prompts for the new password without echoing it, hashes it with bcrypt, revokes prior tokens, and requires a password change at next login. Reactivate an inactive account through the authorized Admin Management page. If no account is found, verify the Render service's database configuration before creating anything. Do not run these commands in a local shell to diagnose Render unless that shell is deliberately configured to use the same production `MONGO_URI`.

User Management includes active/inactive and role filters, name/email search, user details, and claim counts. For data retention, accounts that own claims cannot be deleted; deactivate them instead. Admin accounts are listed but cannot be modified or deleted from this section.

Admin Management is available only to the Super Admin. It supports viewing, editing, activating/deactivating, and resetting Admin accounts. Adding an existing User requires explicit confirmation before promotion; the User's password and active status are preserved. An unregistered address receives a one-time invitation link that expires after 24 hours; the Super Admin must copy and share the link, and the invitee sets their own password through it. The raw invitation token is returned only when the invitation is created, while MongoDB stores only its hash. Password resets force the affected Admin to choose a new password at the next login. “Remove Admin Access” demotes the account to a regular User and preserves its records. The API prevents removing or deactivating the last active Super Admin.

Claim Management provides a paginated, searchable view of database claims, detailed denial and insurer information, and a private PDF preview. Administrators can update a claim's existing status and appeal date. When marking a claim as recovered, an administrator can also record its documented recovery amount and date; reports never infer missing values. Claim creation and subsequent user/admin changes are recorded in the claim activity history. Claims created before activity tracking was added have no invented historical events.

Appeal Management stores user-authored plain-text letters in MongoDB. Users can create and edit drafts for denied or appeal-stage claims, then submit them to an administrator for review. Admins can approve, request changes (with a required note), reject (with a required note), or mark an approved letter as submitted to the payer. Approval does not transmit a letter externally. Appeal records retain a review history, and claims linked to appeal records cannot be deleted.

AI Analysis Monitoring displays only analysis records supplied by a separately operated internal processor. There is no Gemini SDK or outbound AI request in this application. Configure `AI_ANALYSIS_INGESTION_SECRET` to a unique secret of at least 32 characters and share it only with the trusted internal processor; the secret must never be placed in frontend configuration. The processor can create an analysis record and update its status/results through the internal API. The admin interface exposes source/model/status, denial explanations, recommendations, and missing-document suggestions to administrators. Completed analysis is marked as requiring human review until an administrator records an inspection; user-submitted appeal drafts for that claim are blocked while completed analysis awaits review. Monitoring records do not represent verified advice and do not submit appeal letters.

Reports & Analytics is backed by MongoDB claim, appeal-letter, and user records. It includes all-time claim totals, 12-month claim/recovery trends, provider analysis, appeal review statuses, and claim/appeal user activity, with CSV exports. The displayed appeal review approval rate measures administrator decisions only. Payer appeal success is unavailable because payer decisions are not recorded. Monthly recovery totals include only administrator-recorded recovery amounts with recovery dates; legacy recovered claims with missing dates are disclosed separately. User activity reports do not measure logins.

Notifications & Activity displays recent recorded user registrations, claim submissions, and appeal status changes. Read state is stored per administrator. The audit log records administrator user-management, claim, appeal, and AI-analysis review changes; it does not collect login activity or include patient details in its summaries. Older claim records without activity-history events are not assigned invented notifications.

Admin Settings lets an administrator update their profile after confirming their current password, or change their password after verifying the current one. Password changes revoke existing administrator sessions and return a replacement token for the current browser session. The system-status panel is read-only and exposes no secret values; global registration or AI-ingestion behavior is not configurable from the panel.

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000`. |
| `MONGO_URI` | Yes | MongoDB connection URI. |
| `JWT_SECRET` | Yes | JWT signing secret, at least 32 characters. |
| `FRONTEND_ORIGIN` | No | Browser origin allowed by CORS; defaults to `http://localhost:3000`. |
| `AI_ANALYSIS_INGESTION_SECRET` | Required for internal analysis ingestion | Shared secret for the trusted internal analysis processor, at least 32 characters. Not an admin/user login token. |
| `ADMIN` | Required for initial Super Admin provisioning | Email of the existing account to promote, or the email for the new initial account. |
| `ADMIN_PASSWORD` | Required for initial Super Admin provisioning | Initial password for a newly created account only; never resets an existing account's password. Remove it after provisioning. |

### Frontend (`frontend/.env.local`)

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | No | API base URL; defaults to `http://localhost:5000/api`. |

Do not put JWT secrets or other server credentials in frontend environment variables.

## API

All responses use `{ "success": boolean, "data"?: ..., "error"?: string }`. Protected endpoints require `Authorization: Bearer <token>`. Registration and login return a JWT and the public user profile.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account. JSON: `name`, `email`, `password`. |
| `POST` | `/api/auth/login` | Sign in. JSON: `email`, `password`. |
| `GET` | `/api/auth/me` | Get the authenticated profile. |
| `POST` | `/api/admin/auth/login` | Admin-only sign in. JSON: `email`, `password`. |
| `POST` | `/api/admin/auth/accept-invite` | Public one-time invitation acceptance. JSON: `token`, `password`, `confirmPassword`; creates an Admin account with a bcrypt-hashed password. |
| `POST` | `/api/admin/auth/logout` | Revoke the authenticated administrator's current JWT sessions. |
| `GET` | `/api/admin/admins` | Super Admin-only list of administrator accounts, including account status and last login. |
| `POST` | `/api/admin/admins` | Super Admin-only Admin invitation or existing-User promotion. JSON: `name`, `email`, optional `confirmPromotion: true`; role is assigned by the API. New-account responses include a one-time invitation token. |
| `GET` | `/api/admin/admins/:id` | Super Admin-only administrator details. |
| `PATCH` | `/api/admin/admins/:id` | Super Admin-only name/email update. JSON: `name`, `email`. |
| `PATCH` | `/api/admin/admins/:id/status` | Super Admin-only status update. JSON: `isActive`. |
| `PATCH` | `/api/admin/admins/:id/password` | Super Admin-only password reset. JSON: `password`, `confirmPassword`; forces a password change at next login. |
| `DELETE` | `/api/admin/admins/:id/access` | Super Admin-only removal of Admin access by demoting the account to User; preserves records. |
| `GET` | `/api/admin/settings` | Admin-only profile and safe, read-only system status. |
| `PATCH` | `/api/admin/settings/profile` | Update the administrator name/email after confirming `currentPassword`. JSON: `name`, `email`, `currentPassword`. |
| `PATCH` | `/api/admin/settings/password` | Change the admin password (including the required initial password change) and revoke existing sessions. JSON: `currentPassword`, `newPassword`; response includes a replacement JWT for the current session. |
| `GET` | `/api/admin/dashboard/overview` | Admin-only summary counts, six-month claim totals, recent users/claims, stored appeal-letter count, and pending appeal reviews. Recovery amount is unavailable until an amount has been recorded. |
| `GET` | `/api/admin/reports/overview` | Admin-only claim, monthly recovery, provider, appeal-review, and user claim/appeal activity reports. Payer appeal outcomes are reported as unavailable. |
| `GET` | `/api/admin/reports/export/:report` | Admin-only CSV export. Supported report names: `claims`, `outcomes`, `monthly-recovery`, `appeals`, `providers`, and `user-activity`. |
| `GET` | `/api/admin/activity/notifications` | Admin-only recent user registrations, claim submissions, and appeal status changes, with per-admin read state. Optional `limit` (1–100). |
| `PATCH` | `/api/admin/activity/notifications/:notificationId/read` | Mark one current notification read. |
| `PATCH` | `/api/admin/activity/notifications/read-all` | Mark all notifications created up to now read for the current administrator. |
| `GET` | `/api/admin/activity/logs` | Admin-only administrator audit history. Supports `page` and `limit` (1–100). |
| `GET` | `/api/admin/users` | Admin-only user list. Supports `page`, `limit`, `search`, `role=user\|admin`, `status=active\|inactive`, and `sort=newest\|oldest`. |
| `GET` | `/api/admin/users/:id` | Admin-only user details and claim count. |
| `PATCH` | `/api/admin/users/:id/status` | Activate/deactivate a user. JSON: `isActive` boolean. Invalidates that user's existing JWT sessions. |
| `DELETE` | `/api/admin/users/:id` | Delete a user only when they own no claims. Admin accounts cannot be deleted through this route. |
| `GET` | `/api/admin/claims` | Admin-only claim list. Supports `page`, `limit`, `search` (claim number, patient name/reference, or insurer), `status`, and `sort=newest\|oldest`. |
| `GET` | `/api/admin/claims/:id` | Admin-only claim details, denial information, submitter profile, and claim activity history. |
| `PATCH` | `/api/admin/claims/:id/status` | Update a claim's existing status and optionally set/clear `appealDate`. For `Recovered` status, optionally set/clear documented `recoveryAmount` and `recoveryDate`. JSON: `status`, optional `appealDate`, `recoveryAmount`, and `recoveryDate` values (date fields accept a date string or `null`; recovery amount accepts a non-negative number or `null`). |
| `GET` | `/api/admin/claims/:id/document` | Admin-only preview of the claim's private supporting PDF. |
| `GET` | `/api/admin/ai-analyses` | Admin-only analysis list. Supports `page`, `limit`, `search`, `status`, `reviewStatus=not_ready\|required\|reviewed`, and `sort=newest\|oldest`. |
| `GET` | `/api/admin/ai-analyses/:id` | Admin-only AI analysis, related claim context, model/source, and human-review details. |
| `PATCH` | `/api/admin/ai-analyses/:id/review` | Mark a completed analysis as inspected by an administrator. JSON: optional `reviewNote`. |
| `POST` | `/api/internal/ai-analyses` | Internal processor only; requires `x-ai-analysis-token`. Creates a record for an existing claim. JSON: `sourceId`, `claimId`, `model`, `status`, optional `denialCode`, `denialExplanation`, `recommendations`, and `missingDocuments`. |
| `PUT` | `/api/internal/ai-analyses/:sourceId` | Internal processor only; requires `x-ai-analysis-token`. Updates an existing record with the same `sourceId` and `claimId`; renewed results require human review again. |
| `GET` | `/api/admin/appeals` | Admin-only letter list. Supports `page`, `limit`, `search` (title, claim, patient, or insurer), `status`, and `sort=newest\|oldest`. |
| `GET` | `/api/admin/appeals/:id` | Admin-only letter preview, related claim/user details, reviewer feedback, and activity history. |
| `PATCH` | `/api/admin/appeals/:id/review` | Review a pending letter. JSON: `decision=approve\|request_changes\|reject`, optional `note` (required for changes/rejection). |
| `PATCH` | `/api/admin/appeals/:id/status` | Mark an approved letter as `Submitted` to the payer. This records the state only; it does not transmit the letter. |
| `GET` | `/api/appeals` | List the authenticated user's letters. Supports `page`, `limit`, and `status`. |
| `POST` | `/api/appeals` | Create a manual draft. JSON: `claimId`, `title`, and plain-text `content`. |
| `GET` | `/api/appeals/:id` | Get one owned letter and its activity history. |
| `PUT` | `/api/appeals/:id` | Edit title/content while the letter is a draft. |
| `POST` | `/api/appeals/:id/submit` | Submit a draft to the administrator review queue. |
| `GET` | `/api/claims` | List owned claims. Optional `page`, `limit` (1–100), `search`, `status` (one or comma-separated values), and `sort=newest\|oldest` query parameters. |
| `GET` | `/api/claims/stats` | Owned-claim totals for the dashboard. |
| `POST` | `/api/claims` | Create a claim; accepts JSON or `multipart/form-data` with an optional `document` PDF field. |
| `GET` | `/api/claims/:id` | Get one owned claim. |
| `PUT` | `/api/claims/:id` | Update an owned claim; accepts JSON or multipart data, including an optional replacement `document`. |
| `DELETE` | `/api/claims/:id` | Delete an owned claim and its uploaded PDF only if no appeal or AI-analysis record is linked to it. |
| `GET` | `/api/claims/:id/document` | Preview an owned claim’s PDF. |
| `GET` | `/api/health` | API health check. |

The claim upload endpoint accepts PDF files up to 10 MB. It checks the PDF content signature, uses a generated storage name, and keeps the original filename as display metadata.

## Validation

```bash
cd backend && npm run build
cd ../frontend && npm run typecheck && npm run lint && npm run build
```
