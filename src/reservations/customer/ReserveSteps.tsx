import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Armchair,
  Baby,
  Briefcase,
  Cake,
  CalendarDays,
  Check,
  Coffee,
  Heart,
  Info,
  Lock,
  Minus,
  Moon,
  MoonStar,
  Palmtree,
  PartyPopper,
  Pencil,
  Plus,
  RefreshCw,
  Smile,
  Sofa,
  Sun,
  Sunrise,
  Users,
  Utensils,
  Wheat,
  Wine,
} from "lucide-react";
import { PartyTable, StateScreen, Ticket, Words } from "./ReserveBits";
import { FloorplanPreview, TableMap, hasFloorplan, type TableNudge } from "./ReserveMaps";
import {
  areaBlock,
  dayParts,
  firstName,
  formatDateLabel,
  formatLongDate,
  formatMoney,
  formatTimeLabel,
  groupTimes,
  guestErrors,
  pluralize,
  tablesOf,
  type Area,
  type CustomerDetails,
  type DayPart,
  type DayRate,
  type FloorplanLayout,
  type Step,
  type TableItem,
} from "./reserveModel";

export const GLIDE = { type: "spring", stiffness: 520, damping: 38 } as const;
export const index = (value: number) => ({ "--i": value }) as CSSProperties;
const hideBroken = (event: SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.hidden = true;
};

type HeadProps = {
  title: string;
  sub?: ReactNode;
  /** The first screen sits under the restaurant's name, which is the page heading there. */
  level?: 1 | 2;
  /** Moves focus to the heading when the guest arrives from another step. */
  focus?: boolean;
  children?: ReactNode;
};

export function StepHead({ title, sub, level = 1, focus, children }: HeadProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus({ preventScroll: true });
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <header>
      <Heading ref={ref} tabIndex={-1} className="reserve-title">{title}</Heading>
      {sub && <p className="reserve-sub">{sub}</p>}
      {children}
    </header>
  );
}

const partyCaption = (count: number, min: number, max: number) => {
  if (min === max) return `Online bookings here are for ${pluralize(max, "guest")}`;
  if (count >= max) return `${max} is the most we can book online`;
  if (count <= 1) return "Table for one";
  if (count === 2) return "Table for two";
  if (count <= 4) return "A cosy little group";
  if (count <= 6) return "Now it's a party";
  if (count <= 10) return "The whole crew!";
  return "Big celebration!";
};

const CHOICE_KEYS: Record<string, number | "first" | "last"> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  PageDown: 7,
  PageUp: -7,
  Home: "first",
  End: "last",
};

/**
 * Arrow keys walk a set of choices and pick as they go, so the Tab key passes the whole set in one
 * stop. Choices that can't be picked are stepped over.
 */
