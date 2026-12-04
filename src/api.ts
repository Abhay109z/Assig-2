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

export class OllamaOfflineClientError extends Error {
  public readonly host: string;
  constructor(message: string, host: string) {
    super(message);
    this.name = 'OllamaOfflineClientError';
    this.host = host;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (res.status === 503 && data.code === 'OLLAMA_UNAVAILABLE') {
    throw new OllamaOfflineClientError(
      String(data.error || 'Local Ollama is not reachable.'),
      String(data.host || 'http://127.0.0.1:11434')
    );
  }

  if (!res.ok) {
    throw new Error(String(data.error || `Request failed with status ${res.status}`));
  }

  return data as T;
}

export const api = {
  // Runtime & Hardware
  getRuntimeStatus: () => request<RuntimeStatus>('/api/runtime/status'),
  updateRuntimeSettings: (body: {
    offline_mode?: boolean;
    ollama_host?: string;
    selected_model?: string;
  }) =>
    request<RuntimeStatus>('/api/runtime/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  // Company Profile
  getCompany: () => request<CompanyProfile>('/api/company'),
  updateCompany: (body: { name: string; website: string; raw_notes: string }) =>
    request<CompanyProfile>('/api/company', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  generateCompanyProfile: (mode: ExecutionMode) =>
    request<{ company: CompanyProfile; engine: string; duration_ms: number }>(
      '/api/company/generate-profile',
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),

  // Products & ICP
  listProducts: () => request<Product[]>('/api/products'),
  createProduct: (body: {
    name: string;
    category: string;
    summary: string;
    value_prop: string;
    pricing_model: string;
    target_notes: string;
  }) => request<Product>('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (
    id: number,
    body: {
      name: string;
      category: string;
      summary: string;
      value_prop: string;
      pricing_model: string;
      target_notes: string;
    }
  ) => request<Product>(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteProduct: (id: number) =>
    request<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' }),
  generateProductICP: (id: number, mode: ExecutionMode) =>
    request<{ product: Product; engine: string; duration_ms: number }>(
      `/api/products/${id}/generate-icp`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),

  // Prospects
  listProspects: (productId?: number) =>
    request<Prospect[]>(productId ? `/api/prospects?productId=${productId}` : '/api/prospects'),
  createProspect: (body: {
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
  }) => request<Prospect>('/api/prospects', { method: 'POST', body: JSON.stringify(body) }),
  deleteProspect: (id: number) =>
    request<{ ok: boolean }>(`/api/prospects/${id}`, { method: 'DELETE' }),
  fetchWebSnapshot: (id: number, url: string) =>
    request<{ prospect: Prospect; snapshot: { title: string; fetched_at: string } }>(
      `/api/prospects/${id}/fetch-web`,
      { method: 'POST', body: JSON.stringify({ url }) }
    ),
  researchProspect: (id: number, mode: ExecutionMode) =>
    request<{ prospect: Prospect; engine: string; duration_ms: number }>(
      `/api/prospects/${id}/research`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),
  classifyProspectSignals: (id: number, mode: ExecutionMode) =>
    request<{ prospect: Prospect; engine: string; duration_ms: number }>(
      `/api/prospects/${id}/signals`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),
  generateProspectProblem: (id: number, mode: ExecutionMode) =>
    request<{ prospect: Prospect; engine: string; duration_ms: number }>(
      `/api/prospects/${id}/problem`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),
  scoreProspect: (id: number, mode: ExecutionMode) =>
    request<{ prospect: Prospect; engine: string; duration_ms: number }>(
      `/api/prospects/${id}/score`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),
  runProspectPipeline: (id: number, mode: ExecutionMode) =>
    request<{ prospect: Prospect; engine: string; total_duration_ms: number }>(
      `/api/prospects/${id}/run-pipeline`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),

  // Outreach
  listOutreach: (productId?: number) =>
    request<OutreachDraft[]>(productId ? `/api/outreach?productId=${productId}` : '/api/outreach'),
  generateOutreach: (body: {
    prospect_id: number;
    tone: OutreachDraft['tone'];
    mode: ExecutionMode;
  }) =>
    request<{ draft: OutreachDraft; engine: string; duration_ms: number }>(
      '/api/outreach/generate',
      { method: 'POST', body: JSON.stringify(body) }
    ),
  updateOutreach: (
    id: number,
    body: { subject: string; body: string; status: OutreachDraft['status'] }
  ) => request<OutreachDraft>(`/api/outreach/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  // Conversations & Replies
  listConversations: (productId?: number) =>
    request<ConversationThread[]>(
      productId ? `/api/conversations?productId=${productId}` : '/api/conversations'
    ),
  createConversation: (body: {
    product_id: number;
    prospect_name: string;
    company_name: string;
    subject: string;
    sent_message: string;
    reply_message: string;
  }) =>
    request<ConversationThread>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  classifyReply: (id: number, mode: ExecutionMode) =>
    request<{ conversation: ConversationThread; engine: string; duration_ms: number }>(
      `/api/conversations/${id}/classify`,
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),

  // Queue & Logs & Offline Acceptance
  listQueue: () => request<QueuedTask[]>('/api/queue'),
  enqueueTask: (body: {
    task_type: string;
    target_id: number | null;
    target_label: string;
    payload?: Record<string, unknown>;
    error_message?: string;
  }) => request<QueuedTask>('/api/queue', { method: 'POST', body: JSON.stringify(body) }),
  processQueue: (mode: ExecutionMode) =>
    request<{ processed: Array<{ id: number; status: string; message: string }>; remaining: number }>(
      '/api/queue/process',
      { method: 'POST', body: JSON.stringify({ mode }) }
    ),
  deleteQueueTask: (id: number) =>
    request<{ ok: boolean }>(`/api/queue/${id}`, { method: 'DELETE' }),
  listLogs: () => request<InferenceLog[]>('/api/logs'),
  runOfflineAcceptance: (body: { product_id?: number; mode?: ExecutionMode }) =>
    request<OfflineAcceptanceReport>('/api/offline-acceptance/run', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
