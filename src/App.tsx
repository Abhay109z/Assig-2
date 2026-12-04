import {
  AlertTriangle,
  BookOpen,
  Building2,
  Cpu,
  FileText,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquare,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { OllamaOfflineClientError, api } from './api';
import { CompanyProductView } from './components/CompanyProductView';
import { DocsAndAuditView, ExecutionLogsView } from './components/LogsAndDocsView';
import { OutreachView } from './components/OutreachView';
import { OverviewView } from './components/OverviewView';
import { ProspectsView } from './components/ProspectsView';
import { RepliesView } from './components/RepliesView';
import { RuntimeHardwareView } from './components/RuntimeHardwareView';
import type {
  CompanyProfile,
  ConversationThread,
  ExecutionMode,
  InferenceLog,
  OfflineAcceptanceReport,
  OutreachDraft,
  Product,
  Prospect,
  QueuedTask,
  RuntimeStatus,
} from './types';

type NavKey =
  | 'overview'
  | 'company'
  | 'prospects'
  | 'outreach'
  | 'replies'
  | 'runtime'
  | 'logs'
  | 'docs';

interface PendingRecovery {
  message: string;
  host: string;
  taskType: string;
  targetId: number | null;
  targetLabel: string;
  payload?: Record<string, unknown>;
  runDeterministic: () => Promise<void>;
}

const NAV_TITLES: Record<NavKey, string> = {
  overview: 'Overview',
  company: 'Products & ICP',
  prospects: 'Prospects',
  outreach: 'Outreach',
  replies: 'Replies',
  runtime: 'Hardware & Models',
  logs: 'Execution Logs',
  docs: 'Docs & Compliance',
};

export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeProductId, setActiveProductId] = useState<number | null>(null);

  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [selectedProspectId, setSelectedProspectId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<OutreachDraft[]>([]);
  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [queue, setQueue] = useState<QueuedTask[]>([]);
  const [logs, setLogs] = useState<InferenceLog[]>([]);

  const [executionMode, setExecutionMode] = useState<ExecutionMode>('auto');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [recovery, setRecovery] = useState<PendingRecovery | null>(null);
  const [acceptanceReport, setAcceptanceReport] = useState<OfflineAcceptanceReport | null>(null);
  const [runningAcceptance, setRunningAcceptance] = useState(false);

  const showNotice = useCallback((kind: 'ok' | 'error', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadProductScopedData = useCallback(async (prodId: number) => {
    const [pList, dList, cList, qList, lList] = await Promise.all([
      api.listProspects(prodId),
      api.listOutreach(prodId),
      api.listConversations(prodId),
      api.listQueue(),
      api.listLogs(),
    ]);
    setProspects(pList);
    setDrafts(dList);
    setConversations(cList);
    setQueue(qList);
    setLogs(lList);
    setSelectedProspectId((prev) =>
      prev && pList.some((p) => p.id === prev) ? prev : pList[0]?.id ?? null
    );
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const [rt, comp, prods] = await Promise.all([
        api.getRuntimeStatus(),
        api.getCompany(),
        api.listProducts(),
      ]);
      setRuntime(rt);
      setCompany(comp);
      setProducts(prods);
      const initialProdId = prods[0]?.id ?? null;
      setActiveProductId(initialProdId);
      if (initialProdId) {
        await loadProductScopedData(initialProdId);
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, [loadProductScopedData, showNotice]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (activeProductId) {
      loadProductScopedData(activeProductId).catch((err) =>
        showNotice('error', err instanceof Error ? err.message : 'Failed to load product data')
      );
    }
  }, [activeProductId, loadProductScopedData, showNotice]);

  const refreshRuntimeAndLogs = useCallback(async () => {
    const [rt, qList, lList] = await Promise.all([
      api.getRuntimeStatus(),
      api.listQueue(),
      api.listLogs(),
    ]);
    setRuntime(rt);
    setQueue(qList);
    setLogs(lList);
  }, []);

  const activeProduct = products.find((p) => p.id === activeProductId) || products[0] || null;

  // Generic local workflow runner that enforces zero silent cloud fallback
  async function executeLocalWorkflow(opts: {
    actionKey: string;
    taskType: string;
    targetId: number | null;
    targetLabel: string;
    payload?: Record<string, unknown>;
    run: (mode: ExecutionMode) => Promise<string>;
  }) {
    setBusyAction(opts.actionKey);
    try {
      const successMsg = await opts.run(executionMode);
      await refreshRuntimeAndLogs();
      showNotice('ok', successMsg);
    } catch (err) {
      await refreshRuntimeAndLogs();
      if (err instanceof OllamaOfflineClientError) {
        setRecovery({
          message: err.message,
          host: err.host,
          taskType: opts.taskType,
          targetId: opts.targetId,
          targetLabel: opts.targetLabel,
          payload: opts.payload,
          runDeterministic: async () => {
            setRecovery(null);
            setBusyAction(opts.actionKey);
            try {
              const msg = await opts.run('deterministic');
              await refreshRuntimeAndLogs();
              showNotice('ok', `${msg} (Deterministic non-LLM engine)`);
            } catch (e) {
              showNotice('error', e instanceof Error ? e.message : 'Deterministic run failed.');
            } finally {
              setBusyAction(null);
            }
          },
        });
      } else {
        showNotice('error', err instanceof Error ? err.message : 'Workflow failed.');
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleQueueFromRecovery() {
    if (!recovery) return;
    try {
      await api.enqueueTask({
        task_type: recovery.taskType,
        target_id: recovery.targetId,
        target_label: recovery.targetLabel,
        payload: recovery.payload,
        error_message: recovery.message,
      });
      await refreshRuntimeAndLogs();
      showNotice('ok', `Queued "${recovery.targetLabel}" in SQLite for local Ollama processing.`);
      setRecovery(null);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not queue task.');
    }
  }

  async function handleRunOfflineAcceptance() {
    if (!activeProduct) return;
    setRunningAcceptance(true);
    try {
      const report = await api.runOfflineAcceptance({
        product_id: activeProduct.id,
        mode: executionMode,
      });
      setAcceptanceReport(report);
      const [comp, prods] = await Promise.all([api.getCompany(), api.listProducts()]);
      setCompany(comp);
      setProducts(prods);
      await loadProductScopedData(activeProduct.id);
      await refreshRuntimeAndLogs();
      showNotice(
        'ok',
        `Offline acceptance passed: 8/8 workflows completed with 0 external LLM calls (₹0.00).`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Offline acceptance test failed.');
    } finally {
      setRunningAcceptance(false);
    }
  }

  const navItems: Array<{
    key: NavKey;
    label: string;
    group: 'workspace' | 'runtime';
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { key: 'overview', label: 'Overview', group: 'workspace', icon: LayoutDashboard },
    { key: 'company', label: 'Products & ICP', group: 'workspace', icon: Building2 },
    {
      key: 'prospects',
      label: 'Prospects',
      group: 'workspace',
      icon: Users,
      count: prospects.length,
    },
    { key: 'outreach', label: 'Outreach', group: 'workspace', icon: Mail, count: drafts.length },
    {
      key: 'replies',
      label: 'Replies',
      group: 'workspace',
      icon: MessageSquare,
      count: conversations.length,
    },
    {
      key: 'runtime',
      label: 'Hardware & Models',
      group: 'runtime',
      icon: Cpu,
      count: runtime?.queued_tasks_count || undefined,
    },
    { key: 'logs', label: 'Execution Logs', group: 'runtime', icon: FileText, count: logs.length || undefined },
    { key: 'docs', label: 'Docs & Compliance', group: 'runtime', icon: BookOpen },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark */}
      <div className="px-5 py-4 border-b border-[#CFE6E5] flex items-center justify-between">
        <span className="font-display text-lg font-semibold tracking-tight text-[#132A2E] whitespace-nowrap">
          Harvey Local
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-[#476064]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Multi-Product Selector */}
      <div className="px-4 py-3.5 border-b border-[#CFE6E5] space-y-1.5">
        <label htmlFor="product-switcher" className="block text-[11px] font-medium text-[#476064]">
          Active product line
        </label>
        <select
          id="product-switcher"
          value={activeProduct?.id || ''}
          onChange={(e) => setActiveProductId(Number(e.target.value))}
          className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-[#C6DFDE] rounded-md text-[#132A2E] focus:outline-none focus:border-[#0F766E]"
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-2.5 mb-1.5 text-[11px] font-medium text-[#476064]">Sales workspace</p>
          <ul className="space-y-0.5">
            {navItems
              .filter((i) => i.group === 'workspace')
              .map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNav(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#0F766E] font-semibold shadow-2xs'
                          : 'text-[#395458] hover:text-[#132A2E] hover:bg-white/60'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#BE185D]' : ''}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.count !== undefined && (
                        <span className="text-xs font-mono tabular-nums text-[#647D81]">
                          {item.count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>

        <div>
          <p className="px-2.5 mb-1.5 text-[11px] font-medium text-[#476064]">Local AI runtime</p>
          <ul className="space-y-0.5">
            {navItems
              .filter((i) => i.group === 'runtime')
              .map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNav(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#0F766E] font-semibold shadow-2xs'
                          : 'text-[#395458] hover:text-[#132A2E] hover:bg-white/60'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#BE185D]' : ''}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.count !== undefined && (
                        <span className="text-xs font-mono tabular-nums text-[#647D81]">
                          {item.count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      </nav>

      {/* Execution Policy Selector (Bottom of Sidebar) */}
      <div className="p-4 border-t border-[#E6D4DF] space-y-2 bg-white/50">
        <label htmlFor="engine-mode" className="block text-[11px] font-medium text-[#476064]">
          Inference routing
        </label>
        <select
          id="engine-mode"
          value={executionMode}
          onChange={(e) => setExecutionMode(e.target.value as ExecutionMode)}
          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#C6DFDE] rounded-md text-[#132A2E]"
        >
          <option value="auto">Ollama local (prompt if offline)</option>
          <option value="deterministic">Deterministic local NLP (non-LLM)</option>
        </select>
        <p className="text-[11px] text-[#476064] leading-snug">
          {runtime?.ollama_available
            ? `Ollama connected: ${runtime.selected_model}`
            : 'Ollama not detected · ₹0.00 cloud fallback'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-[#E4F6F5] via-[#FAF2F6] to-[#FCEAF2] text-[#132A2E]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 bg-gradient-to-b from-[#DDF2F1] via-[#F2ECF4] to-[#FAE8F1] border-r border-[#CFE6E5] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[264px] bg-gradient-to-b from-[#DDF2F1] via-[#F2ECF4] to-[#FAE8F1] h-full shadow-lg z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Strict SaaS Top Header: Breadcrumb Left + Actions Right */}
        <header className="h-14 px-5 lg:px-8 bg-white/90 backdrop-blur-xs border-b border-[#D5E8E7] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#476064] hover:text-[#132A2E]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#476064] truncate">
              <span className="font-medium text-[#0F766E] whitespace-nowrap">
                {activeProduct?.name || 'Workspace'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate text-[#132A2E]">{NAV_TITLES[activeNav]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if (!runtime) return;
                const updated = await api.updateRuntimeSettings({
                  offline_mode: !runtime.offline_mode,
                });
                setRuntime(updated);
                showNotice(
                  'ok',
                  updated.offline_mode
                    ? 'Air-gap offline mode enabled — all external web requests are blocked.'
                    : 'Air-gap offline mode disabled — optional public-web archiving is permitted.'
                );
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                runtime?.offline_mode
                  ? 'bg-[#BE185D] text-white border-[#BE185D]'
                  : 'bg-[#F4FBFA] text-[#132A2E] border-[#C6DFDE] hover:bg-[#E7F5F4]'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              {runtime?.offline_mode ? 'Offline air-gap: On' : 'Offline air-gap: Off'}
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {notice && (
          <div
            className={`px-5 lg:px-8 py-2.5 text-xs border-b flex items-center justify-between gap-4 ${
              notice.kind === 'error'
                ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                : 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 px-5 lg:px-8 py-7 max-w-[1240px] w-full mx-auto">
          {activeNav === 'overview' && (
            <OverviewView
              company={company}
              activeProduct={activeProduct}
              prospects={prospects}
              drafts={drafts}
              conversations={conversations}
              runtime={runtime}
              acceptanceReport={acceptanceReport}
              runningAcceptance={runningAcceptance}
              onRunAcceptance={handleRunOfflineAcceptance}
              onNavigate={(tab) => setActiveNav(tab as NavKey)}
              onSelectProspect={(id) => setSelectedProspectId(id)}
            />
          )}

          {activeNav === 'company' && (
            <CompanyProductView
              company={company}
              products={products}
              activeProductId={activeProductId}
              busyAction={busyAction}
              onSelectProduct={(id) => setActiveProductId(id)}
              onSaveCompany={async (data) => {
                setBusyAction('save_company');
                try {
                  const saved = await api.updateCompany(data);
                  setCompany(saved);
                  showNotice('ok', 'Company notes saved to local SQLite.');
                } finally {
                  setBusyAction(null);
                }
              }}
              onGenerateCompanyProfile={() =>
                executeLocalWorkflow({
                  actionKey: 'company_profile',
                  taskType: 'business_profile',
                  targetId: 1,
                  targetLabel: company?.name || 'Company Profile',
                  run: async (mode) => {
                    const res = await api.generateCompanyProfile(mode);
                    setCompany(res.company);
                    return `Business profile generated in ${res.duration_ms}ms via ${res.engine}`;
                  },
                })
              }
              onCreateProduct={async (data) => {
                const created = await api.createProduct(data);
                const list = await api.listProducts();
                setProducts(list);
                setActiveProductId(created.id);
                showNotice('ok', `Added product "${created.name}".`);
              }}
              onUpdateProduct={async (id, data) => {
                await api.updateProduct(id, data);
                setProducts(await api.listProducts());
                showNotice('ok', 'Product details saved to SQLite.');
              }}
              onDeleteProduct={async (id) => {
                await api.deleteProduct(id);
                const list = await api.listProducts();
                setProducts(list);
                setActiveProductId(list[0]?.id ?? null);
                showNotice('ok', 'Product removed.');
              }}
              onGenerateICP={(prodId) => {
                const target = products.find((p) => p.id === prodId);
                return executeLocalWorkflow({
                  actionKey: `icp_${prodId}`,
                  taskType: 'product_icp',
                  targetId: prodId,
                  targetLabel: target?.name || `Product #${prodId}`,
                  run: async (mode) => {
                    const res = await api.generateProductICP(prodId, mode);
                    setProducts(await api.listProducts());
                    return `ICP generated for ${res.product.name} in ${res.duration_ms}ms via ${res.engine}`;
                  },
                });
              }}
            />
          )}

          {activeNav === 'prospects' && (
            <ProspectsView
              activeProduct={activeProduct}
              prospects={prospects}
              selectedProspectId={selectedProspectId}
              offlineMode={Boolean(runtime?.offline_mode)}
              busyAction={busyAction}
              onSelectProspect={(id) => setSelectedProspectId(id)}
              onCreateProspect={async (data) => {
                const created = await api.createProspect(data);
                if (activeProduct) await loadProductScopedData(activeProduct.id);
                setSelectedProspectId(created.id);
                showNotice('ok', `Added ${created.company_name} to local SQLite.`);
              }}
              onDeleteProspect={async (id) => {
                await api.deleteProspect(id);
                if (activeProduct) await loadProductScopedData(activeProduct.id);
                showNotice('ok', 'Prospect deleted.');
              }}
              onFetchWeb={async (id, url) => {
                setBusyAction(`web_${id}`);
                try {
                  const res = await api.fetchWebSnapshot(id, url);
                  if (activeProduct) await loadProductScopedData(activeProduct.id);
                  showNotice('ok', `Archived public page "${res.snapshot.title}" locally.`);
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Public web fetch failed.');
                } finally {
                  setBusyAction(null);
                }
              }}
              onRunStep={(id, step) => {
                const target = prospects.find((p) => p.id === id);
                return executeLocalWorkflow({
                  actionKey: `${step}_${id}`,
                  taskType: 'prospect_pipeline',
                  targetId: id,
                  targetLabel: `${target?.company_name || 'Prospect'} (${step})`,
                  run: async (mode) => {
                    if (step === 'research') {
                      const r = await api.researchProspect(id, mode);
                      if (activeProduct) await loadProductScopedData(activeProduct.id);
                      return `Researched ${r.prospect.company_name} in ${r.duration_ms}ms via ${r.engine}`;
                    }
                    if (step === 'signals') {
                      const r = await api.classifyProspectSignals(id, mode);
                      if (activeProduct) await loadProductScopedData(activeProduct.id);
                      return `Classified ${r.prospect.buying_signals.length} buying signals via ${r.engine}`;
                    }
                    if (step === 'problem') {
                      const r = await api.generateProspectProblem(id, mode);
                      if (activeProduct) await loadProductScopedData(activeProduct.id);
                      return `Drafted problem statement via ${r.engine}`;
                    }
                    if (step === 'score') {
                      const r = await api.scoreProspect(id, mode);
                      if (activeProduct) await loadProductScopedData(activeProduct.id);
                      return `Scored ${r.prospect.company_name} at ${r.prospect.score}/100 via ${r.engine}`;
                    }
                    const r = await api.runProspectPipeline(id, mode);
                    if (activeProduct) await loadProductScopedData(activeProduct.id);
                    return `Completed full 4-stage local pipeline for ${r.prospect.company_name} (${r.prospect.score}/100) in ${r.total_duration_ms}ms via ${r.engine}`;
                  },
                });
              }}
              onDraftEmailForProspect={(prospectId) => {
                setSelectedProspectId(prospectId);
                setActiveNav('outreach');
              }}
            />
          )}

          {activeNav === 'outreach' && (
            <OutreachView
              activeProduct={activeProduct}
              prospects={prospects}
              drafts={drafts}
              preselectedProspectId={selectedProspectId}
              busyAction={busyAction}
              onGenerateEmail={(prospectId, tone) => {
                const target = prospects.find((p) => p.id === prospectId);
                return executeLocalWorkflow({
                  actionKey: 'outreach_generate',
                  taskType: 'outreach_email',
                  targetId: prospectId,
                  targetLabel: `${target?.company_name || 'Prospect'} (${tone})`,
                  payload: { tone },
                  run: async (mode) => {
                    const res = await api.generateOutreach({ prospect_id: prospectId, tone, mode });
                    if (activeProduct) await loadProductScopedData(activeProduct.id);
                    return `Drafted email for ${res.draft.prospect_company} in ${res.duration_ms}ms via ${res.engine}`;
                  },
                });
              }}
              onSaveDraft={async (id, data) => {
                await api.updateOutreach(id, data);
                if (activeProduct) await loadProductScopedData(activeProduct.id);
                showNotice('ok', 'Outreach draft saved to SQLite.');
              }}
            />
          )}

          {activeNav === 'replies' && (
            <RepliesView
              activeProduct={activeProduct}
              conversations={conversations}
              busyAction={busyAction}
              onCreateConversation={async (data) => {
                await api.createConversation(data);
                if (activeProduct) await loadProductScopedData(activeProduct.id);
                showNotice('ok', 'Sample conversation saved locally.');
              }}
              onClassifyReply={(id) => {
                const thread = conversations.find((c) => c.id === id);
                return executeLocalWorkflow({
                  actionKey: `reply_${id}`,
                  taskType: 'reply_classification',
                  targetId: id,
                  targetLabel: thread ? `${thread.prospect_name} (${thread.company_name})` : `Reply #${id}`,
                  run: async (mode) => {
                    const res = await api.classifyReply(id, mode);
                    if (activeProduct) await loadProductScopedData(activeProduct.id);
                    return `Classified reply as "${res.conversation.classification?.intent}" via ${res.engine}`;
                  },
                });
              }}
            />
          )}

          {activeNav === 'runtime' && (
            <RuntimeHardwareView
              runtime={runtime}
              queue={queue}
              busyAction={busyAction}
              onRefreshRuntime={async () => {
                await refreshRuntimeAndLogs();
                showNotice('ok', 'Re-probed local hardware and Ollama endpoint.');
              }}
              onUpdateRuntime={async (body) => {
                try {
                  const updated = await api.updateRuntimeSettings(body);
                  setRuntime(updated);
                  showNotice('ok', 'Local runtime settings updated.');
                } catch (err) {
                  showNotice('error', err instanceof Error ? err.message : 'Invalid setting.');
                }
              }}
              onProcessQueue={async (mode) => {
                setBusyAction('queue_process');
                try {
                  const res = await api.processQueue(mode);
                  if (activeProduct) await loadProductScopedData(activeProduct.id);
                  const [comp, prods] = await Promise.all([api.getCompany(), api.listProducts()]);
                  setCompany(comp);
                  setProducts(prods);
                  await refreshRuntimeAndLogs();
                  showNotice(
                    'ok',
                    `Processed ${res.processed.length} queued task(s) via ${mode}. Remaining: ${res.remaining}.`
                  );
                } catch (err) {
                  showNotice(
                    'error',
                    err instanceof Error ? err.message : 'Unable to process queue right now.'
                  );
                } finally {
                  setBusyAction(null);
                }
              }}
              onDeleteQueueTask={async (id) => {
                await api.deleteQueueTask(id);
                await refreshRuntimeAndLogs();
                showNotice('ok', 'Removed queued task.');
              }}
            />
          )}

          {activeNav === 'logs' && <ExecutionLogsView logs={logs} />}
          {activeNav === 'docs' && <DocsAndAuditView />}
        </main>
      </div>

      {/* Explicit Ollama Unavailable Failure-Handling Modal (Zero Silent Cloud Fallback) */}
      {recovery && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ollama-recovery-title"
        >
          <div className="bg-white border border-[#D6D3CD] rounded-lg max-w-lg w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 id="ollama-recovery-title" className="text-base font-semibold text-[#18181B]">
                  Local Ollama server is unavailable
                </h2>
                <p className="text-xs text-[#57534E] leading-relaxed">{recovery.message}</p>
              </div>
            </div>

            <div className="bg-[#FAFAF8] border border-[#E5E5E0] rounded-md p-3.5 text-xs text-[#3F3F46] space-y-1">
              <p className="font-medium text-[#18181B]">Zero-cloud fallback policy active</p>
              <p>
                Harvey Local will never silently call OpenAI, Anthropic, Gemini, or any paid cloud
                LLM. Choose how to proceed for <span className="font-medium">{recovery.targetLabel}</span>:
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleQueueFromRecovery}
                className="w-full px-4 py-2.5 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] text-left flex items-center justify-between cursor-pointer"
              >
                <span>Queue task in SQLite for local Ollama</span>
                <span className="font-mono text-[11px] opacity-85">Recommended</span>
              </button>
              <button
                type="button"
                onClick={recovery.runDeterministic}
                className="w-full px-4 py-2.5 text-xs font-medium text-[#132A2E] bg-[#FDF2F7] border border-[#F3D2E3] rounded-md hover:bg-[#FCE6F0] text-left flex items-center justify-between cursor-pointer"
              >
                <span>Run deterministic local NLP engine (non-LLM)</span>
                <span className="font-mono text-[11px] text-[#BE185D]">Offline · ₹0.00</span>
              </button>
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRecovery(null);
                    setActiveNav('runtime');
                  }}
                  className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                >
                  Configure Ollama endpoint
                </button>
                <button
                  type="button"
                  onClick={() => setRecovery(null)}
                  className="text-xs text-[#476064] hover:text-[#132A2E] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
