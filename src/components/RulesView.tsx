import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SERVER_RULES } from '../lib/rules';
import type { PageView, UserProfile } from '../types';

interface RulesViewProps {
  user: UserProfile | null;
  onNavigate: (view: PageView) => void;
}

const RULE_CATEGORIES = ['All', 'Gameplay', 'Community', 'Claims & Economy', 'Security'] as const;

export function RulesView({ user, onNavigate }: RulesViewProps) {
  const [category, setCategory] = useState<(typeof RULE_CATEGORIES)[number]>('All');
  const [query, setQuery] = useState('');

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SERVER_RULES.filter((r) => {
      const catMatch = category === 'All' || r.category === category;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.clauses.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 md:py-12 space-y-6 md:space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 lg:gap-6 border-b border-white/10 pb-5 md:pb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#f0ede6]">
            Server Rules & Code of Conduct
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#9ea6af] max-w-2xl">
            Every player agrees to these conditions during registration. Violations are reviewed by
            Ironvale Craft moderators and logged against your platform profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8a939e]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rules..."
              className="w-full rounded-lg border border-white/15 bg-[#15191c] pl-9 pr-3 py-2.5 text-base sm:text-sm text-[#f0ede6] placeholder:text-[#7c858f] focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-full sm:w-fit">
        {RULE_CATEGORIES.map((cat) => (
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

      {filteredRules.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-12 text-center">
          <p className="text-base font-medium text-[#f0ede6]">No rules match your search</p>
          <p className="mt-1 text-sm text-[#939ca6]">Clear the search query to view all clauses.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredRules.map((rule) => (
            <section
              key={rule.id}
              className="rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-[#939ca6]">
                <span className="font-mono font-semibold text-emerald-400">{rule.number}</span>
                <span>{rule.category}</span>
              </div>

              <div>
                <h2 className="font-display text-xl font-semibold text-[#f0ede6]">{rule.title}</h2>
                <p className="mt-1.5 text-sm text-[#a1a8b0]">{rule.summary}</p>
              </div>

              <ul className="space-y-2.5 border-t border-white/10 pt-4 text-sm text-[#c7cdd4]">
                {rule.clauses.map((clause, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <span className="font-mono text-xs text-[#8a939e] mr-2">
                      {rule.number.replace('.', '')}.{idx + 1}
                    </span>
                    {clause}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {!user && (
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#f0ede6]">
              Ready to join Ironvale Craft?
            </h3>
            <p className="mt-1 text-sm text-[#9ea6af]">
              Accept these server conditions on the signup form to submit your membership
              application.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Continue to Signup
          </button>
        </div>
      )}
    </div>
  );
}
