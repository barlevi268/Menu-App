// Event bookings: a guest asks for the whole venue on a date, from a start time to an end time.
// What can be asked for comes from the restaurant's settings; the team confirms each request.
// Pure helpers, so the screens only draw what these work out.

export type BookingKind = "table" | "event";

/** What the restaurant allows, as its reservation settings publish it. */
export type EventSettings = {
  enabled?: boolean;
  /** Weekdays that can be asked for: 0 is Sunday, 6 is Saturday. */
  days?: number[];
  /** The earliest an event can start, `HH:MM`. */
  startTime?: string;
  /** The latest an event can end. At or before the start, that is on the following day. */
  endTime?: string;
  minNoticeDays?: number;
  maxGuests?: number | null;
  notes?: string | null;
};

export type EventHold = { date: string; startTime: string; endTime: string };

/** The settings, with the dates that can be asked for and the hours already taken by confirmed events. */
export type EventAvailability = {
  enabled: boolean;
  days: number[];
  startTime: string;
  endTime: string;
  minNoticeDays: number;
  maxGuests: number | null;
  notes: string | null;
  minEventMinutes: number;
  /** Today's date at the restaurant. */
  today: string;
  /** The time of day at the restaurant when asked, in minutes. Null when the server did not say. */
  nowMinutes: number | null;
  firstDate: string;
  lastDate: string;
  booked: EventHold[];
};

export const EVENT_STEP_MINUTES = 30;
export const DEFAULT_EVENT_GUESTS = 20;
/** The most guests the server takes for one event. */
export const EVENT_GUEST_LIMIT = 10000;

const DAY_MINUTES = 24 * 60;
const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");

/** Minutes since midnight of a 24-hour `HH:MM`, or null when it is not a time. */
export const clockMinutes = (value: unknown): number | null => {
  const match = typeof value === "string" ? /^(\d{1,2}):(\d{2})/.exec(value.trim()) : null;
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
};

/** `HH:MM` for minutes since midnight. Minutes past midnight wrap to the next day. */
export const clockTime = (minutes: number) => {
  const inDay = ((Math.round(minutes) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
};

const dayNumber = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
};

export const addDays = (iso: string, days: number) => new Date((dayNumber(iso) + days) * DAY_MS).toISOString().slice(0, 10);

/** 0 for Sunday to 6 for Saturday. */
export const weekdayOf = (iso: string) => new Date(dayNumber(iso) * DAY_MS).getUTCDay();

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

const readHolds = (value: unknown): EventHold[] =>
  Array.isArray(value)
    ? value.filter(
        (hold): hold is EventHold =>
          Boolean(hold) &&
          isDate((hold as EventHold).date) &&
          clockMinutes((hold as EventHold).startTime) !== null &&
          clockMinutes((hold as EventHold).endTime) !== null
      )
    : [];

/** Reads the server's answer. Null when it is not one, or when events are off. */
export const readAvailability = (data: unknown): EventAvailability | null => {
  if (!data || typeof data !== "object") return null;
  const source = data as Record<string, unknown>;
  const start = clockMinutes(source.startTime);
  const end = clockMinutes(source.endTime);
  if (source.enabled !== true || start === null || end === null) return null;
  if (!isDate(source.today) || !isDate(source.firstDate) || !isDate(source.lastDate)) return null;
  const whole = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : null);
  const maxGuests = whole(source.maxGuests);
  return {
    enabled: true,
    days: Array.isArray(source.days)
      ? source.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6)
      : [0, 1, 2, 3, 4, 5, 6],
    startTime: clockTime(start),
    endTime: clockTime(end),
    minNoticeDays: Math.max(0, whole(source.minNoticeDays) ?? 0),
    maxGuests: maxGuests !== null && maxGuests >= 1 ? maxGuests : null,
    notes: typeof source.notes === "string" && source.notes.trim() ? source.notes.trim() : null,
    minEventMinutes: Math.max(EVENT_STEP_MINUTES, whole(source.minEventMinutes) ?? 60),
    today: source.today,
    nowMinutes: clockMinutes(source.now),
    firstDate: source.firstDate,
    lastDate: source.lastDate,
    booked: readHolds(source.booked),
  };
};

