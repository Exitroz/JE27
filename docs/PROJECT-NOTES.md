# JE27 project notes

Working notes for the staged build. The authority for facts stays
`JE27-Confirmed-Content.md`; the stages and acceptance checks stay in
`JE27-Implementation-Plan.md`. This file records what exists and what later
stages must still honour.

## Stack

- Next.js (App Router) with TypeScript and plain CSS. Chosen because the
  repository was empty, Vercel hosts it natively, and Stage 3 needs server
  routes for the RSVP.
- One stylesheet, `app/globals.css`. Every colour and font is a token in
  `:root`; nothing below the token block uses a literal colour.
- One typeface, EB Garamond (SIL Open Font License), fetched at build time by
  `next/font` and served from the site itself.
- Photographs are the original JPGs in `assets/`, imported directly and
  resized by `next/image`. The generated design boards are never used as
  photo sources.

## Where things live

| What | Where |
| --- | --- |
| Names, date, parents, story, venues, map links, RSVP deadline, navigation | `content/site.ts` |
| Envelope entrance, opening, replay, focus and scroll handling | `components/InvitationShell.tsx` |
| Olive sprig line drawing | `components/OliveBranch.tsx` |
| Page sections (hero, invitation, story, footer) | `app/page.tsx` |
| Verbatim check of story, names, addresses and map links | `scripts/check-content.mjs` (`npm run check:content`) |

## Commands

- `npm run dev` for local work, `npm run build` then `npm run start` for the production build.
- `npm run typecheck`, `npm run check:content`.

## Stages 1 and 2 (done, awaiting review)

Stage 1: sealed envelope entrance, hero, formal invitation with both families,
the full love story.

Stage 2: The Wedding Day (date, both times labelled Calgary time, a map, the
address and a Get Directions button per venue, dress code), Moments (the four
original photographs, uncropped), the RSVP form as presentation only, five
working section links (a menu button on phones), the contact email and the
replay control in the footer.

Checks: `node scripts/verify.mjs` drives an installed Chrome or Edge through
`puppeteer-core` against the running production build (port 3027). It covers
opening and replay, real reduced-motion emulation, JavaScript disabled, the
320, 390, 768, 1280 and 1440 layouts, maps and directions, navigation and RSVP
counts, and writes the screenshots in `docs/screenshots/stage-3/`.

Entrance behaviour to keep intact in later stages:

- The envelope is a `<button>`; a text link "Open invitation" is the fallback.
- Opening takes 1.6 s (seal, flap, letter, fade). `OPENING_MS` in the shell
  must match the transition delays in the stylesheet.
- With reduced motion the page is revealed at once.
- While sealed, the page behind is `inert` and scroll is locked. On reveal,
  scroll is released and focus moves to the page heading (`#page-title`).
- A URL with a section hash (for example `#story`, and later an RSVP edit
  link) skips the entrance.
- With scripting off the entrance is not shown and the invitation reads
  normally.

## Confirmed requirements still to build

Stage 2, the guest page:

- The Day: Mass at 2:00 p.m. at Holy Name Catholic Church, reception at
  4:00 p.m. at Quality Inn & Conference Centre Calgary - Macleod Trail, both
  10 April 2027, each labelled Calgary time.
- Each venue gets its own address, a Get Directions button using the exact
  supplied link, and the supplied Google Maps embed as a labelled, lazy-loaded
  iframe. Keep Google attribution, apply no colour filter, and keep the
  address and link usable if the iframe fails. No location permission.
- Dress code: English style.
- Moments gallery from the four original photographs.
- Contact: edwardezeanaka@gmail.com.
- Not in scope: traditional ceremony, gift registry, accommodation or hotel
  rates, a reception room name, event durations, an organiser dashboard.

Stage 3, the RSVP:

- Open to anyone with the link; no invitation code or guest account.
- Respondent name, individual or household (optional household name),
  accept or decline, adult and child counts. Label the total
  "Total attending, including you". A decline totals zero.
- Private durable hosted record; no public lookup by name. A successful
  response returns an unguessable edit link to copy; only a hash of the edit
  secret is stored. Edits update the same record.
- Email Edward on new and changed responses, with old and new counts on a
  change. A failed notification never loses the saved response.
- Deadline shown as 9 January 2027, 11:59 p.m. Calgary time. The server
  rejects creates and edits from 10 January 2027 00:00:00 America/Edmonton,
  using timezone data rather than a fixed offset or the visitor's clock.
