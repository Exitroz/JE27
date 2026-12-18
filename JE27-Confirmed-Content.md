# JE27 — confirmed content and decisions

This file is authoritative for event details and scope. The champagne-gold/olive-green sealed-envelope design is approved. Earlier statements that the story, location, hosts, RSVP method or cutoff are undecided are superseded.

## Identity and hosting

- Display names: Jennifer & Edward.
- Brand: JE27.
- Keep Chukwuebuka exactly as written in the first-person story below.
- Official colours: champagne gold and olive green.
- Use the approved design boards and the original four JPG photographs in this package.
- Claude must load and apply the **Hallmark** design skill in its own environment. Locate/read it first. If unavailable, report the missing skill and ask for its installation/location; do not silently claim to have used it or substitute another skill.
- Existing GitHub repository and Vercel account. Use the existing project/repository. Deploy to a default Vercel `vercel.app` address; no custom domain is required. Inspect existing stack/configuration before choosing tooling.

## Event details

| Item | Confirmed information |
| --- | --- |
| Wedding date | 10 April 2027 |
| Wedding city | Calgary, Alberta, Canada |
| Ceremony name for invitation | Holy Name Catholic Church |
| Google Maps listing name | Holy Name Catholic Parish |
| Church address | 2223 34 St SW, Calgary, AB T3E 2W2, Canada |
| Church Mass | 2:00 p.m. Calgary time |
| Reception | Same day, 10 April 2027 |
| Reception time | 4:00 p.m. Calgary time |
| Reception venue | Quality Inn & Conference Centre Calgary - Macleod Trail |
| Reception address | 4206 Macleod Trl SE, Calgary, AB T2G 2R7, Canada |
| Traditional ceremony | None |
| Dress code | English style |
| Gift registry | None |
| Accommodation section | None |
| Contact | edwardezeanaka@gmail.com |

## Parents' names — preserve spelling

Bride's parents:

- Engr Sylvester Oghenemurokor Oru
- Dr Patricia OGHENEKEVWE Oru

Groom's parents:

- Surv Ejiofor Edward Ezeanaka
- Mrs Ifeoma Grace Ezeanaka

Do not add unprovided titles, initials or surnames. Arrange the two families respectfully in the formal invitation. The concise invitation can say that these families joyfully invite guests to celebrate the marriage of Jennifer and Edward.

## Church map

User-supplied link, verified in Google Maps:

https://maps.app.goo.gl/cGBn1zMKVjz3tXQ57?g_st=aw

Use that exact link for a visible **Get Directions** button. It opens the confirmed church destination; guests can select their own travel origin in Maps.

Google Maps' Share > Embed a map supplied this iframe source for the same church:

```text
https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2509.053863082657!2d-114.1372835!3d51.0336259!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x53716e26992da1f9%3A0xa7bccdafe4f2f659!2sHoly%20Name%20Catholic%20Parish!5e0!3m2!1sen!2sng!4v1797549005712!5m2!1sen!2sng
```

Implement as a responsive, labelled, lazy-loaded iframe with a useful height and a textual address plus directions fallback. Preserve Google attribution. Keep map styles within the page frame; do not apply an olive filter to map labels. If an embed cannot load, the address and directions link must remain usable. This is the ceremony map only. No location permission or tracking is required to read the invitation.

## Reception map

The reception is on **10 April 2027 at 4:00 p.m. Calgary time**, following the **2:00 p.m. church Mass**. Display all schedule times with a clear Calgary-time label; use America/Edmonton for time calculations.

Verified destination: **Quality Inn & Conference Centre Calgary - Macleod Trail**, **4206 Macleod Trl SE, Calgary, AB T2G 2R7, Canada**. This is the reception location only; do not add a hotel/accommodation booking section or hotel rates.

User-supplied directions link:

https://maps.app.goo.gl/ovFVtttpzSNqL4a76?g_st=aw

Verified Google Maps Share > Embed a map iframe source:

