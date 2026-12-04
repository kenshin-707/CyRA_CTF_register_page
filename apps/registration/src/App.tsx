import { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { CalligraphyLoader } from './components/CalligraphyLoader';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { SakuraCanvas } from './components/SakuraCanvas';
import { ScenicBackdrop } from './components/ScenicBackdrop';
import { useEventConfig } from './hooks/useEventConfig';
import { useTheme } from './hooks/useTheme';
import { HomePage } from './pages/HomePage';
import { RegisterPage } from './pages/RegisterPage';

const AdminPortalApp = lazy(() => import('./admin/AdminPortalApp'));

function PublicExperience() {
  const { theme, toggleTheme } = useTheme();
  const { config } = useEventConfig();
  const [introVisible, setIntroVisible] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('cyra-intro-seen') !== 'true';
    } catch {
      return true;
    }
  });

  const handleIntroComplete = () => {
    setIntroVisible(false);
    try {
      sessionStorage.setItem('cyra-intro-seen', 'true');
    } catch {
      // Ignore
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-white text-deep-violet transition-colors duration-300 dark:bg-dark-bg dark:text-dark-text">
      <ScenicBackdrop />
      <CalligraphyLoader visible={introVisible} onComplete={handleIntroComplete} />
      <SakuraCanvas theme={theme} intensity={introVisible ? 'burst' : 'normal'} />

      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        onReplayIntro={() => setIntroVisible(true)}
      />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage config={config} />} />
          <Route path="/register" element={<RegisterPage config={config} />} />
          <Route path="*" element={<HomePage config={config} />} />
        </Routes>
      </main>

      <Footer />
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