- After closing, show a helpful message with the contact email.

Stages 4 and 5: Vercel preview on the default `vercel.app` address with
environment-specific storage and email settings, then final verification and
launch. Nothing has been deployed.

## Stage 3: RSVP backend (verified on Neon development and Gmail; not deployed)

Code: `lib/rsvp/` (deadline, validation, tokens, database, mailer, service),
`app/api/rsvp/route.ts` (status, create, read, edit) and
`app/api/rsvp/notifications/route.ts` (email retry). The form is
`components/RsvpForm.tsx`.

- Storage: PostgreSQL through `DATABASE_URL` (or `POSTGRES_URL`). Tables are
  created on first use. Nothing authoritative is kept in files, memory or the
  browser.
- No attendance cap. Counts are non-negative safe integers; attending needs at
  least 1 adult (the respondent). The server calculates the total; a decline is 0.
- Duplicates: the browser sends a random create key with a new reply. The same
  key again returns the saved reply and the same edit token; nothing new is made.
- Edit link: `/#edit=<token>`. The token sits after the `#`, so it is never sent
  in a page request, a log line or a Referer header. The database stores only
  SHA-256 hashes and a salt. There is no list, search or lookup by id.
- Deadline: local midnight, 10 January 2027, America/Edmonton, calculated from
  the runtime's timezone data. Alberta no longer changes its clocks (tzdata
  2026e), so that instant is 06:00 UTC, not 07:00. If a host's timezone data is
  older than 2026e the verified instant is used instead.
