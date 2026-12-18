import Image, { type StaticImageData } from "next/image";
import { InvitationShell, ReplayButton } from "@/components/InvitationShell";
import { OliveBranch } from "@/components/OliveBranch";
import { RsvpForm } from "@/components/RsvpForm";
import { SiteNav } from "@/components/SiteNav";
import { couple, events, families, invitation, navigation, rsvp, story, wedding } from "@/content/site";
import heroFullLength from "@/assets/hero-full-length.jpg";
import closeUp from "@/assets/gallery-close-up.jpg";
import together from "@/assets/gallery-together.jpg";
import cheekKiss from "@/assets/gallery-cheek-kiss.jpg";
import gaze from "@/assets/gallery-gaze.jpg";
import ring from "@/assets/gallery-ring.jpg";
import proposal from "@/assets/gallery-proposal.jpg";
import embrace from "@/assets/gallery-embrace.jpg";

const ALT = {
  fullLength: `${couple.spoken} embracing in front of a heart of white roses, candles and petals around them.`,
  closeUp: `${couple.spoken} sharing a kiss, her engagement ring on the hand resting on his chest.`,
  together: `${couple.spoken} smiling cheek to cheek outdoors on a sunny day.`,
  cheekKiss: `${couple.groom} kissing ${couple.bride} on the cheek as she smiles at the camera.`,
  gaze: `${couple.spoken} smiling at each other, her hand with the engagement ring resting on his shoulder.`,
  ring: `${couple.bride}'s hands, engagement ring showing, cradling the back of ${couple.groom}'s head.`,
  proposal: `In black and white, ${couple.spoken} embracing beside a heart of roses and a sign that reads "Will you marry me?"`,
  embrace: `${couple.spoken} holding each other and smiling in front of the heart of white roses.`,
};

/**
 * The eight originals, uncropped: each frame takes its photograph's own
 * proportions, and the rows justify themselves at every width.
 */
const moments: Array<{ src: StaticImageData; alt: string }> = [
  { src: heroFullLength, alt: ALT.fullLength },
  { src: embrace, alt: ALT.embrace },
  { src: gaze, alt: ALT.gaze },
  { src: closeUp, alt: ALT.closeUp },
  { src: ring, alt: ALT.ring },
  { src: proposal, alt: ALT.proposal },
  { src: together, alt: ALT.together },
  { src: cheekKiss, alt: ALT.cheekKiss },
];

type Venue = (typeof events)[keyof typeof events];

