import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import type {
  AdminDashboardSummary,
  AdminUserRecord,
  PublicRegistrationStats,
  TeamRecord,
} from '../lib/types';
import { refreshAdminSession } from './services/adminHttp';
import { AdminShell } from './components/AdminShell';
import { LoginPage } from './components/LoginPage';
import { AdminSettingsModule } from './modules/AdminSettingsModule';
import { CategoryTeamsModule } from './modules/CategoryTeamsModule';
import { CredentialExportModule } from './modules/CredentialExportModule';
import { CredentialsModule } from './modules/CredentialsModule';
import { PdfOrders } from './modules/PdfOrders';
import { EmailDeliveryModule } from './modules/EmailDeliveryModule';
import { EventConfigModule } from './modules/EventConfigModule';
import { OverviewModule } from './modules/OverviewModule';
import { RegistrationsModule } from './modules/RegistrationsModule';
import { TimelineConfigModule } from './modules/TimelineConfigModule';
import {
  fetchAdminDashboardSummary,
  getCurrentAdminProfile,
  toggleRegistrationOpen,
} from './services/adminService';

export function AdminPortalApp() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState<AdminUserRecord | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [recentTeams, setRecentTeams] = useState<TeamRecord[]>([]);
  const [registrationState, setRegistrationState] = useState<PublicRegistrationStats | null>(null);
  const [outgoingEmailsEnabled, setOutgoingEmailsEnabled] = useState(false);

  const [togglingRegistration, setTogglingRegistration] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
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
      const res = await fetchAdminDashboardSummary();
      setSummary(res.summary);
      setRecentTeams(res.recent_teams ?? []);
      setRegistrationState(res.registration_state);
      setOutgoingEmailsEnabled(res.outgoing_emails_enabled);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to load dashboard summary');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      try {
        const profile = await getCurrentAdminProfile();
        if (!stopped) {
          setAdmin(profile);
          setSessionError('');
        }
      } catch (error) {
        if (!stopped)
          setSessionError(error instanceof Error ? error.message : 'Unable to verify session.');
      } finally {
        if (!stopped) setCheckingSession(false);
      }
    };
    const timer = window.setTimeout(check, 0);
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('cyra-admin') : null;
    if (channel) channel.onmessage = () => window.location.reload();
    const expired = (event: Event) => {
      setAdmin(null);
      setSummary(null);
      setRecentTeams([]);
      setRegistrationState(null);
      setSessionError((event as CustomEvent<string>).detail);
    };
    window.addEventListener('cyra-expired', expired);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      channel?.close();
      window.removeEventListener('cyra-expired', expired);
    };
  }, [attempt]);

  useEffect(() => {
    if (!admin) return;
    const visible = () => {
      if (!document.hidden)
        void refreshAdminSession()
          .then((next) => {
            if (next.id !== admin.id || next.role !== admin.role) window.location.reload();
          })
          .catch((error) => notify('err', error.message));
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', visible);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pageshow', restored);
    };
  }, [admin, notify]);

  useEffect(() => {
    if (!admin) return;
    const reload = () => void loadData();
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('cyra-schedule') : null;
    if (channel) channel.onmessage = reload;
    window.addEventListener('cyra-schedule', reload);
    return () => {
      channel?.close();
      window.removeEventListener('cyra-schedule', reload);
    };
  }, [admin, loadData]);

  // Recheck the server decision at the next window boundary without polling the dashboard.
  const opening = registrationState?.schedule?.registration_opens_at;
  const deadline = registrationState?.schedule?.registration_closes_at;
  useEffect(() => {
    if (!admin) return;
    let timer: number;
    function arm() {
      const now = Date.now();
      const next = [Date.parse(opening || ''), Date.parse(deadline || '') + 1].find((t) => t > now);
      if (next)
        timer = window.setTimeout(
          () => {
            if (Date.now() >= next) void loadData();
            arm();
          },
          Math.min(2147483647, next - now),
        );
    }
    arm();
    return () => clearTimeout(timer);
  }, [admin, opening, deadline, loadData]);

  const handleToggleRegistration = useCallback(async () => {
    if (!registrationState) return;
    const nextOpen = registrationState.registration_status !== 'open';
    setTogglingRegistration(true);
    try {
      const updated = await toggleRegistrationOpen(nextOpen);
      setRegistrationState(updated.registration_state);
      notify('ok', `Public registration updated: ${updated.registration_state.status_label}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to toggle registration');
    } finally {
      setTogglingRegistration(false);
    }
  }, [registrationState, notify]);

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
      <>
        {sessionError && (
          <div
            className="fixed inset-x-0 top-0 z-50 bg-slate-900 p-4 text-center text-sm text-rose-200"
            role="alert"
          >
            {sessionError}{' '}
            <button
              className="underline"
              onClick={() => {
                setCheckingSession(true);
                setAttempt((n) => n + 1);
              }}
            >
              Retry session check
            </button>
          </div>
        )}
        <LoginPage
          onAuthenticated={(authenticatedAdmin) => {
            setSessionError('');
            setAdmin(authenticatedAdmin);
            if (
              window.location.pathname === '/k3nsh1n' ||
              window.location.pathname === '/k3nsh1n/'
            ) {
              navigate('/k3nsh1n/dashboard', { replace: true });
            }
          }}
        />
      </>
    );
  }

  return (
    <AdminShell
      admin={admin}
      loading={loading}
      registrationState={registrationState}
      togglingRegistration={togglingRegistration}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
      onRefresh={() => void loadData()}
      onToggleRegistration={() => void handleToggleRegistration()}
      onSignedOut={() => {
        setAdmin(null);
        setSummary(null);
        setRecentTeams([]);
        navigate('/k3nsh1n', { replace: true });
      }}
    >
      <Routes>
        <Route index element={<Navigate to="/k3nsh1n/dashboard" replace />} />
        <Route
          path="dashboard"
          element={
            <OverviewModule
              summary={summary}
              recentTeams={recentTeams}
              registrationState={registrationState}
              outgoingEmailsEnabled={outgoingEmailsEnabled}
              togglingRegistration={togglingRegistration}
              onToggleRegistration={() => void handleToggleRegistration()}
              onReload={loadData}
              onNotice={notify}
            />
          }
        />
        <Route
          path="teams"
          element={
            <RegistrationsModule refreshKey={refreshKey} onReload={loadData} onNotice={notify} />
          }
        />
        <Route
          path="internal-teams"
          element={
            <CategoryTeamsModule
              category="internal"
              refreshKey={refreshKey}
              onReload={loadData}
              onNotice={notify}
            />
          }
        />
        <Route
          path="external-teams"
          element={
            <CategoryTeamsModule
              category="external"
              refreshKey={refreshKey}
              onReload={loadData}
              onNotice={notify}
            />
          }
        />
        <Route
          path="internal-participants"
          element={<Navigate to="/k3nsh1n/internal-teams" replace />}
        />
        <Route
          path="external-participants"
          element={<Navigate to="/k3nsh1n/external-teams" replace />}
        />
        <Route
          path="payments"
          element={
            admin.role === 'reviewer' ? <p>Administrator access required.</p> : <PdfOrders />
          }
        />
        <Route
          path="documents"
          element={
            admin.role === 'reviewer' ? <p>Administrator access required.</p> : <PdfOrders />
          }
        />
        <Route
          path="credentials"
          element={
            <CredentialsModule refreshKey={refreshKey} onReload={loadData} onNotice={notify} />
          }
        />
        <Route path="export" element={<CredentialExportModule onNotice={notify} />} />
        <Route
          path="emails"
          element={
            <EmailDeliveryModule canManage={admin.role !== 'reviewer'} refreshKey={refreshKey} onReload={loadData} onNotice={notify} />
          }
        />
        <Route path="config" element={<EventConfigModule onNotice={notify} />} />
        <Route path="timeline" element={<TimelineConfigModule onNotice={notify} />} />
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