- Email: authenticated SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASS`, optional `EMAIL_FROM`) to `rsvp.notifyEmail`. One notification
  row per saved revision records pending, sending, sent or failed. A failed
  email never undoes a saved reply.
- Retry: `GET` or `POST /api/rsvp/notifications` with
  `Authorization: Bearer <CRON_SECRET>`. At most 10 per run and 5 attempts per
  revision. `vercel.json` schedules it daily.
- Settings are listed in `.env.example`. No real credentials exist in the
  project.

Tests (Docker must be running; they start a disposable PostgreSQL container
and a local mail catcher, and use isolated databases):

- `npm run test:rsvp`: rules against a real PostgreSQL with an injected clock
  and mailer.
- `npm run build && npm run test:http`: the built site end to end, with Chrome.
- `node scripts/verify.mjs <url>`: page-wide layout and behaviour checks.

The test clock (`RSVP_TEST_MODE=1` with `RSVP_TEST_CLOCK_FILE`) is ignored on
Vercel.

Hardening added after the first Stage 3 review:

- Rate limits, counted in the database (`rsvp_rate_limits`) so every Vercel
  instance shares them, per hashed network address. Defaults: 60
  database-touching requests per 10 minutes, 10 new replies per hour, 30
  changed edits per hour. Set with `RSVP_RATE_REQUESTS`, `RSVP_RATE_CREATES`,
  `RSVP_RATE_EDITS` as `count/seconds`, or `off`. A new reply is counted only
  when a row is really inserted, and an edit only when something changed, so
  idempotent retries are free. Over the limit: HTTP 429 with `Retry-After`.
- Counts: JSON numbers that are non-negative safe integers, with a safe sum.
  Columns are `bigint`, which holds every safe integer. No business cap.
- Cutoff: `rsvp.closesAtUtc` (`2027-01-10T06:00:00.000Z`) is the confirmed
  instant. The server calculation, the stale-data fallback, PostgreSQL and
  Chrome's own timezone data are all tested to agree with it.
- Retry runs take a lease in `rsvp_locks` (3 minutes, self-expiring), so
  overlapping or duplicated cron deliveries stand down. Each notification is
  still claimed by its own conditional update.
- Email is at-least-once, not exactly-once. If the connection breaks after the
  message body is handed to the mail server but before its answer, or the
  process dies between sending and recording "sent", the status cannot be
  known. Such a row is marked "Delivery uncertain (may have been received)"
  or left as a stale claim, and is retried, so a second copy is possible. Both
  copies carry the same Message-ID (`rsvp-<id>-r<revision>`).
- Vercel Cron (docs checked 18 December 2026): Hobby runs at most once a day,
  at some point within the scheduled hour, in UTC; production deployments only;
  a GET with `Authorization: Bearer <CRON_SECRET>`; no retry of a failed run;
  runs may overlap or be delivered twice. `CRON_SECRET` should be at least 16
  characters and takes effect at the next deployment. `vercel.json` schedules
  13:00 UTC daily. For faster retries, call the endpoint by hand.

More tests: `npm run test:hardening` (rate limits across two instances, counts,
cutoff agreement, retry secret and overlap) and `npm run verify:db` (checks the
hosted database named in `.env.local`, with self-removing test records and no
email).

Verified on 18 December 2026 against a Neon PostgreSQL 18 development branch
(pooled connection, `DATABASE_URL` in the git-ignored `.env.local`):
`npm run verify:db` 16 of 16, and a reply created, repeated, read and edited
through the running site, then read back after a server restart. Test records
were removed. The connection is pinned to `sslmode=verify-full`.

Email verified on 18 December 2026 with Gmail SMTP (a separate sending Gmail account,
app password in `.env.local`): one direct test (`npm run verify:email`), whose
arrival Edward confirmed, then a "ZZ Verification" reply submitted and edited
through the website form on the Neon development branch. Both notifications
("new", "updated") were recorded as sent on the first attempt, labelled [TEST]
through `RSVP_EMAIL_TEST_LABEL=1`. The test reply was removed afterwards.

Edward confirmed that both of those emails arrived. Stage 3 is verified on the
development database and Gmail.

Left for the deployment stage (nothing on Vercel exists yet): the Neon
production branch, the environment variables on Vercel and the daily retry
schedule.

## Stage 4: GitHub and Vercel preview (18 December 2026)

GitHub: `origin` is https://github.com/Exitroz/JE27.git (public, empty before
the first push). Work is on the `stage-4-preview` branch, pushed without force.
Because the repository was empty, GitHub made that branch the default.
Excluded from Git: `.env*` (except `.env.example`), `.vercel/`, `.claude/`,
`docs/screenshots/` and database dumps.

Vercel: project `je27` in the Hobby team "Henry", default address
https://je27.vercel.app. Deployed from the command line; the GitHub repository
is not connected to the project, so pushes do not deploy by themselves.

- Production holds only a plain "being prepared" holding page (the mandatory
  first deployment of a new project). It has no RSVP, email or retry schedule.
- The wedding application is deployed as a Preview. Preview addresses are
  behind Vercel Authentication (Standard Protection), so only a signed-in
  member of the Vercel team can open them.
- Preview-only settings on Vercel: `DATABASE_URL` (the Neon development
  branch), `CRON_SECRET` (a preview-only value) and
  `RSVP_NOTIFICATIONS=suppress`. No SMTP settings exist on Vercel, so a preview
  cannot send email. The Production environment has no settings at all.
- Notification mode: `RSVP_NOTIFICATIONS` is `send` or `suppress`. Unset, a
  Vercel preview suppresses and everything else sends. A suppressed notice is
  stored with status `suppressed` (0 attempts, no sent time) and is never
  picked up by the retry. Existing databases are upgraded once (table
  `rsvp_schema`, version 2).
- Vercel cron schedules run against production only. Production is the holding
  page, so the retry schedule in `vercel.json` is not running anywhere yet.
- Protection Bypass for Automation is enabled on the project so the checks can
  reach the protected preview. The secret lives only in Vercel.

Checks: `node scripts/verify-preview.mjs <preview URL>` (40 of 40 passed on the
deployed preview, desktop and phone sizes): sealed opening, replay, navigation,
story, eight photographs, both maps, a test reply created through the form,
refreshed and edited through its private link (same record, link on the
preview address), suppressed notices, rate limits (429 with Retry-After),
guessed tokens refused, retry endpoint rejecting missing and wrong secrets, and
the cutoff 2027-01-10T06:00:00.000Z. Test replies were removed afterwards.
Local: build, typecheck, content check, 33 service, 19 hardening, 51
end-to-end checks.

Not checked on the preview: closing at the cutoff by moving the clock (the test
clock is disabled on Vercel; covered locally), real email, the retry run
itself, a real phone, a screen reader.

## Stage 5: production launch (18 December 2026)

Live at https://je27.vercel.app since 18 December 2026 (promoted about 02:00
UTC).

- GitHub: `main` is the default branch and the Vercel production branch;
  `stage-4-preview` is kept. The repository is connected to the Vercel project.
- Live deployment: `dpl_Ft77iTZqod1af7K4r2wDovBGEBS3`
  (je27-kvp6hk3fw-henry-f857.vercel.app), target Production, built from `main`
  at commit `e027e9c` with Production settings, staged with
  `vercel deploy --prod --skip-domain`, checked, then promoted with
  `vercel promote` (no rebuild).
- "Auto-assign Custom Production Domains" is OFF on the project. A push to
  `main` builds a staged Production deployment that is NOT live until someone
  promotes it: `npx vercel promote <deployment url> --scope henry-f857`.
- Production settings on Vercel: `DATABASE_URL` (Neon production branch, a
  different host from development), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASS`, `RSVP_NOTIFY_TO`, `RSVP_NOTIFICATIONS=send`, `CRON_SECRET`.
  No test-label or test-clock settings. Preview keeps the development
  database with notifications suppressed.
