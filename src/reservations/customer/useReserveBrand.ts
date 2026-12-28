import { useEffect, useMemo, useState } from "react";
import type { MenuPreferences } from "../../menu/types";
import themeClasses from "../../menu/themeClasses";
import { cleanText, isMenuPreferences, mergeMenuPreferences } from "../../menu/utils/menuPreferences";
import { getMenuTheme } from "../../menu/utils/menuTheme";
import { apiFetch } from "../../telemetry";
import { isPastTime, toLocalISODate } from "./reserveModel";

// Reservation pages wear the restaurant's own look: the colour, dark mode, paper view, logo and
// cover it picked for its menu. A restaurant that picked no colour gets Orda's.
const ORDA_WATERMELON = "#ff4d6d";
const ORDA_MIDNIGHT = "#17122e";
const CACHE_PREFIX = "reserve-brand:v1:";
const LAST_BOOKING_KEY = "reserve-brand:last-booking";
/** How long the first screen waits for the restaurant's look before showing Orda's. */
const BRAND_WAIT_MS = 2500;
/** How long a booking left at the payment page is offered again. */
const UNFINISHED_FOR_MS = 2 * 60 * 60 * 1000;

export type BrandPreferences = Pick<
  MenuPreferences,
  "themeColor" | "darkMode" | "paperView" | "logoUrl" | "coverPhotoUrl"
>;

export type ReserveBrand = {
  color: string;
  foreground: string;
  dark: boolean;
  paper: boolean;
  logo: string | null;
  cover: string | null;
};

const pickBrand = (preferences: MenuPreferences): BrandPreferences => ({
  themeColor: preferences.themeColor,
  darkMode: preferences.darkMode,
  paperView: preferences.paperView,
  logoUrl: preferences.logoUrl,
  coverPhotoUrl: preferences.coverPhotoUrl,
});

const isThemeColor = (value: unknown) => {
  const name = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^#(?:[a-f\d]{3}|[a-f\d]{6})$/.test(name) || Object.prototype.hasOwnProperty.call(themeClasses, name);
};

export function resolveBrand(preferences: BrandPreferences | null): ReserveBrand {
  const { color, foreground } = getMenuTheme(
    isThemeColor(preferences?.themeColor) ? preferences?.themeColor : ORDA_WATERMELON
  );
  return {
    color,
    foreground: foreground === "#000000" ? ORDA_MIDNIGHT : foreground,
    dark: preferences?.darkMode === true,
    paper: preferences?.paperView === true,
    logo: cleanText(preferences?.logoUrl) || null,
    cover: cleanText(preferences?.coverPhotoUrl) || null,
  };
}

const readJSON = (key: string): unknown => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeJSON = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage errors */
  }
};

const readCache = (companyKey: string): BrandPreferences | null => {
  const cached = companyKey ? readJSON(CACHE_PREFIX + companyKey) : null;
  return cached && typeof cached === "object" ? (cached as BrandPreferences) : null;
};

type SavedBooking = {
  slotId: string;
  companyKey: string;
  preferences: BrandPreferences | null;
  companyName: string | null;
  /** The day and time booked, and when the guest left to pay for it. */
  date: string;
  time: string;
  at: number;
  /** Set once there is nothing left to pay, or the booking is gone. */
  settled?: boolean;
};

const readBooking = () => {
  const saved = readJSON(LAST_BOOKING_KEY);
  return saved && typeof saved === "object" ? (saved as Partial<SavedBooking>) : null;
};

/** Kept while the guest pays elsewhere, so the page they return to looks the same. */
export const rememberBooking = (booking: Omit<SavedBooking, "at" | "settled">) =>
  writeJSON(LAST_BOOKING_KEY, { ...booking, at: Date.now() });

export const recallBooking = (slotId: string) => {
  const saved = readBooking();
  if (!saved || saved.slotId !== slotId) return null;
  return {
    companyKey: saved.companyKey ?? "",
    preferences: saved.preferences ?? null,
    companyName: saved.companyName ?? null,
  };
};

