# Design: JE27, Jennifer & Edward

The locked system. Every Hallmark run reads this first and every section shares it.
Change it on purpose; the file is the rule.

**Order of authority:** the two approved boards (`JE27-01-Sealed-Invitation.png`,
`JE27-02-Revealed-Invitation.png`) come first, then `JE27-Confirmed-Content.md`
for every fact and word, then Hallmark's craft rules. Where Hallmark's defaults
disagree with the boards, the boards win and the exception is recorded below.
An approved visual is never changed only to satisfy the linter.

## System
- Genre: editorial
- Shape of the first page: Letter (a sealed envelope, then one centred sheet read top to bottom)
- Theme: custom (vibe: "olive envelope, champagne paper, engraved calm")
- Axes: light/roman-serif/warm · posture: committed (olive field, champagne paper)
- Idea: a sealed letter you open, then read down like stationery

## Tokens
`app/globals.css` `:root` is the source of truth. The roles:
```css
:root {
  --color-paper: oklch(97.3% 0.013 88);  --color-paper-2: oklch(94.6% 0.022 88);
  --color-stationery: oklch(88% 0.05 89);  --color-champagne: oklch(81.5% 0.062 87);
  --color-gold-rule: oklch(72% 0.075 84);
  --color-field: oklch(40% 0.05 121);  --color-field-2: oklch(34% 0.045 122);  --color-olive-soft: oklch(52% 0.066 120);
  --color-ink: oklch(30% 0.03 122);  --color-muted: oklch(44% 0.036 121);
  --color-on-field: oklch(90% 0.046 89);
  --color-accent: var(--color-field);  --color-accent-ink: oklch(95% 0.03 89);  --color-focus: oklch(46% 0.11 121);
  --font-display: "EB Garamond", Georgia, serif;  --font-body: var(--font-display);
  --text-caps: 0.875rem;  --track-label: 0.2em;  --track-date: 0.12em;  --track-control: 0.06em;
  --radius: 2px;  --control: 48px;
}
```
Official colours are champagne gold and olive green. The burgundy in the
photographs is photographic content, never a UI colour. The spacing scale, type
scale, easings and durations live beside these tokens.

## Lettering (from the boards)
- Names, the JE27 wordmark, the tagline and "English style": EB Garamond italic.
- Small labels ("The wedding of", "Together with their families", "Church Mass",
  "Calgary time", "Parents of the bride", "Dress code", "Tap the seal to open"):
  capitals, letterspaced 0.2em, 14px, never smaller.
- Dates: capitals, letterspaced 0.12em.
- Running text, addresses, form labels and navigation: sentence case.

## Surfaces
- Olive page ground; one champagne-paper sheet with a gold hairline frame.
- Sections part with a single gold hairline inside the gutters.
- Photographs: gold hairline, 5px paper mat, one soft shadow. Originals only;
  hero and story crops keep both faces, the Moments gallery never crops.
- Olive sprigs: one line drawing, reused small and sparingly.
- Maps keep Google's colours and attribution. No filter.

## Controls
- Primary: olive fill, champagne text · 2px radius · 48px
- Secondary: olive outline or champagne outline on olive · same radius and height
- Fields: 48px, 1px border, focus shown as an inset outline

## Motion
- Character: calm. One event, the opening: seal, flap, letter, fade, 1.6 s in all.
- Only `transform` and `opacity` move. Under reduced motion the page is revealed at once.

## Approved exceptions to Hallmark
| Gate | Hallmark default | What JE27 does, and why |
| --- | --- | --- |
| 54, 67 (Floor) | No tracked capitals on labels | Small labels and dates are letterspaced capitals, as on both approved boards. Hallmark does not allow a Floor gate to be waived, so `sloplint` reports these four rules as FAIL on every run. That result is expected and accepted. |
| 65 | No cream paper with a serif | The approved champagne and olive stationery. Waived in the stamp. |
| 6b | No centre-biased axis | A formal invitation is set centred on the boards. Waived in the stamp. |
| 80 | No drawn illustration | Restrained olive-branch line details are in the approved brief. Waived in the stamp. |
| 38ii | Roman display type | The boards set the wordmark and the couple's names in italic. Waived in the stamp. |
| F24 | A border or a shadow, not both | The revealed board frames photographs with a hairline, a mat and a soft shadow. Dismissed in the stamp. |
| 58 | About 80 words a screen | The love story is the couple's text, set verbatim (`copy: verbatim`). |

### Known linter inconsistency
`sloplint` builds one context per folder. `components/` holds only `.tsx` files,
so its context has no stylesheet, and the guard for the 38ii waiver
("`font-synthesis: none` is declared") cannot be re-derived there. The linter
therefore prints `WAIVER 38ii REJECTED` against `components/InvitationShell.tsx`
while accepting the same waiver for `app/globals.css`, where the rule and the
declaration both live. The declaration exists (`html { font-synthesis: none }`).
This is a reporting artefact, not a fault in the page; it would only disappear
by moving the components next to the stylesheet, which is not worth the churn.

Expected `sloplint app components --genre editorial` result while this file
stands: 4 FAIL (all gate 67, the approved lettering), 0 WARN, 1 waived,
1 dismissed, 1 rejected (the artefact above).

## Exports
`app/globals.css` in this project. Tailwind, DTCG or shadcn blocks on request.
