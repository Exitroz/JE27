# JE27 — approved development brief

Build the approved champagne-gold and olive-green wedding invitation for **Jennifer & Edward / JE27** in the existing GitHub repository, using **Hallmark** in Claude and hosting on **Vercel's default vercel.app address**.

The sealed-envelope and revealed-invitation design boards are approved. Do not revive the rejected wine-coloured design. Apply Hallmark's craft within the approved direction, not as permission to redesign it again.

## Authority and workflow

Read `JE27-Confirmed-Content.md` for the current event facts, parents' names, full verbatim story, verified venue map embeds and RSVP rules. It overrides older text in the motion prototype or reference site. Read `JE27-Implementation-Plan.md` for stages and checks. Start with `JE27-Claude-Prompt-01.md`; complete one stage per prompt, then return evidence for review.

Locate and read the **Hallmark design skill** in Claude before design implementation. If missing, report the missing skill and request its installation/location rather than silently substituting. Inspect the existing repository, stack, Vercel project and authorised services. Preserve unrelated work and suitable conventions. No custom website domain is needed.

## Approved concept

Reference experience: https://chamlea2027.chitodrmn.chatgpt.site/

The visitor receives a digital sealed envelope, taps the monogram wax seal, sees the upper flap open and the letter lift, and enters the invitation. Give JE27 its approved distinct look and use only its actual people, content and photographs.

Entrance: matte olive full-viewport backdrop; thin champagne rules; restrained olive-twig details; champagne folded envelope; olive wax seal embossed J&E; Jennifer & Edward; JE27; date; Calgary. Make the envelope a semantic button, with visible keyboard focus, Enter/Space support and a large mobile tap target. Include an accessible opening fallback. A short seal/flap/letter transition of roughly 1.2–1.8 seconds reveals the page. Avoid repeated activation, unlock scrolling and focus the page heading on completion. Honour reduced motion with immediate reveal. Provide a discreet replay control and usable content if animation/JavaScript fails.

Revealed page: warm champagne-paper surface with olive frame, elegant centred names and editorial rectangular photo arrangement. Use a large original full-length photo with a smaller offset close-up on desktop, and an intentional stacked layout on mobile. Do not return to the rejected left-text/right-arch layout.

## Working visual tokens

- Olive: #424B2E; secondary olive #667044 / #737C4B.
- Champagne-gold accent: #D6C29A; champagne stationery #E8D8B5.
- Warm paper: #FAF6ED; text #303526.
- Refined licensed serif display type, clear body/utility type, restrained paper detail and thin borders.
- Readable contrast, body at least 16px, task-critical dates/labels at least 14px, controls at least 44px high.

Exact digital shades can be tuned coherently to the approved visual boards; official colours remain champagne gold and olive green. Burgundy visible in the original dress is photographic content, not a UI colour.

## Page and content

1. Sealed entrance and reveal.
2. Hero: Jennifer & Edward, JE27, 10 April 2027, Calgary, Alberta, Canada, invitation and RSVP call to action.
3. Formal invitation with the exact supplied bride's and groom's parents' names.
4. **Our Love Story — A Love Beyond Borders**: full supplied text verbatim, including Chukwuebuka, with graceful paragraph spacing and a comfortable reading width.
5. The Day: Mass at Holy Name Catholic Church at 2:00 p.m., then reception at Quality Inn & Conference Centre Calgary - Macleod Trail at 4:00 p.m., both on 10 April 2027, Calgary time. Show each verified address/map/directions and English-style dress code.
6. Moments: original four photographs, responsive crops and appropriate loading.
7. Public RSVP with attendance counts, email notification and secure editing until the Calgary cutoff.
8. Contact edwardezeanaka@gmail.com and replay opening.

Navigation: Invitation, Our Story, The Day, Moments, RSVP. Hide nonfunctional links during partial stages. No traditional wedding, gift registry, accommodation or organiser dashboard. No invented times, reception venue or personal history. Event times and both venues are now confirmed in the content file. Do not invent a reception room/hall name or event duration.

