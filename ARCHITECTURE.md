# Helen House | هيلين هاوس

This file is the project contract for the bilingual female student residence portal at Jordan University of Science and Technology. Update it alongside changes to roles, approval rules, order transitions, service registration, and integration boundaries.

## Phase 1 baseline

The Vite application runs directly from the repository root. In demo mode its initial route opens an approved student preview for Sara Ahmad in room 204. Use the header account menu to sign out and reach login and registration. The demo login page displays the demo credentials. The collapsible developer bar switches among all eight roles in demo mode and returns to the dashboard.

Phase 1 provides browser-local views for registration, approvals, maintenance intake, profile and room changes, a role directory, and activity summaries. Preview records and attached files live in React memory for the current page lifetime. Reloading starts a fresh preview. Language and theme preferences persist. Passwords are never retained by the frontend. Phase 2 uses Supabase sessions when configured.

### Stack and boundaries

| Layer | Responsibility |
| --- | --- |
| Vite, React and strict TypeScript | Single-page application, typed domain contracts, reactive rendering and production bundling |
| Tailwind CSS v3, PostCSS and Autoprefixer | Utility classes, shared theme rules, responsive layout, logical spacing, focus styles and safe-area insets |
| Lucide React | Shared navigation, action and status icons |
| i18next and react-i18next | English and Arabic resources, language switching, document direction, locale-aware dates |
| Supabase, Phase 2 | Auth, Postgres, row-level security, private attachment storage, server-side workflows and delivery jobs |
| Capacitor, Phase 5 | Native container for the Vite web build, native push registration and device integration |

### Configuration and layout

- `src/config/appConfig.ts` owns the localized Helen House name, Student Residence Portal subtitle, university affiliation and deployment-relative logo URL. It also sets the default language, display time zone and feature flags. Both the header and browser title follow the active language.
- `src/types/dorm.ts` defines roles, account and order states, profiles, orders, timeline events, room/ID requests and module descriptors. Stable machine identifiers remain identical in both languages.
- `src/config/servicesRegistry.ts` owns module identifiers, translation keys, icon components, allowed roles, navigation groups, availability and view components.
- `src/i18n/index.ts` initializes the active language before React renders, sets the root element's `lang` and `dir`, and restores the language preference on reload. Dictionaries live in `src/i18n/locales/en.json` and `ar.json`. Each user-facing key needs an entry in both.
- `src/App.tsx` owns shell and preview state, hash routes, document-level navigation and the role switcher. Views consume typed state through `src/state.tsx`. Hash routing supports static hosting and a future native web view.
- `src/views/` contains dashboard, authentication and module views. Shared accessible dialog, brand, language and empty-state elements live in `src/components/`.
- `src/styles.css` defines the shared shell and responsive layouts. Inter and Cairo load from Google Fonts in `index.html` with system fallbacks. Logical CSS properties mirror navigation and controls. The mobile menu exposes every permitted module. The bottom navigation prioritizes frequently used destinations.
- `public/helen-logo.png` is the official brand artwork. The portal opens in warm obsidian and gold and remembers a user's choice of warm ivory. Shared theme and semantic status colors live in `src/appearance.css`.

## Identity and authorization

| Role | Contract |
| --- | --- |
| `super_admin` | System owner/developer with full access. Approves staff registrations, assigns roles including Owner, modifies permissions, approves students and room/ID changes, and reviews reports and audit events. |
| `owner` | Read-only access to dorm-wide analytics, reports, ratings and minute-by-minute audit history across operations. |
| `front_office` | Receives maintenance notifications and email. Can accept student orders. Checks student registrations against the dorm roster and approves student registrations and room/ID changes. |
| `supervisor` | Has the same operational rights as front office. Can report an issue at a room or common area and close her own order after the technician records completion. |
| `housekeeping` | Receives maintenance push and email. Views order status and scheduled visit dates and times. |
| `technician` | Single dedicated maintenance technician. Receives maintenance notifications and email, directly accepts supervisor orders, sets or revises visits, and marks supervisor orders completed. |
| `guardian` | After staff verification, sees linked residents’ basic details, maintenance, standard requests and billing. Can submit renewals on their behalf. |
| `student` | Registers for approval, views her own profile and orders, submits issues with an optional photo, confirms completion, submits a star rating and feedback, and requests room/ID changes. |

A registrant chooses Student, Parent / Guardian, or Staff. The student form collects full name, email, phone, university student ID, floor and room. Public staff registration accepts front office, supervisor, housekeeping and technician. Provision the initial system administrator outside public registration. To provision the Owner, create a verified staff account and have the Super Admin assign the Owner role in Users & Permissions.