/** The hours confirmed events have the venue, and how long a table booking is taken to sit. */
export type VenueHolds = { holds: EventHold[]; sittingMinutes: number };

/** Reads the same answer for someone booking a table. Null when it does not say. */
export const readVenueHolds = (data: unknown): VenueHolds | null => {
  if (!data || typeof data !== "object") return null;
  const { booked, tableSittingMinutes: sitting } = data as Record<string, unknown>;
  if (!Array.isArray(booked) || typeof sitting !== "number" || !(sitting > 0)) return null;
  return { holds: readHolds(booked), sittingMinutes: sitting };
};

type Span = { start: number; end: number };

/** A start and an end on one continuous timeline of minutes, so that different dates compare. */
const spanOf = (date: string, startTime: string, endTime: string): Span | null => {
  const start = clockMinutes(startTime);
  const end = clockMinutes(endTime);
  if (start === null || end === null) return null;
  const base = dayNumber(date) * DAY_MINUTES;
  return { start: base + start, end: base + (end <= start ? end + DAY_MINUTES : end) };
};

const holdsOf = (availability: EventAvailability) =>
  availability.booked
    .map((hold) => spanOf(hold.date, hold.startTime, hold.endTime))
    .filter((span): span is Span => span !== null);

/** The hours events can run on a date. The end is past midnight when the window is. */
const windowOf = (availability: EventAvailability, date: string) =>
  spanOf(date, availability.startTime, availability.endTime)!;

/**
 * The event, if any, that has the venue while a table booked for this date and time would be
 * sitting. Tables give way to a confirmed event.
 */
export const eventHolding = (venue: VenueHolds, date: string, time: string): EventHold | null => {
  const at = clockMinutes(time);
  if (at === null) return null;
  const start = dayNumber(date) * DAY_MINUTES + at;
  return (
    venue.holds.find((hold) => {
      const span = spanOf(hold.date, hold.startTime, hold.endTime);
      return span !== null && start < span.end && start + venue.sittingMinutes > span.start;
    }) ?? null
  );
};

export type EventStart = {
  time: string;
  /** Another event already has the venue then. */
  taken: boolean;
};

/**
 * The times an event can start on a date, every half hour. An event starts on its date, so the
 * hours of a window that runs past midnight are for ending in, not for starting. Today, what has
 * passed is no longer offered.
 */
export const eventStarts = (availability: EventAvailability, date: string): EventStart[] => {
  const nowMinutes = date === availability.today ? availability.nowMinutes : null;
  const window = windowOf(availability, date);
  const holds = holdsOf(availability);
  const base = dayNumber(date) * DAY_MINUTES;
  const midnight = base + DAY_MINUTES;
  const starts: EventStart[] = [];
  for (let at = window.start; at < midnight && at + availability.minEventMinutes <= window.end; at += EVENT_STEP_MINUTES) {
    if (nowMinutes !== null && at - base <= nowMinutes) continue;
    const shortest = { start: at, end: at + availability.minEventMinutes };
    starts.push({
      time: clockTime(at - base),
      taken: holds.some((hold) => hold.start < shortest.end && shortest.start < hold.end),
    });
  }
  return starts;
};

export type EventEnd = {
  time: string;
  nextDay: boolean;
  /** How long the event would be. */
  minutes: number;
};

/** The times an event starting at `startTime` can end: up to the last hour allowed, or to the next event. */
export const eventEnds = (availability: EventAvailability, date: string, startTime: string): EventEnd[] => {
  const window = windowOf(availability, date);
  const base = dayNumber(date) * DAY_MINUTES;
  const picked = clockMinutes(startTime);
  if (picked === null) return [];
  const start = base + picked;
  if (start < window.start || start >= window.end) return [];
  const nextHold = holdsOf(availability)
    .filter((hold) => hold.end > start)
    .reduce((soonest, hold) => Math.min(soonest, Math.max(hold.start, start)), window.end);
  const ends: EventEnd[] = [];
  for (let at = start + availability.minEventMinutes; at <= Math.min(window.end, nextHold); at += EVENT_STEP_MINUTES) {
    ends.push({ time: clockTime(at - base), nextDay: at - base >= DAY_MINUTES, minutes: at - start });
  }
  return ends;
};