## Maps and directions

Use the two exact user-supplied Google Maps links and verified iframe sources in `JE27-Confirmed-Content.md`. Ceremony: Holy Name Catholic Parish, 2223 34 St SW, Calgary, AB T3E 2W2, Canada, 2:00 p.m. Reception: Quality Inn & Conference Centre Calgary - Macleod Trail, 4206 Macleod Trl SE, Calgary, AB T2G 2R7, Canada, 4:00 p.m. Show Calgary time explicitly. Each event gets its address and **Get Directions** link with a responsive, accessible, lazy-loaded Google Maps embed. Keep attribution and link fallbacks. Do not add accommodation booking information merely because the reception is in a hotel. The invitation must not require guest location permission.

## RSVP implementation

Anyone with the website link can respond without an invitation code or guest account. Individuals and households can respond, with plus-ones and children allowed. Collect a respondent name, response type, accept/decline and integer adult/child counts; optional household name. Label counts so the respondent is included. Calculate total on the server; decline means zero. Keep the form small and avoid unrequested mandatory data.

Save each response in a private durable hosted data store. Return a private, unguessable edit link so the guest can copy/save and update the same record before closure. Do not expose a public guest list or name-based record lookup. Store the edit-secret hash server-side, protect secrets from logs/referrers, and validate create/update requests. Use appropriate anti-spam controls and submission idempotency. Editing or retrying must not create extra party records.

Email notification destination: **edwardezeanaka@gmail.com**, for both new and changed responses. The user's email choice is a website form with server email notification, not a mailto-only form. Include name, party type, attendance, adult/child/total counts and a clear new/updated marker. Preserve the record if notification fails, record delivery state and support safe retries without duplicate records or duplicate revision notifications. Display saved success only after persistence succeeds; do not claim Edward received an email without delivery evidence.

Inspect existing authorised email transport first. A recipient Gmail address is not automatically an authorised From identity for another provider. Keep sender credentials in server environment variables. Do not require a custom website domain or use test-only email transport as production. If transport is missing, state the concrete setup required; it does not block visual implementation.

Deadline: **9 January 2027 at 11:59 p.m. Calgary time**, using **America/Edmonton**. Keep the final minute open; reject new/edited responses at or after **10 January 2027 at 00:00:00 local time**. Use current timezone data, not a hardcoded UTC offset or visitor clock. Enforce on every server create/update, including forms opened before closure. The rest of the website remains available; closed RSVP shows contact email for enquiries. A scheduled job is not necessary merely to enforce this request-time rule.

The motion preview contains an explicitly nonfunctional RSVP demo. Replace it with this real flow during Stage 3. Mandatory guest accounts, guest confirmation emails and admin dashboards are not part of the agreed scope.

## Assets

- JE27-01-Sealed-Invitation.png and JE27-02-Revealed-Invitation.png: approved visual direction.
- JE27-Interactive-Design-Preview.html: opening/replay motion reference, with older demonstration content. Current content file is authoritative.
- assets/hero-full-length.jpg, assets/gallery-close-up.jpg, assets/gallery-cheek-kiss.jpg, assets/gallery-together.jpg: original source photos.

Use original JPGs for the website. Generated boards may stylise faces; never extract production people from the boards, replace identities, change clothes or stretch portraits. Optimise delivery and use responsive crops that retain faces.

## Checks and delivery

Follow the staged plan. Validate opening/replay, focus/keyboard/reduced motion, full story text and family names, 320/390/768/1440px layout, both maps/directions and confirmed times, exact counts, declines, persistence/reload, private editing, notification success/failure and deadline boundaries for create/update.

Vercel preview and production must have correct environment-specific database/email settings and absolute edit-link origins. Do not send real guest messages or write production records during unlabelled preview tests. Run relevant builds and focused checks; return screenshots, results and precise blockers. Use the existing repository and Vercel account. Stage 1 is local implementation only; preview deployment and final launch happen at their planned stages after review.
