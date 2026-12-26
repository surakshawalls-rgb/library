# Suraksha Library 2.0 Phase 0 review

Branch suraksha/phase-0-baseline. Local work only. No AGENTS.md found.
The original public.zip has 157 files. All were present and 21 differed, matching the described Indigo paths. The updated ZIP manifest was absent. CLEANUP_MANIFEST.txt reconstructs the 16 source deletions from the documented categories. All matched the original bytes before removal. Six were untracked. The Supabase backup remains outside the cleanup. No active manufacturing code was removed.

Baseline ab00e21 checkpoints existing tracked source edits, including WhatsApp. Local archives, Supabase CLI metadata, backups and the already untracked WhatsApp idempotency migration were excluded. Review that migration and the WhatsApp changes together before any release. This phase introduced no migration, flags, credentials or deployment. The following Git inventories list tracked changes. This report adds PHASE0.md.

## Existing checkpoint
M	src/app/components/breadcrumb/breadcrumb.component.ts
M	src/app/components/lib-footer/lib-footer.component.ts
M	src/app/components/notification-inbox/notification-inbox.component.css
M	src/app/pages/dashboard-styles.css
M	src/app/pages/digital-library/digital-library.component.css
M	src/app/pages/library-bulk-whatsapp/library-bulk-whatsapp.component.css
M	src/app/pages/library-bulk-whatsapp/library-bulk-whatsapp.component.html
M	src/app/pages/library-bulk-whatsapp/library-bulk-whatsapp.component.ts
M	src/app/pages/library-complaints/library-complaints.component.css
M	src/app/pages/library-dashboard/library-dashboard.component.css
M	src/app/pages/library-expenses/library-expenses.component.css
M	src/app/pages/library-grid/library-grid.component.css
M	src/app/pages/library-public/library-public.component.css
M	src/app/pages/library-registration-requests/library-registration-requests.component.css
M	src/app/pages/library-students/change-seat-dialog.component.css
M	src/app/pages/library-students/library-students.component.css
M	src/app/pages/login/login.component.css
M	src/app/pages/login/login.component.html
M	src/app/pages/public-resources/public-resources.component.css
M	src/app/pages/shared-styles.css
M	src/app/services/whatsapp.service.ts
M	src/index.html
M	src/material-theme.scss
M	src/styles.css
M	supabase/functions/send-whatsapp-reminder/index.ts
M	supabase/functions/whatsapp-webhook/index.ts
## Phase 0 changes
A	CLEANUP_MANIFEST.txt
M	angular.json
M	package-lock.json
M	package.json
A	scripts/layout-smoke.cjs
A	scripts/schema-review.sql
D	src/app/app.css.bak
D	src/app/app.html.bak
M	src/app/app.routes.ts
M	src/app/app.spec.ts
D	src/app/components/domain-workspace-shell/domain-workspace-shell.component.css
D	src/app/components/domain-workspace-shell/domain-workspace-shell.component.html
D	src/app/components/domain-workspace-shell/domain-workspace-shell.component.ts
A	src/app/guards/auth.guard.spec.ts
M	src/app/guards/auth.guard.ts
D	src/app/pages/library-bulk-whatsapp/library-bulk-whatsapp.component.html.bak-20261015-215532
D	src/app/pages/library-bulk-whatsapp/library-bulk-whatsapp.component.ts.bak-20261015-215532
D	src/app/pages/library-grid/library-grid.component.css.old
D	src/app/pages/login/login.component.css.old
M	src/app/pages/login/login.component.ts
D	src/app/services/whatsapp.service.ts.bak-20261015-215531
M	src/index.html
M	tsconfig.spec.json

## Local verification

Angular and Material 16.2.12, TypeScript 5.1.6, Capacitor 6.1.2, Node 24.20.0, npm 10.9.3. The declared package manager is npm 9.3.1. Zone.js now matches the framework peer range. Angular loads the custom Sass Material theme once and keeps styles.css. Icon fonts ship locally. Text fonts can still use network or system fallback. Base href is / and public assets copy into dist/suraksha-report.

