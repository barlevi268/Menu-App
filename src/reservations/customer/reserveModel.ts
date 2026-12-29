import type { GridRect } from "../gridLayout";
import { apiFetch } from "../../telemetry";
import type { EventSettings } from "./eventModel";

export const TABLE_COLS = 96;
export const TABLE_ROWS = 64;
export const LONG_AXIS = 96;
export const SHORT_AXIS = 64;
export const OBJECT_STRIPE = 3;

const TIME_SLOTS = [
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
  "20:30",
  "21:00",
  "21:30",
];

export const BOOKING_WINDOW_DAYS = 60;
export const MIN_PARTY_SIZE = 2;
export const DEFAULT_MAX_PARTY_SIZE = 20;

/** `kind` comes first where the restaurant also takes events: a table, or the whole venue. */
export type Step = "kind" | "date" | "time" | "area" | "table" | "guest" | "review" | "success";

type Kind = "table" | "object";
export type Shape =
  | "square"
  | "circle"
  | "l-shape"
  | "c-shape"
  | "image"
  | "label"
  | "separator";

export type DayRate = { price: number; downpayment: number };

export type TableItem = GridRect & {
  id: string;
  kind: Kind;
  shape: Shape;
  rotation: number;
  name: string;
  capacity: number;
  rates: DayRate[];
  picture: string | null;
  pictureUrl?: string | null;
  imageAspectRatio?: number;
  description: string;
};

export type Area = {
  id: string;
  name: string;
  items: TableItem[];
  photoUrl?: string | null;
  seats?: number | null;
  /** The area's own opening hours as the restaurant wrote them, e.g. "8:00 - 21:30". */
  hours?: string | null;
};

export type FloorplanItem = GridRect & {
  id: string;
  areaId: string;
};

export type FloorplanLayout = {
  background: string | null;
  orientation: "horizontal" | "vertical";
  items: FloorplanItem[];
};

export type CustomerDetails = {
  name: string;
  phone: string;
  email: string;
  notes: string;
};

export type ReservationPreferences = {
  slotDurationMinutes?: number | null;
  openingHour?: number | null;
  closingHour?: number | null;
  maxPartySize?: number | null;
  preConfirmationNotes?: string | null;
  postConfirmationNotes?: string | null;
  /** Left out by servers that know nothing of events. */
  events?: EventSettings | null;
};

export type ReservationCompany = {
  id?: string | null;
  name?: string | null;
  address?: string | null;
};

export type PreferencesResponse = {
  company?: ReservationCompany | null;
  preferences?: ReservationPreferences | null;
  areas?: Array<{
    id: string;
    name: string;
    slots?: number | null;
    photoUrl?: string | null;
    timeAvailable?: string | null;
  }> | null;
};

export type LayoutResponse = {
  schemaVersion: 1;
  companyId: string;
  floorplan: {
    orientation: "horizontal" | "vertical";
    backgroundImageUrl?: string | null;
    background?: string | null;
    items: FloorplanItem[];
  };
  areas: Array<{
    id: string;
    name: string;
    items: TableItem[];
  }>;
};

export type ReservationSlot = {
  id: string;
  date: string;
  time: string;
  areaId?: string;
  area_id?: string;
  tableId?: string | null;
};

export type ReservationPayment = {
  amount?: number | null;
  status?: "unpaid" | "paid" | "failed" | string | null;
  paymentLink?: string | null;
  currency?: string | null;
};

export type ConfirmationResponse = {
  date?: string | null;
  time?: string | null;
  area?: { id?: string | null; name?: string | null; picture?: string | null } | null;
  customerName?: string | null;
};

export type RouteContext = {
  companyIdOrSlug: string;
  confirmationSlotId: string | null;
};

export const cx = (...parts: Array<string | false | null | undefined>) =>
  parts.filter(Boolean).join(" ");

export const normalizeRotation = (rotation = 0) => ((rotation % 360) + 360) % 360;

export const toLocalISODate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const parseISODate = (iso: string) => new Date(`${iso}T00:00:00`);

export const formatMoney = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(value || 0);

