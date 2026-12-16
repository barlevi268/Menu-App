import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { HeroUIProvider } from "@heroui/react";
import "./index.css";
// Before the pages, so errors thrown while the app starts are reported too (TELEMETRY.md).
import { logger } from "./telemetry";
import { TelemetryErrorBoundary } from "@orda/logger/react";
import FormFillApp from "./forms/FormFillApp";
import MenuApp from "./menu/MenuApp";
import ReservationApp from "./reservations/ReservationApp";
import TableMapApp from "./reservations/TableMapApp";
import FloorplanApp from "./reservations/FloorplanApp";
import TableReservationCustomerApp from "./reservations/TableReservationCustomerApp";
import TabletPosApp from "./tablet-pos/TabletPosApp";

function GlobalInputSpaceFix() {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target.isContentEditable;
      if (!isEditable) return;
      event.stopPropagation();
    };

    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, []);

  return null;
}

function App() {
  return (
    <Routes>
      <Route path="/menu" element={<MenuApp />} />
      <Route path="/menu/:companyId" element={<MenuApp />} />
      <Route path="/order" element={<MenuApp customerOrdersMode />} />
      <Route path="/order/:companyId" element={<MenuApp customerOrdersMode />} />
      <Route path="/order/status/:orderId" element={<MenuApp customerOrdersMode />} />
      <Route path="/order/:companyId/status/:orderId" element={<MenuApp customerOrdersMode />} />
      <Route path="/o/:orderId" element={<MenuApp customerOrdersMode />} />
      {/* Backup Route since some links use it */}
      <Route path="/" element={<MenuApp />} />
      <Route path="/reservations" element={<ReservationApp />} />
      <Route path="/reservations/confirmation/:slotId" element={<TableReservationCustomerApp />} />
      <Route path="/reservations/:companyId" element={<ReservationApp />} />
      <Route path="/reservation-by-table" element={<TableMapApp />} />
      <Route path="/floorplan" element={<FloorplanApp />} />
      <Route path="/table-reservation" element={<TableReservationCustomerApp />} />
      <Route path="/table-reservation/:companyId" element={<TableReservationCustomerApp />} />
      <Route path="/reserve-table" element={<TableReservationCustomerApp />} />
      <Route path="/reserve-table/:companyId" element={<TableReservationCustomerApp />} />
      <Route path="/form" element={<FormFillApp />} />
      <Route path="/form/:id" element={<FormFillApp />} />
      <Route path="/pos" element={<TabletPosApp />} />
      <Route path="/pos/:companyId" element={<TabletPosApp />} />
      <Route path="*" element={<Navigate to="/menu" replace />} />
    </Routes>
  );
}

// Shown when a page fails to render; the error is reported and the guest can try again.
function CrashScreen({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-semibold">Something went wrong on this page.</p>
      <p className="text-sm opacity-70">Please try again. If it keeps happening, reload the page.</p>
      <div className="flex gap-3">
        <button type="button" className="min-h-12 rounded-xl border px-5 font-medium active:opacity-70" onClick={reset}>
          Try again
        </button>
        <button type="button" className="min-h-12 rounded-xl border px-5 font-medium active:opacity-70" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <TelemetryErrorBoundary logger={logger} context={{ module: "page" }} fallback={({ reset }) => <CrashScreen reset={reset} />}>
      <HeroUIProvider>
        <GlobalInputSpaceFix />
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </HeroUIProvider>
    </TelemetryErrorBoundary>
  </React.StrictMode>
);
