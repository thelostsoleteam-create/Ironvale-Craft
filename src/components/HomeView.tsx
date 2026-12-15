import { ArrowRight, RefreshCw } from 'lucide-react';
import type { Announcement, ForumPost, PageView, ServerStatus, UserProfile } from '../types';
import { RealmImage } from './RealmImage';

interface HomeViewProps {
  status: ServerStatus | null;
  statusLoading: boolean;
  onRefreshStatus: () => void;
  announcements: Announcement[];
  forumPosts: ForumPost[];
  user: UserProfile | null;
  onNavigate: (view: PageView) => void;
  onSelectThread: (postId: number) => void;
}

export function HomeView({
  status,
  statusLoading,
  onRefreshStatus,
  announcements,
  forumPosts,
  user,
  onNavigate,
  onSelectThread,
}: HomeViewProps) {
  const safeAnnouncements = Array.isArray(announcements) ? announcements : [];
  const safeForumPosts = Array.isArray(forumPosts) ? forumPosts : [];

  return (
    <div className="space-y-12 md:space-y-16 pb-12 md:pb-16">
      {/* Hero Section */}
      <section className="pt-8 md:pt-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5 md:space-y-6">
              <p className="text-sm font-medium text-emerald-400">
                {status?.motd || 'Season IV: Deepstone Sanctuaries — Survival, Towns & Guild Trials'}
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#f0ede6] leading-[1.08]"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Survival craftsmanship built to last.
              </h1>

              <p className="text-sm sm:text-base leading-relaxed text-[#a6adb5] max-w-xl">
                Ironvale Craft is a curated Java and Bedrock Minecraft realm centered on long-term
                towns, honest trading, and protected cooperative builds. Every platform member is
                verified by staff to keep griefers out.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Member Profile
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('signup')}
                    className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Apply for Membership
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}

                {!user && (
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#15191c] px-5 py-3 text-sm font-medium text-[#f0ede6] hover:border-emerald-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Member Sign In
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-video lg:aspect-auto lg:h-full lg:min-h-[380px] overflow-hidden rounded-xl border border-white/10 bg-[#15191c]">
                <RealmImage
                  src="/src/assets/images/hero_minecraft_realm_1797182288828.jpg"
                  alt="Ironvale Craft mountain citadel and stone viaduct at twilight"
                  className="h-full w-full object-cover"
                  fallbackLabel="Ironvale Craft Mountain Citadel"
                  priority
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1012]/70 via-transparent to-transparent" />
              </div>
            </div>
          </div>

          {/* 3-column Live Telemetry & Server Facts Strip */}
          <div className="mt-8 md:mt-10 grid grid-cols-1 md:grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
            <div className="bg-[#13171a] p-5 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#939ca6]">
                  {status?.online ? (
                    <span
                      className="inline-block h-2 w-2 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className="inline-block h-2 w-2 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                  <span>Live Player Count</span>
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold text-[#f0ede6] tabular-nums">
                  {status ? `${status.playersOnline} / ${status.maxPlayers}` : '— / —'}
                </p>
                <p className="mt-1 text-xs text-[#8a939e]">
                  {status?.online
                    ? `Online${status.latencyMs !== null ? ` · ${status.latencyMs} ms` : ''}`
                    : 'Server Offline'}
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshStatus}
                disabled={statusLoading}
                className="rounded-lg border border-white/10 p-2 text-[#a1a8b0] hover:text-[#f0ede6] hover:bg-white/5 transition-colors cursor-pointer"
                title="Refresh live player count"
                aria-label="Refresh live player count"
              >
                <RefreshCw className={`h-4 w-4 ${statusLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="bg-[#13171a] p-5">
              <p className="text-xs font-medium text-[#939ca6]">Supported Versions</p>
              <p className="mt-2 text-base font-semibold text-[#f0ede6]">
                {status?.version || 'Java & Bedrock 1.21.4'}
              </p>
              <p className="mt-2 text-xs text-[#8a939e]">Cross-play survival world</p>
            </div>

            <div className="bg-[#13171a] p-5">
              <p className="text-xs font-medium text-[#939ca6]">Server Connection</p>
              <p className="mt-2 text-base font-semibold text-[#f0ede6]">Member Profile Only</p>
              <p className="mt-2 text-xs text-[#8a939e]">
                {user
                  ? 'View address & port inside your profile'
                  : 'Sign in to access private address & port'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Latest Announcements */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#f0ede6]">
              Latest Announcements
            </h2>
            <p className="mt-1 text-sm text-[#939ca6]">
              Patch notes, seasonal resets, and scheduled community events.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('announcements')}
            className="inline-flex items-center gap-1.5 py-1 text-sm font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            All announcements
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {safeAnnouncements.slice(0, 2).map((ann) => (
            <article
              key={ann.id}
              onClick={() => onNavigate('announcements')}
              className="group cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-[#13171a] hover:border-white/20 transition-colors"
            >
              <div className="aspect-video w-full overflow-hidden bg-[#1a2024]">
                <RealmImage
                  src={ann.image_url}
                  alt={ann.title}
                  className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  fallbackLabel={ann.category}
                />
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#939ca6]">
                  <span
                    className={`font-medium ${
                      ann.category === 'Maintenance Break' ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    {ann.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={ann.created_at}>
                    {new Date(ann.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d6dce2] font-medium">{ann.author_name}</span>
                  {ann.author_email && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{ann.author_email}</span>
                    </>
                  )}
                </div>
                <h3 className="mt-2 font-display text-xl font-semibold text-[#f0ede6] group-hover:text-emerald-400 transition-colors">
                  {ann.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#a1a8b0]">{ann.summary}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Community Forum Highlights & Rules Overview */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#f0ede6]">
                  Community Forum
                </h2>
                <p className="mt-1 text-sm text-[#939ca6]">
                  Recent builder showcases, town recruitment, and realm proposals.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('forum')}
                className="inline-flex items-center gap-1.5 py-1 text-sm font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open forum
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
              {safeForumPosts.slice(0, 3).map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onSelectThread(post.id)}
                  className="block w-full text-left p-4 sm:p-5 hover:bg-white/[0.02] transition-colors cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#939ca6]">
                    <span className="text-[#d6dce2] font-medium">{post.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.author_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{post.reply_count ?? 0} replies</span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#f0ede6] break-words">{post.title}</h3>
                  <p className="mt-1 text-sm text-[#939ca6] line-clamp-2">{post.content}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#f0ede6]">
                  Core Realm Standards
                </h2>
                <p className="mt-1 text-sm text-[#939ca6]">Required before creating an account.</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex items-center gap-1.5 py-1 text-sm font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read all rules
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#f0ede6]">01. Fair Survival Play</h3>
                <p className="mt-1 text-sm text-[#939ca6]">
                  No hack clients, x-ray textures, or automated farming exploits.
                </p>
              </div>
              <div className="border-t border-white/10 pt-4">
                <h3 className="text-sm font-semibold text-[#f0ede6]">02. Zero Griefing or Theft</h3>
                <p className="mt-1 text-sm text-[#939ca6]">
                  All claimed towns and player builds are protected and logged.
                </p>
              </div>
              <div className="border-t border-white/10 pt-4">
                <h3 className="text-sm font-semibold text-[#f0ede6]">03. 100-IP Monthly Account Guard</h3>
                <p className="mt-1 text-sm text-[#939ca6]">
                  Your IP address is recorded on login; accounts exceeding 100 unique IPs per month
                  are automatically suspended for review.
                </p>
              </div>
              <div className="border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => onNavigate(user ? 'profile' : 'signup')}
                  className="w-full rounded-lg border border-emerald-500/40 bg-emerald-600/15 px-4 py-2.5 text-sm font-semibold text-emerald-300 hover:bg-emerald-600/25 transition-colors cursor-pointer"
                >
                  {user ? 'View My Application Status' : 'Start Player Application'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
