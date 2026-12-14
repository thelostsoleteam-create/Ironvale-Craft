import { ArrowLeft, ImagePlus, MessageSquare, Plus, Search, ThumbsUp, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { optimizeImageUpload } from '../lib/imageUpload';
import type { ForumPost, ForumReply, PageView, UserProfile } from '../types';
import { RealmImage } from './RealmImage';

interface ForumViewProps {
  posts: ForumPost[];
  loading: boolean;
  user: UserProfile | null;
  selectedThreadId: number | null;
  onSelectThread: (id: number | null) => void;
  onRefreshForum: () => void;
  onNavigate: (view: PageView) => void;
}

const FORUM_CATEGORIES = [
  'All',
  'General Discussion',
  'Build Showcases',
  'Suggestions',
  'Bug Reports',
  'Ban Appeals',
] as const;

export function ForumView({
  posts,
  loading,
  user,
  selectedThreadId,
  onSelectThread,
  onRefreshForum,
  onNavigate,
}: ForumViewProps) {
  const [category, setCategory] = useState<(typeof FORUM_CATEGORIES)[number]>('All');
  const [search, setSearch] = useState('');
  const [showComposer, setShowComposer] = useState(false);

  // Composer state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('General Discussion');
  const [newContent, setNewContent] = useState('');
  const [newImage, setNewImage] = useState('');
  const [composerError, setComposerError] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);

  // Thread detail state
  const [threadPost, setThreadPost] = useState<ForumPost | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState('');
  const [replyError, setReplyError] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedThreadId) {
      setThreadPost(null);
      setReplies([]);
      return;
    }

    let cancelled = false;
    const fetchThread = (silent: boolean) => {
      if (!silent) setThreadLoading(true);
      api
        .getForumThread(selectedThreadId)
        .then((res) => {
          if (!cancelled) {
            if (res?.post) setThreadPost(res.post);
            if (Array.isArray(res?.replies)) setReplies(res.replies);
          }
        })
        .catch(() => {
          if (!cancelled && !silent) {
            setThreadPost(null);
          }
        })
        .finally(() => {
          if (!cancelled && !silent) setThreadLoading(false);
        });
    };

    fetchThread(false);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchThread(true);
      }
    }, 3500);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [selectedThreadId]);

  const filteredPosts = useMemo(() => {
    const list = Array.isArray(posts) ? posts : [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      const catOk = category === 'All' || p.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.author_name.toLowerCase().includes(q)
      );
    });
  }, [posts, category, search]);

  const readPhotoFile = async (
    e: ChangeEvent<HTMLInputElement>,
    onLoad: (dataUrl: string) => void,
    onErr: (msg: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const optimized = await optimizeImageUpload(file, {
        maxDimension: 1280,
        maxBytes: 900_000,
      });
      onLoad(optimized);
      onErr('');
    } catch (err) {
      onErr(err instanceof Error ? err.message : 'Unable to process photo.');
    }
  };

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    setComposerError('');
    setSubmittingPost(true);
    try {
      const res = await api.createForumPost({
        title: newTitle,
        category: newCategory,
        content: newContent,
        imageUrl: newImage || undefined,
      });
      setNewTitle('');
      setNewContent('');
      setNewImage('');
      setShowComposer(false);
      onRefreshForum();
      onSelectThread(res.id);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to publish thread.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleCreateReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedThreadId) return;
    setReplyError('');
    setSubmittingReply(true);
    try {
      const res = await api.createForumReply(selectedThreadId, replyText, replyImage || undefined);
      setReplies((prev) => [...prev, res.reply]);
      setReplyText('');
      setReplyImage('');
      onRefreshForum();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Unable to post reply.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleLike = async (postId: number) => {
    if (!user) {
      onNavigate('login');
      return;
    }
    try {
      const res = await api.toggleForumLike(postId);
      if (threadPost && threadPost.id === postId) {
        setThreadPost({ ...threadPost, likes_count: res.likes_count, viewer_liked: res.liked });
      }
      onRefreshForum();
    } catch {
      // Ignored if rate limited
    }
  };

  if (selectedThreadId !== null) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8 md:py-12 space-y-6">
        <button
          type="button"
          onClick={() => onSelectThread(null)}
          className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#a1a8b0] hover:text-[#f0ede6] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Community Forum
        </button>

        {threadLoading ? (
          <div className="h-64 rounded-xl border border-white/10 bg-[#13171a] animate-pulse" />
        ) : !threadPost ? (
          <div className="rounded-xl border border-white/10 bg-[#13171a] p-10 text-center">
            <p className="text-base font-medium text-[#f0ede6]">Thread could not be found.</p>
          </div>
        ) : (
          <div className="space-y-8">
            <article className="rounded-xl border border-white/10 bg-[#13171a] p-5 sm:p-6 md:p-8 space-y-5">
              <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <RealmImage
                    src={threadPost.author_avatar}
                    alt={threadPost.author_name}
                    className="h-10 w-10 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-semibold text-[#f0ede6] break-words">{threadPost.author_name}</span>
                      <span className="text-[#8a939e] break-all">{threadPost.author_tag}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8a939e]">
                      <span className="text-emerald-400">{threadPost.category}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={threadPost.created_at}>
                        {new Date(threadPost.created_at).toLocaleString()}
                      </time>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleLike(threadPost.id)}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-white/15 bg-[#191e22] px-3 py-1.5 text-xs font-medium text-[#e5e7eb] hover:border-emerald-500/50 shrink-0 cursor-pointer"
                >
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-mono tabular-nums">{threadPost.likes_count}</span>
                </button>
              </div>

              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#f0ede6] break-words">{threadPost.title}</h1>
              <p className="text-sm leading-relaxed text-[#c9cfd6] whitespace-pre-line break-words">
                {threadPost.content}
              </p>

              {threadPost.image_url && (
                <button
                  type="button"
                  onClick={() => setLightboxImage(threadPost.image_url!)}
                  className="block w-full overflow-hidden rounded-xl border border-white/10 bg-[#0b0e10] cursor-zoom-in"
                >
                  <RealmImage
                    src={threadPost.image_url}
                    alt={threadPost.title}
                    className="max-h-[460px] w-full object-contain"
                  />
                </button>
              )}
            </article>

            <section className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                Replies ({replies.length})
              </h2>

              {replies.length === 0 ? (
                <p className="text-sm text-[#939ca6]">No replies yet. Start the conversation below.</p>
              ) : (
                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
                  {replies.map((reply) => (
                    <div key={reply.id} className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <RealmImage
                          src={reply.author_avatar}
                          alt={reply.author_name}
                          className="h-8 w-8 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#939ca6] min-w-0">
                          <span className="font-semibold text-[#f0ede6]">{reply.author_name}</span>
                          <span className="break-all">{reply.author_tag}</span>
                          <span aria-hidden="true">·</span>
                          <time dateTime={reply.created_at}>
                            {new Date(reply.created_at).toLocaleDateString()}
                          </time>
                        </div>
                      </div>
                      <p className="text-sm leading-relaxed text-[#c9cfd6] pl-0 sm:pl-11 whitespace-pre-line break-words">
                        {reply.content}
                      </p>
                      {reply.image_url && (
                        <div className="pl-0 sm:pl-11">
                          <button
                            type="button"
                            onClick={() => setLightboxImage(reply.image_url!)}
                            className="overflow-hidden rounded-lg border border-white/10 bg-[#0b0e10] cursor-zoom-in"
                          >
                            <RealmImage
                              src={reply.image_url}
                              alt={`Reply photo by ${reply.author_name}`}
                              className="max-h-72 max-w-full object-contain"
                            />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!user ? (
                <div className="rounded-xl border border-white/10 bg-[#13171a] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-sm text-[#a1a8b0]">Sign in to post a reply to this thread.</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="min-h-[40px] rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 self-start sm:self-auto whitespace-nowrap cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              ) : user.status !== 'approved' ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                  {user.status === 'pending_review'
                    ? 'Your application is on review (1–3 working days). Replying unlocks once staff approves your account.'
                    : 'Your account is currently restricted from posting replies.'}
                </div>
              ) : (
                <form
                  onSubmit={handleCreateReply}
                  className="rounded-xl border border-white/10 bg-[#13171a] p-5 space-y-3"
                >
                  <label htmlFor="reply-box" className="block text-sm font-medium text-[#f0ede6]">
                    Write a reply as {user.nickName}
                  </label>
                  <textarea
                    id="reply-box"
                    rows={3}
                    required
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Share feedback, coordinates, or advice..."
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] placeholder:text-[#727b85] focus:border-emerald-500 focus:outline-none"
                  />

                  {replyImage && (
                    <div className="relative inline-block">
                      <RealmImage
                        src={replyImage}
                        alt="Attached reply photo"
                        className="h-28 rounded-lg object-cover border border-white/15"
                      />
                      <button
                        type="button"
                        onClick={() => setReplyImage('')}
                        className="absolute -top-2 -right-2 rounded-full bg-black/80 p-1 text-white border border-white/20 hover:bg-black cursor-pointer"
                        aria-label="Remove attached photo"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {replyError && <p className="text-xs text-red-400">{replyError}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#d1d6dc] hover:bg-white/5 cursor-pointer">
                      <ImagePlus className="h-4 w-4 text-emerald-400" />
                      Attach Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => readPhotoFile(e, setReplyImage, setReplyError)}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={submittingReply}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                    >
                      {submittingReply ? 'Posting...' : 'Post Reply'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}

        {lightboxImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            onClick={() => setLightboxImage(null)}
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-4 right-4 rounded-lg bg-black/70 p-2 text-white hover:bg-black cursor-pointer"
              aria-label="Close photo preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxImage}
              alt="Full size forum attachment"
              referrerPolicy="no-referrer"
              className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 md:py-12 space-y-6 md:space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-6 border-b border-white/10 pb-5 md:pb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#f0ede6]">
            Community Forum
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#9ea6af] max-w-2xl">
            Discuss town builds, propose new realm mechanics, report bugs, or submit appeals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!user) {
              onNavigate('login');
              return;
            }
            setShowComposer((prev) => !prev);
          }}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
        >
          <Plus className="h-4 w-4" />
          New Thread
        </button>
      </div>

      {showComposer && user && (
        <div className="rounded-xl border border-white/15 bg-[#13171a] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
              Start a Discussion Thread
            </h2>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="text-xs text-[#939ca6] hover:text-[#f0ede6] cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {user.status !== 'approved' ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
              Your application is on review. Our team will contact you by email in (1-3) working
              days. New threads unlock as soon as staff approves your membership.
            </div>
          ) : (
            <form onSubmit={handleCreatePost} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#a1a8b0] mb-1.5">
                    Thread Title
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Recruiting redstone builders for Westbridge Town"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#a1a8b0] mb-1.5">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  >
                    {FORUM_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#a1a8b0] mb-1.5">Message</label>
                <textarea
                  rows={4}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Write your post details..."
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2 text-xs font-medium text-[#e5e7eb] hover:bg-white/5 cursor-pointer">
                    <ImagePlus className="h-4 w-4 text-emerald-400" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => readPhotoFile(e, setNewImage, setComposerError)}
                      className="hidden"
                    />
                  </label>
                  <span className="text-xs text-[#8a939e]">PNG, JPEG, or WebP up to 2 MB</span>
                </div>

                {newImage && (
                  <div className="relative inline-block">
                    <RealmImage
                      src={newImage}
                      alt="Uploaded forum photo preview"
                      className="h-32 rounded-lg object-cover border border-white/15"
                    />
                    <button
                      type="button"
                      onClick={() => setNewImage('')}
                      className="absolute -top-2 -right-2 rounded-full bg-black/80 p-1 text-white border border-white/20 hover:bg-black cursor-pointer"
                      aria-label="Remove uploaded photo"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {composerError && <p className="text-xs text-red-400">{composerError}</p>}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm text-[#c7cdd4] hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPost}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {submittingPost ? 'Publishing...' : 'Publish Thread'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-full lg:w-auto">
          {FORUM_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#a1a8b0] hover:text-[#f0ede6]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8a939e]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search threads..."
            className="w-full rounded-lg border border-white/15 bg-[#15191c] pl-9 pr-3 py-2.5 text-base sm:text-sm text-[#f0ede6] placeholder:text-[#7c858f] focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Thread List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 rounded-xl border border-white/10 bg-[#13171a] animate-pulse" />
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-12 text-center">
          <p className="text-base font-medium text-[#f0ede6]">No forum threads found</p>
          <p className="mt-1 text-sm text-[#939ca6]">
            Try clearing your search or starting the first discussion in this category.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
          {filteredPosts.map((post) => (
            <div
              key={post.id}
              className="p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectThread(post.id)}
                className="flex-1 flex items-start gap-4 text-left cursor-pointer"
              >
                {post.image_url && (
                  <RealmImage
                    src={post.image_url}
                    alt={post.title}
                    className="hidden sm:block h-20 w-28 shrink-0 rounded-lg object-cover border border-white/10"
                  />
                )}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#939ca6]">
                    <span className="font-medium text-emerald-400">{post.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {post.author_name} ({post.author_tag})
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={post.created_at}>
                      {new Date(post.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                    {post.image_url && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#cbd5e1]">Photo attached</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-semibold text-[#f0ede6] hover:text-emerald-400 transition-colors">
                    {post.title}
                  </h2>
                  <p className="text-sm text-[#9ea6af] line-clamp-2">{post.content}</p>
                </div>
              </button>

              <div className="flex items-center gap-4 shrink-0 text-xs text-[#9ea6af]">
                <button
                  type="button"
                  onClick={() => handleLike(post.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono tabular-nums cursor-pointer transition-colors ${
                    post.viewer_liked
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/10 bg-[#181d21] text-[#b4bcc5] hover:border-white/25'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>{post.likes_count}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectThread(post.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181d21] px-2.5 py-1.5 font-mono tabular-nums text-[#b4bcc5] hover:border-white/25 cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>{post.reply_count ?? 0}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