`AccountStatus` is `pending | approved | rejected`. The product term **pending_approval** maps to the stored value **pending**. A newly registered user sees **Account Pending Approval / بانتظار موافقة الإدارة**. In Phase 2, verified identity and an approved account are prerequisites for operational access. The authoritative dorm roster supports student verification.

The display ID uses the first whitespace-delimited name token, a hyphen, and the trimmed room number, e.g. `Sara-204`. Keep the identifier in its original script when changing UI language. Use a stable internal UUID for references. During Phase 2 approval, enforce dorm ID uniqueness in the database transaction and return collisions for administrative review. A pending room change preserves the existing assignment. Approval updates the room and display ID together and records the reviewer, time and previous values.

## Guardian verification and access

Apply `supabase/migrations/20261204000100_guardians.sql` after the supervisor, personal request and billing migrations. Public signup creates a pending guardian profile and a pending link containing the claimed relationship and student identifier. Front Office, Supervisor, Owner and Super Admin verify the student before approving the link. The same transaction updates the account status. Owners see the guardian review queue in Approvals.

The guardian dashboard counts activity during the last 30 days. A restricted profile query returns each linked resident's name, dorm ID, floor and room. Approved links authorize read-only maintenance and standard personal request history. Renewal payments retain the actual payer UUID and a snapshot of the verified relationship. The existing test card flow, manual confirmations and staff permissions still apply.

## Contracts & Payments

The Contracts & Payments service at `#contracts` uses `supabase/migrations/20261203000200_contracts_and_payments.sql` after the base schema. An approved resident has one contract and a ledger of payments. Front Office, Supervisor, Owner and Super Admin can manage terms and confirm manual payments. The student quote uses the monthly rate derived from the most recent staff-entered amount and duration. The contract displays the most recent confirmed amount and paid duration. Staff-entered dates define manual terms. Renewals add calendar months to each existing end/due date, starting from today in Amman if the date has passed. The portal derives current expiry from the dates on read; the stored status reflects the latest write. Pending requests retain their quoted amount. Completed mock card payments extend the term and appear in history with a test identifier. Only confirmed Cash and CliQ receipts count toward Total Collected.

## Administrative & Personal Requests

The service uses `#personal_requests`. Apply `supabase/migrations/20261203000100_resident_requests.sql` after the base schema. Each approved student sees her own requests. Supervisors, Front Office, Super Admin and Owner can review all requests and respond to the student, including confidential roommate conflicts. Technician and Housekeeping have no access to its records or audit events. Each status or response change is audited, and the first reviewer becomes the assignee.

## Maintenance service

Students and supervisors supply an issue category and description, optionally with a photo. Student orders use their room, floor and dorm ID from the approved profile. Supervisor orders use the reported floor and room or common area, with no student assignment. Students see only their own orders. A read-only owner can inspect dorm-wide history.

| Order state | Actor and transition | Delivery and audit |
| --- | --- | --- |
| `pending` | An approved student or supervisor submits an order. | Record submission and notify approved front office, supervisor, housekeeping and technician accounts in-app. |
| `accepted` | Front office or supervisor accepts a student order. The technician accepts a supervisor order directly. | Record the accepting staff member and timestamp. Notify the submitter and the other staff roles. |
| `scheduled` | The technician sets or revises the repair date and time in coordination with the supervisor. | Record the visit and optional note. Notify the submitter, supervisor, front office and housekeeping with the Amman appointment time. |
| `completed` | The submitting student confirms a scheduled repair and provides a rating with optional feedback. For supervisor orders, the technician marks work complete from Accepted or Scheduled. | Record the completion. For supervisor orders, notify the submitter that the order is ready to close. |
| `closed` | The submitting supervisor closes her completed order. | Record the supervisor and timestamp and notify staff. |

Phase 3 persists acceptance, scheduling, rescheduling and rated completion. A scheduled visit time and the time at which it was recorded are distinct fields. Phase 3 writes in-app notifications. Phase 4 adds email for new orders and prepares device token registration for Phase 5.

### Audit and integrity in Phase 2

Store authoritative event times as server-generated UTC timestamps. Render dates and times to the minute in `Asia/Amman` and the active locale. Preserve full precision and a stable event identifier to order events within one minute. Each append-only event references its order, actor, action or resulting state, time and relevant changes. Account, permission and room changes also need auditable events so the owner can review activity across the dorm.

