import { ArrowRight, Check, Download, Play, ShieldCheck, WifiOff } from 'lucide-react';
import type {
  CompanyProfile,
  ConversationThread,
  OfflineAcceptanceReport,
  OutreachDraft,
  Product,
  Prospect,
  RuntimeStatus,
} from '../types';

interface OverviewViewProps {
  company: CompanyProfile | null;
  activeProduct: Product | null;
  prospects: Prospect[];
  drafts: OutreachDraft[];
  conversations: ConversationThread[];
  runtime: RuntimeStatus | null;
  acceptanceReport: OfflineAcceptanceReport | null;
  runningAcceptance: boolean;
  onRunAcceptance: () => void;
  onNavigate: (tab: string) => void;
  onSelectProspect: (id: number) => void;
}

export function OverviewView({
  company,
  activeProduct,
  prospects,
  drafts,
  conversations,
  runtime,
  acceptanceReport,
  runningAcceptance,
  onRunAcceptance,
  onNavigate,
  onSelectProspect,
}: OverviewViewProps) {
  const scoredProspects = prospects.filter((p) => p.score !== null);
  const avgScore =
    scoredProspects.length > 0
      ? Math.round(
          scoredProspects.reduce((sum, p) => sum + (p.score ?? 0), 0) / scoredProspects.length
        )
      : null;
  const classifiedReplies = conversations.filter((c) => c.classification !== null).length;

  const workflowChecklist = [
    {
      num: '01',
      label: 'Business profile from local notes',
      done: Boolean(company?.generated_profile),
      meta: company?.engine_used ? `Completed · ${company.engine_used}` : 'Ready to generate',
      tab: 'company',
    },
    {
      num: '02',
      label: `Product-specific ICP (${activeProduct?.name || 'Active product'})`,
      done: Boolean(activeProduct?.icp),
      meta: activeProduct?.icp_engine_used
        ? `Completed · ${activeProduct.icp_engine_used}`
        : 'Ready to generate',
      tab: 'company',
    },
    {
      num: '03',
      label: 'Prospect research from local dossiers',
      done: prospects.some((p) => Boolean(p.research)),
      meta: `${prospects.filter((p) => p.research).length} of ${prospects.length} accounts researched`,
      tab: 'prospects',
    },
    {
      num: '04',
      label: 'Buying-signal classification',
      done: prospects.some((p) => p.buying_signals.length > 0),
      meta: `${prospects.reduce((acc, p) => acc + p.buying_signals.length, 0)} signals extracted`,
      tab: 'prospects',
    },
    {
      num: '05',
      label: 'Problem statement synthesis',
      done: prospects.some((p) => Boolean(p.problem_statement)),
      meta: `${prospects.filter((p) => p.problem_statement).length} of ${prospects.length} statements drafted`,
      tab: 'prospects',
    },
    {
      num: '06',
      label: 'Prospect scoring & prioritization',
      done: scoredProspects.length > 0,
      meta: avgScore !== null ? `Average fit ${avgScore}/100` : 'Unscored',
      tab: 'prospects',
    },
    {
      num: '07',
      label: 'Personalised outreach generation',
      done: drafts.length > 0,
      meta: `${drafts.length} email draft${drafts.length === 1 ? '' : 's'} stored locally`,
      tab: 'outreach',
    },
    {
      num: '08',
      label: 'Reply classification on sample threads',
      done: classifiedReplies > 0,
      meta: `${classifiedReplies} of ${conversations.length} replies classified`,
      tab: 'replies',
    },
  ];

  const completedSteps = workflowChecklist.filter((w) => w.done).length;

  function downloadAcceptanceReport() {
    if (!acceptanceReport) return;
    const blob = new Blob([JSON.stringify(acceptanceReport, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `harvey-offline-acceptance-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {/* Editorial Intro Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#CFE6E5]">
        <div className="max-w-2xl">
          <p className="text-xs text-[#BE185D] font-medium mb-1.5">
            {company?.name || 'Meridian Field Systems'} · {activeProduct?.category || 'Sales workspace'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#132A2E] text-balance">
            {activeProduct ? `${activeProduct.name} pipeline` : 'Local multi-product sales workspace'}
          </h1>
          <p className="mt-2 text-sm text-[#476064] leading-relaxed">
            {activeProduct?.summary ||
              'Run local research, buying-signal detection, prospect scoring, outreach drafting, and reply classification entirely on your machine with zero cloud LLM billing.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('prospects')}
            className="px-4 py-2 text-sm font-medium text-[#132A2E] bg-white/95 border border-[#C6DFDE] rounded-md hover:bg-[#EEF7F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open prospect desk
          </button>
          <button
            type="button"
            disabled={runningAcceptance}
            onClick={onRunAcceptance}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningAcceptance ? 'Running 8 offline steps…' : 'Run offline acceptance test'}
          </button>
        </div>
      </div>

      {/* Flat 4-Metric Strip with Hairline Dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white/95 border border-[#D5E8E7] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#D5E8E7]">
        <div className="p-5">
          <p className="text-xs text-[#476064]">Workflow coverage</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#132A2E]">
            {completedSteps}/8
          </p>
          <p className="mt-1 text-xs text-[#647D81]">Core local workflows completed</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#476064]">Accounts in product</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#132A2E]">
            {prospects.length}
          </p>
          <p className="mt-1 text-xs text-[#647D81]">
            {avgScore !== null ? `Avg fit score ${avgScore}/100` : 'Local dossiers archived'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#476064]">Local runtime</p>
          <p
            className={`mt-2 text-lg font-semibold ${
              runtime?.ollama_available ? 'text-[#0F766E]' : 'text-[#BE185D]'
            }`}
          >
            {runtime?.ollama_available ? runtime.selected_model : 'Ollama offline'}
          </p>
          <p className="mt-1 text-xs text-[#647D81] truncate">
            {runtime?.ollama_available
              ? `Serving at ${runtime.ollama_host}`
              : 'Queue + deterministic engine ready'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#476064]">External LLM spend (INR)</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0F766E]">
            ₹0.00
          </p>
          <p className="mt-1 text-xs text-[#647D81] font-mono tabular-nums">
            {runtime?.external_llm_calls ?? 0} cloud calls · SQLite local
          </p>
        </div>
      </div>

      {/* Main Two-Column Grid: Left Checklist + Right Top Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 8-Step Workflow Progression */}
        <section className="lg:col-span-5 bg-white/95 border border-[#D5E8E7] rounded-lg">
          <div className="px-5 py-4 border-b border-[#D5E8E7] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#132A2E]">End-to-end sales workflow</h2>
              <p className="text-xs text-[#476064] mt-0.5">
                Every stage runs locally and writes to SQLite
              </p>
            </div>
          </div>
          <ul className="divide-y divide-[#E9F0F0]">
            {workflowChecklist.map((item) => (
              <li key={item.num}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#F5FBFB] transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-xs text-[#BE185D] pt-0.5 tabular-nums">
                      {item.num}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#132A2E] truncate">{item.label}</p>
                      <p className="text-xs text-[#647D81] truncate">{item.meta}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.done ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
                        <Check className="w-3.5 h-3.5" /> Done
                      </span>
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Prioritized Prospects Table */}
        <section className="lg:col-span-7 bg-white/95 border border-[#D5E8E7] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D5E8E7] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#132A2E]">
                Prioritized accounts · {activeProduct?.name}
              </h2>
              <p className="text-xs text-[#476064] mt-0.5">
                Ranked by local ICP alignment, buying signals, and TF-IDF semantic match
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('prospects')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage all
            </button>
          </div>

          {prospects.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#57534E]">No prospects added for this product yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('prospects')}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#1E4D3B] rounded-md cursor-pointer"
              >
                Add first prospect
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E5E0] bg-[#FAFAF8] text-xs font-medium text-[#57534E]">
                    <th className="py-2.5 px-5">Account & Contact</th>
                    <th className="py-2.5 px-4">Signals</th>
                    <th className="py-2.5 px-4">Stage</th>
                    <th className="py-2.5 px-5 text-right">Fit Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] text-sm">
                  {prospects.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => {
                        onSelectProspect(p.id);
                        onNavigate('prospects');
                      }}
                      className="hover:bg-[#FAFAF8] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5">
                        <p className="font-medium text-[#18181B]">{p.company_name}</p>
                        <p className="text-xs text-[#78716C]">
                          {p.contact_name} · {p.contact_role}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#57534E] font-mono tabular-nums">
                        {p.buying_signals.length > 0
                          ? `${p.buying_signals.length} detected`
                          : 'Pending'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#57534E]">{p.stage}</td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums">
                        {p.score !== null ? (
                          <span
                            className={`font-semibold ${
                              p.score >= 75
                                ? 'text-[#15803D]'
                                : p.score >= 48
                                  ? 'text-[#B45309]'
                                  : 'text-[#78716C]'
                            }`}
                          >
                            {p.score}/100
                          </span>
                        ) : (
                          <span className="text-xs text-[#A8A29E]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Offline Acceptance Verification Result Panel */}
      {acceptanceReport && (
        <section className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E5E0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  Offline acceptance test report
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Executed {new Date(acceptanceReport.executed_at).toLocaleString()} ·{' '}
                  {acceptanceReport.engine_summary} · External LLM calls:{' '}
                  <span className="font-mono tabular-nums">{acceptanceReport.external_llm_calls}</span> ·
                  External web calls:{' '}
                  <span className="font-mono tabular-nums">{acceptanceReport.external_web_calls}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <WifiOff className="w-3.5 h-3.5" /> Air-gap enforced
              </span>
              <button
                type="button"
                onClick={downloadAcceptanceReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F3F2EE] rounded-md hover:bg-[#E7E5DF] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON evidence
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E0] bg-[#FAFAF8] text-xs font-medium text-[#57534E]">
                  <th className="py-2.5 px-5">Step</th>
                  <th className="py-2.5 px-4">Workflow</th>
                  <th className="py-2.5 px-4">Engine</th>
                  <th className="py-2.5 px-4">Result summary</th>
                  <th className="py-2.5 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] text-xs">
                {acceptanceReport.steps.map((s) => (
                  <tr key={s.step}>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-[#78716C]">
                      0{s.step}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#18181B]">{s.workflow}</td>
                    <td className="py-2.5 px-4 font-mono text-[#57534E]">{s.engine}</td>
                    <td className="py-2.5 px-4 text-[#57534E]">{s.summary}</td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[#15803D]">
                      {s.status} · {s.duration_ms}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
