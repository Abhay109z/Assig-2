export type ExecutionMode = 'auto' | 'ollama' | 'deterministic';

export interface CompanyProfile {
  id: number;
  name: string;
  website: string;
  raw_notes: string;
  generated_profile: GeneratedBusinessProfile | null;
  engine_used: string | null;
  updated_at: string;
}

export interface GeneratedBusinessProfile {
  summary: string;
  core_capabilities: string[];
  target_markets: string[];
  differentiators: string[];
  proof_points: string[];
  sales_positioning: string;
}

export interface ProductICP {
  target_industries: string[];
  company_size_range: string;
  ideal_buyer_roles: string[];
  buying_triggers: string[];
  common_pain_points: string[];
  disqualifiers: string[];
  scoring_weights: {
    industry_fit: number;
    size_fit: number;
    signal_strength: number;
    semantic_alignment: number;
  };
  search_keywords: string[];
}

export interface Product {
  id: number;
  name: string;
  category: string;
  summary: string;
  value_prop: string;
  pricing_model: string;
  target_notes: string;
  icp: ProductICP | null;
  icp_engine_used: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProspectResearch {
  company_overview: string;
  operational_context: string;
  detected_stack_or_processes: string[];
  evidence_snippets: string[];
  icp_match_notes: string;
  semantic_similarity: number;
}

export interface BuyingSignal {
  category:
    | 'Hiring & Expansion'
    | 'Compliance & Audit'
    | 'Operational Friction'
    | 'Technology Shift'
    | 'Leadership Change'
    | 'Budget & Funding';
  strength: 'High' | 'Medium' | 'Low';
  title: string;
  evidence: string;
}

export interface ScoreBreakdown {
  industry_fit: number;
  size_fit: number;
  signal_strength: number;
  semantic_alignment: number;
  total: number;
  priority_tier: 'Priority A' | 'Priority B' | 'Nurture';
  rationale: string;
}

export interface Prospect {
  id: number;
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
  source_type: 'local_archive' | 'manual_entry' | 'public_web_snapshot';
  research: ProspectResearch | null;
  buying_signals: BuyingSignal[];
  problem_statement: string | null;
  score: number | null;
  score_breakdown: ScoreBreakdown | null;
  stage: 'New' | 'Researched' | 'Qualified' | 'Outreach Ready' | 'Contacted';
  last_engine_used: string | null;
  updated_at: string;
}

export interface OutreachDraft {
  id: number;
  prospect_id: number;
  product_id: number;
  prospect_company?: string;
  contact_name?: string;
  contact_role?: string;
  contact_email?: string;
  tone: 'Consultative' | 'Brief Executive' | 'Technical Peer';
  subject: string;
  body: string;
  engine_used: string;
  status: 'Draft' | 'Reviewed' | 'Ready';
  created_at: string;
  updated_at: string;
}

export interface ReplyClassification {
  intent:
    | 'Interested — Meeting Request'
    | 'Objection — Timing'
    | 'Objection — Budget or Incumbent'
    | 'Referral to Colleague'
    | 'Question — Needs Details'
    | 'Not Interested / Unsubscribe';
  sentiment: 'Positive' | 'Neutral' | 'Cautious' | 'Negative';
  confidence: number;
  key_takeaway: string;
  recommended_action: string;
  suggested_reply: string;
}

export interface ConversationThread {
  id: number;
  prospect_id: number | null;
  product_id: number;
  prospect_name: string;
  company_name: string;
  subject: string;
  sent_message: string;
  reply_message: string;
  classification: ReplyClassification | null;
  engine_used: string | null;
  created_at: string;
  updated_at: string;
}

export interface HardwareProfile {
  platform: string;
  arch: string;
  cpu_model: string;
  cpu_cores: number;
  total_ram_gb: number;
  free_ram_gb: number;
  gpu_detected: boolean;
  gpu_name: string | null;
  gpu_vram_gb: number | null;
  tier: 'High-Performance Workstation' | 'Standard Laptop' | 'Lightweight Edge';
  recommended_model: string;
  recommended_model_license: string;
  recommended_embedding_model: string;
  recommended_embedding_license: string;
  standard_config: {
    model: string;
    quantization: string;
    min_ram_gb: number;
    embedding_model: string;
    notes: string;
  };
  high_perf_config: {
    model: string;
    quantization: string;
    min_ram_gb: number;
    min_vram_gb: number;
    embedding_model: string;
    notes: string;
  };
}

export interface OllamaModelInfo {
  name: string;
  size_gb: number;
  parameter_size: string;
  quantization: string;
  modified_at: string;
}

export interface RuntimeStatus {
  offline_mode: boolean;
  ollama_host: string;
  ollama_available: boolean;
  ollama_error: string | null;
  selected_model: string;
  installed_models: OllamaModelInfo[];
  hardware: HardwareProfile;
  zero_cloud_verified: boolean;
  external_llm_calls: number;
  queued_tasks_count: number;
}

export interface QueuedTask {
  id: number;
  task_type: string;
  target_id: number | null;
  target_label: string;
  payload: Record<string, unknown>;
  status: 'Queued' | 'Completed' | 'Failed';
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface InferenceLog {
  id: number;
  timestamp: string;
  workflow: string;
  target_label: string;
  engine: string;
  model: string;
  endpoint: string;
  offline_mode: boolean;
  duration_ms: number;
  prompt_chars: number;
  response_chars: number;
  cost_usd: number;
  status: 'Success' | 'Queued' | 'Error';
  prompt_preview: string;
  output_preview: string;
}

export interface OfflineAcceptanceStepResult {
  step: number;
  workflow: string;
  status: 'Passed' | 'Failed';
  engine: string;
  duration_ms: number;
  summary: string;
}

export interface OfflineAcceptanceReport {
  executed_at: string;
  offline_airgap_enforced: boolean;
  ollama_used: boolean;
  engine_summary: string;
  external_llm_calls: number;
  external_web_calls: number;
  total_cost_usd: number;
  all_passed: boolean;
  steps: OfflineAcceptanceStepResult[];
}
