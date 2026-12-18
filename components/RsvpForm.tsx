"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { rsvp, wedding } from "@/content/site";

type Party = "individual" | "household";
type Attendance = "attending" | "declining";
type Saved = {
  name: string;
  party: Party;
  householdName: string | null;
  attending: boolean;
  adults: number;
  children: number;
  total: number;
};
type Phase = "checking" | "open" | "closed";
type FieldErrors = Partial<Record<"name" | "householdName" | "adults" | "children", string>>;

const EDIT_PREFIX = "#edit=";
const ENDPOINT = "/api/rsvp";

/** A whole number of people, zero or more. No upper limit is imposed. */
function toCount(value: number, min: number) {
  if (!Number.isSafeInteger(value)) return Number.isFinite(value) && value > 0 ? Number.MAX_SAFE_INTEGER : min;
  return Math.max(min, value);
}

function newCreateKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function tokenFromHash() {
  const hash = window.location.hash;
  return hash.startsWith(EDIT_PREFIX) ? decodeURIComponent(hash.slice(EDIT_PREFIX.length)) : "";
}

const people = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function summary(saved: Saved) {
  const who = saved.party === "household" && saved.householdName ? `${saved.name} (${saved.householdName})` : saved.name;
  if (!saved.attending) return `${who}: regretfully declining. Total attending: 0.`;
  return `${who}: joyfully attending with ${people(saved.adults, "adult", "adults")} and ${people(saved.children, "child", "children")}. Total attending, including you: ${saved.total}.`;
}

function Counter({
  label,
  hint,
  error,
  name,
  value,
  min,
  onChange,
}: {
  label: string;
  hint: string;
  error?: string;
  name: string;
  value: number;
  min: number;
  onChange: (next: number) => void;
}) {
  const id = useId();
  const noun = name === "adults" ? "adult" : "child";
  return (
    <div className="field counter">
      <label htmlFor={id}>{label}</label>
      <div className="counter-row">
        <button
          type="button"
          className="counter-step"
          aria-label={`One ${noun} fewer`}
          disabled={value <= min}
          onClick={() => onChange(toCount(value - 1, min))}
        >
          <span aria-hidden="true">&minus;</span>
        </button>
        <input
          id={id}
          name={name}
          type="number"
          inputMode="numeric"
          min={min}
          step={1}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
          onChange={(event) => onChange(toCount(event.target.valueAsNumber, min))}
        />
        <button
          type="button"
          className="counter-step"
          aria-label={`One ${noun} more`}
          disabled={value >= Number.MAX_SAFE_INTEGER}
          onClick={() => onChange(toCount(value + 1, min))}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
      <p className="field-hint" id={`${id}-hint`} data-error={error ? true : undefined}>
        {error || hint}
      </p>
    </div>
  );
}

/**
 * The RSVP. The server validates, totals and stores every reply and enforces
 * the deadline; this form only says "saved" after the server has said so.
 * The private edit token lives in the page address (after the #), which is
 * never sent to a server, and in memory. It is not written to browser storage.
 */
