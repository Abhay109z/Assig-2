import { Cpu, Play, RefreshCw, Server, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExecutionMode, QueuedTask, RuntimeStatus } from '../types';

interface RuntimeHardwareViewProps {
  runtime: RuntimeStatus | null;
  queue: QueuedTask[];
  busyAction: string | null;
  onRefreshRuntime: () => Promise<void>;
  onUpdateRuntime: (body: {
    offline_mode?: boolean;
    ollama_host?: string;
    selected_model?: string;
  }) => Promise<void>;
  onProcessQueue: (mode: ExecutionMode) => Promise<void>;
  onDeleteQueueTask: (id: number) => Promise<void>;
}

export function RuntimeHardwareView({
  runtime,
  queue,
  busyAction,
  onRefreshRuntime,
  onUpdateRuntime,
  onProcessQueue,
  onDeleteQueueTask,
}: RuntimeHardwareViewProps) {
  const [hostInput, setHostInput] = useState(runtime?.ollama_host || 'http://127.0.0.1:11434');
  const [modelInput, setModelInput] = useState(runtime?.selected_model || 'qwen3:4b');

  useEffect(() => {
    if (runtime) {
      setHostInput(runtime.ollama_host);
      setModelInput(runtime.selected_model);
    }
  }, [runtime?.ollama_host, runtime?.selected_model]);

  const pendingQueue = queue.filter((q) => q.status === 'Queued');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#D5E8E7]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Hardware, local models & task queue
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Live host resource inspection, Ollama local endpoint controls, and failure-safe task
            queueing.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshRuntime}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] bg-white border border-[#D6D3CD] rounded-md hover:bg-[#EEF7F6] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Re-probe hardware & Ollama
        </button>
      </div>

      {/* Hardware Profile + Ollama Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Detected Hardware */}
        <section className="lg:col-span-6 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#18181B] inline-flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0F766E]" /> Detected host hardware
            </h2>
            <span className="text-xs font-mono text-[#0F766E] font-medium">
              {runtime?.hardware.tier || 'Inspecting…'}
            </span>
          </div>

          {runtime && (
            <>
              <dl className="grid grid-cols-2 gap-4 text-xs border-y border-[#EFECE6] py-4">
                <div>
                  <dt className="text-[#78716C]">Processor</dt>
                  <dd className="text-[#18181B] font-medium mt-0.5 truncate" title={runtime.hardware.cpu_model}>
                    {runtime.hardware.cpu_model}
                  </dd>
                  <dd className="text-[#57534E] font-mono tabular-nums mt-0.5">
                    {runtime.hardware.cpu_cores} logical cores · {runtime.hardware.platform}/{runtime.hardware.arch}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C]">System memory (RAM)</dt>
                  <dd className="text-[#18181B] font-mono tabular-nums font-semibold text-sm mt-0.5">
                    {runtime.hardware.total_ram_gb} GB total
                  </dd>
                  <dd className="text-[#57534E] font-mono tabular-nums mt-0.5">
                    {runtime.hardware.free_ram_gb} GB currently free
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C]">Dedicated / Unified GPU</dt>
                  <dd className="text-[#18181B] font-medium mt-0.5">
                    {runtime.hardware.gpu_detected
                      ? `${runtime.hardware.gpu_name} (${runtime.hardware.gpu_vram_gb} GB)`
                      : 'None detected (CPU-only mode)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#78716C]">Recommended local stack</dt>
                  <dd className="text-[#15803D] font-mono font-semibold mt-0.5">
                    {runtime.hardware.recommended_model}
                  </dd>
                  <dd className="text-[#57534E] mt-0.5">
                    {runtime.hardware.recommended_model_license}
                  </dd>
                </div>
              </dl>

              {/* Standard vs High-Performance Profiles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-3.5 space-y-1">
                  <p className="font-semibold text-[#18181B]">Standard laptop profile</p>
                  <p className="font-mono text-[#0F766E]">{runtime.hardware.standard_config.model}</p>
                  <p className="text-[#57534E]">
                    {runtime.hardware.standard_config.quantization} · Min{' '}
                    {runtime.hardware.standard_config.min_ram_gb} GB RAM
                  </p>
                  <p className="text-[#78716C] leading-relaxed">
                    {runtime.hardware.standard_config.notes}
                  </p>
                </div>
                <div className="bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-3.5 space-y-1">
                  <p className="font-semibold text-[#18181B]">High-performance profile</p>
                  <p className="font-mono text-[#0F766E]">{runtime.hardware.high_perf_config.model}</p>
                  <p className="text-[#57534E]">
                    Min {runtime.hardware.high_perf_config.min_ram_gb} GB RAM or{' '}
                    {runtime.hardware.high_perf_config.min_vram_gb} GB VRAM
                  </p>
                  <p className="text-[#78716C] leading-relaxed">
                    {runtime.hardware.high_perf_config.notes}
                  </p>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Local Ollama Endpoint Configuration */}
        <section className="lg:col-span-6 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#18181B] inline-flex items-center gap-2">
              <Server className="w-4 h-4 text-[#0F766E]" /> Local Ollama inference server
            </h2>
            <span
              className={`text-xs font-medium ${
                runtime?.ollama_available ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {runtime?.ollama_available ? 'Connected locally' : 'Unavailable'}
            </span>
          </div>

          {runtime && !runtime.ollama_available && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md p-3.5 text-xs text-[#991B1B] space-y-1.5">
              <p className="font-semibold">Ollama server is not reachable</p>
              <p className="leading-relaxed">{runtime.ollama_error}</p>
              <p className="font-mono text-[#7F1D1D]">
                Run locally: ollama serve && ollama pull {runtime.hardware.recommended_model}
              </p>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Local Ollama URL (loopback or self-hosted LAN only)
              </label>
              <input
                value={hostInput}
                onChange={(e) => setHostInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
              />
              <p className="text-xs text-[#78716C] mt-1">
                Commercial cloud LLM hosts (OpenAI, Anthropic, Gemini, etc.) are strictly blocked in
                code.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Active local model
              </label>
              {runtime?.installed_models && runtime.installed_models.length > 0 ? (
                <select
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                >
                  {runtime.installed_models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} ({m.size_gb} GB · {m.parameter_size})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateRuntime({
                    ollama_host: hostInput,
                    selected_model: modelInput,
                  })
                }
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
              >
                Save local endpoint
              </button>

              <button
                type="button"
                onClick={() => onUpdateRuntime({ offline_mode: !runtime?.offline_mode })}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  runtime?.offline_mode
                    ? 'bg-[#18181B] text-white border-[#18181B]'
                    : 'bg-[#FAFAF8] text-[#18181B] border-[#D6D3CD] hover:bg-[#EEF7F6]'
                }`}
              >
                <WifiOff className="w-3.5 h-3.5" />
                {runtime?.offline_mode ? 'Offline air-gap: ON' : 'Enable offline air-gap'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Deferred Task Queue (Failure Handling) */}
      <section className="bg-white border border-[#D5E8E7] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D5E8E7] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#18181B]">
              Deferred local inference queue ({pendingQueue.length} pending)
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              Tasks queued while Ollama is unavailable are stored safely in SQLite for later local
              execution.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pendingQueue.length === 0 || busyAction === 'queue_process'}
              onClick={() => onProcessQueue('ollama')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Process with Ollama
            </button>
            <button
              type="button"
              disabled={pendingQueue.length === 0 || busyAction === 'queue_process'}
              onClick={() => onProcessQueue('deterministic')}
              className="px-3.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] disabled:opacity-50 cursor-pointer"
            >
              Process with deterministic local engine
            </button>
          </div>
        </div>

        {queue.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#78716C]">
            No queued tasks. When Ollama is stopped, you can queue any workflow from its recovery
            dialog and process it here once Ollama returns.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D5E8E7] bg-[#FAFAF8] text-[#57534E]">
                  <th className="py-2.5 px-5">Task</th>
                  <th className="py-2.5 px-4">Target</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Created</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {queue.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 px-5 font-mono text-[#18181B]">{item.task_type}</td>
                    <td className="py-3 px-4 text-[#18181B] font-medium">{item.target_label}</td>
                    <td
                      className={`py-3 px-4 font-medium ${
                        item.status === 'Completed'
                          ? 'text-[#15803D]'
                          : item.status === 'Failed'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                      }`}
                    >
                      {item.status}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#78716C]">
                      {new Date(item.created_at).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteQueueTask(item.id)}
                        className="text-[#78716C] hover:text-[#B91C1C] cursor-pointer"
                        title="Remove task"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
