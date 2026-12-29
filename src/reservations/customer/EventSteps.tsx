import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  Info,
  Minus,
  Moon,
  MoonStar,
  PartyPopper,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sun,
  Sunrise,
} from "lucide-react";
import { StateScreen, Ticket, Words } from "./ReserveBits";
import { GLIDE, index, walkChoices } from "./ReserveSteps";
import {
  crowdCaption,
  describeEventDays,
  eventDayState,
  eventEnds,
  eventMinutes,
  eventMonths,
  eventStarts,
  formatDuration,
  formatShortDuration,
  guestLimit,
  type BookingKind,
  type EventAvailability,
  type EventStart,
} from "./eventModel";
import { firstName, formatLongDate, formatTimeLabel, pluralize, type CustomerDetails, type Step } from "./reserveModel";

/** `Sun, Jan 3`, with the year when it is not this one. */
export const formatEventDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00`);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  }).format(date);
};

/** `6:00 PM – 10:00 PM` */
export const formatEventTimes = (start: string, end: string) => `${formatTimeLabel(start)} – ${formatTimeLabel(end)}`;

// A string of party flags. It hangs over everything to do with events.
const FLAGS = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9].map((t) => ({
  x: (1 - t) * (1 - t) * 6 + 2 * (1 - t) * t * 100 + t * t * 194,
  y: (1 - t) * (1 - t) * 6 + 2 * (1 - t) * t * 46 + t * t * 6,
}));

export function Bunting() {
  return (
    <svg className="reserve-bunting" viewBox="0 0 200 64" aria-hidden>
      <path className="reserve-bunting-string" d="M6 6 Q100 46 194 6" />
      {FLAGS.map(({ x, y }, flag) => (
        <path
          key={flag}
          className="reserve-flag"
          style={index(flag)}
          d={`M${x - 11} ${y - 1} L${x + 11} ${y - 1} L${x} ${y + 25} Z`}
        />
      ))}
    </svg>
  );
}

// A table for four, the same one that grows chairs on the next screen.
function TableArt() {
  return (
    <svg className="reserve-kind-table" viewBox="0 0 96 96" aria-hidden>
      {[0, 90, 180, 270].map((turn) => (
        <g key={turn} style={{ transform: `rotate(${turn}deg)`, transformOrigin: "48px 48px" }}>
          <rect className="reserve-party-chair" x="37" y="6" width="22" height="12" rx="6" />
        </g>
      ))}
      <circle className="reserve-kind-top" cx="48" cy="48" r="26" />
      <circle className="reserve-kind-plate" cx="48" cy="48" r="9" />
    </svg>
  );
}

type KindStepProps = {
  onPick: (kind: BookingKind) => void;
};

/** The first screen where the restaurant also hosts events: a table, or the whole venue. */
export function KindStep({ onPick }: KindStepProps) {
  return (
    <div className="reserve-block reserve-kinds">
      <button type="button" className="reserve-kind" style={index(0)} onClick={() => onPick("table")}>
        <span className="reserve-kind-art">
          <TableArt />
        </span>
        <span className="reserve-kind-words">
          <span className="reserve-kind-title">Book a Table</span>
          <span className="reserve-kind-sub">Reserve a table</span>
        </span>
        <span className="reserve-kind-go">
          <ArrowRight size={20} aria-hidden />
        </span>
      </button>
      <button type="button" className="reserve-kind" data-kind="event" style={index(1)} onClick={() => onPick("event")}>
        <span className="reserve-kind-art">
          <Bunting />
          <PartyPopper size={34} strokeWidth={1.8} aria-hidden />
        </span>
        <span className="reserve-kind-words">
          <span className="reserve-kind-title">Book an Event</span>
          <span className="reserve-kind-sub">Host your event in our venue</span>
        </span>
        <span className="reserve-kind-go">
          <ArrowRight size={20} aria-hidden />
        </span>
      </button>
    </div>
  );
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MOVES: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };

/** Arrow keys move between the days that can be picked. Enter or Space picks. */
const walkDays = (event: KeyboardEvent<HTMLElement>) => {
  const move = DAY_MOVES[event.key];
  if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
  const days = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
  const at = days.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  event.preventDefault();
  for (let to = at + move; to >= 0 && to < days.length; to += move) {
    if (!days[to].disabled) {
      days[to].focus();
      return;
    }
  }
};

type CalendarProps = {
  availability: EventAvailability;
  date: string;
  onDate: (date: string) => void;
};

function EventCalendar({ availability, date, onDate }: CalendarProps) {
  const months = useMemo(() => eventMonths(availability), [availability]);
  const stateOf = (iso: string) => eventDayState(availability, iso);
  // Opens on the month of the picked day, or the first month with a day to pick.
  const [at, setAt] = useState(() => {
    const picked = months.findIndex((month) => date.startsWith(month.key));
    if (picked >= 0) return picked;
    const open = months.findIndex((month) => month.days.some((iso) => stateOf(iso) === "open"));
    return Math.max(0, open);
  });
  const [turn, setTurn] = useState(1);
  const month = months[Math.min(at, months.length - 1)];
  if (!month) return null;

  const states = month.days.map(stateOf);
  const entry = month.days.includes(date) ? date : month.days[states.indexOf("open")] ?? null;
  const flip = (by: number) => {
    setTurn(by);
    setAt((current) => Math.min(months.length - 1, Math.max(0, current + by)));
  };
  const notice = availability.minNoticeDays;

  return (
    <div className="reserve-month">
      <div className="reserve-month-head">
        <button type="button" className="reserve-icon" aria-label="Previous month" disabled={at <= 0} onClick={() => flip(-1)}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <p className="reserve-month-name" aria-live="polite">
          <span key={month.key} className="reserve-value">{month.label}</span>
        </p>
        <button
          type="button"
          className="reserve-icon"
          aria-label="Next month"
          disabled={at >= months.length - 1}
          onClick={() => flip(1)}
        >
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>
      <div className="reserve-week" aria-hidden>
        {WEEK.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false} custom={turn}>
        <motion.div
          key={month.key}
          className="reserve-dates"
          role="group"
          aria-label={month.label}
          custom={turn}
          initial={{ opacity: 0, x: turn * 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: turn * -18, transition: { duration: 0.1 } }}
          transition={{ duration: 0.18 }}
          onKeyDown={walkDays}
        >
          {Array.from({ length: month.lead }, (_, blank) => (
            <span key={blank} />
          ))}
          {month.days.map((iso, day) => {
            const state = states[day];
            const picked = iso === date;
            const why = state === "full" ? ", fully booked" : state === "open" ? "" : ", not available";
            return (
              <button
                key={iso}
                type="button"
                className="reserve-date"
                data-state={state}
                data-today={iso === availability.today || undefined}
                aria-pressed={picked}
                aria-label={`${formatLongDate(iso)}${why}`}
                disabled={state !== "open"}
                tabIndex={iso === entry ? 0 : -1}
                onClick={() => onDate(iso)}
              >
                {picked && <motion.span layoutId="reserve-date-on" className="reserve-on" transition={GLIDE} />}
                <span>{day + 1}</span>
              </button>
            );
          })}
        </motion.div>
      </AnimatePresence>
      <p className="reserve-hint">
        Events can be booked {describeEventDays(availability.days)}
        {notice > 0 && `, at least ${pluralize(notice, "day")} ahead`}.
        {states.includes("full") && " Crossed-out days are fully booked."}
      </p>
    </div>
  );
}

const QUICK_GUESTS = [20, 50, 80, 100, 150, 200];

/** The buttons count in ones for a small gathering, in fives and tens for a big one. */
const fewerGuests = (guests: number) =>
  guests <= 20 ? guests - 1 : guests <= 100 ? Math.ceil(guests / 5) * 5 - 5 : Math.ceil(guests / 10) * 10 - 10;
const moreGuests = (guests: number) =>
  guests < 20 ? guests + 1 : guests < 100 ? Math.floor(guests / 5) * 5 + 5 : Math.floor(guests / 10) * 10 + 10;

type EventDateStepProps = {
  availability: EventAvailability | null;
  error: string;
  date: string;
  guests: number;
  onDate: (date: string) => void;
  onGuests: (guests: number) => void;
  onRetry: () => void;
};

export function EventDateStep({ availability, error, date, guests, onDate, onGuests, onRetry }: EventDateStepProps) {
  // While the guest types, the field may be empty or out of range. What is picked stays as it was.
  const [typed, setTyped] = useState<string | null>(null);

  if (!availability) {
    return error ? (
      <div className="reserve-block">
        <StateScreen compact title="We couldn't load the dates" copy="Check your connection and give it another go.">
          <button type="button" className="reserve-secondary" onClick={onRetry}>
            <RefreshCw size={18} aria-hidden />
            Try again
          </button>
          <small className="reserve-muted">{error}</small>
        </StateScreen>
      </div>
    ) : (
      <div className="reserve-block">
        <p className="sr-only" role="status">Loading dates</p>
        <div className="reserve-skeleton reserve-month-skeleton" aria-hidden />
      </div>
    );
  }

  const limit = guestLimit(availability);
  const caption = crowdCaption(guests, availability.maxGuests);
  const quick = QUICK_GUESTS.filter((size) => size <= limit);
  const pick = (next: number) => {
    setTyped(null);
    onGuests(Math.min(limit, Math.max(1, next)));
  };

  return (
    <>
      <div className="reserve-block">
        <div className="reserve-block-head">
          <h2 className="reserve-q">Which day?</h2>
        </div>
        <EventCalendar availability={availability} date={date} onDate={onDate} />
      </div>

      <div className="reserve-block">
        <div className="reserve-block-head">
          <h2 className="reserve-q">How many guests?</h2>
        </div>
        <div className="reserve-party reserve-crowd">
          <button
            type="button"
            className="reserve-round"
            aria-label="Fewer guests"
            disabled={guests <= 1}
            onClick={() => pick(fewerGuests(guests))}
          >
            <Minus size={22} strokeWidth={2.8} aria-hidden />
          </button>
          <div className="reserve-crowd-middle">
            <Bunting />
            <input
              className="reserve-crowd-count"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              aria-label="Number of guests"
              value={typed ?? String(guests)}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 5);
                setTyped(digits);
                if (Number(digits) >= 1) onGuests(Math.min(limit, Number(digits)));
              }}
              onBlur={() => setTyped(null)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </div>
          <button
            type="button"
            className="reserve-round"
            aria-label="More guests"
            disabled={guests >= limit}
            onClick={() => pick(moreGuests(guests))}
          >
            <Plus size={22} strokeWidth={2.8} aria-hidden />
          </button>
          <p className="reserve-party-caption" aria-live="polite">
            <span className="sr-only">{pluralize(guests, "guest")}. </span>
            <span key={caption} className="reserve-value">{caption}</span>
          </p>
        </div>
        {quick.length > 1 && (
          <div className="reserve-quick" role="group" aria-label="Number of guests">
            {quick.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={size === guests}
                aria-label={pluralize(size, "guest")}
                onClick={() => pick(size)}
              >
                {size}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

const PARTS = [
  { name: "Morning", icon: Sunrise },
  { name: "Afternoon", icon: Sun },
  { name: "Evening", icon: Moon },
  { name: "After midnight", icon: MoonStar },
] as const;

/** Which part of the day a time belongs to. Hours past midnight belong to the night that led to them. */
const partOf = (time: string, nextDay?: boolean) => {
  const hour = Number(time.slice(0, 2));
  return PARTS[nextDay ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2];
};

/** Times in the order they come, cut where the part of the day changes. */
const byPart = <T extends { time: string; nextDay?: boolean }>(times: T[]) =>
  times.reduce<Array<{ part: (typeof PARTS)[number]; times: T[] }>>((groups, entry) => {
    const part = partOf(entry.time, entry.nextDay);
    const last = groups[groups.length - 1];
    if (last?.part === part) last.times.push(entry);
    else groups.push({ part, times: [entry] });
    return groups;
  }, []);

type EventTimeStepProps = {
  availability: EventAvailability;
  date: string;
  start: string;
  end: string;
  onStart: (time: string) => void;
  onEnd: (time: string) => void;
  onChangeDay: () => void;
};

export function EventTimeStep({ availability, date, start, end, onStart, onEnd, onChangeDay }: EventTimeStepProps) {
  const endsRef = useRef<HTMLHeadingElement>(null);
  const starts = useMemo(() => eventStarts(availability, date), [availability, date]);
  const ends = useMemo(() => (start ? eventEnds(availability, date, start) : []), [availability, date, start]);
  const free = starts.filter((entry) => !entry.taken);
  // Booked up, or closed, since the day was picked.
  const day = eventDayState(availability, date);

  if (day !== "open") {
    return (
      <div className="reserve-block">
        <StateScreen
          compact
          title={day === "full" && starts.length ? "That day is fully booked" : "That day can't be booked any more"}
          copy="Another day might work."
        >
          <button type="button" className="reserve-secondary" onClick={onChangeDay}>
            Pick another day
          </button>
        </StateScreen>
      </div>
    );
  }

  const pickStart = (entry: EventStart) => {
    onStart(entry.time);
    // The end times open up below, often under the fold on a phone.
    window.requestAnimationFrame(() => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      endsRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    });
  };

  let order = 0;
  const firstStart = free.some((entry) => entry.time === start) ? start : free[0].time;
  const firstEnd = ends.some((entry) => entry.time === end) ? end : ends[0]?.time;

  return (
    <>
      <div className="reserve-block">
        <h2 className="reserve-q">Starts at</h2>
        <div role="radiogroup" aria-label="Start time" onKeyDown={walkChoices}>
          {byPart(starts).map(({ part, times }) => (
            <section key={part.name}>
              <h3 className="reserve-part reserve-eyebrow">
                <part.icon size={16} aria-hidden />
                {part.name}
              </h3>
              <div className="reserve-times">
                {times.map((entry) => {
                  const picked = entry.time === start;
                  return (
                    <button
                      key={entry.time}
                      type="button"
                      role="radio"
                      className="reserve-time"
                      data-state={entry.taken ? "taken" : undefined}
                      aria-checked={picked}
                      aria-label={entry.taken ? `${formatTimeLabel(entry.time)}, booked for another event` : undefined}
                      disabled={entry.taken}
                      tabIndex={entry.time === firstStart ? 0 : -1}
                      style={index(Math.min(order++, 14))}
                      onClick={() => pickStart(entry)}
                    >
                      {picked && <motion.span layoutId="reserve-start-on" className="reserve-on" transition={GLIDE} />}
                      <span>{formatTimeLabel(entry.time)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        {starts.some((entry) => entry.taken) && (
          <p className="reserve-hint">Crossed-out times are booked for another event.</p>
        )}
      </div>

      <div className="reserve-block">
        <h2 ref={endsRef} className="reserve-q">Ends at</h2>
        {!start ? (
          <p className="reserve-await">Pick a start time first.</p>
        ) : (
          <div key={start} role="radiogroup" aria-label="End time" onKeyDown={walkChoices}>
            {byPart(ends).map(({ part, times }, group) => (
              <section key={part.name}>
                {(group > 0 || part.name === "After midnight") && (
                  <h3 className="reserve-part reserve-eyebrow">
                    <part.icon size={16} aria-hidden />
                    {part.name}
                  </h3>
                )}
                <div className="reserve-times" data-first={group === 0 && part.name !== "After midnight" ? "" : undefined}>
                  {times.map((entry, at) => {
                    const picked = entry.time === end;
                    return (
                      <button
                        key={entry.time}
                        type="button"
                        role="radio"
                        className="reserve-time reserve-end"
                        aria-checked={picked}
                        aria-label={`${formatTimeLabel(entry.time)}${entry.nextDay ? " the next day" : ""}, ${formatDuration(entry.minutes)}`}
                        tabIndex={entry.time === firstEnd ? 0 : -1}
                        style={index(Math.min(at, 14))}
                        onClick={() => onEnd(entry.time)}
                      >
                        {picked && <motion.span layoutId="reserve-end-on" className="reserve-on" transition={GLIDE} />}
                        <span>{formatTimeLabel(entry.time)}</span>
                        <small>{formatShortDuration(entry.minutes)}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

type EventSummary = {
  company: string | null;
  date: string;
  start: string;
  end: string;
  guests: number;
  details: CustomerDetails;
};

const eventFacts = ({ date, start, end }: Pick<EventSummary, "date" | "start" | "end">): Array<[string, string]> => [
  ["Date", formatEventDate(date)],
  ["From", formatTimeLabel(start)],
  ["Until", `${formatTimeLabel(end)}${end <= start ? " +1" : ""}`],
];

type EventReviewStepProps = EventSummary & {
  /** The restaurant's own note about events. */
  note?: string | null;
  onEdit: (step: Step) => void;
};

export function EventReviewStep({ company, date, start, end, guests, details, note, onEdit }: EventReviewStepProps) {
  const minutes = eventMinutes(start, end);
  return (
    <>
      <div className="reserve-block">
        <Ticket
          eyebrow="Event request"
          company={company}
          facts={eventFacts({ date, start, end })}
          rows={[
            ["Guests", String(guests)],
            ["Space", "The whole venue"],
            ["Runs for", `${formatDuration(minutes)}${end <= start ? ", into the next day" : ""}`],
            ["Name", details.name.trim()],
            ["Mobile", details.phone.trim()],
            ["Email", details.email.trim()],
            ["About the event", details.notes.trim()],
          ]}
        />
        <div className="reserve-edits">
          <button type="button" className="reserve-link" onClick={() => onEdit("date")}>
            <Pencil size={14} aria-hidden />
            Change day or hours
          </button>
          <button type="button" className="reserve-link" onClick={() => onEdit("guest")}>
            <Pencil size={14} aria-hidden />
            Edit my details
          </button>
        </div>
      </div>

      {note?.trim() && (
        <div className="reserve-note">
          <Info size={20} aria-hidden />
          <div>
            <strong>Good to know</strong>
            <p>{note.trim()}</p>
          </div>
        </div>
      )}

      <p className="reserve-hint reserve-secure">
        <Send size={15} aria-hidden />
        This is a request. {company || "The team"} will get back to you to confirm it.
      </p>
    </>
  );
}

type EventSuccessStepProps = EventSummary & {
  reference: string | null;
  onRestart: () => void;
};

export function EventSuccessStep({ company, date, start, end, guests, details, reference, onRestart }: EventSuccessStepProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const name = firstName(details.name);

  return (
    <>
      <header className="reserve-cheer">
        <div className="reserve-status-icon">
          <PartyPopper size={40} aria-hidden />
        </div>
        <h1 ref={ref} tabIndex={-1} className="reserve-title">
          <Words text={name ? `Request sent, ${name}!` : "Request sent!"} />
        </h1>
        <p className="reserve-sub">
          {company || "The team"} will get back to you about {formatLongDate(date)}.
        </p>
      </header>

      <div className="reserve-block">
        <Ticket
          eyebrow="Event request"
          company={company}
          facts={eventFacts({ date, start, end })}
          stamp="Sent"
          rows={[
            ["Guests", String(guests)],
            ["Name", details.name.trim()],
            ["Reference", reference ? reference.slice(0, 8).toUpperCase() : null],
          ]}
        />
      </div>

      <div className="reserve-note">
        <Hourglass size={20} aria-hidden />
        <div>
          <strong>What happens next</strong>
          <p>The team will look at your request and reach out by phone or email. The date is yours once they confirm it.</p>
        </div>
      </div>

      <div className="reserve-block">
        <button type="button" className="reserve-secondary" onClick={onRestart}>
          Plan something else
        </button>
      </div>
    </>
  );
}
