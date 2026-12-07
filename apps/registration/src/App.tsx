import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { SakuraCanvas } from './components/SakuraCanvas';
import { ScenicBackdrop } from './components/ScenicBackdrop';
import { useEventConfig } from './hooks/useEventConfig';
import { usePublicStats } from './hooks/usePublicStats';
import { useTheme } from './hooks/useTheme';
import { HomePage } from './pages/HomePage';
import { RegisterPage } from './pages/RegisterPage';

const AdminPortalApp = lazy(() => import('./admin/AdminPortalApp'));

function PublicExperience() {
  const { theme, toggleTheme } = useTheme();
  const { config } = useEventConfig();
  const { stats } = usePublicStats();

  return (
    <div className="relative flex min-h-screen flex-col bg-white text-deep-violet transition-colors duration-300 dark:bg-dark-bg dark:text-dark-text">
      <ScenicBackdrop />
      <SakuraCanvas theme={theme} intensity="normal" />

      <Navbar theme={theme} onToggleTheme={toggleTheme} />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage config={config} stats={stats} />} />
          <Route path="/register" element={<RegisterPage config={config} stats={stats} />} />
          <Route path="*" element={<HomePage config={config} stats={stats} />} />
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
