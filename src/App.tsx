import type { ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useTripData } from "./lib/hooks";
import Home from "./pages/Home";
import Welcome from "./pages/Welcome";
import People from "./pages/People";
import Scan from "./pages/Scan";
import ReviewReceipt from "./pages/ReviewReceipt";
import AssignItems from "./pages/AssignItems";
import ReceiptDetail from "./pages/ReceiptDetail";
import Summary from "./pages/Summary";
import PayerDetail from "./pages/PayerDetail";
import SettleUp from "./pages/SettleUp";
import SettingsPage from "./pages/Settings";
import SwipeStack from "./components/SwipeStack";

export default function App() {
  const data = useTripData();
  const loc = useLocation();

  if (data.loading) return null;

  if (!data.trip) {
    return (
      <Routes>
        <Route path="/settings" element={<SettingsPage data={data} />} />
        <Route path="*" element={<Welcome />} />
      </Routes>
    );
  }

  const hideNav = /^\/(scan|receipt\/[^/]+\/(edit|assign))/.test(loc.pathname);

  const renderRoute = (path?: string) => (
    <Routes location={path}>
      <Route path="/" element={<Home data={data} />} />
      <Route path="/people" element={<People data={data} />} />
      <Route path="/scan" element={<Scan data={data} />} />
      <Route path="/receipt/:id" element={<ReceiptDetail data={data} />} />
      <Route path="/receipt/:id/edit" element={<ReviewReceipt data={data} />} />
      <Route path="/receipt/:id/assign" element={<AssignItems data={data} />} />
      <Route path="/summary" element={<Summary data={data} />} />
      <Route path="/summary/:payerId" element={<PayerDetail data={data} />} />
      <Route path="/settle" element={<SettleUp data={data} />} />
      <Route path="/settings" element={<SettingsPage data={data} />} />
      <Route path="*" element={path ? null : <Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <>
      <SwipeStack renderRoute={renderRoute} />
      {!hideNav && <BottomNav />}
    </>
  );
}

const ICONS: Record<string, ReactNode> = {
  receipts: <path d="M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3zM9 8h6M9 12h6M9 16h3" />,
  summary: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.3 3.3 0 0 1 0 6.4M18.5 14.8c1.7.7 2.8 2.4 3 5.2" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
};

function BottomNav() {
  const tabs = [
    { to: "/", label: "Receipts", icon: "receipts", end: true },
    { to: "/summary", label: "Summary", icon: "summary" },
    { to: "/people", label: "People", icon: "people" },
    { to: "/settings", label: "Settings", icon: "settings" },
  ];
  return (
    <nav
      data-tabbar
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-900/95"
    >
      <div className="mx-auto flex max-w-lg">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            replace
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-medium ${isActive ? "text-brand dark:text-teal-400" : "text-stone-500 dark:text-stone-400"}`
            }
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {ICONS[t.icon]}
            </svg>
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