Use a transaction for each state transition and its audit event. Compare the expected current state so two acceptances cannot both win. Add a delivery/outbox record in the same transaction. Workers can retry push and email independently with a per-event, recipient and channel idempotency key. A failed delivery should be visible for retry. Store optional photos privately. Authorize their retrieval through the same order ownership and role rules.

## Service registry and routing

| ID | Availability | Audience |
| --- | --- | --- |
| `maintenance` | Active initial dorm service | All roles, with role-specific order actions |
| `approvals` | Active administrative module | Super admin, front office and supervisor. Staff/owner registrations are restricted to super admin |
| `users_permissions` | Active administrative module | Super admin. Phase 2 supports staff and owner review and role assignment |
| `analytics` | Active reporting module | Owner and super admin |
| `profile` | Active account module | All roles. Students also see room and ID information |
| `personal_requests` | Administrative and personal requests | Student, guardian, supervisor, front office, owner and super admin |
| `contracts` | Contracts and payments | Student, guardian, supervisor, front office, owner and super admin |
| `residents` | Residents directory and resident histories | Supervisor, front office, owner and super admin |

Add a module by implementing its view, defining matching locale keys, and appending a `DormServiceModule` entry with a unique ID, icon, label, role list, group, state and view. `modulesFor` filters the registry by availability and role. Active permitted entries supply sidebar/drawer navigation and service route resolution. Set `serviceCard: true` to include the module in dashboard shortcuts. The staff dashboard also links to the Residents Directory. The dashboard and authentication routes are shell entry points.

The shell resolves direct hash URLs using the same role-filtered registry. Changing roles returns the user to the dashboard. UI filtering supports navigation. Phase 2 must also authorize every query, storage read and mutation on the server, including restrictions on editing one's role, status, room or ID.

## Delivery phases and verification

1. **Phase 1** delivers the bilingual frontend, local previews, domain contracts, extensible navigation and this architecture.
2. **Phase 2** connects Supabase for real sessions, account and room reviews, staff access, maintenance intake, and private attachments. Reviewers check student details against the dorm roster through their existing process.
3. **Phase 3** adds the maintenance lifecycle, photo compression, audit timeline, ratings, in-app notifications and Realtime updates.
4. **Phase 4** adds owner and super-admin analytics, new-order email alerts, and device token registration.
5. **Phase 5** wraps the built web application in Capacitor using `dist` as the web directory. Verify native keyboard behavior, safe areas, back navigation, image selection and push delivery on devices.

From the repository root, run `npm install`, then `npm run dev` for local development. `npm run build` runs the strict TypeScript check followed by Vite's production compilation through the Tailwind/PostCSS pipeline. `npm run preview` serves the compiled output.

For a manual smoke check, switch languages and reload, preview all eight roles, open a restricted module URL, submit a preview order, and request a room change. Sign out and register a student to verify the generated ID and pending screen. Return through preview login and select an authorized reviewer to inspect pending requests in the same page session. Repeat the layout checks on a narrow screen in both languages.

## Phase 2 Supabase setup

1. Run `supabase/schema.sql` once as `postgres` in a fresh Supabase project before any dorm registrations. The migration assumes the standard Supabase Auth and Storage schemas and creates the portal tables, private image bucket, triggers, policies and RPCs in one transaction.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and browser-safe anon or publishable key. Keep privileged keys out of Vite environment variables. If both values are absent the portal enters demo mode. A partial configuration shows a connection error.
3. Enable email/password signup and set Supabase Auth's Site URL and allowed redirect URLs for the frontend. If email confirmation is enabled, new registrants confirm their address before signing in.
4. Register a verified staff account for the first administrator. In the SQL Editor, promote that account by its verified Auth user UUID using `update public.profiles set role = 'super_admin', status = 'approved' where id = '<verified-auth-user-uuid>' and role <> 'student';`. Public signup can only request a non-admin role. Further staff assignments go through Users & Permissions.

The app gates hash routes on the signed-in user's database profile. Pending and rejected profiles have dedicated screens. Pending users can refresh their status while waiting. Changes are also polled every 15 seconds and checked when the app regains focus. RLS and RPC authorization remain authoritative. The role preview dock is available in demo mode.

Approval tabs cover student registrations and room/ID requests. The room request RPC takes a floor, room and reason and derives both IDs from server data. Approval locks the pending request and updates the room, floor and generated ID in the same transaction. A case-insensitive unique index reserves dorm IDs for approved students. A collision preserves the pending request for review. A partial unique index allows one approved technician and another allows one pending room change per resident.

