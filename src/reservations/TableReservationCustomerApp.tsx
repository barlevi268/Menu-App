import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import {
  AlertCircle,
  Armchair,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarHeart,
  Check,
  Clock3,
  CreditCard,
  Hourglass,
  Info,
  MapPin,
  PartyPopper,
  RefreshCw,
  Users,
} from "lucide-react";
import MenuBrand from "../menu/components/MenuBrand";
import { apiFetch } from "../telemetry";
import {
  Confetti,
  PoweredByOrda,
  ReserveCta,
  ReserveFrame,
  StateScreen,
  SummaryChips,
  Ticket,
  Words,
  type SummaryChip,
} from "./customer/ReserveBits";
import type { TableNudge } from "./customer/ReserveMaps";
import {
  AreaStep,
  DateStep,
  GuestStep,
  ReviewStep,
  StepHead,
  SuccessStep,
  TableStep,
  TimeStep,
} from "./customer/ReserveSteps";
import {
  BOOKING_WINDOW_DAYS,
  DEFAULT_MAX_PARTY_SIZE,
  MIN_PARTY_SIZE,
  areaBlock,
  areaFits,
  buildTimeSlots,
  cx,
  fetchVacantSlots,
  firstName,
  formatDateLabel,
  formatMoney,
  formatTimeLabel,
  getResponseError,
  getRouteContext,
  guestErrors,
  hasTables,
  isPastTime,
  largestTable,
  normalizeLayout,
  openTimes,
  picturesAhead,
  pluralize,
  tablesOf,
  toLocalISODate,
  type Area,
  type ConfirmationResponse,
  type CustomerDetails,
  type FloorplanLayout,
  type LayoutResponse,
  type PreferencesResponse,
  type ReservationCompany,
  type ReservationPayment,
  type ReservationPreferences,
  type ReservationSlot,
  type Step,
  type TableItem,
} from "./customer/reserveModel";
import {
  recallBooking,
  rememberBooking,
  settleBooking,
  unfinishedBooking,
  useReserveBrand,
} from "./customer/useReserveBrand";
import { warmPictures } from "./customer/warmPictures";

type Config = { areas: Area[]; floorplan: FloorplanLayout };
type AreaTimes = { key: string; slots: ReservationSlot[]; error: string };
/** What is known about each table of one area on one day at one time: its free slot, or that it is taken. */
type TableChecks = { key: string; found: Record<string, ReservationSlot | "taken"> };

/** A booking made here and waiting for its down payment. */
type Held = { areaId: string; date: string; tableId: string | null; slot: ReservationSlot; paymentLink: string };

const NO_CHECKS: TableChecks["found"] = {};
/** How many tables are asked about at once, and at most, when a table map opens. */
const TABLE_CHECK_LANES = 4;
const MAX_TABLE_CHECKS = 24;

const emptyConfig = (): Config => ({
  areas: [],
  floorplan: { background: null, orientation: "horizontal", items: [] },
});

const JSON_HEADERS = { Accept: "application/json" };

const LOADING_LINES = ["Setting the table…", "Polishing the glasses…", "Checking the book…"];

// What the main button says when it leads to each step.
const LEADS_TO: Partial<Record<Step, string>> = {
  time: "Pick a time",
  area: "Choose where to sit",
  table: "Pick your table",
  guest: "Add your details",
  review: "Review booking",
};

const SLIDE: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 28 }),
  center: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 380, damping: 34 } },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -28,
    transition: { duration: 0.14, ease: "easeIn" },
  }),
};

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

export default function TableReservationCustomerApp() {
  const baseUrl = useMemo(() => import.meta.env.VITE_API_BASE_URL || "https://api.orda.co", []);
  const route = useMemo(getRouteContext, []);

  if (route.confirmationSlotId) {
    return (
      <ReservationConfirmation
        baseUrl={baseUrl}
        slotId={route.confirmationSlotId}
        routeCompanyKey={route.companyIdOrSlug}
      />
    );
  }

  return <ReservationBooking baseUrl={baseUrl} companyKey={route.companyIdOrSlug} />;
}

function Loader() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setLine((current) => (current + 1) % LOADING_LINES.length), 1600);
    return () => window.clearInterval(timer);
  }, []);
  return <StateScreen thinking title={LOADING_LINES[line]} />;
}

