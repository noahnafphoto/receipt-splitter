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

function BottomNav() {
  const tabs = [
    { to: "/", label: "Receipts", icon: "🧾", end: true },
    { to: "/summary", label: "Summary", icon: "💴" },
    { to: "/people", label: "People", icon: "👥" },
    { to: "/settings", label: "Settings", icon: "⚙️" },
  ];
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-900/95">
      <div className="mx-auto flex max-w-lg">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium ${isActive ? "text-brand dark:text-teal-400" : "text-stone-500"}`
            }
          >
            <span className="text-xl leading-none">{t.icon}</span>
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