export function RsvpForm() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [available, setAvailable] = useState(true);
  const [party, setParty] = useState<Party>("individual");
  const [attendance, setAttendance] = useState<Attendance>("attending");
  const [name, setName] = useState("");
  const [household, setHousehold] = useState("");
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState("");
  const [linkProblem, setLinkProblem] = useState("");
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [justSaved, setJustSaved] = useState<"" | "new" | "updated" | "same">("");
  const [token, setToken] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "manual">("");
  const createKey = useRef("");
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const savedRef = useRef<HTMLDivElement>(null);
  const ids = useId();

  const fill = useCallback((response: Saved) => {
    setSaved(response);
    setName(response.name);
    setParty(response.party);
    setHousehold(response.householdName ?? "");
    setAttendance(response.attending ? "attending" : "declining");
    setAdults(response.attending ? response.adults : 1);
    setChildren(response.attending ? response.children : 0);
  }, []);

  // On arrival: ask the server whether replies are open and, with an edit link, load that reply.
  useEffect(() => {
    let cancelled = false;
    createKey.current = newCreateKey();
    const editToken = tokenFromHash();
    (async () => {
      try {
        const res = await fetch(ENDPOINT, {
          cache: "no-store",
          referrerPolicy: "no-referrer",
          headers: editToken ? { Authorization: `Bearer ${editToken}` } : undefined,
        });
        const data = await res.json();
        if (cancelled) return;
        if (res.ok) {
          setAvailable(data.available !== false);
          if (data.response) {
            setToken(editToken);
            fill(data.response);
          }
          setPhase(data.open ? "open" : "closed");
        } else if (editToken && (res.status === 404 || res.status === 401)) {
          setLinkProblem(
            `This edit link is not valid. Please check that the whole link was copied, or write to ${wedding.contactEmail}.`,
          );
          const plain = await fetch(ENDPOINT, { cache: "no-store" }).then((r) => r.json());
          if (cancelled) return;
          setAvailable(plain.available !== false);
          setPhase(plain.open ? "open" : "closed");
        } else {
          setAvailable(false);
          setPhase("open");
          if (editToken) setLinkProblem("Your saved reply could not be loaded just now. Please try this link again in a little while.");
        }
      } catch {
        if (cancelled) return;
        setAvailable(false);
        setPhase("open");
      }
      if (!cancelled && editToken) document.getElementById("rsvp")?.scrollIntoView({ block: "start" });
    })();
    return () => {
      cancelled = true;
    };
  }, [fill]);

  const attending = attendance === "attending";
  const total = attending ? adults + children : 0;
  const editing = Boolean(token);
  const editLink = token && typeof window !== "undefined" ? `${window.location.origin}/${EDIT_PREFIX}${token}` : "";

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return; // a second click while saving does nothing
    if (!name.trim()) {
      setErrors({ name: "Please add your name so the couple know who is replying." });
      setProblem("");
      nameRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setSending(true);
    setErrors({});
    setProblem("");
    setJustSaved("");
    try {
      const res = await fetch(ENDPOINT, {
        method: editing ? "PUT" : "POST",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", ...(editing ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          ...(editing ? {} : { createKey: createKey.current }),
          name,
          party,
          householdName: party === "household" ? household : null,
          attending,
          adults: attending ? adults : 0,
          children: attending ? children : 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.saved) {
        // Only now, with the server's confirmation, does the page say "saved".
        fill(data.response);
        setCopied("");
        if (!editing) {
          setToken(data.editToken);
          window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${EDIT_PREFIX}${data.editToken}`);
          setJustSaved("new");
        } else {
          setJustSaved(data.changed ? "updated" : "same");
        }
        window.requestAnimationFrame(() => savedRef.current?.focus());
      } else if (data.error === "closed") {
        setPhase("closed");
      } else if (data.error === "invalid") {
        setErrors(data.fields ?? {});
        setProblem(data.message || "Please check your answers and try again.");
        if (data.fields?.name) nameRef.current?.focus();
      } else if (data.error === "rate_limited") {
        setProblem(`${data.message} Your answers are still here. If this keeps happening, write to ${wedding.contactEmail}.`);
      } else if (data.error === "not_found" || data.error === "unauthorised") {
        setProblem(`This edit link is no longer valid, so nothing was changed. Please write to ${wedding.contactEmail}.`);
      } else {
        setProblem(
          `${data.message || "Your reply could not be saved just now. Nothing was recorded."} Your answers are still here: please try again, or write to ${wedding.contactEmail}.`,
        );
      }
    } catch {
      setProblem(
        `The reply did not reach us, so nothing was recorded. Your answers are still here: please check your connection and try again, or write to ${wedding.contactEmail}.`,
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(editLink);
      setCopied("yes");
    } catch {
      linkRef.current?.select();
      setCopied("manual");
    }
  };

  const mail = <a href={`mailto:${wedding.contactEmail}`}>{wedding.contactEmail}</a>;

  const savedPanel = saved && editing && (
    <div className="rsvp-saved" ref={savedRef} tabIndex={-1} role="status" aria-live="polite">
      <p className="rsvp-saved-title">
        {justSaved === "new" && "Thank you. Your RSVP is saved."}
        {justSaved === "updated" && "Your changes are saved."}
        {justSaved === "same" && "Nothing was changed: this is the reply already saved."}
        {justSaved === "" && "This is your saved RSVP."}
      </p>
      <p>{summary(saved)}</p>
      {phase === "open" && (
        <div className="field edit-link">
          <label htmlFor={`${ids}-link`}>Your private edit link</label>
          <div className="edit-link-row">
            <input ref={linkRef} id={`${ids}-link`} type="text" readOnly value={editLink} onFocus={(e) => e.target.select()} />
            <button type="button" className="button button-outline" onClick={copyLink}>
              Copy link
            </button>
          </div>
          <p className="field-hint">
            {copied === "yes" && "Copied. "}
            {copied === "manual" && "The link is selected: copy it from the box. "}
            Please keep this link somewhere safe and do not share it. It is the only way to change your reply, until{" "}
            {rsvp.displayDeadline}.
          </p>
        </div>
      )}
    </div>
  );

  if (phase === "closed") {
    return (
      <div className="rsvp-form">
        <p className="rsvp-notice" role="note" data-state="closed">
          <strong>RSVP replies are now closed.</strong> The deadline was {rsvp.displayDeadline}. For any enquiry, please
          write to {mail}.
        </p>
        {linkProblem && <p className="rsvp-status">{linkProblem}</p>}
        {savedPanel}
      </div>
    );
  }

  return (
    <form className="rsvp-form" noValidate onSubmit={onSubmit} aria-busy={sending || phase === "checking"}>
      {!available && (
        <p className="rsvp-notice" role="note" data-state="unavailable">
          <strong>Replies cannot be saved at the moment.</strong> Please try again a little later, or write to {mail}.
        </p>
      )}
      {linkProblem && (
        <p className="rsvp-status" data-error>
          {linkProblem}
        </p>
      )}
      {editing && justSaved === "" && savedPanel}

      <fieldset className="choice">
        <legend>Replying as</legend>
        <label>
          <input
            type="radio"
            name="party"
            value="individual"
            checked={party === "individual"}
            onChange={() => setParty("individual")}
          />
          <span>An individual</span>
        </label>
        <label>
          <input
            type="radio"
            name="party"
            value="household"
            checked={party === "household"}
            onChange={() => setParty("household")}
          />
          <span>A household</span>
        </label>
      </fieldset>

      <div className="field">
        <label htmlFor={`${ids}-name`}>Your name</label>
        <input
          ref={nameRef}
          id={`${ids}-name`}
          name="name"
          type="text"
          autoComplete="name"
          required
          maxLength={120}
          value={name}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={`${ids}-name-help`}
          onChange={(event) => {
            setName(event.target.value);
            if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
          }}
        />
        <p className="field-hint" id={`${ids}-name-help`} data-error={errors.name ? true : undefined}>
          {errors.name}
        </p>
      </div>

      {party === "household" && (
        <div className="field">
          <label htmlFor={`${ids}-household`}>Household name (optional)</label>
          <input
            id={`${ids}-household`}
            name="household"
            type="text"
            autoComplete="off"
            maxLength={120}
            value={household}
            aria-invalid={errors.householdName ? true : undefined}
            aria-describedby={`${ids}-household-help`}
            onChange={(event) => setHousehold(event.target.value)}
          />
          <p className="field-hint" id={`${ids}-household-help`} data-error={errors.householdName ? true : undefined}>
            {errors.householdName || "The name your family is known by, if you would like to give one."}
          </p>
        </div>
      )}

      <fieldset className="choice">
        <legend>Will you be there?</legend>
        <label>
          <input
            type="radio"
            name="attendance"
            value="attending"
            checked={attending}
            onChange={() => setAttendance("attending")}
          />
          <span>Joyfully attending</span>
        </label>
        <label>
          <input
            type="radio"
            name="attendance"
            value="declining"
            checked={!attending}
            onChange={() => setAttendance("declining")}
          />
          <span>Regretfully declining</span>
        </label>
      </fieldset>

      {attending && (
        <div className="counters">
          <Counter
            label="Adults, including you"
            hint="Count yourself here, with any other adults coming."
            error={errors.adults}
            name="adults"
            value={adults}
            min={1}
            onChange={setAdults}
          />
          <Counter
            label="Children"
            hint="Leave at 0 if no children are coming."
            error={errors.children}
            name="children"
            value={children}
            min={0}
            onChange={setChildren}
          />
        </div>
      )}

      <p className="rsvp-total">
        <span>Total attending, including you</span>
        <output name="total" aria-live="polite">
          {total}
        </output>
      </p>
      {!attending && <p className="field-hint rsvp-decline">A decline counts no one as attending.</p>}

      <div className="rsvp-submit">
        <button type="submit" className="button" disabled={phase === "checking" || sending}>
          {sending ? "Saving…" : editing ? "Save changes" : "Send RSVP"}
        </button>
        <p className="field-hint">
          {editing
            ? "Saving replaces your earlier reply."
            : "Your reply is saved once a confirmation appears here."}
        </p>
      </div>
      <p className="rsvp-status" role="alert" data-error={problem ? true : undefined}>
        {problem}
      </p>
      {justSaved !== "" && savedPanel}
    </form>
  );
}