export type EventDayState = "open" | "closed" | "early" | "late" | "full";

/** Whether a date can be asked for, and if not, why. */
export const eventDayState = (availability: EventAvailability, date: string): EventDayState => {
  if (date < availability.firstDate) return "early";
  if (date > availability.lastDate) return "late";
  if (!availability.days.includes(weekdayOf(date))) return "closed";
  return eventStarts(availability, date).some((start) => !start.taken) ? "open" : "full";
};

export type CalendarMonth = {
  /** `2027-01` */
  key: string;
  label: string;
  /** Empty cells before the 1st, so that it falls under its weekday. */
  lead: number;
  days: string[];
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** Every month from the first date that can be asked for to the last. */
export const eventMonths = (availability: EventAvailability): CalendarMonth[] => {
  const [firstYear, firstMonth] = availability.firstDate.split("-").map(Number);
  const [lastYear, lastMonth] = availability.lastDate.split("-").map(Number);
  const months: CalendarMonth[] = [];
  let year = firstYear;
  let month = firstMonth;
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    const key = `${year}-${pad(month)}`;
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    months.push({
      key,
      label: `${MONTHS[month - 1]} ${year}`,
      lead: weekdayOf(`${key}-01`),
      days: Array.from({ length }, (_, day) => `${key}-${pad(day + 1)}`),
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
};

/** How long an event runs, in minutes. An end at or before the start is on the following day. */
export const eventMinutes = (startTime: string, endTime: string) => {
  const start = clockMinutes(startTime) ?? 0;
  const end = clockMinutes(endTime) ?? 0;
  return end <= start ? end + DAY_MINUTES - start : end - start;
};

/** `4 hours`, `1 hour`, `2 hr 30 min`. */
export const formatDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!rest) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return hours ? `${hours} hr ${rest} min` : `${rest} min`;
};

/** A short one for a time chip: `4 hrs`, `1 hr`, `2.5 hrs`. */
export const formatShortDuration = (minutes: number) => {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const FROM_MONDAY = [1, 2, 3, 4, 5, 6, 0];

/**
 * The days events can be asked for, to follow "Events can be booked": `any day`, `on Saturdays`,
 * `Friday to Sunday`, `on Mondays, Wednesdays and Fridays`.
 */
export const describeEventDays = (days: number[]) => {
  const chosen = FROM_MONDAY.filter((day) => days.includes(day));
  if (chosen.length === 7 || chosen.length === 0) return "any day";
  if (chosen.length === 1) return `on ${WEEKDAYS[chosen[0]]}s`;
  const first = FROM_MONDAY.indexOf(chosen[0]);
  const inARow = chosen.every((day, index) => FROM_MONDAY.indexOf(day) === first + index);
  if (inARow && chosen.length > 2) return `${WEEKDAYS[chosen[0]]} to ${WEEKDAYS[chosen[chosen.length - 1]]}`;
  const names = chosen.map((day) => `${WEEKDAYS[day]}s`);
  return `on ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

/** How many guests an event can be asked for. */
export const guestLimit = (availability: Pick<EventAvailability, "maxGuests"> | null) =>
  Math.min(EVENT_GUEST_LIMIT, availability?.maxGuests ?? EVENT_GUEST_LIMIT);

/** A word for the size of the gathering. */
export const crowdCaption = (guests: number, limit: number | null) => {
  if (limit !== null && guests >= limit) return `${limit} is the most we can host`;
  if (guests <= 12) return "An intimate gathering";
  if (guests <= 30) return "A proper get-together";
  if (guests <= 60) return "Now that's a party";
  if (guests <= 120) return "A full house!";
  return "The whole town's coming!";
};
