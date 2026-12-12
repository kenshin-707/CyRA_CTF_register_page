import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { SakuraCanvas } from './components/SakuraCanvas';
import { ScenicBackdrop } from './components/ScenicBackdrop';
import { useEventConfig } from './hooks/useEventConfig';
import { usePublicStats } from './hooks/usePublicStats';
import { useTheme } from './hooks/useTheme';
import type { HomeSectionId } from './lib/navigation';
import { ContactPage } from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { PrivacyPage } from './pages/PrivacyPage';
import { RegisterPage } from './pages/RegisterPage';
import { RulesPage } from './pages/RulesPage';
import { TermsPage } from './pages/TermsPage';

const AdminPortalApp = lazy(() => import('./admin/AdminPortalApp'));

function PublicExperience() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { config, loading: configLoading, error: configError } = useEventConfig();
  const { stats, refreshStats } = usePublicStats();
  const [activeSection, setActiveSection] = useState<HomeSectionId>('Home');

  useEffect(() => {
    if (location.pathname === '/') {
      void refreshStats();
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [location.pathname, refreshStats]);

  return (
    <div className="public-ui relative flex min-h-screen flex-col text-deep-violet transition-colors duration-300 dark:text-dark-text">
      <ScenicBackdrop theme={theme} />
      <SakuraCanvas theme={theme} intensity="normal" />

      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        activeSection={activeSection}
        onSectionSelected={setActiveSection}
      />

      <main className="flex-1">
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
          <Route path="/register" element={<RegisterPage config={config} stats={stats} />} />
          <Route path="/contact" element={<ContactPage config={config} />} />
          <Route path="/rules" element={<RulesPage config={config} />} />
          <Route path="/terms" element={<TermsPage config={config} />} />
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
