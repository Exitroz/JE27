# JE27 — approved design direction

The champagne-gold and olive-green sealed-envelope design is approved. Keep the two supplied visual boards as the design target, and use Hallmark in Claude to refine the implementation within that direction.

The core experience is arrival at a personalised sealed invitation, tapping its J&E wax seal, opening the envelope and revealing the wedding page. The page uses centred invitation typography, real photographs and warm champagne stationery framed with olive.

The existing HTML preview demonstrates opening/replay. Its placeholder/demo copy is older than the confirmed-content file, and its RSVP does not save or send anything. Use `JE27-Confirmed-Content.md` for all current content and rules.

New confirmed content includes the parents' names, full love story, Calgary church address/map, 2 p.m. Mass and 4 p.m. same-day reception, both verified venue maps, English-style dress code, public individual/household RSVP, plus-ones/children, notifications to Edward and the exact Calgary deadline. No gifts, accommodation or traditional ceremony.

Implementation is staged in `JE27-Implementation-Plan.md`. Begin with `JE27-Claude-Prompt-01.md`. Hosting is Vercel on its default address, using the existing GitHub repository. No ChatGPT Sites deployment is part of this handoff.

Photographic identities come from the original JPG files, not the generated boards. Specific working shades remain in the main development brief.
