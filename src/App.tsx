import { AlertTriangle, X } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api, setUserToken } from './api';
import { HomeView } from './components/HomeView';
import { Navbar } from './components/Navbar';
import type { Announcement, ForumPost, PageView, ServerStatus, UserProfile } from './types';

const AnnouncementsView = lazy(() =>
  import('./components/AnnouncementsView').then((m) => ({ default: m.AnnouncementsView }))
);
const RulesView = lazy(() =>
  import('./components/RulesView').then((m) => ({ default: m.RulesView }))
);
const ForumView = lazy(() =>
  import('./components/ForumView').then((m) => ({ default: m.ForumView }))
);
const LoginView = lazy(() =>
  import('./components/AuthViews').then((m) => ({ default: m.LoginView }))
);
const SignupView = lazy(() =>
  import('./components/AuthViews').then((m) => ({ default: m.SignupView }))
);
const ForgotPasswordView = lazy(() =>
  import('./components/AuthViews').then((m) => ({ default: m.ForgotPasswordView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const StaffView = lazy(() =>
  import('./components/StaffView').then((m) => ({ default: m.StaffView }))
);

function RouteSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-6">
      <div className="h-10 w-56 rounded-lg bg-[#13171a] border border-white/10 animate-pulse" />
      <div className="h-56 rounded-xl bg-[#13171a] border border-white/10 animate-pulse" />
    </div>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState<PageView>('home');
  const [selectedThreadId, setSelectedThreadId] = useState<number | null>(null);

  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [annLoading, setAnnLoading] = useState(true);

  const [forumPosts, setForumPosts] = useState<ForumPost[]>([]);
  const [forumLoading, setForumLoading] = useState(true);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [dismissedMaintId, setDismissedMaintId] = useState<number | null>(null);
  const [pendingAnnouncement, setPendingAnnouncement] = useState<Announcement | null>(null);

  const activeMaintenanceBreak =
    announcements.find((a) => a.category === 'Maintenance Break') || null;
  const showMaintenanceBanner =
    Boolean(activeMaintenanceBreak) && activeMaintenanceBreak?.id !== dismissedMaintId;

  const fetchStatus = useCallback(async (silent = false) => {
    if (!silent) setStatusLoading(true);
    try {
      const data = await api.getServerStatus();
      if (data && typeof data === 'object' && typeof data.online === 'boolean') {
        setStatus(data);
      }
    } catch {
      // Keep last known status
    } finally {
      if (!silent) setStatusLoading(false);
    }
  }, []);

  const fetchAnnouncements = useCallback(async (silent = false) => {
    if (!silent) setAnnLoading(true);
    try {
      const res = await api.getAnnouncements();
      if (Array.isArray(res?.announcements)) {
        setAnnouncements(res.announcements);
      }
    } catch {
      // Handled smoothly
    } finally {
      if (!silent) setAnnLoading(false);
    }
  }, []);

  const fetchForum = useCallback(async (silent = false) => {
    if (!silent) setForumLoading(true);
    try {
      const res = await api.getForumPosts();
      if (Array.isArray(res?.posts)) {
        setForumPosts(res.posts);
      }
    } catch {
      // Handled smoothly
    } finally {
      if (!silent) setForumLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await api.getMe();
      if (res?.user && typeof res.user === 'object') {
        setUser(res.user);
      }
    } catch {
      setUser(null);
      setUserToken(null);
    }
  }, []);

  useEffect(() => {
    fetchStatus(false);
    fetchAnnouncements(false);
    fetchForum(false);

    const syncVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchStatus(true);
      void fetchAnnouncements(true);
      void fetchForum(true);
    };

    const interval = setInterval(syncVisible, 3500);
    document.addEventListener('visibilitychange', syncVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', syncVisible);
    };
  }, [fetchStatus, fetchAnnouncements, fetchForum]);

  const isSignedIn = Boolean(user);
  useEffect(() => {
    if (!isSignedIn) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshProfile();
      }
    }, 3500);
    return () => clearInterval(interval);
  }, [isSignedIn, refreshProfile]);

  useEffect(() => {
    if (activeView === 'profile' && isSignedIn) {
      void refreshProfile();
    }
  }, [activeView, isSignedIn, refreshProfile]);

  const handleNavigate = (view: PageView) => {
    setActiveView(view);
    if (view !== 'forum') {
      setSelectedThreadId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectThread = (postId: number) => {
    setSelectedThreadId(postId);
    setActiveView('forum');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    setUserToken(null);
    setUser(null);
    setActiveView('home');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0d1012] text-[#f0ede6]">
      <Navbar activeView={activeView} onNavigate={handleNavigate} user={user} serverName={status?.serverName} />

      {showMaintenanceBanner && activeMaintenanceBreak && (
        <div
          role="region"
          aria-label="Maintenance Break Notice"
          className="border-b border-amber-500/25 bg-amber-500/10"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 text-xs sm:text-sm">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <p className="text-[#f0ede6] min-w-0">
                <span className="font-semibold text-amber-300">Maintenance Break</span>
                <span className="mx-1.5 text-amber-300/60" aria-hidden="true">·</span>
                <span className="font-medium">{activeMaintenanceBreak.title}</span>
                {activeMaintenanceBreak.summary && (
                  <span className="hidden md:inline text-[#cbd5e1]">
                    {' '}— {activeMaintenanceBreak.summary}
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setPendingAnnouncement(activeMaintenanceBreak);
                  handleNavigate('announcements');
                }}
                className="inline-flex min-h-[34px] items-center rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read Notice
              </button>
              <button
                type="button"
                onClick={() => setDismissedMaintId(activeMaintenanceBreak.id)}
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md border border-amber-500/30 text-amber-200 hover:bg-amber-500/20 transition-colors cursor-pointer"
                aria-label="Dismiss maintenance break notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0">
        {activeView === 'home' && (
          <HomeView
            status={status}
            statusLoading={statusLoading}
            onRefreshStatus={fetchStatus}
            announcements={announcements}
            forumPosts={forumPosts}
            user={user}
            onNavigate={handleNavigate}
            onSelectThread={handleSelectThread}
          />
        )}

        <Suspense fallback={<RouteSkeleton />}>
          {activeView === 'announcements' && (
            <AnnouncementsView
              announcements={announcements}
              loading={annLoading}
              initialSelectedAnnouncement={pendingAnnouncement}
              onConsumeInitialSelected={() => setPendingAnnouncement(null)}
            />
          )}

          {activeView === 'rules' && <RulesView user={user} onNavigate={handleNavigate} />}

          {activeView === 'forum' && (
            <ForumView
              posts={forumPosts}
              loading={forumLoading}
              user={user}
              selectedThreadId={selectedThreadId}
              onSelectThread={setSelectedThreadId}
              onRefreshForum={fetchForum}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'login' && (
            <LoginView
              onSuccess={(u) => {
                setUser(u);
                fetchForum();
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'signup' && <SignupView onNavigate={handleNavigate} />}

          {activeView === 'forgot-password' && <ForgotPasswordView onNavigate={handleNavigate} />}

          {activeView === 'profile' &&
            (user ? (
              <ProfileView user={user} onRefreshProfile={refreshProfile} onLogout={handleLogout} />
            ) : (
              <LoginView onSuccess={setUser} onNavigate={handleNavigate} />
            ))}

          {activeView === 'staff' && (
            <StaffView
              announcements={announcements}
              onRefreshAll={() => {
                fetchAnnouncements();
                fetchStatus();
              }}
            />
          )}
        </Suspense>
      </main>

      <footer className="border-t border-white/10 bg-[#0b0d0f] py-6 sm:py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#8a939e] text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
            <span className="font-display font-semibold text-[#d6dce2]">{status?.serverName || 'Ironvale Craft'}</span>
            <button
              type="button"
              onClick={() => handleNavigate('staff')}
              aria-label="Staff Console"
              className="px-1.5 py-1 text-[#8a939e] hover:text-[#cbd5e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500 rounded cursor-pointer"
            >
              ·
            </button>
            <span>Not affiliated with Mojang Studios or Microsoft</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <button
              type="button"
              onClick={() => handleNavigate('rules')}
              className="py-1 hover:text-[#f0ede6] transition-colors cursor-pointer whitespace-nowrap"
            >
              Server Rules
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('announcements')}
              className="py-1 hover:text-[#f0ede6] transition-colors cursor-pointer whitespace-nowrap"
            >
              Announcements
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('forum')}
              className="py-1 hover:text-[#f0ede6] transition-colors cursor-pointer whitespace-nowrap"
            >
              Community Forum
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
