import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import type {
  AdminUserRecord,
  CredentialStatusRecord,
  TeamRecord,
} from '../lib/types';
import { isSupabaseConfigured } from '../lib/supabase';
import { AdminShell } from './components/AdminShell';
import { LoginPage } from './components/LoginPage';
import { AdminSettingsModule } from './modules/AdminSettingsModule';
import { CredentialExportModule } from './modules/CredentialExportModule';
import { CredentialsModule } from './modules/CredentialsModule';
import { DocumentsModule } from './modules/DocumentsModule';
import { EmailDeliveryModule } from './modules/EmailDeliveryModule';
import { EventConfigModule } from './modules/EventConfigModule';
import { OverviewModule } from './modules/OverviewModule';
import { ParticipantsModule } from './modules/ParticipantsModule';
import { PaymentsModule } from './modules/PaymentsModule';
import { RegistrationsModule } from './modules/RegistrationsModule';
import {
  fetchAllTeamsWithDetails,
  fetchCredentialStatuses,
  fetchEventConfig,
  getCurrentAdminProfile,
  toggleRegistrationOpen,
} from './services/adminService';

export function AdminPortalApp() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState<AdminUserRecord | null>(null);
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [credentials, setCredentials] = useState<CredentialStatusRecord[]>([]);
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(null);
  const [togglingRegistration, setTogglingRegistration] = useState(false);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'CyRA CTF 1.0 — Security Operations';

    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);

    return () => {
      document.title = prevTitle;
      meta.remove();
    };
  }, []);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [teamsData, cfgData] = await Promise.all([
        fetchAllTeamsWithDetails(),
        fetchEventConfig().catch(() => null),
      ]);
      setTeams(teamsData);
      if (cfgData) {
        setRegistrationOpen(cfgData.registration_open);
      }

      try {
        const credsData = await fetchCredentialStatuses();
        setCredentials(credsData);
      } catch (credErr) {
        notify(
          'err',
          `Backend notice: ${credErr instanceof Error ? credErr.message : 'Unavailable'}`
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
        // Ignore unauthenticated session check
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleRegistration = useCallback(async () => {
    if (registrationOpen === null) return;
    const nextState = !registrationOpen;
    setTogglingRegistration(true);
    try {
      const updated = await toggleRegistrationOpen(nextState);
      setRegistrationOpen(updated.registration_open);
      notify(
        'ok',
        `Public registration is now ${updated.registration_open ? 'OPEN' : 'CLOSED'}.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to toggle registration');
    } finally {
      setTogglingRegistration(false);
    }
  }, [registrationOpen, notify]);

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
      <LoginPage
        onAuthenticated={(authenticatedAdmin) => {
          setAdmin(authenticatedAdmin);
          if (window.location.pathname === '/k3nsh1n' || window.location.pathname === '/k3nsh1n/') {
            navigate('/k3nsh1n/dashboard', { replace: true });
          }
        }}
      />
    );
  }

  return (
    <AdminShell
      admin={admin}
      loading={loading}
      registrationOpen={registrationOpen}
      togglingRegistration={togglingRegistration}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
      onRefresh={() => void loadData()}
      onToggleRegistration={() => void handleToggleRegistration()}
      onSignedOut={() => {
        setAdmin(null);
        setTeams([]);
        setCredentials([]);
        navigate('/k3nsh1n', { replace: true });
      }}
    >
      <Routes>
        <Route index element={<Navigate to="/k3nsh1n/dashboard" replace />} />
        <Route
          path="dashboard"
          element={
            <OverviewModule
              teams={teams}
              credentials={credentials}
              registrationOpen={registrationOpen}
              togglingRegistration={togglingRegistration}
              onToggleRegistration={() => void handleToggleRegistration()}
            />
          }
        />
        <Route
          path="teams"
          element={<RegistrationsModule teams={teams} onReload={loadData} onNotice={notify} />}
        />
        <Route
          path="internal-participants"
          element={
            <ParticipantsModule
              category="internal"
              teams={teams}
              onReload={loadData}
              onNotice={notify}
            />
          }
        />
        <Route
          path="external-participants"
          element={
            <ParticipantsModule
              category="external"
              teams={teams}
              onReload={loadData}
              onNotice={notify}
            />
          }
        />
        <Route
          path="payments"
          element={<PaymentsModule teams={teams} onReload={loadData} onNotice={notify} />}
        />
        <Route
          path="documents"
          element={<DocumentsModule teams={teams} onReload={loadData} onNotice={notify} />}
        />
        <Route
          path="credentials"
          element={
            <CredentialsModule credentials={credentials} onReload={loadData} onNotice={notify} />
          }
        />
        <Route path="export" element={<CredentialExportModule onNotice={notify} />} />
        <Route
          path="emails"
          element={
            <EmailDeliveryModule credentials={credentials} onReload={loadData} onNotice={notify} />
          }
        />
        <Route path="config" element={<EventConfigModule onNotice={notify} />} />
        <Route
          path="settings"
          element={<AdminSettingsModule currentAdmin={admin} onNotice={notify} />}
        />
        <Route path="*" element={<Navigate to="/k3nsh1n/dashboard" replace />} />
      </Routes>
    </AdminShell>
  );
}

export default AdminPortalApp;
