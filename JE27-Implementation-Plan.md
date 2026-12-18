# JE27 — implementation plan

## Working method

Build in the existing GitHub repository using Claude, with Vercel hosting on its default address. Use the **Hallmark** design skill. The approved envelope/reveal boards establish the visual direction; Hallmark should refine execution within that direction. The confirmed-content file controls the real details, story, map and RSVP rules.

Work one stage at a time. Henry reviews the result and shares Claude's summary/screenshots before the next stage prompt. Do not refactor unrelated code or add features outside this plan. Do not replace the project with ChatGPT Sites hosting.

## Stages

| Stage | Work | Completion evidence |
| --- | --- | --- |
| 1. Foundation and opening | Inspect repository, load Hallmark, establish the approved colour/type system, build the envelope/reveal, hero, formal invitation with parents and full love story | Running local page; mobile/desktop screenshots; opening/replay and keyboard/reduced-motion checks; build result |
| 2. Complete the guest page | The Day (2 p.m. Mass + 4 p.m. reception), both verified venue maps/directions, English-style dress code, Moments gallery, contact and RSVP presentation | Complete responsive page; correct map destination; original photos; correct confirmed times and separate venue destinations |
| 3. Working RSVP | Public website form, individual/household attendance, adult/child totals, private durable records and secure update links, notifications to Edward, cutoff for creates/edits | Saved/reloaded and edited test response; exact totals; no duplicate record after edit/retry; decline and deadline-boundary tests; verified email configuration and test result |
| 4. Vercel preview | Connect the existing repository/project, configure storage and email secrets in the appropriate environment, deploy a preview on a default Vercel URL | Working preview, production build, correct absolute edit links, successful persistence after deployment, notification check |
| 5. Final verification and launch | Review the real phone/desktop experience, test RSVP failures/privacy and cutoff, publish the reviewed version to the default production Vercel URL | Final URL and concise launch checklist and verified event details |

## Page order

1. Sealed invitation entrance.
2. Revealed hero: Jennifer & Edward; JE27; 10 April 2027; Calgary.
3. Formal family invitation, using supplied parents' names.
4. **Our Love Story — A Love Beyond Borders**, verbatim with readable paragraphs.
5. The Day: 2 p.m. Mass at Holy Name Catholic Church and 4 p.m. reception at Quality Inn & Conference Centre Calgary - Macleod Trail, each with its verified map and Get Directions link; English-style dress code. Both times are Calgary time.
6. Moments gallery.
7. RSVP form with its Calgary deadline and private editing flow.
8. Contact and opening replay.

No traditional ceremony, gift registry or accommodation section. No guest accounts or organiser dashboard were requested.

## Technical decisions

- Preserve a suitable existing stack. If the repository is empty, propose a small Vercel-compatible stack (for example Next.js and TypeScript) and use compatible current dependencies rather than a heavyweight scaffold.
- Store event details and the story in one clear content/config source. Keep the original JPGs as photo assets and optimise the rendered variants.
- Use a small hosted database for RSVP records; do not use Vercel function memory, local JSON or a local SQLite file as durable production storage.
- Use server-side email delivery to Edward's Gmail address. Inspect existing authorised email configuration first. The Gmail address is the recipient; it is not automatically a valid sender identity for a third-party email service.
- No custom website domain purchase is needed. If a proposed email provider requires a sender domain, do not demand one for this project: first determine whether an existing authorised sender or authenticated email-account route is available. Do not rely on a provider's test-only sender as a production transport.
- Return a copyable private edit link after saving. This avoids guest accounts and unrequested mandatory guest confirmation emails. Explain that guests must retain the link. Do not put edit secrets in notification logs or public assets.
- Keep notification failures separate from RSVP saves: preserve the response, record notification failure, and provide a safe retry path without creating duplicate responses or sending duplicate update notifications.
- Apply appropriate server validation and anti-spam/rate controls to the public endpoint. Do not expose RSVP records publicly or let a caller change a record with only its name/ID.
- Use `America/Edmonton` for the cutoff, keeping 9 January 2027 open through its final minute and closing at 10 January local midnight. Test with an injected server clock. No cron job is needed merely to close the form: compare the request time on the server.

## Acceptance checks

- Approved olive/champagne entrance and revealed layout; actual couple photos and exactly supplied story/parents' spelling.
- Entrance works by tap, click and keyboard; replay works; no scroll trap; reduced motion and failure fallback leave content usable.
- Readable story and navigation on 320/390/768/1440px widths; no horizontal overflow or face clipping.
- Church embed/directions open the parish at 2223 34 St SW; reception embed/directions open Quality Inn at 4206 Macleod Trl SE. Each map/address/link remains usable when its iframe cannot load. Show 2 p.m. Mass and 4 p.m. reception, Calgary time.
- Individual and household responses; plus-ones/children included exactly once; total clearly includes the respondent; decline totals zero.
- Create, refresh, edit, repeated-submit and notification-error scenarios; one record is updated and no other party's record is exposed.
- Creates/edits accepted just before local midnight and rejected at/after it; also reject an old open form submitted after cutoff. UI and server use the same timezone-aware rule.
- Vercel preview/production URLs and secrets are environment-specific. Preview tests must not silently send real guest notifications or write into production records.
- Before final launch, verify the confirmed 2 p.m. church / 4 p.m. reception schedule and both map destinations. Do not invent a reception room name or event duration.

## Current setup dependencies

The GitHub repository URL/checkout, Vercel project, Hallmark installation and existing storage/email configuration will be inspected by Claude in Stage 1. Do not ask Henry for credentials in chat or print secrets. If Hallmark is absent, report that exact blocker. Other missing credentials do not prevent the visual stages.

## Technical reference

Vercel documents that function files in `/tmp` belong to an instance and do not persist when it stops; its docs recommend a hosted data store for persistent data: https://vercel.com/docs/functions/runtimes#file-system-support