function ReservationBooking({ baseUrl, companyKey }: { baseUrl: string; companyKey: string }) {
  const [config, setConfig] = useState(emptyConfig);
  const [loading, setLoading] = useState(Boolean(companyKey));
  const [loadError, setLoadError] = useState("");
  const [loadTry, setLoadTry] = useState(0);
  const [company, setCompany] = useState<ReservationCompany | null>(null);
  const [preferences, setPreferences] = useState<ReservationPreferences | null>(null);
  const [companyId, setCompanyId] = useState("");

  const todayISO = useMemo(() => toLocalISODate(new Date()), []);
  const [step, setStep] = useState<Step>("date");
  const [direction, setDirection] = useState(1);
  const [date, setDate] = useState(todayISO);
  const [time, setTime] = useState("");
  const [areaId, setAreaId] = useState("");
  const [tableId, setTableId] = useState("");
  const [partySize, setPartySize] = useState(MIN_PARTY_SIZE);
  const [details, setDetails] = useState<CustomerDetails>({ name: "", phone: "", email: "", notes: "" });

  const [checks, setChecks] = useState<TableChecks>({ key: "", found: NO_CHECKS });
  // Slots the server turned down when booking. They stay taken, whatever a later look at the map says.
  const [refused, setRefused] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingTableId, setCheckingTableId] = useState<string | null>(null);
  const [tableNotice, setTableNotice] = useState("");
  const [nudge, setNudge] = useState<TableNudge | null>(null);
  const tableCheck = useRef(0);

  const [areaTimes, setAreaTimes] = useState<AreaTimes | null>(null);
  const [areaTimesTry, setAreaTimesTry] = useState(0);

  const [guestAttempt, setGuestAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedSlotId, setSubmittedSlotId] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);
  // A guest who leaves the payment page comes back to a booking that is already held for them.
  const [held, setHeld] = useState<Held | null>(null);
  const [unfinished] = useState(() => unfinishedBooking(companyKey));
  // Once the guest has moved between steps, each new step takes the focus.
  const moved = useRef(false);

  const { brand, preferences: look, ready } = useReserveBrand({
    baseUrl,
    companyKey,
    companyId: companyId || null,
    configDone: !loading,
  });

  const { areas, floorplan } = config;
  const onlyArea = areas.length === 1 ? areas[0] : null;
  const selectedArea = areas.find((area) => area.id === areaId) ?? null;
  const slotOnly = Boolean(selectedArea && !hasTables(selectedArea));
  // Areas booked without a table each publish their own times, so there the area comes before the time.
  const areaFirst = areas.some((area) => !hasTables(area));
  const steps = useMemo<Step[]>(() => {
    const order: Step[] = !areaFirst
      ? ["date", "time", "area", "table", "guest", "review", "success"]
      : slotOnly
        ? ["date", "area", "time", "guest", "review", "success"]
        : ["date", "area", "time", "table", "guest", "review", "success"];
    // A restaurant with one area has nothing to choose there.
    return onlyArea ? order.filter((entry) => entry !== "area") : order;
  }, [areaFirst, slotOnly, onlyArea]);
  const stepIndex = steps.indexOf(step);

  // A table counts as picked for as long as it is known to be free.
  const checksKey = `${areaId}|${date}|${time}`;
  const found = useMemo(() => {
    const seen = checks.key === checksKey ? checks.found : NO_CHECKS;
    const lost = Array.from(refused)
      .filter((entry) => entry.startsWith(`${checksKey}|`))
      .map((entry) => entry.slice(checksKey.length + 1));
    return lost.length ? { ...seen, ...Object.fromEntries(lost.map((id) => [id, "taken" as const])) } : seen;
  }, [checks, refused, checksKey]);
  const heldHere = held && held.areaId === areaId && held.date === date ? held : null;
  const heldTableId = heldHere && heldHere.slot.time === time ? heldHere.tableId : null;
  // The guest's own held table reads as taken to everyone else, not to them.
  const checkOf = (id: string) => (heldHere && heldTableId === id ? heldHere.slot : found[id]);
  const pickedTable = selectedArea?.items.find((item) => item.id === tableId && item.kind === "table") ?? null;
  const pickedCheck = pickedTable ? checkOf(pickedTable.id) : undefined;
  const selectedSlot = pickedCheck && pickedCheck !== "taken" ? pickedCheck : null;
  const selectedTable = selectedSlot ? pickedTable : null;
  const lostTable = pickedCheck === "taken" ? pickedTable : null;
  const fittingTables = useMemo(
    () => (selectedArea ? tablesOf(selectedArea).filter((table) => table.capacity >= partySize) : []),
    [selectedArea, partySize]
  );
  const takenTableIds = useMemo(
    () =>
      new Set(
        fittingTables
          .filter((table) => found[table.id] === "taken" && table.id !== heldTableId)
          .map((table) => table.id)
      ),
    [fittingTables, found, heldTableId]
  );
  const pendingTableIds = useMemo(
    () =>
      new Set(
        checkingAll
          ? fittingTables.filter((table) => !found[table.id] && table.id !== heldTableId).map((table) => table.id)
          : []
      ),
    [checkingAll, fittingTables, found, heldTableId]
  );
  const soldOut = fittingTables.length > 0 && takenTableIds.size === fittingTables.length;
  const dayRate = selectedTable?.rates[new Date(`${date}T00:00:00`).getDay()];
  const rate = { price: Number(dayRate?.price) || 0, downpayment: Number(dayRate?.downpayment) || 0 };

  // With a table map everywhere, nobody can book for more guests than the biggest table seats.
  const maxParty = useMemo(() => {
    const limit = Number(preferences?.maxPartySize) > 0 ? Number(preferences?.maxPartySize) : DEFAULT_MAX_PARTY_SIZE;
    const seats = areas.map(largestTable);
    const biggest = seats.length && seats.every((count) => count !== null) ? Math.max(...(seats as number[])) : Infinity;
    return Math.max(1, Math.min(limit, biggest));
  }, [areas, preferences]);
  const minParty = Math.min(MIN_PARTY_SIZE, maxParty);

  const dates = useMemo(
    () =>
      Array.from({ length: BOOKING_WINDOW_DAYS }, (_, offset) => {
        const day = new Date();
        day.setDate(day.getDate() + offset);
        return toLocalISODate(day);
      }),
    []
  );
  const nextDay = dates[dates.indexOf(date) + 1] ?? null;

  const timesKey = `${areaId}|${date}`;
  const loadedTimes = areaTimes?.key === timesKey ? areaTimes : null;
  const areaSlots = useMemo(() => {
    const slots = (loadedTimes?.slots ?? []).filter((slot) => !refused.has(`${timesKey}|${slot.time}|`));
    // A time held for this guest is no longer vacant, and still theirs to finish paying for.
    const own = heldHere && !heldHere.tableId ? heldHere.slot : null;
    return own && !slots.some((slot) => slot.id === own.id)
      ? [...slots, own].sort((a, b) => a.time.localeCompare(b.time))
      : slots;
  }, [loadedTimes, heldHere, refused, timesKey]);
  const timesLoading = slotOnly && !loadedTimes;
  const timesError = slotOnly ? loadedTimes?.error ?? "" : "";
  const generalTimes = useMemo(() => buildTimeSlots(preferences), [preferences]);
  // The time already chosen when the area is picked: none where the area comes first.
  const areaTime = areaFirst ? "" : time;
  const offeredTimes = useMemo(() => {
    if (slotOnly) return Array.from(new Set(areaSlots.map((slot) => slot.time)));
    // An area picked before the time keeps the times to its own hours.
    return openTimes(generalTimes, selectedArea && (areaFirst || onlyArea) ? [selectedArea] : areas);
  }, [slotOnly, areaSlots, generalTimes, selectedArea, areaFirst, onlyArea, areas]);
  const times = offeredTimes.filter((slot) => !isPastTime(date, slot));
  const timesList = times.join();
  const bookingSlot = slotOnly ? areaSlots.find((slot) => slot.time === time) ?? null : selectedSlot;
  const resumesPayment = Boolean(held && bookingSlot && held.slot.id === bookingSlot.id);

  useEffect(() => {
    document.title = company?.name ? `${company.name} Reservations` : "Reservations";
  }, [company?.name]);

  useEffect(() => {
    if (!companyKey) return;
    const controller = new AbortController();

    async function loadSettings() {
      setLoading(true);
      setLoadError("");
      try {
        const options = { headers: JSON_HEADERS, signal: controller.signal };
        const key = encodeURIComponent(companyKey);
        const [preferencesRes, layoutRes] = await Promise.all([
          apiFetch(`${baseUrl}/public/reservations/preferences/${key}`, options),
          apiFetch(`${baseUrl}/public/reservations/layout/${key}`, options),
        ]);
        if (!preferencesRes.ok) throw new Error(await getResponseError(preferencesRes));
        if (!layoutRes.ok) throw new Error(await getResponseError(layoutRes));

        const preferencesData = (await preferencesRes.json()) as PreferencesResponse;
        const layoutData = (await layoutRes.json()) as LayoutResponse;
        if (controller.signal.aborted) return;

        setCompany(preferencesData.company ?? null);
        setPreferences(preferencesData.preferences ?? null);
        setCompanyId(layoutData.companyId || preferencesData.company?.id || companyKey);
        setConfig(normalizeLayout(layoutData, preferencesData.areas));
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(messageOf(error, "The reservation settings did not load."));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadSettings();
    return () => controller.abort();
  }, [baseUrl, companyKey, loadTry]);

  // Pictures load while the guest is busy with the steps before them: the opening screen's own
  // first, then the rest in the order the guest will meet them.
  const pictures = useMemo(
    () => [brand.cover, brand.logo, ...picturesAhead(areas, floorplan, selectedArea)],
    [brand.cover, brand.logo, areas, floorplan, selectedArea]
  );
  useEffect(() => {
    if (ready) warmPictures(pictures);
  }, [ready, pictures]);

  useEffect(() => {
    if (onlyArea && areaId !== onlyArea.id) setAreaId(onlyArea.id);
  }, [onlyArea, areaId]);

  useEffect(() => {
    setPartySize((size) => Math.min(Math.max(size, minParty), maxParty));
  }, [minParty, maxParty]);

  // A table is only known to be free for one day, time and area.
  useEffect(() => {
    tableCheck.current += 1;
    setTableId("");
    setCheckingTableId(null);
    setTableNotice("");
  }, [date, time, areaId]);

  const record = (key: string, id: string, result: ReservationSlot | "taken") =>
    setChecks((previous) => ({ key, found: { ...(previous.key === key ? previous.found : NO_CHECKS), [id]: result } }));

  // The map shows what is free as soon as it opens, and again each time the guest comes back to it.
  const checksTables = step === "table" && Boolean(selectedArea && companyId && time) && !slotOnly;
  useEffect(() => {
    if (!checksTables) return;
    const controller = new AbortController();
    const key = `${areaId}|${date}|${time}`;
    const queue = fittingTables.slice(0, MAX_TABLE_CHECKS).map((table) => table.id);
    const lane = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          const slots = await fetchVacantSlots(baseUrl, { companyId, areaId, date, tableId: id }, controller.signal);
          if (controller.signal.aborted) return;
          record(key, id, slots.find((slot) => slot.time === time) ?? "taken");
        } catch {
          if (controller.signal.aborted) return;
          // Left unknown: tapping the table asks again.
        }
      }
    };
    setCheckingAll(true);
    Promise.all(Array.from({ length: TABLE_CHECK_LANES }, lane)).then(() => {
      if (!controller.signal.aborted) setCheckingAll(false);
    });
    return () => {
      controller.abort();
      setCheckingAll(false);
    };
  }, [checksTables, baseUrl, companyId, areaId, date, time, fittingTables]);

  // An area with a single table leaves nothing to choose: it is picked as soon as it is known to be free.
  useEffect(() => {
    if (step !== "table" || tableId || !selectedArea || tablesOf(selectedArea).length !== 1) return;
    const only = fittingTables[0];
    const check = only && found[only.id];
    if (check && check !== "taken") setTableId(only.id);
  }, [step, tableId, selectedArea, fittingTables, found]);

  // A bigger party may no longer fit what was picked for a smaller one.
  useEffect(() => {
    setTableNotice("");
    if (pickedTable && pickedTable.capacity < partySize) setTableId("");
    if (selectedArea && !onlyArea && !areaFits(selectedArea, partySize)) {
      setAreaId("");
      if (areaFirst) setTime("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partySize]);

  // Nor is an area picked for one time always open at another.
  useEffect(() => {
    if (selectedArea && !onlyArea && areaBlock(selectedArea, partySize, areaTime)) setAreaId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaTime]);

  // Loaded again each time the step opens, so a time taken in the meantime is no longer offered.
  const loadsAreaTimes = step === "time" && slotOnly && Boolean(companyId);
  useEffect(() => {
    if (!loadsAreaTimes) return;
    const controller = new AbortController();
    const key = `${areaId}|${date}`;
    fetchVacantSlots(baseUrl, { companyId, areaId, date }, controller.signal)
      .then((slots) => {
        if (controller.signal.aborted) return;
        setAreaTimes({ key, slots: [...slots].sort((a, b) => a.time.localeCompare(b.time)), error: "" });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setAreaTimes({ key, slots: [], error: messageOf(error, "The times did not load.") });
      });
    return () => controller.abort();
  }, [loadsAreaTimes, baseUrl, companyId, areaId, date, areaTimesTry]);

  // A time that is no longer offered, like one that has passed, is not kept.
  useEffect(() => {
    if (step === "time" && time && !timesLoading && !timesError && !timesList.split(",").includes(time)) {
      setTime("");
    }
  }, [step, time, timesLoading, timesError, timesList]);

  useEffect(() => {
    if (stepIndex === -1) setStep(steps[0]);
  }, [stepIndex, steps]);

  // Coming back from the payment page with the browser's back button.
  useEffect(() => {
    const wake = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmitting(false);
    };
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  const goTo = (next: Step) => {
    if (next === step || submitting) return;
    moved.current = true;
    setNudge(null);
    setDirection(steps.indexOf(next) > stepIndex ? 1 : -1);
    setStep(next);
    setSubmitError("");
  };

  const pickArea = (id: string) => {
    if (areaFirst && id !== areaId) setTime("");
    setAreaId(id);
  };

  const refuse = (table: TableItem, reason: string) => {
    setTableNotice(reason);
    setNudge((previous) => ({ id: table.id, count: (previous?.count ?? 0) + 1 }));
  };

  const pickTable = async (table: TableItem) => {
    if (!selectedArea || !companyId || !time || checkingTableId) return;
    if (table.capacity < partySize) {
      refuse(table, `${table.name} seats ${table.capacity}. Pick a bigger table for your party of ${partySize}.`);
      return;
    }
    const unavailable = `${table.name} isn't available at ${formatTimeLabel(time)}. Try another table.`;
    const known = checkOf(table.id);
    if (known === "taken") {
      refuse(table, unavailable);
      return;
    }
    setTableNotice("");
    if (known || table.id === tableId) {
      setTableId(table.id);
      return;
    }

    // Not heard about this one yet: ask now.
    const check = ++tableCheck.current;
    const key = checksKey;
    setCheckingTableId(table.id);
    try {
      const slots = await fetchVacantSlots(baseUrl, {
        companyId,
        areaId: selectedArea.id,
        date,
        tableId: table.id,
      });
      if (check !== tableCheck.current) return;
      const slot = slots.find((entry) => entry.time === time);
      record(key, table.id, slot ?? "taken");
      if (slot) setTableId(table.id);
      else refuse(table, unavailable);
    } catch {
      if (check !== tableCheck.current) return;
      setTableNotice(`We couldn't check ${table.name}. Please try again.`);
    } finally {
      if (check === tableCheck.current) setCheckingTableId(null);
    }
  };

  // Someone else booked it first. The guest goes back to where another one can be picked.
  const lostSpot = () => {
    moved.current = true;
    setDirection(-1);
    const lost = selectedTable?.id ?? "";
    setRefused((previous) => new Set(previous).add(`${checksKey}|${lost}`));
    if (selectedTable) {
      // The map marks it as taken and says so.
      setTableNotice("");
      setNudge((previous) => ({ id: lost, count: (previous?.count ?? 0) + 1 }));
      setStep("table");
    } else {
      setTime("");
      setSubmitError("That time has just been taken. Pick another one.");
      setStep("time");
    }
  };

  const continueFromGuest = () => {
    const errors = guestErrors(details);
    if (errors.name || errors.phone || errors.email) setGuestAttempt((count) => count + 1);
    else goTo("review");
  };

  const submit = async () => {
    if (submitting) return;
    if (!bookingSlot || !selectedArea || (!slotOnly && !selectedTable)) {
      setSubmitError(
        slotOnly ? "Please pick a time before confirming." : "Please pick an available table before confirming."
      );
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    // Booked a moment ago and back from the payment page: only the payment is left.
    if (held && held.slot.id === bookingSlot.id) {
      window.location.assign(held.paymentLink);
      return;
    }

    let leaving = false;
    try {
      const res = await apiFetch(`${baseUrl}/reservations`, {
        method: "POST",
        headers: { ...JSON_HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({
          slotId: bookingSlot.id,
          pax: partySize,
          reservationNotes: details.notes.trim() || undefined,
          customerName: details.name.trim(),
          customerMobileNumber: details.phone.trim() || undefined,
          customerEmail: details.email.trim() || undefined,
          ...(selectedTable && {
            tableId: selectedTable.id,
            reservationPrice: rate.price,
            downpaymentAmount: rate.downpayment,
          }),
        }),
      });
      if (!res.ok) throw new Error(await getResponseError(res));

      const data = await res.json();
      const payment = data?.payment as ReservationPayment | undefined;
      const slotId = String(data?.id ?? data?.slotId ?? bookingSlot.id);
      const paymentLink = payment?.paymentLink ?? data?.paymentLink ?? null;
      setSubmittedSlotId(slotId);

      if (rate.downpayment > 0) {
        if (!paymentLink) throw new Error("The payment page did not open. Please try again.");
        // The guest comes back from the payment page to a page that only knows the booking.
        rememberBooking({ slotId, companyKey, preferences: look, companyName: company?.name ?? null, date, time });
        setHeld({ areaId: selectedArea.id, date, tableId: selectedTable?.id ?? null, slot: bookingSlot, paymentLink });
        leaving = true;
        window.location.assign(paymentLink);
        return;
      }

      moved.current = true;
      setDirection(1);
      setStep("success");
      setBurst((count) => count + 1);
    } catch (error) {
      const message = messageOf(error, "The reservation did not go through. Please try again.");
      if (/not available|already booked/i.test(message)) lostSpot();
      else setSubmitError(message);
    } finally {
      if (!leaving) setSubmitting(false);
    }
  };

  const restart = () => {
    moved.current = true;
    setDirection(-1);
    setStep("date");
    setTime("");
    if (!onlyArea) setAreaId("");
    setSubmittedSlotId(null);
    setAreaTimes(null);
    setGuestAttempt(0);
    setBurst(0);
    setDetails((current) => ({ ...current, notes: "" }));
  };

  const cta = ((): { label: string; disabled?: boolean; loading?: boolean; onPress?: () => void } | null => {
    if (step === "success") return null;
    if (step === "review") {
      const pays = rate.downpayment > 0;
      return {
        label: submitting
          ? pays ? "Taking you to payment…" : "Booking your table…"
          : resumesPayment
            ? "Continue to payment"
            : pays ? `Pay ${formatMoney(rate.downpayment)} & reserve` : "Confirm reservation",
        loading: submitting,
        onPress: submit,
      };
    }

    const next = steps[stepIndex + 1];
    const onward = { label: LEADS_TO[next] ?? "Continue", onPress: () => goTo(next) };
    if (step === "time") {
      return time && (!slotOnly || bookingSlot) ? onward : { label: "Pick a time to continue", disabled: true };
    }
    if (step === "area") return selectedArea ? onward : { label: "Pick an area to continue", disabled: true };
    if (step === "table") {
      if (checkingTableId) return { label: "Checking the table…", loading: true };
      if (selectedTable) return onward;
      // Nothing left to tap: the way out is the choice made just before the map.
      if (soldOut) {
        const wayOut = steps[stepIndex - 1] === "area" ? "area" : "time";
        return { label: wayOut === "area" ? "Pick another area" : "Pick another time", onPress: () => goTo(wayOut) };
      }
      return { label: "Tap a table to continue", disabled: true };
    }
    if (step === "guest") return { label: "Review booking", onPress: continueFromGuest };
    return onward;
  })();

  // What was picked on earlier steps. Each one leads back to its step.
  const chips: SummaryChip[] = [];
  if (stepIndex > 0 && step !== "review" && step !== "success") {
    const passed = (entry: Step) => steps.includes(entry) && steps.indexOf(entry) < stepIndex;
    chips.push(
      { key: "date", step: "date", icon: CalendarDays, label: formatDateLabel(date), hint: "Change the day" },
      { key: "party", step: "date", icon: Users, label: pluralize(partySize, "guest"), hint: "Change the party size" }
    );
    if (time && passed("time")) {
      chips.push({ key: "time", step: "time", icon: Clock3, label: formatTimeLabel(time), hint: "Change the time" });
    }
    if (selectedArea && passed("area")) {
      chips.push({ key: "area", step: "area", icon: MapPin, label: selectedArea.name, hint: "Change the area" });
    }
    if (selectedTable && passed("table")) {
      chips.push({ key: "table", step: "table", icon: Armchair, label: selectedTable.name, hint: "Change the table" });
    }
  }

  const heads: Record<Exclude<Step, "success">, { title: string; sub?: string }> = {
    date: { title: "Let's get you a table" },
    time: { title: "What time works?", sub: "Pick the time you'd like to arrive." },
    area: { title: "Where would you like to sit?", sub: "Pick the spot that suits your mood." },
    table: {
      title: "Pick your table",
      sub: !time
        ? undefined
        : pendingTableIds.size
          ? `Checking what's free at ${formatTimeLabel(time)}…`
          : soldOut
            ? `Every table here is taken at ${formatTimeLabel(time)}.`
            : selectedTable && selectedArea && tablesOf(selectedArea).length === 1
              ? `The one table here is free at ${formatTimeLabel(time)}.`
              : `Here's what's free at ${formatTimeLabel(time)}. Tap a table to pick it.`,
    },
    guest: { title: "Who's the table for?", sub: "A few details so we can put the table under your name." },
    review: { title: "One last look", sub: "All good? Then let's make it official." },
  };

  const companyName = company?.name?.trim() || null;
  const lastStep = steps.length - 1; // the success screen is not counted as a step

  // What the table map has to say, kept in view above the main button.
  const tableWord =
    step !== "table" || !time
      ? ""
      : soldOut
        ? steps[stepIndex - 1] === "area"
          ? `Nothing here is free at ${formatTimeLabel(time)}. Another area might have a table.`
          : `Nothing here is free at ${formatTimeLabel(time)}. Another time might work.`
        : tableNotice || (lostTable ? `${lostTable.name} has just been taken. Pick another table.` : "");

  let screen: JSX.Element;
  if (!companyKey) {
    screen = (
      <Aside>
        <StateScreen
          title="This link is missing a restaurant"
          copy="Ask the restaurant for their reservation link and open that one."
        />
      </Aside>
    );
  } else if (loading || !ready) {
    screen = (
      <Aside>
        <Loader />
      </Aside>
    );
  } else if (loadError) {
    screen = (
      <Aside>
        <StateScreen
          title="We couldn't open the booking page"
          copy="Check the link and your connection, then give it another go."
        >
          <button type="button" className="reserve-secondary" onClick={() => setLoadTry((count) => count + 1)}>
            <RefreshCw size={18} aria-hidden />
            Try again
          </button>
          <small className="reserve-muted">{loadError}</small>
        </StateScreen>
      </Aside>
    );
  } else if (!areas.length) {
    screen = (
      <Aside>
        <StateScreen
          title="Reservations aren't open yet"
          copy={`${companyName ?? "This restaurant"} hasn't opened online booking yet. Check back soon!`}
        />
      </Aside>
    );
  } else {
    screen = (
      <>
        {stepIndex > 0 && step !== "success" && (
          <motion.header
            className="reserve-top"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            <button
              type="button"
              className="reserve-icon"
              aria-label="Back"
              disabled={submitting}
              onClick={() => goTo(steps[stepIndex - 1])}
            >
              <ArrowLeft size={20} aria-hidden />
            </button>
            <div
              className="reserve-progress"
              role="progressbar"
              aria-label="Booking progress"
              aria-valuemin={1}
              aria-valuemax={lastStep}
              aria-valuenow={stepIndex + 1}
              aria-valuetext={`Step ${stepIndex + 1} of ${lastStep}`}
            >
              <motion.span
                className="reserve-progress-fill"
                initial={false}
                animate={{ width: `${((stepIndex + 1) / lastStep) * 100}%` }}
                transition={{ type: "spring", stiffness: 240, damping: 26 }}
              >
                <i key={step} className="reserve-progress-knob" />
              </motion.span>
            </div>
            <span className="reserve-count" aria-hidden>
              {stepIndex + 1}/{lastStep}
            </span>
          </motion.header>
        )}

        <main className="reserve-main">
          <AnimatePresence
            mode="wait"
            custom={direction}
            initial={false}
            onExitComplete={() => window.scrollTo(0, 0)}
          >
            <motion.div
              key={step}
              custom={direction}
              variants={SLIDE}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {step === "date" && (
                <div className="reserve-hero">
                  <MenuBrand name={companyName ?? "Reservations"} logo={brand.logo} cover={brand.cover}>
                    <p className="reserve-hero-tag">
                      <CalendarHeart size={15} aria-hidden />
                      Table reservations
                    </p>
                    {company?.address?.trim() && (
                      <p className="reserve-hero-address">
                        <MapPin size={14} aria-hidden />
                        {company.address.trim()}
                      </p>
                    )}
                  </MenuBrand>
                </div>
              )}

              <section className={cx("reserve-step", step === "success" && "reserve-celebrate")}>
                {step === "date" && unfinished && (
                  <a
                    className="reserve-resume"
                    href={`/reservations/confirmation/${encodeURIComponent(unfinished.slotId)}`}
                  >
                    <i>
                      <Hourglass size={20} aria-hidden />
                    </i>
                    <span>
                      <strong>Finish your booking</strong>
                      <small>
                        {formatDateLabel(unfinished.date)} at {formatTimeLabel(unfinished.time)} is waiting for its
                        down payment.
                      </small>
                    </span>
                    <ArrowRight size={18} aria-hidden />
                  </a>
                )}
                {step !== "success" && (
                  <StepHead {...heads[step]} level={step === "date" ? 2 : 1} focus={moved.current}>
                    <SummaryChips chips={chips} onEdit={goTo} />
                  </StepHead>
                )}

                {step === "date" && (
                  <DateStep
                    date={date}
                    dates={dates}
                    partySize={partySize}
                    minParty={minParty}
                    maxParty={maxParty}
                    onDate={setDate}
                    onPartySize={setPartySize}
                  />
                )}

                {step === "time" && (
                  <TimeStep
                    time={time}
                    times={times}
                    loading={timesLoading}
                    error={timesError}
                    today={date === todayISO}
                    nextDay={nextDay}
                    onTime={(next) => {
                      setTime(next);
                      setSubmitError("");
                    }}
                    onRetry={() => {
                      setAreaTimes(null);
                      setAreaTimesTry((count) => count + 1);
                    }}
                    onNextDay={() => nextDay && setDate(nextDay)}
                    onChangeDay={() => goTo("date")}
                  />
                )}

                {step === "area" && (
                  <AreaStep
                    areas={areas}
                    floorplan={floorplan}
                    areaId={areaId}
                    partySize={partySize}
                    time={areaTime}
                    onArea={pickArea}
                  />
                )}

                {step === "table" && selectedArea && (
                  <TableStep
                    area={selectedArea}
                    time={time}
                    partySize={partySize}
                    table={selectedTable}
                    rate={rate}
                    checkingTableId={checkingTableId}
                    takenTableIds={takenTableIds}
                    pendingTableIds={pendingTableIds}
                    nudge={nudge}
                    onTable={pickTable}
                  />
                )}

                {step === "guest" && (
                  <GuestStep
                    details={details}
                    attempt={guestAttempt}
                    onDetails={setDetails}
                    onSubmit={continueFromGuest}
                  />
                )}

                {step === "review" && selectedArea && (
                  <ReviewStep
                    company={companyName}
                    date={date}
                    time={time}
                    partySize={partySize}
                    area={selectedArea}
                    table={selectedTable}
                    details={details}
                    rate={rate}
                    held={resumesPayment}
                    notes={preferences?.preConfirmationNotes}
                    onEdit={goTo}
                  />
                )}

                {step === "success" && selectedArea && (
                  <SuccessStep
                    company={companyName}
                    date={date}
                    time={time}
                    partySize={partySize}
                    area={selectedArea}
                    table={selectedTable}
                    details={details}
                    slotId={submittedSlotId}
                    notes={preferences?.postConfirmationNotes}
                    onRestart={restart}
                  />
                )}
              </section>
            </motion.div>
          </AnimatePresence>
        </main>

        {cta ? (
          <ReserveCta {...cta}>
            {submitError && (
              <div className="reserve-alert" role="alert">
                <AlertCircle size={18} aria-hidden />
                <p>{submitError}</p>
              </div>
            )}
            {tableWord && (
              <div key={`${tableWord}${nudge?.count}`} className="reserve-alert" role="status">
                <Info size={18} aria-hidden />
                <p>{tableWord}</p>
              </div>
            )}
            {step === "table" && !tableWord && selectedTable && (
              <p key={selectedTable.id} className="reserve-picked" role="status">
                <i>
                  <Check size={14} strokeWidth={3.2} aria-hidden />
                </i>
                <span>
                  {heldTableId === selectedTable.id
                    ? `${selectedTable.name} is held for you`
                    : `${selectedTable.name} is free · seats ${selectedTable.capacity}`}
                  {rate.downpayment > 0 && ` · ${formatMoney(rate.downpayment)} down payment`}
                </span>
              </p>
            )}
          </ReserveCta>
        ) : (
          <footer className="reserve-foot">
            <PoweredByOrda />
          </footer>
        )}
      </>
    );
  }

  return (
    <ReserveFrame brand={brand}>
      <Confetti burst={burst} />
      {screen}
    </ReserveFrame>
  );
}

// A screen that stands in for the booking steps: loading, a broken link, nothing to book.
function Aside({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="reserve-main">{children}</main>
      <footer className="reserve-foot">
        <PoweredByOrda />
      </footer>
    </>
  );
}

type ConfirmationProps = {
  baseUrl: string;
  slotId: string;
  /** The restaurant named in the page address, if any. */
  routeCompanyKey: string;
};

// Where the guest lands after paying a down payment.
function ReservationConfirmation({ baseUrl, slotId, routeCompanyKey }: ConfirmationProps) {
  const recalled = useMemo(() => recallBooking(slotId), [slotId]);
  const companyKey = recalled?.companyKey || routeCompanyKey;
  const { brand } = useReserveBrand({
    baseUrl,
    companyKey,
    configDone: true,
    initial: recalled?.preferences ?? null,
  });

  const [confirmation, setConfirmation] = useState<ConfirmationResponse | null>(null);
  const [payment, setPayment] = useState<ReservationPayment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.title = recalled?.companyName ? `${recalled.companyName} Reservations` : "Your reservation";
  }, [recalled?.companyName]);

  useEffect(() => {
    let ignore = false;
    let timer: number | undefined;
    let polls = 0;

    const load = async () => {
      try {
        setError("");
        const [confirmationRes, paymentRes] = await Promise.all([
          apiFetch(`${baseUrl}/public/reservations/confirmation/${slotId}`, { headers: JSON_HEADERS }),
          apiFetch(`${baseUrl}/public/reservations/${slotId}/payment`, { headers: JSON_HEADERS }),
        ]);
        // A booking that is gone is not offered again on the booking page.
        if ([400, 404].includes(confirmationRes.status)) settleBooking(slotId);
        if (!confirmationRes.ok) throw new Error(await getResponseError(confirmationRes));
        if (!paymentRes.ok) throw new Error(await getResponseError(paymentRes));

        const confirmationData = (await confirmationRes.json()) as ConfirmationResponse;
        const paymentData = await paymentRes.json();
        if (ignore) return;

        setConfirmation(confirmationData);
        setPayment(paymentData?.payment ?? null);
        setLoading(false);

        // The payment provider confirms a little after the guest is sent back here.
        const status = paymentData?.payment?.status;
        if (status === "paid" || !paymentData?.payment) settleBooking(slotId);
        if (status !== "paid" && status !== "failed" && polls < 30) {
          polls += 1;
          timer = window.setTimeout(load, polls < 10 ? 3000 : 10000);
        }
      } catch (err) {
        if (ignore) return;
        setError(messageOf(err, "The reservation did not load."));
        setLoading(false);
      }
    };

    setLoading(true);
    load();
    return () => {
      ignore = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [baseUrl, slotId, attempt]);

  const status = payment?.status ?? null;
  const failed = status === "failed";
  const booked = status === "paid" || status === null;
  const pending = !booked && !failed;
  const celebrate = Boolean(confirmation) && !loading && booked;
  const name = firstName(confirmation?.customerName ?? "");
  const amount = Number(payment?.amount) || 0;

  let screen: JSX.Element;
  if (loading && !confirmation) {
    screen = <StateScreen thinking title="Checking your booking…" />;
  } else if (!confirmation) {
    screen = (
      <StateScreen
        title="We couldn't load your booking"
        copy="Check your connection and give it another go."
      >
        <button type="button" className="reserve-secondary" onClick={() => setAttempt((count) => count + 1)}>
          <RefreshCw size={18} aria-hidden />
          Try again
        </button>
        {companyKey && (
          <a className="reserve-link" href={`/reservations/${encodeURIComponent(companyKey)}`}>
            Make a new reservation
          </a>
        )}
        {error && <small className="reserve-muted">{error}</small>}
      </StateScreen>
    );
  } else {
    screen = (
      <section className={cx("reserve-step", celebrate && "reserve-celebrate")}>
        <header className="reserve-cheer">
          <div className="reserve-status-icon" data-tone={failed ? "danger" : pending ? "wait" : undefined}>
            {failed ? (
              <AlertCircle size={40} aria-hidden />
            ) : pending ? (
              <Hourglass size={38} aria-hidden />
            ) : (
              <PartyPopper size={40} aria-hidden />
            )}
          </div>
          <h1 className="reserve-title">
            {failed ? (
              "The payment didn't go through"
            ) : pending ? (
              "Waiting for your payment"
            ) : (
              <Words text={name ? `You're booked, ${name}!` : "You're booked!"} />
            )}
          </h1>
          <p className="reserve-sub" aria-live="polite">
            {failed
              ? "We have your reservation, but the down payment wasn't completed."
              : pending
                ? "We're waiting for the payment to be confirmed. This page updates by itself."
                : amount > 0
                  ? `Your down payment of ${formatMoney(amount)} is in. See you soon!`
                  : "Your table is saved. See you soon!"}
          </p>
        </header>

        <div className="reserve-block">
          <Ticket
            company={recalled?.companyName}
            photo={confirmation.area?.picture}
            date={confirmation.date}
            time={confirmation.time}
            stamp={celebrate ? (status === "paid" ? "Paid" : "Reserved") : null}
            rows={[
              ["Area", confirmation.area?.name],
              ["Name", confirmation.customerName],
              [
                "Down payment",
                amount > 0 ? `${formatMoney(amount)} · ${failed ? "Not paid" : pending ? "Pending" : "Paid"}` : null,
              ],
            ]}
          />
        </div>

        {error && (
          <div className="reserve-alert" role="alert" style={{ marginTop: 14 }}>
            <AlertCircle size={18} aria-hidden />
            <p>We couldn't refresh the payment status. {error}</p>
          </div>
        )}

        {payment?.paymentLink && status !== "paid" && (
          <div className="reserve-block">
            <button
              type="button"
              className="reserve-primary"
              onClick={() => window.location.assign(payment.paymentLink!)}
            >
              <CreditCard size={20} aria-hidden />
              <span>{failed ? "Try the payment again" : "Finish the payment"}</span>
            </button>
          </div>
        )}

        {companyKey && (
          <div className="reserve-edits">
            <a className="reserve-link" href={`/reservations/${encodeURIComponent(companyKey)}`}>
              Make another reservation
            </a>
          </div>
        )}
      </section>
    );
  }

  return (
    <ReserveFrame brand={brand}>
      <Confetti burst={celebrate ? 1 : 0} />
      <main className="reserve-main">{screen}</main>
      <footer className="reserve-foot">
        <PoweredByOrda />
      </footer>
    </ReserveFrame>
  );
}