function EventCard({ event }: { event: Venue }) {
  const [street, ...rest] = event.address.split(", ");
  return (
    <article className="event">
      <p className="label">{event.kind}</p>
      <p className="event-time">
        <time dateTime={event.isoLocalStart}>{event.time}</time>
        <span className="label">{wedding.timeZoneLabel}</span>
      </p>
      <h3 className="event-venue">{event.name}</h3>
      <address className="event-address">
        {street},<br />
        {rest.join(", ")}
      </address>
      <div className="map">
        <p className="map-fallback">
          If the map does not appear, the address above and the directions button below still work.
        </p>
        <iframe
          src={event.embedUrl}
          title={`Google map of ${event.name}, ${event.address}`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>
      <a
        className="button button-outline"
        href={event.directionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Get Directions to ${event.name} (opens Google Maps)`}
      >
        Get Directions
      </a>
    </article>
  );
}

export default function Home() {
  const links = navigation.filter((item) => item.ready);
  const [lead, ...rest] = story.paragraphs;

  return (
    <InvitationShell>
      <div className="sheet">
        <header className="masthead">
          <a className="wordmark" href="#top" aria-label={`${couple.brand}, back to the top`}>
            {couple.brand}
          </a>
          <SiteNav links={links} />
        </header>

        <main id="top">
          <section className="hero" aria-labelledby="page-title">
            <OliveBranch className="hero-sprig hero-sprig-a" />
            <OliveBranch className="hero-sprig hero-sprig-b" />

            <p className="hero-lead label">
              <span>{invitation.opening}</span>
            </p>
            <h1 id="page-title" className="hero-names" tabIndex={-1}>
              <span>{couple.bride} &amp;</span> <span>{couple.groom}</span>
            </h1>
            <p className="hero-tagline">{invitation.tagline}</p>

            <div className="hero-photos">
              <figure className="photo photo-main">
                <Image
                  src={heroFullLength}
                  alt={ALT.fullLength}
                  sizes="(max-width: 40rem) 92vw, 36rem"
                  placeholder="blur"
                  priority
                />
              </figure>
              <figure className="photo photo-inset">
                <Image
                  src={closeUp}
                  alt={ALT.closeUp}
                  sizes="(max-width: 40rem) 56vw, 20rem"
                  placeholder="blur"
                  priority
                />
              </figure>
            </div>

            <p className="hero-date date-caps">
              <time dateTime={wedding.isoDate}>{wedding.displayDate}</time>
            </p>
            <p className="hero-place">{wedding.city}</p>
            <a className="button" href="#rsvp">
              Kindly RSVP
            </a>
            <p className="hero-respond">Please respond by {rsvp.displayDeadlineDate}</p>
          </section>

          <section id="invitation" className="invitation" aria-labelledby="invitation-title">
            <p className="label">{invitation.opening}</p>

            <div className="families">
              {[families.bride, families.groom].map((family) => (
                <figure className="family" key={family.label}>
                  <ul>
                    {family.parents.map((parent) => (
                      <li key={parent}>{parent}</li>
                    ))}
                  </ul>
                  <figcaption className="label">{family.label}</figcaption>
                </figure>
              ))}
            </div>

            <p className="invitation-request">{invitation.request}</p>
            <h2 id="invitation-title" className="invitation-names">
              {couple.spoken}
            </h2>

            <div className="invitation-when">
              <p className="invitation-date date-caps">
                <time dateTime={wedding.isoDate}>{wedding.displayDate}</time>
              </p>
              <p>{events.ceremony.name}</p>
              <p>{wedding.city}</p>
            </div>
          </section>

          <section id="story" className="story" aria-labelledby="story-title">
            <div className="story-head">
              <h2 id="story-title">
                {story.title}
                <span className="story-subtitle">{story.subtitle}</span>
              </h2>
              <figure className="photo story-photo">
                <Image
                  src={together}
                  alt={ALT.together}
                  sizes="(max-width: 60rem) 70vw, 22rem"
                  placeholder="blur"
                />
              </figure>
            </div>

            <div className="story-text">
              <p className="story-lead">{lead}</p>
              {rest.map((paragraph) => (
                <p key={paragraph.slice(0, 24)}>{paragraph}</p>
              ))}
              <OliveBranch className="story-sprig" />
            </div>
          </section>

          <section id="the-day" className="day" aria-labelledby="day-title">
            <header className="section-head">
              <h2 id="day-title">The Wedding Day</h2>
              <p className="day-date date-caps">
                <time dateTime={wedding.isoDate}>{wedding.displayDateLong}</time>
              </p>
              <p className="section-note">Both times are {wedding.timeZoneLabel}.</p>
            </header>

            <div className="events">
              <EventCard event={events.ceremony} />
              <EventCard event={events.reception} />
            </div>

            <div className="dress">
              <p className="label">Dress code</p>
              <p className="dress-style">{wedding.dressCode}</p>
            </div>
          </section>

          <section id="moments" className="moments" aria-labelledby="moments-title">
            <header className="section-head">
              <h2 id="moments-title">Moments</h2>
            </header>
            <div className="moments-grid">
              {moments.map((photo) => {
                const ratio = photo.src.width / photo.src.height;
                return (
                  <figure
                    className="photo moment"
                    key={photo.src.src}
                    style={{ "--ar": ratio.toFixed(4) } as React.CSSProperties}
                  >
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      sizes={
                        ratio > 1
                          ? "(max-width: 40rem) 92vw, 36rem"
                          : "(max-width: 40rem) 60vw, 20rem"
                      }
                      placeholder="blur"
                      loading="lazy"
                    />
                  </figure>
                );
              })}
            </div>
          </section>

          <section id="rsvp" className="rsvp" aria-labelledby="rsvp-title">
            <header className="section-head">
              <h2 id="rsvp-title">Kindly RSVP</h2>
              <p className="section-note">Please respond by {rsvp.displayDeadline}.</p>
            </header>

            <div className="rsvp-body">
              <p className="rsvp-intro">
                Reply for yourself or for your household. Plus-ones and children are welcome; count everyone once.
              </p>
              <noscript>
                <p className="rsvp-notice">
                  The reply form needs JavaScript. If it is switched off, please send your reply to{" "}
                  <a href={`mailto:${wedding.contactEmail}`}>{wedding.contactEmail}</a>.
                </p>
              </noscript>
              <RsvpForm />
            </div>
          </section>
        </main>

        <footer id="contact" className="colophon">
          <p className="colophon-names">{couple.display}</p>
          <p className="date-caps">
            {couple.brand}, {wedding.displayDate}
          </p>
          <p className="colophon-contact">
            Questions about the day? Write to{" "}
            <a href={`mailto:${wedding.contactEmail}`}>{wedding.contactEmail}</a>
          </p>
          <ReplayButton className="button button-quiet" />
        </footer>
      </div>
    </InvitationShell>
  );
}
