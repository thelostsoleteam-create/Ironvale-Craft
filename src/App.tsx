import { useCallback, useEffect, useState } from 'react';
import { api, setUserToken } from './api';
import { AnnouncementsView } from './components/AnnouncementsView';
import { ForgotPasswordView, LoginView, SignupView } from './components/AuthViews';
import { ForumView } from './components/ForumView';
import { HomeView } from './components/HomeView';
import { Navbar } from './components/Navbar';
import { ProfileView } from './components/ProfileView';
import { RulesView } from './components/RulesView';
import { StaffView } from './components/StaffView';
import type { Announcement, ForumPost, PageView, ServerStatus, UserProfile } from './types';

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

  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshProfile();
      }
    }, 3500);
    return () => clearInterval(interval);
  }, [user, refreshProfile]);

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

      <main className="flex-1">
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

        {activeView === 'announcements' && (
          <AnnouncementsView announcements={announcements} loading={annLoading} />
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
      </main>

      <footer className="border-t border-white/10 bg-[#0b0d0f] py-8">
        <div className="mx-auto max-w-6xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#8a939e]">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-[#d6dce2]">{status?.serverName || 'Ironvale Craft'}</span>
            <button
              type="button"
              onClick={() => handleNavigate('staff')}
              aria-label="Staff Console"
              className="px-1 text-[#8a939e] hover:text-[#cbd5e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500 rounded"
            >
              ·
            </button>
            <span>Not affiliated with Mojang Studios or Microsoft</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('rules')}
              className="hover:text-[#f0ede6] transition-colors cursor-pointer"
            >
              Server Rules
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('announcements')}
              className="hover:text-[#f0ede6] transition-colors cursor-pointer"
            >
              Announcements
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('forum')}
              className="hover:text-[#f0ede6] transition-colors cursor-pointer"
            >
              Community Forum
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
