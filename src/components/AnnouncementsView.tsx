import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Announcement } from '../types';
import { RealmImage } from './RealmImage';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  loading: boolean;
  initialSelectedAnnouncement?: Announcement | null;
  onConsumeInitialSelected?: () => void;
}

const CATEGORIES = ['All', 'Patch Notes', 'Events', 'Maintenance', 'Maintenance Break'] as const;

export function AnnouncementsView({
  announcements,
  loading,
  initialSelectedAnnouncement,
  onConsumeInitialSelected,
}: AnnouncementsViewProps) {
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>('All');
  const [selected, setSelected] = useState<Announcement | null>(null);

  useEffect(() => {
    if (initialSelectedAnnouncement) {
      setSelected(initialSelectedAnnouncement);
      if (initialSelectedAnnouncement.category === 'Maintenance Break') {
        setFilter('Maintenance Break');
      }
      onConsumeInitialSelected?.();
    }
  }, [initialSelectedAnnouncement, onConsumeInitialSelected]);

  const filtered = useMemo(() => {
    const list = Array.isArray(announcements) ? announcements : [];
    if (filter === 'All') return list;
    return list.filter((a) => a.category === filter);
  }, [announcements, filter]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 md:py-12 space-y-6 md:space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-6 border-b border-white/10 pb-5 md:pb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#f0ede6]">
            Server Announcements
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#9ea6af] max-w-2xl">
            Official realm changelogs, seasonal launch dates, tournament schedules, maintenance
            windows, and live maintenance break notices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-full md:w-auto self-start">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === cat
                  ? cat === 'Maintenance Break'
                    ? 'bg-amber-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'text-[#a1a8b0] hover:text-[#f0ede6]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div key={n} className="h-80 rounded-xl border border-white/10 bg-[#13171a] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-12 text-center">
          <p className="text-base font-medium text-[#f0ede6]">No announcements in this category</p>
          <p className="mt-1 text-sm text-[#939ca6]">
            Select another filter tab above to view recent updates.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#13171a]"
            >
              <div className="aspect-video w-full overflow-hidden bg-[#1a2024]">
                <RealmImage
                  src={item.image_url}
                  alt={item.title}
                  className="h-full w-full object-cover"
                  fallbackLabel={item.category}
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#939ca6]">
                    <span
                      className={`font-medium ${
                        item.category === 'Maintenance Break' ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={item.created_at}>
                      {new Date(item.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#d6dce2] font-medium">{item.author_name}</span>
                    {item.author_email && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.author_email}</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-2.5 font-display text-xl font-semibold text-[#f0ede6]">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#a1a8b0]">{item.summary}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="text-sm font-semibold text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                  >
                    Read full briefing
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcement-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/15 bg-[#13171a]">
            <div className="aspect-video w-full overflow-hidden bg-[#1a2024] relative">
              <RealmImage
                src={selected.image_url}
                alt={selected.title}
                className="h-full w-full object-cover"
                fallbackLabel={selected.category}
              />
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="absolute top-3 right-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black/90 cursor-pointer"
                aria-label="Close announcement"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 md:p-8 space-y-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#939ca6]">
                <span
                  className={`font-medium ${
                    selected.category === 'Maintenance Break' ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {selected.category}
                </span>
                <span aria-hidden="true">·</span>
                <time dateTime={selected.created_at}>
                  {new Date(selected.created_at).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </time>
                <span aria-hidden="true">·</span>
                <span className="text-[#d6dce2] font-medium">{selected.author_name}</span>
                {selected.author_email && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selected.author_email}</span>
                  </>
                )}
              </div>
              <h2
                id="announcement-modal-title"
                className="font-display text-2xl font-bold text-[#f0ede6]"
              >
                {selected.title}
              </h2>
              <div className="space-y-3 text-sm leading-relaxed text-[#c2c8cf] whitespace-pre-line">
                {selected.content}
              </div>
              <div className="pt-4 border-t border-white/10 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-[#f0ede6] hover:bg-white/5 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