export const formatDateLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(parseISODate(iso));

export const formatLongDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(parseISODate(iso));

export const formatTimeLabel = (hhmm: string) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(`2026-01-01T${hhmm.slice(0, 5)}:00`));

/** The parts a day chip shows. `offset` is the number of days from today. */
export const dayParts = (iso: string, offset: number) => {
  const date = parseISODate(iso);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date);
  return {
    label: offset === 0 ? "Today" : offset === 1 ? "Tmrw" : weekday,
    day: date.getDate(),
    month: new Intl.DateTimeFormat("en-US", { month: "short" }).format(date),
    spoken: `${offset === 0 ? "Today, " : offset === 1 ? "Tomorrow, " : ""}${formatLongDate(iso)}`,
  };
};

const toMinutes = (hhmm: string) => {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

/** A time earlier today can no longer be booked. */
export const isPastTime = (dateISO: string, hhmm: string, now = new Date()) =>
  dateISO === toLocalISODate(now) && toMinutes(hhmm) <= now.getHours() * 60 + now.getMinutes();

const DAY_PARTS = ["Late night", "Morning", "Afternoon", "Evening"] as const;
export type DayPart = (typeof DAY_PARTS)[number];

export const groupTimes = (times: string[]) => {
  const groups = new Map<DayPart, string[]>();
  for (const time of times) {
    const hour = Math.floor(toMinutes(time) / 60);
    const part: DayPart = hour < 5 ? "Late night" : hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
    groups.set(part, [...(groups.get(part) ?? []), time]);
  }
  return DAY_PARTS.filter((part) => groups.has(part)).map((part) => ({ part, times: groups.get(part)! }));
};

export const pluralize = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export const getRouteContext = (): RouteContext => {
  const params = new URLSearchParams(window.location.search);
  const segments = window.location.pathname.split("/").filter(Boolean);
  const paramCompanyId =
    params.get("companyId") ||
    params.get("companyID") ||
    params.get("id") ||
    params.get("cid") ||
    "";
  const fallbackCompanyId = import.meta.env.VITE_COMPANY_ID || "";

  if (segments[0] === "reservations" && segments[1] === "confirmation") {
    return {
      confirmationSlotId: segments[2] || params.get("slotId") || null,
      companyIdOrSlug: paramCompanyId || fallbackCompanyId,
    };
  }

  if (segments[0] === "reservations") {
    return {
      confirmationSlotId: null,
      companyIdOrSlug: paramCompanyId || segments[1] || "",
    };
  }

  if (segments[0] === "table-reservation" || segments[0] === "reserve-table") {
    return {
      confirmationSlotId: null,
      companyIdOrSlug: paramCompanyId || segments[1] || fallbackCompanyId,
    };
  }

  return {
    confirmationSlotId: params.get("slotId"),
    companyIdOrSlug: paramCompanyId || fallbackCompanyId,
  };
};

export const getResponseError = async (res: Response) => {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      const data = await res.json();
      return data?.message ? String(data.message) : JSON.stringify(data);
    } catch {
      /* ignore malformed error body */
    }
  }
  const text = await res.text().catch(() => "");
  return text || `Request failed with status ${res.status}`;
};

const parseListResponse = async (res: Response) => {
  const data = await res.json();
  return Array.isArray(data) ? data : data?.data ?? data?.documents ?? [];
};

export const fetchVacantSlots = async (
  baseUrl: string,
  query: { companyId: string; areaId: string; date: string; tableId?: string },
  signal?: AbortSignal
): Promise<ReservationSlot[]> => {
  const url = new URL(`${baseUrl}/reservations/slots/vacant`);
  url.searchParams.set("companyId", query.companyId);
  url.searchParams.set("areaId", query.areaId);
  if (query.tableId) url.searchParams.set("tableId", query.tableId);
  url.searchParams.set("from", query.date);
  url.searchParams.set("to", query.date);
  const res = await apiFetch(url.toString(), { headers: { Accept: "application/json" }, signal });
  if (!res.ok) throw new Error(await getResponseError(res));
  return parseListResponse(res);
};

