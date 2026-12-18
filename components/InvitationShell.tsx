"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import Image from "next/image";
import embrace from "@/assets/gallery-embrace.jpg";
import { couple, wedding } from "@/content/site";
import { OliveBranch } from "./OliveBranch";

type Phase = "sealed" | "opening" | "open";

/** Seal, flap, letter and fade together. Keep in step with the delays in globals.css. */
const OPENING_MS = 1600;
const PAGE_TITLE_ID = "page-title";

const ReplayContext = createContext<() => void>(() => {});

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function InvitationShell({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("sealed");
  const [mounted, setMounted] = useState(false);
  const phaseRef = useRef<Phase>("sealed");
  const timer = useRef<number | undefined>(undefined);
  const envelopeRef = useRef<HTMLButtonElement>(null);
  const focusEnvelopeNext = useRef(false);

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // First paint with scripting: take over from the CSS-only fallback, and let a
  // deep link (for example #story) skip the entrance instead of trapping it.
  useIsomorphicLayoutEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    // A private RSVP edit link (#edit=...) goes straight to the invitation too.
    if (id && (id.startsWith("edit=") || document.getElementById(id))) go("open");
    document.documentElement.classList.add("js");
    setMounted(true);
    return () => window.clearTimeout(timer.current);
  }, [go]);

  // Scroll is locked only while the envelope covers the page.
  useIsomorphicLayoutEffect(() => {
    if (!mounted) return;
    document.documentElement.classList.toggle("is-sealed", phase !== "open");
    return () => document.documentElement.classList.remove("is-sealed");
  }, [mounted, phase]);

  useEffect(() => {
    if (phase === "sealed" && focusEnvelopeNext.current) {
      focusEnvelopeNext.current = false;
      envelopeRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  const finish = useCallback(() => {
    go("open");
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    // Wait one frame so the page is no longer inert before it takes focus.
    window.requestAnimationFrame(() => {
      document.getElementById(PAGE_TITLE_ID)?.focus({ preventScroll: true });
    });
  }, [go]);

  const open = useCallback(() => {
    if (phaseRef.current !== "sealed") return; // one activation only
    if (prefersReducedMotion()) {
      finish();
      return;
    }
    go("opening");
    timer.current = window.setTimeout(finish, OPENING_MS);
  }, [finish, go]);

  const replay = useCallback(() => {
    window.clearTimeout(timer.current);
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    focusEnvelopeNext.current = true;
    go("sealed");
  }, [go]);

  const onFallbackClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    open();
  };

  const busy = phase !== "sealed";

  return (
    <ReplayContext.Provider value={replay}>
      <section
        className="entrance"
        aria-label="Sealed wedding invitation"
        data-phase={phase}
        hidden={phase === "open"}
      >
        <OliveBranch className="entrance-sprig entrance-sprig-a" />
        <OliveBranch className="entrance-sprig entrance-sprig-b" />

        <div className="entrance-card">
          <p className="entrance-lead">The wedding of</p>
          <h1 className="entrance-names">
            <span>{couple.bride} &amp;</span> <span>{couple.groom}</span>
          </h1>
          <p className="entrance-brand">
            <span>{couple.brand}</span>
          </p>

          <button
            ref={envelopeRef}
            type="button"
            className="envelope"
            onClick={open}
            aria-disabled={busy || undefined}
            aria-label={`Open the wedding invitation from ${couple.spoken}`}
          >
            <span className="envelope-back" />
            <span className="envelope-letter">
              <Image
                className="envelope-photo"
                src={embrace}
                alt=""
                sizes="(max-width: 40rem) 84vw, 540px"
                priority
              />
            </span>
            <span className="envelope-front">
              <svg viewBox="0 0 600 352" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <polygon className="envelope-pocket" points="0,0 300,200 600,0 600,352 0,352" />
                <path className="envelope-fold" d="M0 352L272 182M600 352L328 182" />
              </svg>
              <OliveBranch className="envelope-sprig" />
            </span>
            <span className="envelope-flap">
              <svg viewBox="0 0 600 212" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <polygon className="envelope-flap-shade" points="0,0 600,0 300,212" />
                <polygon className="envelope-flap-face" points="0,0 600,0 300,206" />
              </svg>
            </span>
            <span className="envelope-seal">
              <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                <g className="seal-wax">
                  {Array.from({ length: 16 }, (_, i) => {
                    const a = (i / 16) * Math.PI * 2;
                    const r = i % 3 ? 42 : 44;
                    return (
                      <circle
                        key={i}
                        cx={(60 + Math.cos(a) * r).toFixed(2)}
                        cy={(60 + Math.sin(a) * r).toFixed(2)}
                        r={i % 2 ? 11 : 12.5}
                      />
                    );
                  })}
                  <circle cx="60" cy="60" r="48" />
                </g>
                <circle className="seal-ring" cx="60" cy="60" r="38" />
                <text className="seal-mark" x="60" y="62" textAnchor="middle" dominantBaseline="middle">
                  {couple.monogram}
                </text>
              </svg>
            </span>
          </button>

          <p className="entrance-hint" aria-hidden="true">
            Tap the seal to open
          </p>
          <a className="entrance-fallback" href="#top" onClick={onFallbackClick}>
            Open invitation
          </a>

          <p className="entrance-date">{wedding.displayDate}</p>
          <p className="entrance-place">{wedding.city}</p>
        </div>
      </section>

      <div className="site" inert={mounted && phase !== "open"}>
        {children}
      </div>
    </ReplayContext.Provider>
  );
}

export function ReplayButton({ className }: { className?: string }) {
  const replay = useContext(ReplayContext);
  return (
    <button type="button" className={className} onClick={replay}>
      Replay the opening
    </button>
  );
}
