/**
 * JE27: the single source for names, event details and the love story.
 *
 * Authority: JE27-Confirmed-Content.md. Change a fact there first, then here.
 * Nothing in this file is invented; where a detail was not supplied
 * (a reception room name, an event duration) it is deliberately absent.
 */

export const couple = {
  bride: "Jennifer",
  groom: "Edward",
  display: "Jennifer & Edward",
  spoken: "Jennifer and Edward",
  brand: "JE27",
  monogram: "J&E",
} as const;

export const wedding = {
  /** ISO calendar date in the event's own timezone. */
  isoDate: "2027-04-10",
  displayDate: "10 April 2027",
  displayDateLong: "Saturday, 10 April 2027",
  city: "Calgary, Alberta, Canada",
  timeZone: "America/Edmonton",
  timeZoneLabel: "Calgary time",
  dressCode: "English style",
  contactEmail: "edwardezeanaka@gmail.com",
} as const;

/** Spelling and capitalisation exactly as supplied. No titles added or removed. */
export const families = {
  bride: {
    label: "Parents of the bride",
    parents: ["Engr Sylvester Oghenemurokor Oru", "Dr Patricia Oghenekevwe Oru"],
  },
  groom: {
    label: "Parents of the groom",
    parents: ["Surv Ejiofor Edward Ezeanaka", "Mrs Ifeoma Grace Ezeanaka"],
  },
} as const;

export const invitation = {
  opening: "Together with their families",
  /** From the approved revealed-invitation board. */
  tagline: "A love to celebrate. A forever to begin.",
  request: "joyfully invite you to celebrate the marriage of",
} as const;

export const events = {
  ceremony: {
    kind: "Church Mass",
    name: "Holy Name Catholic Church",
    mapsListingName: "Holy Name Catholic Parish",
    address: "2223 34 St SW, Calgary, AB T3E 2W2, Canada",
    time: "2:00 p.m.",
    isoLocalStart: "2027-04-10T14:00",
    directionsUrl: "https://maps.app.goo.gl/cGBn1zMKVjz3tXQ57?g_st=aw",
    embedUrl:
      "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2509.053863082657!2d-114.1372835!3d51.0336259!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x53716e26992da1f9%3A0xa7bccdafe4f2f659!2sHoly%20Name%20Catholic%20Parish!5e0!3m2!1sen!2sng!4v1797549005712!5m2!1sen!2sng",
  },
  reception: {
    kind: "Reception",
    name: "Quality Inn & Conference Centre Calgary - Macleod Trail",
    address: "4206 Macleod Trl SE, Calgary, AB T2G 2R7, Canada",
    time: "4:00 p.m.",
    isoLocalStart: "2027-04-10T16:00",
    directionsUrl: "https://maps.app.goo.gl/ovFVtttpzSNqL4a76?g_st=aw",
    embedUrl:
      "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2509.977744496185!2d-114.06380999999999!3d51.01656!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x53717041f45469bd%3A0x15b15fb5d7fe5f31!2sQuality%20Inn%20%26%20Conference%20Centre%20Calgary%20-%20Macleod%20Trail!5e0!3m2!1sen!2sng!4v1797549272130!5m2!1sen!2sng",
  },
} as const;

/** Stage 3 reads these. The server enforces the cutoff, never the visitor's clock. */
export const rsvp = {
  displayDeadline: "9 January 2027, 11:59 p.m. Calgary time",
  displayDeadlineDate: "9 January 2027",
  /** First instant at which creates and edits are rejected, local to timeZone. */
  closesAtLocal: "2027-01-10T00:00:00",
  /**
   * The same instant in UTC, confirmed: Alberta keeps UTC-6 all year, so local
   * midnight on 10 January 2027 is 06:00 UTC.
   */
  closesAtUtc: "2027-01-10T06:00:00.000Z",
  timeZone: "America/Edmonton",
  notifyEmail: "edwardezeanaka@gmail.com",
} as const;

/**
 * Navigation in its agreed order. A link renders only once its section works,
 * so partial stages never show a dead link.
 */
export const navigation = [
  { label: "Invitation", href: "#invitation", ready: true },
  { label: "Our Story", href: "#story", ready: true },
  { label: "The Day", href: "#the-day", ready: true },
  { label: "Moments", href: "#moments", ready: true },
  { label: "RSVP", href: "#rsvp", ready: true },
] as const;

/** Verbatim from JE27-Confirmed-Content.md. scripts/check-content.mjs compares the two. */
export const story = {
  title: "Our Love Story",
  subtitle: "A Love Beyond Borders",
  paragraphs: [
    "It all began on Instagram in May 2025 with a simple message: “Hi, it's Chukwuebuka here.”",
    "Before I knew it, Jennifer was asking me so many questions that I felt like I was interviewing for a managerial position! But somewhere between those questions and our endless conversations, I discovered a woman who knew exactly what she wanted, whose honesty was refreshing and whose heart was beautiful. With Jennifer, there was no pretending, and I fell in love with her for exactly who she was.",
    "Our story came with its own share of challenges. Distance, unexpected circumstances and closed borders stood between us. There were moments when it seemed as though every door had closed, but God was quietly writing a different story for us.",
    "Just when we thought all hope was lost, we found a little place where our two worlds could meet. For a moment, borders didn't matter, distance disappeared, and we could finally be in each other's arms. What once seemed impossible became possible, and in His perfect timing, God made a way for us to be together.",
    "Looking back, I wouldn't change a thing. Every moment of waiting, every prayer and every obstacle made our story even more precious.",
    "If I have ever been uncertain about anything in life, one thing I am certain of is Jennifer. She is my better half, my soulmate, my answered prayer, my everything. In finding her, I found a love that feels like home.",
    "And now, with Christ at the centre of our relationship, we look forward to a lifetime of waking up beside each other, growing together and never having to count the days until we meet again.",
    "Our story began with a simple hello, and by God's grace, it will continue into forever.",
  ],
} as const;
