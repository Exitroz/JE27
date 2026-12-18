"use client";

import { useEffect, useState, type ReactNode } from "react";

type NavLink = { label: string; href: string };

/** One simple line icon per section, shown only in the phone bar. */
const ICONS: Record<string, ReactNode> = {
  "#invitation": (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 7.5 12 13.5l8.5-6" />
    </>
  ),
  "#story": <path d="M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z" />,
  "#the-day": (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M12 17.200s-2.6-1.5-2.6-3.300a1.4 1.4 0 0 1 2.6-.7 1.4 1.4 0 0 1 2.6.700c0 1.8-2.6 3.3-2.6 3.300Z" />
    </>
  ),
  "#moments": (
    <>
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  "#rsvp": (
    <>
      <path d="m4 20 1-4L16.5 4.500a2.1 2.1 0 0 1 3 3L8 19l-4 1Z" />
      <path d="m14.5 6.5 3 3" />
    </>
  ),
};

/**
 * Section links. Inline at the top on wide screens; on phones a fixed bar along
 * the bottom, each link under its icon, with the section in view marked.
 * Without scripting the links still work; only the marker is missing.
 */
export function SiteNav({ links }: { links: readonly NavLink[] }) {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const hrefs = links.map((item) => item.href);
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.4;
      let current = hrefs[0] ?? null;
      for (const href of hrefs) {
        const section = document.getElementById(href.slice(1));
        if (section && section.getBoundingClientRect().top <= line) current = href;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [links]);

  return (
    <nav className="site-nav" aria-label="Invitation sections">
      <ul className="nav-links">
        {links.map((item) => (
          <li key={item.href}>
            <a href={item.href} aria-current={active === item.href ? "location" : undefined}>
              <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                {ICONS[item.href]}
              </svg>
              <span>{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
