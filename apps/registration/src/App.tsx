import { labels } from "./lib/schedule";
import { useReadiness } from "./registration/Readiness";
import { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { SakuraCanvas } from "./components/SakuraCanvas";
import { ScenicBackdrop } from "./components/ScenicBackdrop";
import { useEventConfig } from "./hooks/useEventConfig";
import { usePublicStats } from "./hooks/usePublicStats";
import { useTheme } from "./hooks/useTheme";
import type { HomeSectionId } from "./lib/navigation";
import { ContactPage } from "./pages/ContactPage";
import { HomePage } from "./pages/HomePage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { RefundPolicyPage } from "./pages/RefundPolicyPage";
import { RegisterPage } from "./pages/RegisterPage";
import { RulesPage } from "./pages/RulesPage";
import { TermsPage } from "./pages/TermsPage";

const AdminPortalApp = lazy(() => import("./admin/AdminPortalApp"));

function PublicExperience() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const {snapshot,stats,loading:configLoading,error:configError,retry}=usePublicStats();
  const config=useEventConfig(snapshot,Boolean(stats));
  const [, tick] = useState(0);
  useEffect(() => {
    let timer: number;
    function schedule() {
      const now = Date.now();
      const next = [
        Date.parse(config.registration_opens_at || ""),
        Date.parse(config.registration_closes_at) + 1,
      ].find((t) => t > now);
      if (next)
        timer = window.setTimeout(
          () => {
            tick((n) => n + 1);
            if(Date.now()>=next)retry();
            schedule();
          },
          Math.min(next - now, 2147483647),
        );
    }
    schedule();
    return () => clearTimeout(timer);
  }, [config.registration_opens_at, config.registration_closes_at]);
  const readiness = useReadiness(
    config,
    stats,
    configLoading || Boolean(configError),
  );
  const [activeSection, setActiveSection] = useState<HomeSectionId>("Home");

  useEffect(() => {
    if (location.pathname !== "/")
      window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname]);

  // The same unkeyed tree owns the draft and validated File on both routes.
  const registration = <RegisterPage config={config} stats={stats} readiness={readiness} />;
  return (
    <div
      onClickCapture={readiness.capture}
      className="public-ui relative flex min-h-screen flex-col text-deep-violet transition-colors duration-300 dark:text-dark-text"
    >
      {readiness.dialog}
      <ScenicBackdrop theme={theme} />
      <SakuraCanvas theme={theme} intensity="normal" />

      <Navbar
        eventMonth={labels(config).month}
        theme={theme}
        onToggleTheme={toggleTheme}
        activeSection={activeSection}
        onSectionSelected={setActiveSection}
      />

      <main className="flex-1">
        {configError && <div role="alert" className="glass-panel relative z-30 mx-auto mt-4 flex max-w-3xl flex-wrap items-center justify-center gap-3 rounded-xl p-4 text-sm">
          <span>{configError} {snapshot && "Displayed dates may be out of date."}</span>
          <button type="button" className="rounded-lg bg-indigo-brand px-4 py-2 font-semibold text-white" onClick={retry}>Retry connection</button>
        </div>}
        {configLoading && <p role="status" className="relative z-20 pt-3 text-center text-sm">Checking registration availability…</p>}
        <Routes>
          <Route
            path="/"
            element={
              <HomePage
                config={config}
                configLoading={configLoading}
                configError={configError}
                stats={stats}
                onActiveSectionChange={setActiveSection}
              />
            }
          />
          <Route path="/register" element={registration} />
          <Route path="/register/checkout" element={registration} />
          <Route path="/register/payment/waiting" element={registration} />
          <Route path="/register/payment/failed" element={registration} />
          <Route path="/register/payment/cancelled" element={registration} />
          <Route path="/register/success" element={registration} />
          <Route
            path="/register/payment/return"
            element={
              <section className="relative z-20 mx-auto my-16 max-w-xl px-4">
                <div className="glass-panel-elevated space-y-4 rounded-3xl p-7 text-center">
                  <h1 className="font-orbitron text-2xl font-bold">Payment Return Received</h1>
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-[#cec8df]">
                    Payment confirmation is verified directly by our server. Return to your
                    original registration tab, where your registration will continue automatically
                    once payment is confirmed.
                  </p>
                </div>
              </section>
            }
          />
          <Route path="/checkout" element={<Navigate to="/register/checkout" replace />} />
          <Route path="/contact" element={<ContactPage config={config} />} />
          <Route path="/rules" element={<RulesPage config={config} />} />
          <Route path="/terms" element={<TermsPage config={config} />} />
          <Route path="/refund-policy" element={<RefundPolicyPage config={config} />} />
          <Route path="/privacy" element={<PrivacyPage config={config} />} />
          <Route
            path="*"
            element={
              <HomePage
                config={config}
                configLoading={configLoading}
                configError={configError}
                stats={stats}
                onActiveSectionChange={setActiveSection}
              />
            }
          />
        </Routes>
      </main>

      <Footer config={config} />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/k3nsh1n/*"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-[#090814]">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FF9FCA]" />
                </div>
              }
            >
              <AdminPortalApp />
            </Suspense>
          }
        />
        <Route path="/*" element={<PublicExperience />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