export const buildTimeSlots = (preferences: ReservationPreferences | null) => {
  const openingHour = preferences?.openingHour ?? 11;
  const closingHour = preferences?.closingHour ?? 22;
  const duration = preferences?.slotDurationMinutes ?? 30;
  const start = Math.max(0, openingHour * 60);
  const end = Math.min(24 * 60, closingHour * 60);
  if (duration <= 0 || start >= end) return TIME_SLOTS;

  const slots: string[] = [];
  for (let minutes = start; minutes + duration <= end; minutes += duration) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    slots.push(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
  }
  return slots.length ? slots : TIME_SLOTS;
};

const emptyRates = (): DayRate[] =>
  Array.from({ length: 7 }, () => ({ price: 0, downpayment: 0 }));

const normalizeItems = (items: Array<Partial<TableItem>> = []) =>
  items.map((item) => ({
    ...item,
    id: item.id ?? `item_${Math.random().toString(36).slice(2)}`,
    kind: item.kind ?? "table",
    shape: item.shape ?? "square",
    col: item.col ?? 0,
    row: item.row ?? 0,
    w: item.w ?? 8,
    h: item.h ?? 8,
    rotation: item.rotation ?? 0,
    capacity: item.capacity ?? 2,
    name: item.name ?? "Table",
    rates:
      Array.isArray(item.rates) && item.rates.length >= 7
        ? item.rates
        : emptyRates(),
    picture: item.picture ?? item.pictureUrl ?? null,
    pictureUrl: item.pictureUrl ?? item.picture ?? null,
    description: item.description ?? "",
  })) as TableItem[];

export const normalizeLayout = (
  layout: LayoutResponse,
  publishedAreas: PreferencesResponse["areas"]
) => ({
  areas: (layout.areas ?? []).map((area): Area => {
    const published = publishedAreas?.find((entry) => entry.id === area.id);
    return {
      id: area.id,
      name: area.name,
      items: normalizeItems(area.items ?? []),
      photoUrl: published?.photoUrl ?? null,
      seats: published?.slots ?? null,
      hours: published?.timeAvailable ?? null,
    };
  }),
  floorplan: {
    background: layout.floorplan?.backgroundImageUrl ?? layout.floorplan?.background ?? null,
    orientation: layout.floorplan?.orientation ?? "horizontal",
    items: Array.isArray(layout.floorplan?.items) ? layout.floorplan.items : [],
  } satisfies FloorplanLayout,
});

export const tablesOf = (area: Area) => area.items.filter((item) => item.kind === "table");

/**
 * The pictures the steps ahead will show, soonest first: what is inside the area the guest
 * picked, then the floor plan and each area's photo, then what is inside the other areas.
 */
export const picturesAhead = (areas: Area[], floorplan: FloorplanLayout, picked: Area | null) => {
  // A map draws its picture objects at once. A table shows its picture when it is tapped.
  const inside = (area: Area) =>
    [...area.items.filter((item) => item.kind !== "table" && item.shape === "image"), ...tablesOf(area)].map(
      (item) => item.picture
    );
  return [
    ...(picked ? inside(picked) : []),
    areas.length > 1 ? floorplan.background : null,
    ...areas.map((area) => area.photoUrl),
    ...areas.filter((area) => area !== picked).flatMap(inside),
  ];
};

// Areas without tables on the map are booked by area and time slot only.
export const hasTables = (area: Area) => area.items.some((item) => item.kind === "table");

/** The largest table of an area, or null for areas booked without tables. */
export const largestTable = (area: Area) => {
  const capacities = tablesOf(area).map((table) => table.capacity);
  return capacities.length ? Math.max(...capacities) : null;
};

/** Whether the party can sit in the area. Areas without tables take any party. */
export const areaFits = (area: Area, partySize: number) => {
  const largest = largestTable(area);
  return largest === null || largest >= partySize;
};

const DAY_MINUTES = 24 * 60;
const BOOKING_STEP_MINUTES = 30;

/**
 * The times an area takes bookings, read the way the server reads its hours: "8:00 - 21:30" gives a
 * time every half hour, the last one half an hour before closing, and an end before the start runs
 * past midnight. Null when the hours can't be read, so that nothing is ruled out by a guess.
 */