/** A booking this guest left at the payment page a short while ago, if there is one. */
export const unfinishedBooking = (companyKey: string) => {
  const saved = readBooking();
  if (!saved?.slotId || !saved.date || !saved.time || saved.settled || saved.companyKey !== companyKey) return null;
  if (!saved.at || Date.now() - saved.at > UNFINISHED_FOR_MS) return null;
  if (saved.date < toLocalISODate(new Date()) || isPastTime(saved.date, saved.time)) return null;
  return { slotId: saved.slotId, date: saved.date, time: saved.time };
};

export const settleBooking = (slotId: string) => {
  const saved = readBooking();
  if (saved?.slotId === slotId && !saved.settled) writeJSON(LAST_BOOKING_KEY, { ...saved, settled: true });
};

// The menu endpoint is the only public one that carries the restaurant's look.
async function fetchBrand(baseUrl: string, company: string, signal: AbortSignal) {
  const res = await apiFetch(`${baseUrl}/public/customer-menu/${encodeURIComponent(company)}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return null;
  const data = await res.json();
  const preferences = data?.prefrerences ?? data?.preferences;
  return pickBrand(preferences && typeof preferences === "object" ? preferences : {});
}

// The same live preview messages the menu accepts (MENU_PREFERENCES_IFRAME.md).
function usePreviewPreferences() {
  const [preview, setPreview] = useState<MenuPreferences | null>(null);
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      let data = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;
      const preferences =
        data.type === "menuPreferences"
          ? data.preferences ?? data.menuPreferences ?? data.payload ?? data.value
          : data.menuPreferences || (isMenuPreferences(data.preferences) ? data.preferences : data);
      if (isMenuPreferences(preferences)) {
        setPreview((previous) => mergeMenuPreferences(previous, preferences));
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);
  return preview;
}

type Options = {
  baseUrl: string;
  /** The id or slug from the page address. */
  companyKey: string;
  /** The company id, once the reservation settings are in. The menu may use another slug. */
  companyId?: string | null;
  /** True once nothing more will be learned about the company. */
  configDone: boolean;
  initial?: BrandPreferences | null;
};

export function useReserveBrand({ baseUrl, companyKey, companyId, configDone, initial }: Options) {
  const [saved] = useState(() => initial ?? readCache(companyKey));
  const [loaded, setLoaded] = useState<BrandPreferences | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [waited, setWaited] = useState(false);
  const preview = usePreviewPreferences();

  const candidate = loaded
    ? null
    : [companyKey, companyId].find((key): key is string => Boolean(key) && !failed.includes(key as string)) ?? null;

  useEffect(() => {
    if (!candidate) return;
    const controller = new AbortController();
    const giveUp = () => {
      if (!controller.signal.aborted) setFailed((keys) => [...keys, candidate]);
    };
    fetchBrand(baseUrl, candidate, controller.signal)
      .then((preferences) => {
        if (controller.signal.aborted) return;
        if (!preferences) return giveUp();
        setLoaded(preferences);
        if (companyKey) writeJSON(CACHE_PREFIX + companyKey, preferences);
      })
      .catch(giveUp);
    return () => controller.abort();
  }, [baseUrl, candidate, companyKey]);

  useEffect(() => {
    if (!configDone) return;
    const timer = window.setTimeout(() => setWaited(true), BRAND_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [configDone]);

  const preferences = useMemo(() => mergeMenuPreferences(saved, loaded), [saved, loaded]);
  const brand = useMemo(
    () => resolveBrand(mergeMenuPreferences(preferences, preview)),
    [preferences, preview]
  );

  return {
    brand,
    /** The restaurant's saved look, without preview overrides. */
    preferences: preferences as BrandPreferences,
    ready: Boolean(saved || loaded) || waited || (configDone && !candidate),
  };
}
