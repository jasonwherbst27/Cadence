import { useState, type FormEvent } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import type { VoiceSnippet } from '../types.ts';

interface VocabularyViewProps {
  dictionaryTerms: string[];
  snippets: VoiceSnippet[];
  onAddTerm: (term: string) => void;
  onRemoveTerm: (term: string) => void;
  onAddSnippet: (triggerPhrase: string, replacementText: string) => void;
  onRemoveSnippet: (id: string) => void;
}

export function VocabularyView({
  dictionaryTerms,
  snippets,
  onAddTerm,
  onRemoveTerm,
  onAddSnippet,
  onRemoveSnippet,
}: VocabularyViewProps) {
  const [newTerm, setNewTerm] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [triggerPhrase, setTriggerPhrase] = useState('');
  const [replacementText, setReplacementText] = useState('');

  const handleTermSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newTerm.trim();
    if (!cleaned) return;
    onAddTerm(cleaned);
    setNewTerm('');
  };

  const handleSnippetSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trigger = triggerPhrase.trim();
    const replacement = replacementText.trim();
    if (!trigger || !replacement) return;
    onAddSnippet(trigger, replacement);
    setTriggerPhrase('');
    setReplacementText('');
  };

  const filteredTerms = dictionaryTerms.filter((t) =>
    t.toLowerCase().includes(termFilter.trim().toLowerCase())
  );

  return (
    <div className="max-w-[960px] mx-auto px-6 py-8 lg:px-10 lg:py-10 space-y-12">
      {/* Personal Dictionary */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F3F4F6]">Personal Dictionary</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Add names, product acronyms, or technical jargon so Cadence transcribes and spells
              them accurately on the first pass.
            </p>
          </div>
          {dictionaryTerms.length > 6 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={termFilter}
                onChange={(e) => setTermFilter(e.target.value)}
                placeholder="Filter terms..."
                className="h-9 pl-8 pr-3 rounded-lg bg-[#12141A] border border-[#232734] text-xs text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#F59E0B] focus:outline-none"
              />
            </div>
          )}
        </div>

        <form onSubmit={handleTermSubmit} className="flex items-center gap-2.5">
          <input
            type="text"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
            placeholder="Add a term (e.g. Wispr, GraphQL, Kubernetes, Dr. Patel)"
            className="flex-1 h-10 px-3.5 rounded-lg bg-[#12141A] border border-[#232734] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#F59E0B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newTerm.trim()}
            className="h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Term
          </button>
        </form>

        {filteredTerms.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6B7280] border-y border-[#1D212C]">
            {dictionaryTerms.length === 0
              ? 'No custom dictionary terms yet. Add names or specialized acronyms above.'
              : 'No matching terms found.'}
          </div>
        ) : (
          <ul className="divide-y divide-[#1D212C] border-y border-[#1D212C]">
            {filteredTerms.map((term) => (
              <li
                key={term}
                className="py-2.5 px-2 -mx-2 flex items-center justify-between gap-4 hover:bg-[#12141A]/70 rounded-lg transition-colors"
              >
                <span className="text-sm text-[#F3F4F6] font-medium">{term}</span>
                <button
                  type="button"
                  onClick={() => onRemoveTerm(term)}
                  aria-label={`Remove ${term}`}
                  className="p-1.5 text-[#6B7280] hover:text-[#EF4444] rounded-md transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Voice Snippets */}
      <section className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-[#F3F4F6]">Voice Snippets</h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Automatically expand short spoken phrases into links, addresses, or standard sign-offs
            during Smart Cleanup.
          </p>
        </div>

        <form
          onSubmit={handleSnippetSubmit}
          className="rounded-xl bg-[#12141A] border border-[#232734] p-4 grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-3 items-end"
        >
          <label className="space-y-1.5 block">
            <span className="text-xs text-[#9CA3AF] block">When I say</span>
            <input
              type="text"
              value={triggerPhrase}
              onChange={(e) => setTriggerPhrase(e.target.value)}
              placeholder="my calendar link"
              className="w-full h-10 px-3 rounded-lg bg-[#0A0B0E] border border-[#232734] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#F59E0B] focus:outline-none"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs text-[#9CA3AF] block">Insert text</span>
            <input
              type="text"
              value={replacementText}
              onChange={(e) => setReplacementText(e.target.value)}
              placeholder="https://cal.com/your-handle"
              className="w-full h-10 px-3 rounded-lg bg-[#0A0B0E] border border-[#232734] text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#F59E0B] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={!triggerPhrase.trim() || !replacementText.trim()}
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Save Snippet
          </button>
        </form>

        {snippets.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6B7280] border-y border-[#1D212C]">
            No voice snippets configured yet.
          </div>
        ) : (
          <ul className="divide-y divide-[#1D212C] border-y border-[#1D212C]">
            {snippets.map((snippet) => (
              <li
                key={snippet.id}
                className="py-3 px-2 -mx-2 flex items-center justify-between gap-4 hover:bg-[#12141A]/70 rounded-lg transition-colors"
              >
                <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-2 sm:gap-4 items-baseline">
                  <span className="font-mono text-xs text-[#F59E0B] truncate">
                    “{snippet.triggerPhrase}”
                  </span>
                  <span className="text-sm text-[#E5E7EB] break-words">
                    {snippet.replacementText}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveSnippet(snippet.id)}
                  aria-label={`Delete snippet ${snippet.triggerPhrase}`}
                  className="p-1.5 text-[#6B7280] hover:text-[#EF4444] rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