export const walkChoices = (event: KeyboardEvent<HTMLElement>) => {
  const move = CHOICE_KEYS[event.key];
  if (move === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  const choices = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'));
  const at = choices.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  event.preventDefault();
  const last = choices.length - 1;
  const to = move === "first" ? 0 : move === "last" ? last : Math.min(last, Math.max(0, at + move));
  if (to === at) return;
  choices[to].focus();
  choices[to].click();
};

type DateStepProps = {
  date: string;
  dates: string[];
  partySize: number;
  minParty: number;
  maxParty: number;
  onDate: (date: string) => void;
  onPartySize: (size: number) => void;
};

export function DateStep({ date, dates, partySize, minParty, maxParty, onDate, onPartySize }: DateStepProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const pickedRef = useRef<HTMLButtonElement>(null);
  const quick = [2, 4, 6, 8, 10].filter((size) => size >= minParty && size <= maxParty);
  const caption = partyCaption(partySize, minParty, maxParty);

  // Keeps the picked day in the middle of the strip, also when it came from the calendar.
  useEffect(() => {
    const strip = stripRef.current;
    const picked = pickedRef.current;
    if (!strip || !picked) return;
    strip.scrollTo({ left: Math.max(0, picked.offsetLeft - (strip.clientWidth - picked.offsetWidth) / 2) });
  }, [date]);

  return (
    <>
      <div className="reserve-block">
        <div className="reserve-block-head">
          <h2 className="reserve-q">Which day?</h2>
          <label className="reserve-icon reserve-cal">
            <CalendarDays size={20} aria-hidden />
            <input
              type="date"
              tabIndex={-1}
              aria-label="Pick a day from the calendar"
              min={dates[0]}
              max={dates[dates.length - 1]}
              value={date}
              onClick={(event) => {
                try {
                  event.currentTarget.showPicker?.();
                } catch {
                  /* the browser opens its own picker */
                }
              }}
              onChange={(event) => {
                if (dates.includes(event.target.value)) onDate(event.target.value);
              }}
            />
          </label>
        </div>
        <motion.div
          ref={stripRef}
          layoutScroll
          className="reserve-days"
          role="radiogroup"
          aria-label="Day"
          onKeyDown={walkChoices}
        >
          {dates.map((iso, offset) => {
            const parts = dayParts(iso, offset);
            const picked = iso === date;
            return (
              <button
                key={iso}
                ref={picked ? pickedRef : undefined}
                type="button"
                role="radio"
                className="reserve-day"
                aria-checked={picked}
                tabIndex={picked ? 0 : -1}
                aria-label={parts.spoken}
                onClick={() => onDate(iso)}
              >
                {picked && <motion.span layoutId="reserve-day-on" className="reserve-on" transition={GLIDE} />}
                <span className="reserve-day-label">{parts.label}</span>
                <span className="reserve-day-number">{parts.day}</span>
                <span className="reserve-day-month">{parts.month}</span>
              </button>
            );
          })}
        </motion.div>
      </div>

      <div className="reserve-block">
        <div className="reserve-block-head">
          <h2 className="reserve-q">How many of you?</h2>
        </div>
        <div className="reserve-party">
          <button
            type="button"
            className="reserve-round"
            aria-label="One guest fewer"
            disabled={partySize <= minParty}
            onClick={() => onPartySize(partySize - 1)}
          >
            <Minus size={22} strokeWidth={2.8} aria-hidden />
          </button>
          <PartyTable count={partySize} />
          <button
            type="button"
            className="reserve-round"
            aria-label="One more guest"
            disabled={partySize >= maxParty}
            onClick={() => onPartySize(partySize + 1)}
          >
            <Plus size={22} strokeWidth={2.8} aria-hidden />
          </button>
          <p className="reserve-party-caption" aria-live="polite">
            <span className="sr-only">{pluralize(partySize, "guest")}. </span>
            <span key={caption} className="reserve-value">{caption}</span>
          </p>
        </div>
        {quick.length > 1 && (
          <div className="reserve-quick" role="group" aria-label="Party size">
            {quick.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={size === partySize}
                aria-label={pluralize(size, "guest")}
                onClick={() => onPartySize(size)}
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

const PART_ICONS: Record<DayPart, typeof Sun> = {
  "Late night": MoonStar,
  Morning: Sunrise,
  Afternoon: Sun,
  Evening: Moon,
};

type TimeStepProps = {
  time: string;
  times: string[];
  loading: boolean;
  error: string;
  /** Whether the picked day is today, where earlier times are already gone. */
  today: boolean;
  /** The day after the picked one, when it can still be booked. */
  nextDay: string | null;
  /** Why some times are missing: an event has the whole venue then. */
  venueNote?: string;
  onTime: (time: string) => void;
  onRetry: () => void;
  onNextDay: () => void;
  onChangeDay: () => void;
};

export function TimeStep({
  time,
  times,
  loading,
  error,
  today,
  nextDay,
  venueNote,
  onTime,
  onRetry,
  onNextDay,
  onChangeDay,
}: TimeStepProps) {
  if (loading) {
    return (
      <div className="reserve-block">
        <p className="sr-only" role="status">Loading times</p>
        <div className="reserve-times" aria-hidden>
          {Array.from({ length: 9 }, (_, slot) => (
            <div key={slot} className="reserve-skeleton" style={index(slot)} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="reserve-block">
        <StateScreen compact title="We couldn't load the times" copy="Check your connection and give it another go.">
          <button type="button" className="reserve-secondary" onClick={onRetry}>
            <RefreshCw size={18} aria-hidden />
            Try again
          </button>
          <small className="reserve-muted">{error}</small>
        </StateScreen>
      </div>
    );
  }

  if (!times.length) {
    return (
      <div className="reserve-block">
        <StateScreen
          compact
          title={venueNote ? "Booked for a private event" : today ? "That's a wrap for today" : "Nothing open that day"}
          copy={venueNote || (today ? "There are no more times left today." : "There are no open times on this day.")}
        >
          {nextDay && (
            <button type="button" className="reserve-secondary" onClick={onNextDay}>
              Try {formatDateLabel(nextDay)}
            </button>
          )}
          <button type="button" className="reserve-link" onClick={onChangeDay}>
            Pick another day
          </button>
        </StateScreen>
      </div>
    );
  }

  let order = 0;
  // With nothing picked yet, the Tab key lands on the first time.
  const entry = times.includes(time) ? time : times[0];
  return (
    <>
      <div role="radiogroup" aria-label="Time" onKeyDown={walkChoices}>
        {groupTimes(times).map(({ part, times: slots }) => {
          const Icon = PART_ICONS[part];
          return (
            <section key={part}>
              <h2 className="reserve-part reserve-eyebrow">
                <Icon size={16} aria-hidden />
                {part}
              </h2>
              <div className="reserve-times">
                {slots.map((slot) => {
                  const picked = slot === time;
                  return (
                    <button
                      key={slot}
                      type="button"
                      role="radio"
                      className="reserve-time"
                      aria-checked={picked}
                      tabIndex={slot === entry ? 0 : -1}
                      style={index(Math.min(order++, 14))}
                      onClick={() => onTime(slot)}
                    >
                      {picked && <motion.span layoutId="reserve-time-on" className="reserve-on" transition={GLIDE} />}
                      <span>{formatTimeLabel(slot)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {venueNote && (
        <p className="reserve-hint reserve-secure">
          <PartyPopper size={15} aria-hidden />
          {venueNote}
        </p>
      )}
    </>
  );
}

const AREA_ICONS = [Armchair, Utensils, Sofa, Wine, Coffee, Palmtree];

function AreaPhoto({ area, order }: { area: Area; order: number }) {
  const [failed, setFailed] = useState(false);
  const Icon = AREA_ICONS[order % AREA_ICONS.length];
  return (
    <span className="reserve-area-photo">
      {area.photoUrl && !failed ? (
        <img src={area.photoUrl} alt="" onError={() => setFailed(true)} />
      ) : (
        <Icon size={36} strokeWidth={1.7} aria-hidden />
      )}
    </span>
  );
}

type AreaStepProps = {
  areas: Area[];
  floorplan: FloorplanLayout;
  areaId: string;
  partySize: number;
  /** The time already chosen, or "" when the time is chosen after the area. */
  time: string;
  onArea: (id: string) => void;
};

export function AreaStep({ areas, floorplan, areaId, partySize, time, onArea }: AreaStepProps) {
  return (
    <>
      {hasFloorplan(areas, floorplan) && (
        <div className="reserve-block">
          <FloorplanPreview
            areas={areas}
            floorplan={floorplan}
            selectedAreaId={areaId}
            partySize={partySize}
            time={time}
            onArea={onArea}
          />
        </div>
      )}
      <div className="reserve-block reserve-areas">
        {areas.map((area, order) => {
          const block = areaBlock(area, partySize, time);
          const picked = area.id === areaId;
          const tables = tablesOf(area).length;
          return (
            <button
              key={area.id}
              type="button"
              className="reserve-area"
              aria-pressed={picked}
              disabled={Boolean(block)}
              style={index(order)}
              onClick={() => onArea(area.id)}
            >
              <AreaPhoto area={area} order={order} />
              <span className="reserve-area-name">{area.name}</span>
              <span className="reserve-area-meta">
                {block || (tables ? pluralize(tables, "table") : "We'll seat you")}
              </span>
              {picked && (
                <span className="reserve-check">
                  <Check size={18} strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

type TableStepProps = {
  area: Area;
  time: string;
  partySize: number;
  table: TableItem | null;
  rate: DayRate;
  checkingTableId: string | null;
  takenTableIds: ReadonlySet<string>;
  /** Tables still being asked about. */
  pendingTableIds: ReadonlySet<string>;
  nudge: TableNudge | null;
  onTable: (table: TableItem) => void;
};

export function TableStep({
  area,
  time,
  partySize,
  table,
  rate,
  checkingTableId,
  takenTableIds,
  pendingTableIds,
  nudge,
  onTable,
}: TableStepProps) {
  const tables = tablesOf(area);
  // The card is for tables with more to tell than the line above the main button already does.
  const story = table && (table.picture || table.description || rate.price > 0 || rate.downpayment > 0) ? table : null;
  return (
    <>
      <div className="reserve-block">
        <ul className="reserve-legend">
          <li><i />Available</li>
          <li><i data-state="selected" />Your pick</li>
          {tables.some((item) => item.capacity < partySize) && <li><i data-state="small" />Too small</li>}
          {tables.some((item) => takenTableIds.has(item.id)) && <li><i data-state="taken" />Unavailable</li>}
        </ul>
        <TableMap
          area={area}
          selectedTableId={table?.id ?? ""}
          partySize={partySize}
          checkingTableId={checkingTableId}
          takenTableIds={takenTableIds}
          pendingTableIds={pendingTableIds}
          nudge={nudge}
          onTable={onTable}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {story && (
          <motion.div
            key={story.id}
            className="reserve-card reserve-pick"
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
          >
            {story.picture && <img src={story.picture} alt="" onError={hideBroken} />}
            <div className="reserve-pick-body">
              <p className="reserve-eyebrow">Your table</p>
              <h2 className="reserve-pick-name">{story.name}</h2>
              <div className="reserve-tags">
                <span className="reserve-tag">
                  <Users size={14} aria-hidden />
                  Seats {story.capacity}
                </span>
                <span className="reserve-tag">
                  <Check size={14} strokeWidth={3} aria-hidden />
                  Free at {formatTimeLabel(time)}
                </span>
              </div>
              {story.description && <p className="reserve-sub">{story.description}</p>}
              {(rate.price > 0 || rate.downpayment > 0) && (
                <dl className="reserve-rows" style={{ marginTop: 16 }}>
                  {rate.price > 0 && (
                    <div>
                      <dt>Reservation price</dt>
                      <dd>{formatMoney(rate.price)}</dd>
                    </div>
                  )}
                  {rate.downpayment > 0 && (
                    <div>
                      <dt>Down payment to book</dt>
                      <dd>{formatMoney(rate.downpayment)}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

type Extra = { label: string; line: string; icon: typeof Cake };

/** How the guest step words what it asks for. */
export type GuestCopy = {
  phoneHint: string;
  notesLabel: string;
  notesPlaceholder: string;
  notesMax: number;
  /** One tap adds a line to the notes; a second tap takes it out again. */
  extras: Extra[];
};

const TABLE_COPY: GuestCopy = {
  phoneHint: "So the restaurant can reach you about your booking.",
  notesLabel: "Anything we should know?",
  notesPlaceholder: "A special occasion, allergies, seating wishes…",
  notesMax: 500,
  extras: [
    { label: "Birthday", line: "Birthday celebration", icon: Cake },
    { label: "Anniversary", line: "Anniversary", icon: Heart },
    { label: "Allergies", line: "Allergies: ", icon: Wheat },
    { label: "High chair", line: "High chair needed", icon: Baby },
  ],
};

export const EVENT_COPY: GuestCopy = {
  phoneHint: "So the team can reach you about your event.",
  notesLabel: "Tell us about the event",
  notesPlaceholder: "The occasion, the food and drinks you have in mind, the setup…",
  notesMax: 1000,
  extras: [
    { label: "Birthday", line: "Birthday party", icon: Cake },
    { label: "Wedding", line: "Wedding celebration", icon: Heart },
    { label: "Company event", line: "Company event", icon: Briefcase },
    { label: "Private dinner", line: "Private dinner", icon: Utensils },
  ],
};

const startsWithLine = (entry: string, line: string) =>
  entry.trim().toLowerCase().startsWith(line.trim().toLowerCase());
const hasLine = (notes: string, line: string) => notes.split("\n").some((entry) => startsWithLine(entry, line));
const toggleLine = (notes: string, line: string) =>
  hasLine(notes, line)
    ? notes.split("\n").filter((entry) => !startsWithLine(entry, line)).join("\n")
    : [notes.trimEnd(), line].filter(Boolean).join("\n");

type GuestStepProps = {
  details: CustomerDetails;
  /** How often the guest tried to go on with something missing. Mistakes show from the first try. */
  attempt: number;
  onDetails: (details: CustomerDetails) => void;
  onSubmit: () => void;
  /** Worded for a table booking unless told otherwise. */
  copy?: GuestCopy;
};

export function GuestStep({ details, attempt, onDetails, onSubmit, copy = TABLE_COPY }: GuestStepProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const errors = guestErrors(details);
  const shown = attempt > 0 ? errors : { name: false, phone: false, email: false };

  useEffect(() => {
    if (!attempt) return;
    const first = errors.name ? nameRef : errors.phone ? phoneRef : errors.email ? emailRef : null;
    first?.current?.focus();
    // Only when the guest tries to go on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const set = (patch: Partial<CustomerDetails>) => onDetails({ ...details, ...patch });
  const describe = (field: keyof typeof shown) => ({
    "aria-invalid": shown[field] ? (true as const) : undefined,
    "aria-describedby": shown[field] ? `reserve-${field}-error` : undefined,
  });
  const mistake = (field: keyof typeof shown) =>
    shown[field] && (
      <p id={`reserve-${field}-error`} className="reserve-error">{shown[field]}</p>
    );

  return (
    <form
      className="reserve-fields"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div>
        <label htmlFor="reserve-name">Your name</label>
        <input
          id="reserve-name"
          ref={nameRef}
          className="reserve-input"
          type="text"
          name="name"
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          maxLength={255}
          placeholder="First and last name"
          value={details.name}
          onChange={(event) => set({ name: event.target.value })}
          {...describe("name")}
        />
        {mistake("name")}
      </div>

      <div>
        <label htmlFor="reserve-phone">Mobile number</label>
        <input
          id="reserve-phone"
          ref={phoneRef}
          className="reserve-input"
          type="tel"
          name="tel"
          inputMode="tel"
          autoComplete="tel"
          enterKeyHint="next"
          maxLength={30}
          placeholder="0917 123 4567"
          value={details.phone}
          onChange={(event) => set({ phone: event.target.value })}
          {...describe("phone")}
        />
        {mistake("phone") || <p className="reserve-hint">{copy.phoneHint}</p>}
      </div>

      <div>
        <label htmlFor="reserve-email">Email <span>(optional)</span></label>
        <input
          id="reserve-email"
          ref={emailRef}
          className="reserve-input"
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          enterKeyHint="next"
          placeholder="you@email.com"
          value={details.email}
          onChange={(event) => set({ email: event.target.value })}
          {...describe("email")}
        />
        {mistake("email")}
      </div>

      <div>
        <label htmlFor="reserve-notes">{copy.notesLabel} <span>(optional)</span></label>
        <textarea
          id="reserve-notes"
          ref={notesRef}
          className="reserve-input"
          name="notes"
          rows={3}
          maxLength={copy.notesMax}
          placeholder={copy.notesPlaceholder}
          value={details.notes}
          onChange={(event) => set({ notes: event.target.value })}
        />
        <div className="reserve-extras" role="group" aria-label="Quick notes">
          {copy.extras.map(({ label, line, icon: Icon }) => {
            const added = hasLine(details.notes, line);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={added}
                onClick={() => {
                  set({ notes: toggleLine(details.notes, line) });
                  // A line that ends in a colon is for the guest to finish.
                  if (!added && line.endsWith(" ")) {
                    window.setTimeout(() => {
                      const field = notesRef.current;
                      if (!field) return;
                      field.focus();
                      field.setSelectionRange(field.value.length, field.value.length);
                    });
                  }
                }}
              >
                <Icon size={15} aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
        Continue
      </button>
    </form>
  );
}

type ReviewStepProps = {
  company: string | null;
  date: string;
  time: string;
  partySize: number;
  area: Area;
  table: TableItem | null;
  details: CustomerDetails;
  rate: DayRate;
  /** The table is already held for this guest, who came back from the payment page. */
  held?: boolean;
  notes?: string | null;
  onEdit: (step: Step) => void;
};

export function ReviewStep({
  company,
  date,
  time,
  partySize,
  area,
  table,
  details,
  rate,
  held,
  notes,
  onEdit,
}: ReviewStepProps) {
  return (
    <>
      <div className="reserve-block">
        <Ticket
          company={company}
          photo={table?.picture ?? area.photoUrl}
          date={date}
          time={time}
          guests={partySize}
          rows={[
            ["Area", area.name],
            ["Table", table?.name],
            ["Name", details.name.trim()],
            ["Mobile", details.phone.trim()],
            ["Email", details.email.trim()],
            ["Notes", details.notes.trim()],
            ["Reservation price", rate.price > 0 ? formatMoney(rate.price) : null],
          ]}
        >
          {rate.downpayment > 0 && (
            <div className="reserve-due">
              <span>Down payment due now</span>
              <b>{formatMoney(rate.downpayment)}</b>
            </div>
          )}
        </Ticket>
        <div className="reserve-edits">
          <button type="button" className="reserve-link" onClick={() => onEdit("date")}>
            <Pencil size={14} aria-hidden />
            Change booking
          </button>
          <button type="button" className="reserve-link" onClick={() => onEdit("guest")}>
            <Pencil size={14} aria-hidden />
            Edit my details
          </button>
        </div>
      </div>

      {notes?.trim() && (
        <div className="reserve-note">
          <Info size={20} aria-hidden />
          <div>
            <strong>Good to know</strong>
            <p>{notes.trim()}</p>
          </div>
        </div>
      )}

      {rate.downpayment > 0 && (
        <p className="reserve-hint reserve-secure">
          <Lock size={15} aria-hidden />
          {held
            ? "We're holding your table. Finish the down payment to confirm it."
            : "You'll pay securely with PayMongo on the next screen."}
        </p>
      )}
    </>
  );
}

type SuccessStepProps = {
  company: string | null;
  date: string;
  time: string;
  partySize: number;
  area: Area;
  table: TableItem | null;
  details: CustomerDetails;
  slotId: string | null;
  notes?: string | null;
  onRestart: () => void;
};

export function SuccessStep({
  company,
  date,
  time,
  partySize,
  area,
  table,
  details,
  slotId,
  notes,
  onRestart,
}: SuccessStepProps) {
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
          <Words text={name ? `You're booked, ${name}!` : "You're booked!"} />
        </h1>
        <p className="reserve-sub">
          See you {formatLongDate(date)} at {formatTimeLabel(time)}.
        </p>
      </header>

      <div className="reserve-block">
        <Ticket
          company={company}
          photo={table?.picture ?? area.photoUrl}
          date={date}
          time={time}
          guests={partySize}
          stamp="Reserved"
          rows={[
            ["Area", area.name],
            ["Table", table?.name],
            ["Name", details.name.trim()],
            ["Reference", slotId ? slotId.slice(0, 8).toUpperCase() : null],
          ]}
        />
      </div>

      {notes?.trim() && (
        <div className="reserve-note">
          <Smile size={20} aria-hidden />
          <div>
            <strong>A note from {company || "the restaurant"}</strong>
            <p>{notes.trim()}</p>
          </div>
        </div>
      )}

      <div className="reserve-block">
        <button type="button" className="reserve-secondary" onClick={onRestart}>
          Book another table
        </button>
      </div>
    </>
  );
}