Staff and owner approval and assignment use protected RPCs. Owners have read-only database access through the authenticated portal. Basic own-profile edits permit phone and name changes that preserve the generated student ID. Auth owns email changes. Staff permission JSON is stored for future service-level rules. The approved role is the current authorization source.

Live maintenance intake stores optional images in a private Supabase Storage bucket and issues short-lived attachment URLs. Apply the Phase 3 migration for the current maintenance frontend.

## Phase 3 maintenance deployment and behavior

Run `supabase/phase3_maintenance.sql` after `schema.sql` as `postgres`, before deploying the Phase 3 frontend. The migration can be reapplied. It backfills existing order assignments and timeline actor roles, preserves existing records, and updates the private `maintenance-photos` bucket. New orders capture the room, floor and dorm ID from the authoritative profile at submission. Backfilled assignments and roles reflect the profiles available at migration time.

- `src/config/maintenanceCategories.ts` supplies labels and icons. Add category IDs to the database constraint when extending the list. The maintenance tab filters by status and searches category in both languages plus room and dorm ID. The detail route is `#maintenance/<order-id>`.
- The form previews files or camera captures immediately and converts them to JPEG at 0.75 quality, with a maximum 1280-pixel edge, before upload. Storage paths start with the submitter's UUID. Storage RLS and order visibility govern photo access. Detail views use short-lived signed URLs.
- Database functions authorize state transitions against the current approved role and order state. A guarded update makes acceptance and completion single-winner operations. Scheduling accepts Amman date and time and stores the derived UTC timestamp. Each transition writes an append-only timeline event and bilingual notifications in the same transaction. The timeline shows the actor, role and `YYYY-MM-DD HH:mm` Amman time.
- The bell shows the latest 50 notices and the full unread count. Notification RLS allows approved users to read and mark their own notices read. Clicking a notice opens its order. The client subscribes to orders, timeline inserts and the signed-in user's notifications, refetching through RLS when changes arrive or Realtime reconnects. The existing periodic and focus refreshes also catch missed events.
- In demo mode, role switching drives the same detail and notification screens with in-memory records. A demo smoke test can submit as Student, accept as Front Office, schedule or reschedule as Technician, and rate as Student. Compare the final timeline with the Owner view.

### Supervisor orders and public registration rollout

Run `supabase/migrations/20261202000100_supervisor_maintenance_and_public_signup.sql` in the Supabase SQL Editor after `schema.sql` and `phase3_maintenance.sql`. The migration backfills the submitter for existing orders, adds the Closed state, and updates the RPCs, photo policies and signup trigger. After applying it, redeploy `notify-maintenance-order` before releasing the frontend so the existing Insert webhook can deliver emails for supervisor orders.

## Phase 4 analytics and notifications

The owner and super admin share the Analytics & Reports route. The report uses the existing role-scoped order snapshot and its Realtime refresh. The timing KPIs measure from submission to first acceptance and from submission to completion. Each average includes only orders with both required timeline events. Rescheduling does not restart the measurement. The ratings feed shows the six latest ratings. Audit rows can be searched and filtered by action and actor role. The CSV exports all rows matching the current filters, across table pages, with localized fields and a UTF-8 BOM for Excel. Formula-like text is escaped as text.

### Resend and the Edge Function

Verify the sending domain in Resend. In the Supabase Edge Function secrets, set these server-only values.

| Secret | Value |
| --- | --- |
| `RESEND_API_KEY` | A Resend API key with sending access. The function logs a skipped delivery if the key is unset. |
| `MAINTENANCE_EMAIL_FROM` | A verified sender such as `Helen House <maintenance@your-verified-domain.example>`. |
| `PORTAL_URL` | The public HTTPS URL of the deployed portal, including its path if hosted under a subdirectory. |
| `MAINTENANCE_WEBHOOK_SECRET` | A generated random secret shared with the database webhook. Use at least 32 random bytes. |

Deploy from the repository root after linking the project with the Supabase CLI. Run `supabase functions deploy notify-maintenance-order`. The function config disables gateway JWT verification because the database webhook uses the private header. The handler authenticates that header and verifies direct user bearer tokens with Supabase Auth. Supabase supplies the server API key and project URL.

Set up the database webhook in three steps after applying the Phase 3 migration.