- npm.cmd ci --no-audit --no-fund --fetch-retries=1 succeeded on retry after a Windows lock. Browser testing platform and icons were subsequently installed with npm install. No lint script exists.
- npm.cmd test -- --watch=false --progress=false passed seven Chrome tests covering app startup, outlet, service creation and mocked route guards. These do not establish database permissions.
- npm.cmd run build:prod passed with warnings including unused source files. Run npm.cmd start for interactive review. Verify /library and /library/resources independently. Confirm the existing public page's static prices and contact details before release.
- node scripts/layout-smoke.cjs passed with installed Chrome. It serves local bundles via interception, blocks external HTTP, checks icon font loading and document overflow, and saves eight screenshots in dist/screenshots at 320, 390, 768 and 1280px. It does not test service worker caching, authenticated views or device safe areas.
- .\node_modules\.bin\cap.cmd copy android then from android run .\gradlew.bat :app:assembleDebug :app:testDebugUnitTest. Both passed with Gradle deprecation warnings. The single native unit test is a sample. APK at android/app/build/outputs/apk/debug/app-debug.apk. Capacitor, Gradle and Firebase agree on io.suraksha.report, version 1.0.6 code 7 unchanged. No release signing or device test. Review existing cleartext setting before release.

## Blocked gates

The existing Supabase link matches the client and is designated production. The CLI denied the read-only catalog query with HTTP 403. Only the local WhatsApp idempotency migration is present. It enables RLS and revokes client grants. Its deployment status is unknown. scripts/schema-review.sql is an unexecuted read-only inventory for authorized review. Keep results private. Obtain a schema-only export with policies, grants, function definitions and storage rules. Validate tenant boundaries and integrity with synthetic data before student signup.

Use an isolated test copy or approved sandbox fixtures for role and cross-account tests, full and half shifts, seat conflicts and release, registration approval, partial and manual payments, discounts, renewals, receipts, ledger balance, expenses, attendance, complaints, resources and WhatsApp test delivery. Verify manufacturing separately since its routes are absent. Check dialogs, keyboard, text scaling and safe areas on Android. No real transactions or messages were attempted.

Later phases remain gated. For offline sync test disconnected edits, restart, account switch, conflicts and exactly-once replay. For Razorpay use only staging TEST credentials and physical memberships. Check cancellation, restart, invalid signatures, amount mismatch, capture, repeated webhooks, one ledger posting and manual fallback. These features are not implemented in Phase 0.

Rollback by reverting the Phase 0 implementation commit on this branch and reinstalling dependencies. Keep ab00e21 to retain prior work. Restore untracked backups only if needed from public.zip. No database rollback is needed.

## Follow-up after CLI login on 26 December 2026

The earlier 403 is resolved. The linked environment is production. Read-only metadata checks succeeded. No business rows were retrieved or modified. Run supabase.cmd db query --remote --read-only --file scripts/access-summary.sql to repeat the aggregate check.

Of 39 public tables, 32 lack RLS. Each of those 32 grants anonymous SELECT and at least one write privilege and authenticated SELECT. Anonymous schema usage is enabled. This includes student records, seats, fees, cash, expenses, push tokens and manufacturing. Nine views grant anonymous SELECT and 20 security-definer routines grant anonymous execution. Review each routine's internal checks and view permissions. The student photo bucket is public. These are database privileges, not evidence of actual external access or misuse.

The student table has no direct auth.users foreign key. The client maps staff roles and modules from user_metadata and defaults missing modules to both staff domains. The local admin-user-management function also reads requester permissions from user_metadata. Deployed function parity is unknown. Supabase advises against authorizing from editable metadata (https://supabase.com/docs/guides/database/postgres/row-level-security).

Keep public signup blocked. Prioritize reviewing access logs and preserving a schema backup. Verify staff assignments using independent trusted records before migrating authority to server-managed roles. Do not automatically promote existing user metadata. In an isolated copy, restrict anonymous grants to approved public workflows, apply scoped RLS to signed-in access, review functions and views, and replace public student photo access with authorized delivery. Validate existing staff, public registration and resource access before an approved production change. No production changes were made.
