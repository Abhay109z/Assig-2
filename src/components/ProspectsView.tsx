import { Globe, Mail, Play, Plus, Search, Trash2, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { Product, Prospect } from '../types';

interface ProspectsViewProps {
  activeProduct: Product | null;
  prospects: Prospect[];
  selectedProspectId: number | null;
  offlineMode: boolean;
  busyAction: string | null;
  onSelectProspect: (id: number) => void;
  onCreateProspect: (data: {
    product_id: number;
    company_name: string;
    contact_name: string;
    contact_role: string;
    contact_email: string;
    website: string;
    location: string;
    headcount: number;
    industry: string;
    raw_dossier: string;
  }) => Promise<void>;
  onDeleteProspect: (id: number) => Promise<void>;
  onFetchWeb: (id: number, url: string) => Promise<void>;
  onRunStep: (id: number, step: 'research' | 'signals' | 'problem' | 'score' | 'pipeline') => Promise<void>;
  onDraftEmailForProspect: (prospectId: number) => void;
}

export function ProspectsView({
  activeProduct,
  prospects,
  selectedProspectId,
  offlineMode,
  busyAction,
  onSelectProspect,
  onCreateProspect,
  onDeleteProspect,
  onFetchWeb,
  onRunStep,
  onDraftEmailForProspect,
}: ProspectsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'All' | 'Qualified' | 'Unscored'>('All');
  const [detailTab, setDetailTab] = useState<'dossier' | 'signals' | 'scoring'>('dossier');
  const [showAddForm, setShowAddForm] = useState(false);
  const [webUrl, setWebUrl] = useState('');

  const [newForm, setNewForm] = useState({
    company_name: '',
    contact_name: '',
    contact_role: '',
    contact_email: '',
    website: '',
    location: '',
    headcount: 120,
    industry: '',
    raw_dossier: '',
  });

  const filtered = prospects.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.company_name.toLowerCase().includes(q) ||
      p.contact_name.toLowerCase().includes(q) ||
      p.industry.toLowerCase().includes(q);
    const matchesStage =
      stageFilter === 'All'
        ? true
        : stageFilter === 'Qualified'
          ? (p.score ?? 0) >= 60
          : p.score === null;
    return matchesSearch && matchesStage;
  });

  const selected =
    prospects.find((p) => p.id === selectedProspectId) || filtered[0] || prospects[0] || null;

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProduct) return;
    await onCreateProspect({
      product_id: activeProduct.id,
      ...newForm,
    });
    setNewForm({
      company_name: '',
      contact_name: '',
      contact_role: '',
      contact_email: '',
      website: '',
      location: '',
      headcount: 120,
      industry: '',
      raw_dossier: '',
    });
    setShowAddForm(false);
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#D5E8E7]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Prospects · {activeProduct?.name}
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Research archived dossiers offline, classify buying signals, synthesize problem statements,
            and score accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add prospect
        </button>
      </div>

      {/* Add Prospect Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-white border border-[#D6D3CD] rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#18181B]">
            Add local prospect record to {activeProduct?.name}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              required
              placeholder="Company name *"
              value={newForm.company_name}
              onChange={(e) => setNewForm({ ...newForm, company_name: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              required
              placeholder="Contact name *"
              value={newForm.contact_name}
              onChange={(e) => setNewForm({ ...newForm, contact_name: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              required
              placeholder="Contact role (e.g. VP Operations)"
              value={newForm.contact_role}
              onChange={(e) => setNewForm({ ...newForm, contact_role: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <input
              placeholder="Work email"
              value={newForm.contact_email}
              onChange={(e) => setNewForm({ ...newForm, contact_email: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              placeholder="Industry"
              value={newForm.industry}
              onChange={(e) => setNewForm({ ...newForm, industry: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              placeholder="Location (City, ST)"
              value={newForm.location}
              onChange={(e) => setNewForm({ ...newForm, location: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              type="number"
              min={1}
              placeholder="Employees"
              value={newForm.headcount}
              onChange={(e) => setNewForm({ ...newForm, headcount: Number(e.target.value) })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md font-mono tabular-nums"
            />
          </div>
          <textarea
            required
            rows={4}
            placeholder="Paste locally collected company notes, job postings, public press releases, or audit notices..."
            value={newForm.raw_dossier}
            onChange={(e) => setNewForm({ ...newForm, raw_dossier: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
            >
              Save prospect locally
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-2 text-xs font-medium text-[#57534E] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Split Workspace: Account List + Detail Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-[#D5E8E7] rounded-lg overflow-hidden">
          <div className="p-3.5 border-b border-[#D5E8E7] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter accounts…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAFAF8] border border-[#D6D3CD] rounded-md focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#EEF7F6] rounded-md">
              {(['All', 'Qualified', 'Unscored'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStageFilter(tab)}
                  className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    stageFilter === tab
                      ? 'bg-white text-[#18181B] shadow-xs'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-[#EFECE6]">
            {filtered.length === 0 ? (
              <li className="p-6 text-center text-xs text-[#78716C]">
                No matching accounts for this filter.
              </li>
            ) : (
              filtered.map((p) => {
                const isSelected = selected?.id === p.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onSelectProspect(p.id)}
                      className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#EEF7F6]' : 'hover:bg-[#FAFAF8]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-[#18181B] truncate">
                          {p.company_name}
                        </p>
                        <span className="text-xs font-mono tabular-nums shrink-0 text-[#18181B]">
                          {p.score !== null ? `${p.score}/100` : '—'}
                        </span>
                      </div>
                      <p className="text-xs text-[#57534E] truncate mt-0.5">
                        {p.contact_name} · {p.contact_role}
                      </p>
                      <p className="text-xs text-[#78716C] truncate mt-1">
                        {p.industry} · {p.headcount} emp · {p.stage}
                      </p>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        {/* Right Detail Workbench */}
        {selected ? (
          <div className="lg:col-span-8 bg-white border border-[#D5E8E7] rounded-lg overflow-hidden">
            {/* Prospect Header */}
            <div className="p-6 border-b border-[#D5E8E7] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-[#18181B]">{selected.company_name}</h2>
                  <p className="text-xs text-[#57534E] mt-1">
                    {selected.contact_name} ({selected.contact_role}) · {selected.location} ·{' '}
                    <span className="font-mono tabular-nums">{selected.headcount}</span> employees ·{' '}
                    {selected.industry}
                  </p>
                  <p className="text-xs text-[#78716C] mt-1 font-mono">
                    Source: {selected.source_type.replace(/_/g, ' ')}
                    {selected.last_engine_used ? ` · Last run: ${selected.last_engine_used}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction === `pipeline_${selected.id}`}
                    onClick={() => onRunStep(selected.id, 'pipeline')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busyAction === `pipeline_${selected.id}`
                      ? 'Running local pipeline…'
                      : 'Run full pipeline'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDraftEmailForProspect(selected.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" /> Draft email
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProspect(selected.id)}
                    className="p-2 text-[#78716C] hover:text-[#B91C1C] cursor-pointer"
                    title="Delete prospect"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Detail Sub-Tabs */}
              <div className="flex items-center gap-1 p-1 bg-[#EEF7F6] rounded-md w-fit">
                {(
                  [
                    ['dossier', 'Dossier & research'],
                    ['signals', `Buying signals (${selected.buying_signals.length})`],
                    ['scoring', `Problem & scoring${selected.score !== null ? ` (${selected.score})` : ''}`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDetailTab(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      detailTab === key
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#57534E] hover:text-[#18181B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab 1: Dossier & Local Research */}
            {detailTab === 'dossier' && (
              <div className="p-6 space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-sm font-semibold text-[#18181B]">
                    Local research synthesis
                  </h3>
                  <button
                    type="button"
                    disabled={busyAction === `research_${selected.id}`}
                    onClick={() => onRunStep(selected.id, 'research')}
                    className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] disabled:opacity-60 cursor-pointer"
                  >
                    {busyAction === `research_${selected.id}`
                      ? 'Researching…'
                      : 'Research local data'}
                  </button>
                </div>

                {selected.research ? (
                  <div className="space-y-4 text-sm">
                    <p className="text-[#18181B] leading-relaxed">
                      {selected.research.company_overview}
                    </p>
                    <p className="text-xs text-[#57534E] leading-relaxed">
                      {selected.research.icp_match_notes}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EFECE6]">
                      <div>
                        <p className="text-xs font-medium text-[#57534E] mb-1.5">
                          Detected tools & processes
                        </p>
                        <p className="text-xs text-[#18181B]">
                          {selected.research.detected_stack_or_processes.join(' · ')}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#57534E] mb-1.5">
                          Local vector alignment
                        </p>
                        <p className="text-sm font-mono tabular-nums font-semibold text-[#18181B]">
                          {(selected.research.semantic_similarity * 100).toFixed(0)}% TF-IDF cosine match
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-[#EFECE6]">
                      <p className="text-xs font-medium text-[#57534E] mb-1.5">
                        Top grounded evidence snippets from local SQLite dossier
                      </p>
                      <ul className="space-y-1.5 text-xs text-[#18181B] list-disc pl-4">
                        {selected.research.evidence_snippets.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#78716C]">
                    Not researched yet. Click “Research local data” or “Run full pipeline” to analyze
                    the locally archived dossier below.
                  </p>
                )}

                {/* Locally Stored Dossier */}
                <div className="pt-5 border-t border-[#D5E8E7] space-y-2">
                  <p className="text-xs font-medium text-[#57534E]">
                    Locally archived company dossier (stored in SQLite)
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-[#3F3F46] bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-4 leading-relaxed">
                    {selected.raw_dossier}
                  </pre>
                </div>

                {/* Strictly Separated Permitted Public-Web Research */}
                <div className="pt-5 border-t border-[#D5E8E7] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#57534E]" />
                      Optional external public-web snapshot (separate from local AI)
                    </p>
                    {offlineMode && (
                      <span className="text-xs font-medium text-[#B45309] inline-flex items-center gap-1">
                        <WifiOff className="w-3.5 h-3.5" /> Blocked in air-gap offline mode
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#78716C]">
                    Fetches a single public HTML page (Cheerio text extraction, SSRF-protected) and
                    saves the clean text into SQLite so all future AI steps run 100% offline.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      disabled={offlineMode}
                      value={webUrl}
                      onChange={(e) => setWebUrl(e.target.value)}
                      placeholder="https://example.com/about"
                      className="flex-1 px-3 py-1.5 text-xs bg-[#FAFAF8] border border-[#D6D3CD] rounded-md disabled:opacity-50"
                    />
                    <button
                      type="button"
                      disabled={offlineMode || !webUrl.trim() || busyAction === `web_${selected.id}`}
                      onClick={async () => {
                        await onFetchWeb(selected.id, webUrl);
                        setWebUrl('');
                      }}
                      className="px-3.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] border border-[#D6D3CD] rounded-md hover:bg-[#E7E5DF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {busyAction === `web_${selected.id}` ? 'Archiving…' : 'Archive public page'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Buying Signals */}
            {detailTab === 'signals' && (
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Buying-signal classification
                    </h3>
                    <p className="text-xs text-[#57534E]">
                      Extracted strictly from local prospect records
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === `signals_${selected.id}`}
                    onClick={() => onRunStep(selected.id, 'signals')}
                    className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] disabled:opacity-60 cursor-pointer"
                  >
                    {busyAction === `signals_${selected.id}`
                      ? 'Classifying…'
                      : 'Classify buying signals'}
                  </button>
                </div>

                {selected.buying_signals.length === 0 ? (
                  <p className="text-xs text-[#78716C] py-6">
                    No buying signals extracted yet. Run signal classification to evaluate triggers.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6]">
                    {selected.buying_signals.map((sig, idx) => (
                      <div key={idx} className="py-4 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-sm font-medium text-[#18181B]">{sig.title}</p>
                          <span
                            className={`text-xs font-mono shrink-0 ${
                              sig.strength === 'High'
                                ? 'text-[#15803D] font-semibold'
                                : sig.strength === 'Medium'
                                  ? 'text-[#B45309]'
                                  : 'text-[#78716C]'
                            }`}
                          >
                            {sig.strength} · {sig.category}
                          </span>
                        </div>
                        <p className="text-xs text-[#57534E] leading-relaxed">“{sig.evidence}”</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Problem Statement & Prospect Scoring */}
            {detailTab === 'scoring' && (
              <div className="p-6 space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Product-specific problem statement
                    </h3>
                    <button
                      type="button"
                      disabled={busyAction === `problem_${selected.id}`}
                      onClick={() => onRunStep(selected.id, 'problem')}
                      className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F3F2EE] rounded-md hover:bg-[#E7E5DF] disabled:opacity-60 cursor-pointer"
                    >
                      {busyAction === `problem_${selected.id}`
                        ? 'Drafting…'
                        : 'Generate problem statement'}
                    </button>
                  </div>
                  {selected.problem_statement ? (
                    <p className="text-sm text-[#18181B] leading-relaxed bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-4">
                      {selected.problem_statement}
                    </p>
                  ) : (
                    <p className="text-xs text-[#78716C]">
                      Generate a grounded problem statement linking {selected.company_name}’s local
                      facts to {activeProduct?.name}.
                    </p>
                  )}
                </div>

                <div className="pt-5 border-t border-[#E5E5E0] space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Prospect score & prioritization
                    </h3>
                    <button
                      type="button"
                      disabled={busyAction === `score_${selected.id}`}
                      onClick={() => onRunStep(selected.id, 'score')}
                      className="px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F3F2EE] rounded-md hover:bg-[#E7E5DF] disabled:opacity-60 cursor-pointer"
                    >
                      {busyAction === `score_${selected.id}` ? 'Scoring…' : 'Calculate fit score'}
                    </button>
                  </div>

                  {selected.score_breakdown ? (
                    <div className="space-y-4">
                      <div className="flex items-baseline justify-between border-b border-[#EFECE6] pb-3">
                        <div>
                          <p className="text-xs text-[#57534E]">Overall ICP fit</p>
                          <p className="text-3xl font-semibold font-mono tabular-nums text-[#18181B] mt-0.5">
                            {selected.score_breakdown.total}
                            <span className="text-sm text-[#78716C] font-normal">/100</span>
                          </p>
                        </div>
                        <span
                          className={`text-sm font-semibold ${
                            selected.score_breakdown.priority_tier === 'Priority A'
                              ? 'text-[#15803D]'
                              : selected.score_breakdown.priority_tier === 'Priority B'
                                ? 'text-[#B45309]'
                                : 'text-[#78716C]'
                          }`}
                        >
                          {selected.score_breakdown.priority_tier}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
                        <div>
                          <p className="text-[#78716C] font-sans">Industry fit</p>
                          <p className="text-base font-semibold text-[#18181B] mt-0.5">
                            {selected.score_breakdown.industry_fit} pts
                          </p>
                        </div>
                        <div>
                          <p className="text-[#78716C] font-sans">Size fit</p>
                          <p className="text-base font-semibold text-[#18181B] mt-0.5">
                            {selected.score_breakdown.size_fit} pts
                          </p>
                        </div>
                        <div>
                          <p className="text-[#78716C] font-sans">Signal strength</p>
                          <p className="text-base font-semibold text-[#18181B] mt-0.5">
                            {selected.score_breakdown.signal_strength} pts
                          </p>
                        </div>
                        <div>
                          <p className="text-[#78716C] font-sans">Vector alignment</p>
                          <p className="text-base font-semibold text-[#18181B] mt-0.5">
                            {selected.score_breakdown.semantic_alignment} pts
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-[#57534E] leading-relaxed">
                        {selected.score_breakdown.rationale}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#78716C]">
                      Not scored yet. Run scoring to evaluate fit across industry, headcount,
                      buying signals, and local semantic alignment.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="lg:col-span-8 bg-white border border-[#E5E5E0] rounded-lg p-12 text-center text-sm text-[#78716C]">
            Select or add a prospect to inspect local research and run AI workflows.
          </div>
        )}
      </div>
    </div>
  );
}
