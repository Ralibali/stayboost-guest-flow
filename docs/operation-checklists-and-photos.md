# Checklists and photographs on stay operations

This extends `/app/arbete` and its existing `stay_operations_board` and `change_stay_operation` RPCs. The operation keeps its current status, revision and work log. It does not create another cleaning session or change a booking, purchased add-on, payment or guest message.

## Use

The property owner can save up to 30 cleaning points under **Anläggningens städchecklista**. New cleaning operations copy the saved points and template revision. Changing a template leaves existing tasks alone. An owner can attach the current template to an older open task that has no checklist. Every attached point must be checked before the existing completion action can mark the task done.

The existing revision check also applies to checklist changes and new issue reports. A moved or cancelled booking blocks new work until the owner uses the existing review/reset flow. Reset stores the old checklist in the work log and clears its checkmarks. It preserves recorded deviations and their original unit and stay dates.

An owner can record a text deviation and one optional photograph. A deviation is an entry in the operation's work log, not a second cleaning status. Saved descriptions and original photographs are not overwritten. The UI keeps an unsaved report after a failure and reuses its issue ID when the same report is retried.

The current app grants these actions through `owns_property`. This change does not add a new staff account or access model. The checklist and private-photo pattern comes from the glamping cleaning flow; its tent IDs, seasonal assumptions and separate cleaning-session statuses are not copied into StayBoost.

## Photos

`operation-issue-photos` is a new **private** bucket. Its paths are `property_id/operation_id/issue_id.extension`. It accepts JPEG, PNG, WebP and AVIF up to 6 MB, matching the public image limits proposed in PR #138 without changing either public image bucket or that PR's files.

Storage policies check the property, operation and current booking before upload. A saved report can reference only an existing object at its own exact issue path. There is no authenticated UPDATE policy for these originals. DELETE permits only unattached objects and locks the same operation row as the report RPC. This serializes cleanup with a report that may still be committing after a lost response. Cleanup is best effort when a network request fails; an orphan may remain private until a later retry or maintenance.

Photos load only when the owner selects **Visa foto**, through a signed link that lasts five minutes. Photo paths stay in owner-only operation rows. Guest-page and operations-feed responses do not select the new internal columns.

## Release

The reviewed SQL in `supabase/migrations/20261214220000_operation_checklists_and_photos.sql` was applied once to the production Supabase project `dzicbkhtiafhsfizlxzw` on 14 December 2026 through `apply_migration`. Supabase recorded it as version **`20261214215720`**, name **`operation_checklists_and_photos`**. This history version maps to the repository file above; do not run the file again because its filename has a different timestamp. Its SHA256 is `28780df96e91327c3017f2f4aea8b5f3fd670a21c88f1457cedbe1e7060dfb14`.

Before applying it, the release review confirmed that the live `change_stay_operation` body matched the expected predecessor. After applying it, read-only checks confirmed template RLS, authenticated-only RPC access, no direct template inserts, and a private photo bucket with the 6 MB limit and raster allowlist. No test records or photos were created in production.

For a new environment, apply the SQL once through its managed database process after checking migration history. It expects the existing operations and add-on delivery migrations plus Supabase Storage. It adds template storage, three operation columns, the new private bucket and its policies, and extends the current operation RPC. It does not backfill checklists or rewrite historical bookings or operation state.

Before the migration, old operation rows still parse and the optional controls stay hidden when the template table is absent. Other read errors show a retry action while the existing work board remains available. The new private bucket and RPCs are needed before checklist/photo controls can be used.

Feature tests use isolated PGlite and PostgreSQL fixtures that exercise the real operations migrations and the new SQL. They are not a live database or a complete Supabase Storage service. The release step above applied schema changes only; it did not upload photos, change bookings or send messages.

Rollback: `supabase/rollback/20261214220000_operation_checklists_and_photos.rollback.sql` restores the previous operation RPC, disables template writes and new photo uploads, and retains checklists, photos, templates and history. It keeps existing photos private. Re-enable with a reviewed forward migration; the initial CREATE migration is not meant to be reapplied over retained objects.

## Verification

Tests cover historical data preservation, template ownership and revisions, explicit attachment, completion gating, reset history, add-on behavior, moved/cancelled bookings, photo path binding, private reads, immutable originals, orphan deletion, duplicate report retries, rollback, old-schema parsing, file limits and UI failure states. Type checking, the repository's lint baseline and the production build are also checked separately.

Two further race tests start a disposable PostgreSQL cluster using the existing CI variables `STAYBOOST_POSTGRES_BIN` and `STAYBOOST_POSTGRES_DRIVER`. Both pass locally on PostgreSQL 17 and check each order of a report commit and photo cleanup. CI uses a private Unix socket by default. Local environments without Unix sockets can set `STAYBOOST_OPERATION_POSTGRES_TCP=1` and a private test port such as `STAYBOOST_OPERATION_POSTGRES_PORT=55433`; this binds only to `127.0.0.1`. The tests stop and remove their temporary cluster. PGlite checks alone cannot prove these waits between separate sessions.

The repository's CI installs from `bun.lock`. Its older `package-lock.json` does not match `package.json`; this feature does not change dependency versions or lockfiles.