- Production database: empty before launch; the application created its
  tables (schema version 2). Nothing was copied from development.
- Preview and generated deployment addresses stay behind Vercel sign-in. The
  temporary Protection Bypass for Automation secret has been removed.

Checks before launch, on the staged build: `VERIFY_TARGET=production node
scripts/verify-preview.mjs <url>`, 38 of 38 passed (pages, maps, eight
photographs, phone layout, protection, cutoff, guessed tokens, request rate
limit). One reply named "[TEST] ZZ Verification" was created and edited through
the form: one record, revisions 1 and 2, both notices recorded as sent on the
first attempt, and Edward confirmed both arrived. After launch, in a signed-out
browser: the invitation and the open RSVP form load without sign-in, and the
kept test reply's edit link began with https://je27.vercel.app. The test reply
and its notices were then removed; production holds no replies.

Retry: missing and wrong secrets get 401. One manual run with the production
secret answered `ran: true, attempted: 0`. The schedule `0 13 * * *` (daily,
some time in the 13:00 UTC hour: 07:00 to 07:59 Calgary time, 14:00 to 14:59
Nigeria time) is registered on
the live deployment. No automatic scheduled run has been observed yet; the
first is due 18 December 2026 between 13:00 and 13:59 UTC. PENDING: record the
actual automatic run here (timestamp, deployment, HTTP result, outcome) once
it has been seen. A manual run does not count. Check it in Vercel
under Observability, Schedules, Cron Jobs, View Logs (user agent
`vercel-cron/1.0`).

Rollback: `npx vercel rollback https://je27-qzepsehab-henry-f857.vercel.app
--scope henry-f857` returns je27.vercel.app to the holding page
(`dpl_7KoNXAPBKpwYu4ZNY1E3UChMVvNa`). The Hobby plan can roll back only to the
previous production deployment. Rollback does not touch the production database
or settings; replies stay in Neon. To return to the application:
`npx vercel promote https://je27-kvp6hk3fw-henry-f857.vercel.app --scope
henry-f857`.

Local development: `.env.local` sets `RSVP_NOTIFICATIONS=suppress`, so a reply
submitted in a local review is saved to the development database and no email
is sent. Production sending is unaffected. The temporary `.env.production-db`
file was deleted after launch; the production connection lives only in Vercel
and Neon.

Not checked: the new-reply limit by burst on production (each would email
Edward; proven on the preview), a real phone, a screen reader, an automatic
scheduled retry run.

## Changes after launch (18 December 2026, at the couple's request)

- The letter that rises from the envelope now carries the couple's photograph
  (`gallery-embrace.jpg`, with a paper margin) in place of the "J&E" lettering.
  The wax seal keeps the monogram.
- The bride's mother's name is written "Dr Patricia Oghenekevwe Oru" (was in
  capitals), here and in `JE27-Confirmed-Content.md`.
- Phones (up to 40rem wide): the menu button is gone. The five section links
  sit in a bar fixed to the bottom of the screen, each under its own icon, with
  the section in view marked. Wide screens keep the links at the top.

## Design record

`design.md` at the project root is the locked design system. The approved
boards outrank Hallmark's defaults; the exceptions are listed there. Hallmark's
linter is expected to report 4 FAIL (gate 67, the boards' letterspaced
capitals, which Hallmark does not allow to be waived) and one rejected waiver
that is a per-folder reporting artefact. Its render tier and finish review have
not been run.

Points that differ from the boards or go beyond the confirmed content:

- "A love to celebrate. A forever to begin." comes from the approved board, not
  from the confirmed content file.
- The entrance shows Calgary, Alberta, Canada under the date; the church name
  appears in the formal invitation and The Wedding Day.
- The hero button is "Kindly RSVP" and leads to the RSVP section, which states
  that replies are not open yet.
- The reception name is written with a hyphen, as in the confirmed content.
