import { Download, ShieldCheck } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { InferenceLog } from '../types';

interface LogsViewProps {
  logs: InferenceLog[];
}

export function ExecutionLogsView({ logs }: LogsViewProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  function exportLogs() {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `harvey-local-inference-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E5E5E0]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Traceable local execution logs
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Audit trail of every local inference and deterministic NLP call stored in SQLite.
          </p>
        </div>
        <button
          type="button"
          disabled={logs.length === 0}
          onClick={exportLogs}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] bg-white border border-[#D6D3CD] rounded-md hover:bg-[#F3F2EE] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export JSON log evidence
        </button>
      </div>

      <div className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#78716C]">
            No local inference calls recorded yet. Run any workflow or the offline acceptance suite
            to populate traceable execution records.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E0] bg-[#FAFAF8] text-[#57534E]">
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Workflow</th>
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 px-4">Engine & endpoint</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4 text-right">Duration</th>
                  <th className="py-2.5 px-4 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {logs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                      className="hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#78716C] whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#18181B]">{log.workflow}</td>
                      <td className="py-2.5 px-4 text-[#57534E]">{log.target_label}</td>
                      <td className="py-2.5 px-4 font-mono text-[#18181B]">
                        {log.engine}
                        <span className="block text-[11px] text-[#78716C]">{log.endpoint}</span>
                      </td>
                      <td className="py-2.5 px-4 text-[#57534E]">
                        {log.offline_mode ? 'Air-gap offline' : 'Local runtime'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#18181B]">
                        {log.duration_ms}ms
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                          log.status === 'Error' ? 'text-[#BE123C]' : 'text-[#0F766E]'
                        }`}
                      >
                        ₹{log.cost_usd.toFixed(2)}
                      </td>
                    </tr>
                    {expandedId === log.id && (
                      <tr key={`exp-${log.id}`} className="bg-[#FAFAF8]">
                        <td colSpan={7} className="p-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <p className="text-[11px] font-medium text-[#57534E] mb-1">
                                Local prompt preview ({log.prompt_chars} chars)
                              </p>
                              <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#3F3F46] bg-white border border-[#E5E5E0] rounded p-3 max-h-40 overflow-y-auto">
                                {log.prompt_preview}
                              </pre>
                            </div>
                            <div>
                              <p className="text-[11px] font-medium text-[#57534E] mb-1">
                                Local output preview ({log.response_chars} chars)
                              </p>
                              <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#3F3F46] bg-white border border-[#E5E5E0] rounded p-3 max-h-40 overflow-y-auto">
                                {log.output_preview}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function DocsAndAuditView() {
  const licenses = [
    {
      name: 'Qwen3 (1.7B / 4B / 8B / 14B)',
      role: 'Local open-weight LLM via Ollama',
      license: 'Apache 2.0 (Open-weight — weights & code permissive)',
      cost: '₹0.00 (Local)',
    },
    {
      name: 'Ollama',
      role: 'Local LLM inference server (127.0.0.1:11434)',
      license: 'MIT License',
      cost: '₹0.00 (Local)',
    },
    {
      name: 'all-MiniLM-L6-v2 / BGE-small-en-v1.5',
      role: 'Local Sentence-Transformers embeddings (Python orchestrator)',
      license: 'Apache 2.0 / MIT',
      cost: '₹0.00 (Local)',
    },
    {
      name: 'In-process TF-IDF Cosine Vectorizer',
      role: 'Zero-dependency local embeddings in Node runtime',
      license: 'MIT (Project source)',
      cost: '₹0.00 (Local)',
    },
    {
      name: 'SQLite (node:sqlite / sqlite3)',
      role: 'Local embedded relational storage (./data/harvey_local.db)',
      license: 'Public Domain (SQLite) / MIT (Node.js)',
      cost: '₹0.00 (Local)',
    },
    {
      name: 'React 19 + Vite + Tailwind CSS v4',
      role: 'Interactive multi-product sales workspace frontend',
      license: 'MIT License',
      cost: '₹0.00',
    },
    {
      name: 'Express + Cheerio',
      role: 'Local API server & permitted public-web HTML parser',
      license: 'MIT License',
      cost: '₹0.00',
    },
    {
      name: 'FastAPI + BeautifulSoup4 + Playwright (python_backend/)',
      role: 'Companion Python local orchestrator included in repository',
      license: 'MIT / Apache 2.0',
      cost: '₹0.00',
    },
  ];

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="pb-4 border-b border-[#E5E5E0]">
        <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
          Architecture, licensing & zero-cost compliance
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Transparent documentation of local-only inference routing, permissive model licenses,
          hardware selection rules, and known limitations.
        </p>
      </div>

      {/* Zero-Cost Compliance Statement */}
      <section className="bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#15803D]" />
          <h2 className="text-base font-semibold text-[#18181B]">
            Zero-LLM-cost & no-cloud-fallback verification
          </h2>
        </div>
        <p className="text-sm text-[#3F3F46] leading-relaxed">
          Harvey Local contains zero imports or calls to OpenAI, Anthropic, Gemini, Cohere, Groq,
          OpenRouter, or any commercial LLM or paid enrichment service. Outbound inference requests
          are validated by <span className="font-mono text-xs">validateLocalOllamaHost()</span>{' '}
          which explicitly rejects commercial cloud LLM domains and only permits loopback or private
          LAN self-hosted Ollama endpoints. When Ollama is stopped, the app shows an explicit error
          and lets the operator either queue tasks in SQLite or invoke the clearly labeled
          deterministic non-LLM engine.
        </p>
      </section>

      {/* License & Dependency Table */}
      <section className="bg-white border border-[#E5E5E0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E5E0]">
          <h2 className="text-base font-semibold text-[#18181B]">
            Model & dependency license registry
          </h2>
          <p className="text-xs text-[#57534E] mt-0.5">
            Note: Open-weight models (such as Qwen3) publish weights under Apache 2.0, which is
            distinct from full OSI-defined open-source training datasets. Both weights and inference
            runtimes below are permissively licensed for commercial and local offline use.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E0] bg-[#FAFAF8] text-[#57534E]">
                <th className="py-2.5 px-5">Component / Model</th>
                <th className="py-2.5 px-4">Role in architecture</th>
                <th className="py-2.5 px-4">Exact license</th>
                <th className="py-2.5 px-5 text-right">Usage cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {licenses.map((row) => (
                <tr key={row.name}>
                  <td className="py-3 px-5 font-medium text-[#18181B]">{row.name}</td>
                  <td className="py-3 px-4 text-[#57534E]">{row.role}</td>
                  <td className="py-3 px-4 font-mono text-[#18181B]">{row.license}</td>
                  <td className="py-3 px-5 text-right font-mono text-[#15803D]">{row.cost}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Honest Disclosure & Known Limitations */}
      <section className="bg-white border border-[#E5E5E0] rounded-lg p-6 space-y-4 text-sm">
        <h2 className="text-base font-semibold text-[#18181B]">
          Honest disclosure & known limitations
        </h2>
        <ul className="space-y-2.5 text-xs text-[#3F3F46] list-disc pl-5 leading-relaxed">
          <li>
            <strong>Ollama vs. Deterministic Local NLP:</strong> In cloud preview environments where
            a local Ollama daemon is not installed on the host container, workflows will surface the
            genuine Ollama-unreachable state and allow explicit execution via the deterministic
            local TF-IDF + rule engine (clearly labeled{' '}
            <span className="font-mono">deterministic-local-nlp</span> in every UI panel and log
            entry). Running locally with <span className="font-mono">ollama serve</span> and{' '}
            <span className="font-mono">ollama pull qwen3:4b</span> routes 100% of inference through
            the local Qwen3 model.
          </li>
          <li>
            <strong>External Public-Web Research Separation:</strong> Archiving a fresh public
            website URL requires internet connectivity and is strictly isolated to the optional
            “Archive public page” tool (which is hard-blocked whenever Air-Gap Offline Mode is
            enabled). All 8 core sales-agent AI workflows operate solely on locally stored SQLite
            data with zero internet access.
          </li>
          <li>
            <strong>Outbound Email Delivery:</strong> Email drafts and suggested follow-up replies
            are persisted locally in SQLite and copied for human review rather than auto-sent via an
            external SMTP/CRM API, avoiding unintended spam during local testing.
          </li>
          <li>
            <strong>Python FastAPI Companion Orchestrator:</strong> In addition to this live
            full-stack TypeScript/SQLite server running on port 3000, the repository includes a
            complete FastAPI + SQLite + Ollama + Sentence-Transformers + BeautifulSoup orchestrator
            in <span className="font-mono">python_backend/app.py</span> and setup guide in{' '}
            <span className="font-mono">TECHNICAL_DOCS.md</span>.
          </li>
        </ul>
      </section>
    </div>
  );
}