1. In the Supabase Dashboard, open **Database → Webhooks → Create a new hook**. Select schema `public`, table `maintenance_orders`, and event **Insert** only.
2. Under webhook type choose **HTTP Request**, select **POST**, and enter `https://<project-ref>.supabase.co/functions/v1/notify-maintenance-order`.
3. Add the headers `Content-Type: application/json` and `x-dorm-webhook-secret` with the exact value of `MAINTENANCE_WEBHOOK_SECRET`. Save the webhook and check Edge Function logs after creating a test maintenance order.

Direct invocation accepts `{ "order_id": "<uuid>" }` with the session bearer token of the approved submitting student, submitting supervisor, or an approved super admin. The function reads the canonical order and targets approved front office, supervisor, housekeeping and technician email addresses. Staff receive separate bilingual messages. The order link opens the detail view and preserves the destination through sign-in. Resend idempotency keys deduplicate batch retries. Retries are allowed for 23 hours after order creation, within the provider’s idempotency window. Database webhooks are the automatic delivery path. Provider failures appear in function logs and can be retried by an authorized invoke within that window.

### Push token registration

Apply `supabase/phase4_push_tokens.sql` once for each project. The migration can be reapplied. Device tokens are private to the account that registered them. A repeated registration refreshes the existing row. The combination of platform and token is unique so a second account cannot claim a token still bound to the first.

Phase 5 binds native registration to the approved session in `src/lib/notifications.ts`. It saves a new token before removing the old binding and attempts to clear the binding before sign-out. Browser mode continues to use in-app notifications.


## Phase 5: Custom Domain Hosting & Building Android/iOS Apps

### Host the web portal

Set the host build command to `npm run build` and publish `dist` at the root of the custom HTTPS domain. Set the two `VITE_SUPABASE_*` values in the host build environment. Add the deployed HTTPS URL to Supabase Auth Site URL and allowed redirects. Point the domain's DNS records at the chosen host and wait for TLS to activate. For another static host, configure its SPA fallback to serve `index.html` for client routes while serving existing assets normally.

- Cloudflare Pages and Netlify use the `_redirects` file copied to `dist`.
- Vercel uses the repository's `vercel.json` rewrite.
- Revalidate the entry HTML on requests and allow the host to cache content-hashed assets. This lets launches and reloads pick up the latest hosted build.

### Sync and open the native projects

Both native projects use `edu.just.dormportal`. `npm run cap:sync` builds and syncs both projects without an IDE. The iOS project uses Swift Package Manager. Run `npm run cap:android` on a machine with Android Studio to sync and open Android, or `npm run cap:ios` on macOS to sync and open Xcode.

By default the apps load the synced `dist` bundle. To build a native wrapper that loads the hosted web portal, set the shell or CI environment variable `CAPACITOR_SERVER_URL` to a trusted HTTPS URL before sync and package the resulting native projects. For example, run `$env:CAPACITOR_SERVER_URL = 'https://dorm.example.com'` in PowerShell. Unset it and re-sync to return to the bundled mode.

Hosted mode uses the current site on launch or reload. Orders and in-app notifications continue syncing through Supabase Realtime in both modes. Native plugin, entitlement or configured URL changes still require a new binary. Hosted mode depends on connectivity. Capacitor documents `server.url` as a live-reload feature, so use the bundled build as the store-release baseline. Treat the hosted origin as part of the app's trust boundary because it can access the native bridge. [Capacitor server configuration](https://capacitorjs.com/docs/v8/config#schema)

### Configure push and build signed packages

- Apply `supabase/phase4_push_tokens.sql`. An approved signed-in native user is prompted for permission if needed. The client stores the token with its native platform. In-app notifications continue independently.
- **Android** needs a Firebase Android app matching the package ID. Place its `google-services.json` in `android/app/` before the Gradle build. The file is ignored by Git. A build without Firebase configuration skips native push registration. Use Android Studio with the Android SDK and a release signing key to build an APK or AAB.
- **iOS** needs an Apple Developer team, an App ID with Push Notifications enabled, and a matching signing profile. Assign the team in Xcode. The app has APNs entitlements for Debug and Release and forwards registration callbacks to Capacitor. The built-in plugin returns an APNs token on iOS and an FCM token on Android. An FCM-only sender for iOS would also need the Firebase iOS SDK and its token exchange. [Capacitor push setup](https://capacitorjs.com/docs/v8/apis/push-notifications)
- Native delivery requires a server-side sender with FCM and APNs credentials. Test registration and camera on physical devices. Building and signing the final iOS IPA requires macOS and Xcode, locally or on a macOS CI runner such as Codemagic or GitHub Actions. [Capacitor iOS requirements](https://capacitorjs.com/docs/v8/ios)
