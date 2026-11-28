import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import type {
  AdminUserRecord,
  CredentialStatusRecord,
  InternalAwardRecord,
  TeamRecord,
} from '../../../shared/types';
import { AdminShell } from './components/AdminShell';
import { LoginPage } from './components/LoginPage';
import { isSupabaseConfigured } from './lib/supabase';
import { AdminSettingsModule } from './modules/AdminSettingsModule';
import { CredentialExportModule } from './modules/CredentialExportModule';
import { CredentialsModule } from './modules/CredentialsModule';
import { EmailDeliveryModule } from './modules/EmailDeliveryModule';
import { EventConfigModule } from './modules/EventConfigModule';
import { OverviewModule } from './modules/OverviewModule';
import { ParticipantsModule } from './modules/ParticipantsModule';
import { PaymentsModule } from './modules/PaymentsModule';
import { RegistrationsModule } from './modules/RegistrationsModule';
import {
  fetchAllTeamsWithDetails,
  fetchCredentialStatuses,
  fetchInternalAwards,
  getCurrentAdminProfile,
} from './services/adminService';

export function App() {
  const [admin, setAdmin] = useState<AdminUserRecord | null>(null);
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [credentials, setCredentials] = useState<CredentialStatusRecord[]>([]);
  const [internalAwards, setInternalAwards] = useState<InternalAwardRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [teamsData, awardsData] = await Promise.all([
        fetchAllTeamsWithDetails(),
        fetchInternalAwards(),
      ]);
      setTeams(teamsData);
      setInternalAwards(awardsData);

      try {
        const credsData = await fetchCredentialStatuses();
        setCredentials(credsData);
      } catch (credErr) {
        notify(
          'err',
          `Credential service notice: ${credErr instanceof Error ? credErr.message : 'Unavailable'}`
        );
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setCheckingSession(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const profile = await getCurrentAdminProfile();
        if (!cancelled && profile) {
          setAdmin(profile);
        }
      } catch {
        // Ignore
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (admin) {
      void loadData();
    }
  }, [admin, loadData]);

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090814]">
        <Loader2 className="h-8 w-8 animate-spin text-[#FF9FCA]" />
      </div>
    );
  }

  if (!admin) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage onAuthenticated={setAdmin} />} />
          <Route path="*" element={<LoginPage onAuthenticated={setAdmin} />} />
        </Routes>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <AdminShell
        admin={admin}
        loading={loading}
        banner={banner}
        onDismissBanner={() => setBanner(null)}
        onRefresh={() => void loadData()}
        onSignedOut={() => {
          setAdmin(null);
          setTeams([]);
          setCredentials([]);
        }}
      >
        <Routes>
          <Route path="/" element={<OverviewModule teams={teams} credentials={credentials} />} />
          <Route
            path="/registrations"
            element={<RegistrationsModule teams={teams} onReload={loadData} onNotice={notify} />}
          />
          <Route
            path="/internal-participants"
            element={
              <ParticipantsModule
                category="internal"
                teams={teams}
                internalAwards={internalAwards}
                onReload={loadData}
                onNotice={notify}
              />
            }
          />
          <Route
            path="/external-participants"
            element={
              <ParticipantsModule
                category="external"
                teams={teams}
                internalAwards={internalAwards}
                onReload={loadData}
                onNotice={notify}
              />
            }
          />
          <Route
            path="/payments"
            element={<PaymentsModule teams={teams} onReload={loadData} onNotice={notify} />}
          />
          <Route
            path="/credentials"
            element={
              <CredentialsModule credentials={credentials} onReload={loadData} onNotice={notify} />
            }
          />
          <Route path="/credential-export" element={<CredentialExportModule onNotice={notify} />} />
          <Route
            path="/email-delivery"
            element={
              <EmailDeliveryModule credentials={credentials} onReload={loadData} onNotice={notify} />
            }
          />
          <Route path="/event-config" element={<EventConfigModule onNotice={notify} />} />
          <Route
            path="/settings"
            element={<AdminSettingsModule currentAdmin={admin} onNotice={notify} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AdminShell>
    </BrowserRouter>
  );
}

export default App;