export const areaOpenTimes = (area: Area): string[] | null => {
  const match = area.hours?.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const close = Number(match[3]) * 60 + Number(match[4]);
  if (start === close || (start > close && start >= DAY_MINUTES)) return null;
  const end = start < close ? close : close + DAY_MINUTES;
  const times: string[] = [];
  for (let at = start; at + BOOKING_STEP_MINUTES <= end; at += BOOKING_STEP_MINUTES) {
    const minutes = at % DAY_MINUTES;
    times.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  }
  return times.sort();
};

/** Whether an area takes bookings at a time. An area whose hours can't be read is never ruled out. */
export const areaOpenAt = (area: Area, time: string) => areaOpenTimes(area)?.includes(time) ?? true;

/**
 * Why an area can't take this booking, in a few words for its card, or "" when it can.
 * `time` is the time already chosen, or "" when the time is chosen after the area.
 */
export const areaBlock = (area: Area, partySize: number, time: string) => {
  if (!areaFits(area, partySize)) return `Seats up to ${largestTable(area)}`;
  if (time && !areaOpenAt(area, time)) return `Closed at ${formatTimeLabel(time)}`;
  return "";
};

/**
 * The times to offer for areas booked by table. The restaurant's general hours come first, kept to
 * the times at least one of the areas is open. Where the two never meet, the areas' own times are
 * what can really be booked.
 */
export const openTimes = (general: string[], areas: Area[]) => {
  const open = general.filter((time) => areas.some((area) => areaOpenAt(area, time)));
  if (open.length) return open;
  const own = Array.from(new Set(areas.flatMap((area) => areaOpenTimes(area) ?? []))).sort();
  return own.length ? own : general;
};

export const layerFor = (item: TableItem) =>
  item.kind === "table" ? "table" : item.shape === "label" ? "label" : "shape";

export const objectZ = (item: TableItem) =>
  layerFor(item) === "shape" ? 10 : layerFor(item) === "label" ? 20 : 30;

export const polygonPath = (pts: number[][]) =>
  pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`).join(" ") +
  " Z";

export function lcPolygon(
  shape: Shape,
  W: number,
  H: number,
  t: number,
  rotation: number
) {
  if (shape === "l-shape") {
    switch (normalizeRotation(rotation)) {
      case 90:
        return [[0, 0], [W, 0], [W, t], [t, t], [t, H], [0, H]];
      case 180:
        return [[0, 0], [W, 0], [W, H], [W - t, H], [W - t, t], [0, t]];
      case 270:
        return [[W, 0], [W, H], [0, H], [0, H - t], [W - t, H - t], [W - t, 0]];
      default:
        return [[0, 0], [t, 0], [t, H - t], [W, H - t], [W, H], [0, H]];
    }
  }

  switch (normalizeRotation(rotation)) {
    case 90:
      return [[0, 0], [W, 0], [W, H], [W - t, H], [W - t, t], [t, t], [t, H], [0, H]];
    case 180:
      return [[0, 0], [W, 0], [W, H], [0, H], [0, H - t], [W - t, H - t], [W - t, t], [0, t]];
    case 270:
      return [[0, 0], [0, H], [W, H], [W, 0], [W - t, 0], [W - t, H - t], [t, H - t], [t, 0]];
    default:
      return [[0, 0], [W, 0], [W, t], [t, t], [t, H - t], [W, H - t], [W, H], [0, H]];
  }
}

/** Guest details checks, matching the ordering flow and what the API accepts. */
export const guestErrors = (details: CustomerDetails) => {
  const digits = details.phone.replace(/\D/g, "");
  const email = details.email.trim();
  return {
    name: !details.name.trim() && "Enter your name so we know who to expect.",
    phone:
      (!/^[+\d() .-]+$/.test(details.phone.trim()) || digits.length < 7 || digits.length > 15) &&
      "Enter a phone number with 7 to 15 digits.",
    email: Boolean(email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && "Check the email address, or leave it empty.",
  };
};