```text
https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2509.977744496185!2d-114.06380999999999!3d51.01656!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x53717041f45469bd%3A0x15b15fb5d7fe5f31!2sQuality%20Inn%20%26%20Conference%20Centre%20Calgary%20-%20Macleod%20Trail!5e0!3m2!1sen!2sng!4v1797549272130!5m2!1sen!2sng
```

Give each event its own appropriately labelled map/address/Get Directions control. On mobile, stack the events cleanly; lazy-load the map iframes. Use the provided Google embeds rather than guessing place IDs, coordinates or alternate venue branches. No reception room/hall name has been supplied; do not invent one.

## RSVP rules

- Anyone with the website link can respond. No invitation code or guest account.
- RSVP through a website form; notify **edwardezeanaka@gmail.com** by email on new responses and updates. This implements the user's email choice together with their exact-count and editing requirements.
- Individuals and households can respond. Plus-ones and children are welcome.
- Show adult and child counts; the adult count includes the person completing the form when they are an adult. Clearly display **Total attending, including you**. Do not add a separate ambiguous 'guests coming with you' total that could double-count the respondent.
- Ask for the guest/respondent's name and whether the response is individual or household. A household can provide a household name. Keep additional fields minimal.
- Declines have total attendance zero; do not require attendance counts for a decline.
- A small durable, private server-side RSVP record supports edits. Email is the notification destination, not a substitute for saving the current response.
- Return a private, unguessable edit link on successful submission, and let guests copy/save it. No public lookup by a guest name. Store only a hash of the edit secret on the server. Do not introduce mandatory guest email collection or guest confirmation emails without a reason/decision; the copyable edit link satisfies the agreed editing flow.
- Update the same response record, not a second RSVP. Include old/new party counts or a clear revision in Edward's update notification.
- Display deadline: **9 January 2027, 11:59 p.m. Calgary time**.
- Timezone: **America/Edmonton**. Interpret the final minute of 9 January as open. Reject new submissions and changes at/after **10 January 2027, 00:00:00 in America/Edmonton**. Use timezone-aware conversion; never assume a fixed UTC offset or the visitor's local timezone.
- Server must enforce the deadline for both creating and updating, even if a guest loaded the form before it closed. The website, story, gallery and map stay available afterwards.
- Once closed, show a helpful message and the approved contact email for enquiries. No self-service edits after the cutoff.

## Our Love Story — A Love Beyond Borders

Use the following text verbatim. Preserve its paragraph breaks, first-person voice, faith references and the name Chukwuebuka. Do not invent travel locations or rewrite the relationship history.

It all began on Instagram in May 2025 with a simple message: “Hi, it's Chukwuebuka here.”

Before I knew it, Jennifer was asking me so many questions that I felt like I was interviewing for a managerial position! But somewhere between those questions and our endless conversations, I discovered a woman who knew exactly what she wanted, whose honesty was refreshing and whose heart was beautiful. With Jennifer, there was no pretending, and I fell in love with her for exactly who she was.

Our story came with its own share of challenges. Distance, unexpected circumstances and closed borders stood between us. There were moments when it seemed as though every door had closed, but God was quietly writing a different story for us.

Just when we thought all hope was lost, we found a little place where our two worlds could meet. For a moment, borders didn't matter, distance disappeared, and we could finally be in each other's arms. What once seemed impossible became possible, and in His perfect timing, God made a way for us to be together.

Looking back, I wouldn't change a thing. Every moment of waiting, every prayer and every obstacle made our story even more precious.

If I have ever been uncertain about anything in life, one thing I am certain of is Jennifer. She is my better half, my soulmate, my answered prayer, my everything. In finding her, I found a love that feels like home.

And now, with Christ at the centre of our relationship, we look forward to a lifetime of waking up beside each other, growing together and never having to count the days until we meet again.

Our story began with a simple hello, and by God's grace, it will continue into forever.
