import type {
  BuyingSignal,
  CompanyProfile,
  ConversationThread,
  ExecutionMode,
  GeneratedBusinessProfile,
  OllamaModelInfo,
  OutreachDraft,
  Product,
  ProductICP,
  Prospect,
  ProspectResearch,
  ReplyClassification,
  ScoreBreakdown,
} from '../src/types.ts';
import { getSetting, logInference } from './db.ts';
import {
  cosineSimilarity,
  extractTopRelevantSentences,
  splitSentences,
} from './localEmbeddings.ts';

/**
 * STRICT ZERO-CLOUD-LLM GUARD:
 * Only loopback or explicitly self-hosted private-network Ollama hosts are permitted.
 * Any attempt to point inference at a commercial cloud LLM API is hard-blocked.
 */
const BLOCKED_CLOUD_LLM_HOSTS = [
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  'api.cohere.ai',
  'api.mistral.ai',
  'api.groq.com',
  'api.together.xyz',
  'openrouter.ai',
  'api.perplexity.ai',
  'api.deepseek.com',
  'bedrock',
];

export function validateLocalOllamaHost(rawHost: string): string {
  const trimmed = rawHost.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Ollama host must be a valid local URL such as http://127.0.0.1:11434.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama host must use http:// or https://.');
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_CLOUD_LLM_HOSTS.some((blocked) => host.includes(blocked))) {
    throw new Error(
      `Blocked external LLM host "${host}". This agent strictly enforces local-only inference with zero cloud LLM dependencies.`
    );
  }

  const isLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === 'host.docker.internal' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local');

  if (!isLocal) {
    throw new Error(
      `Host "${host}" is not a loopback or private-LAN self-hosted address. Only local Ollama servers are permitted.`
    );
  }

  return `${parsed.protocol}//${parsed.host}`;
}

export interface OllamaProbeResult {
  host: string;
  available: boolean;
  error: string | null;
  models: OllamaModelInfo[];
}

export async function probeOllama(): Promise<OllamaProbeResult> {
  const configuredHost = getSetting('ollama_host', process.env.OLLAMA_HOST || 'http://127.0.0.1:11434');
  let safeHost: string;
  try {
    safeHost = validateLocalOllamaHost(configuredHost);
  } catch (err) {
    return {
      host: configuredHost,
      available: false,
      error: err instanceof Error ? err.message : 'Invalid local Ollama host.',
      models: [],
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);

  try {
    const res = await fetch(`${safeHost}/api/tags`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        host: safeHost,
        available: false,
        error: `Local Ollama responded with HTTP ${res.status} at ${safeHost}.`,
        models: [],
      };
    }

    const payload = (await res.json()) as {
      models?: Array<{
        name?: string;
        size?: number;
        modified_at?: string;
        details?: { parameter_size?: string; quantization_level?: string };
      }>;
    };

    const models: OllamaModelInfo[] = (payload.models || []).map((m) => ({
      name: m.name || 'unknown',
      size_gb: Math.round(((m.size || 0) / 1024 ** 3) * 100) / 100,
      parameter_size: m.details?.parameter_size || 'Unknown',
      quantization: m.details?.quantization_level || 'Q4',
      modified_at: m.modified_at || '',
    }));

    return {
      host: safeHost,
      available: true,
      error: null,
      models,
    };
  } catch {
    return {
      host: safeHost,
      available: false,
      error: `Ollama is not running or unreachable at ${safeHost}. Start it locally with "ollama serve" — no cloud API fallback will be used.`,
      models: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

export class OllamaUnavailableError extends Error {
  public readonly host: string;
  constructor(message: string, host: string) {
    super(message);
    this.name = 'OllamaUnavailableError';
    this.host = host;
  }
}

async function invokeOllamaJson<T>(
  workflow: string,
  targetLabel: string,
  prompt: string
): Promise<{ data: T; engine: string; durationMs: number }> {
  const offlineMode = getSetting('offline_mode', 'false') === 'true';
  const probe = await probeOllama();

  if (!probe.available) {
    logInference({
      workflow,
      target_label: targetLabel,
      engine: 'ollama (unavailable)',
      model: getSetting('selected_model', 'qwen3:4b'),
      endpoint: probe.host,
      offline_mode: offlineMode,
      duration_ms: 0,
      prompt_chars: prompt.length,
      response_chars: 0,
      cost_usd: 0,
      status: 'Error',
      prompt_preview: prompt.slice(0, 300),
      output_preview: probe.error || 'Ollama unreachable',
    });
    throw new OllamaUnavailableError(
      probe.error || `Ollama is unavailable at ${probe.host}.`,
      probe.host
    );
  }

  let selectedModel = getSetting('selected_model', 'qwen3:4b');
  if (probe.models.length > 0 && !probe.models.some((m) => m.name === selectedModel)) {
    selectedModel = probe.models[0].name;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const res = await fetch(`${probe.host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: selectedModel,
        prompt,
        stream: false,
        format: 'json',
        options: {
          temperature: 0.25,
          num_predict: 1200,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama generation failed with HTTP ${res.status}.`);
    }

    const body = (await res.json()) as { response?: string };
    const raw = (body.response || '').trim();
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as T;
    const durationMs = Date.now() - startedAt;

    logInference({
      workflow,
      target_label: targetLabel,
      engine: `ollama:${selectedModel}`,
      model: selectedModel,
      endpoint: `${probe.host}/api/generate`,
      offline_mode: offlineMode,
      duration_ms: durationMs,
      prompt_chars: prompt.length,
      response_chars: raw.length,
      cost_usd: 0,
      status: 'Success',
      prompt_preview: prompt.slice(0, 400),
      output_preview: raw.slice(0, 400),
    });

    return {
      data: parsed,
      engine: `ollama:${selectedModel}`,
      durationMs,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runWithLocalExecution<T>(opts: {
  mode: ExecutionMode;
  workflow: string;
  targetLabel: string;
  prompt: string;
  deterministicFn: () => T;
  validateOllama?: (raw: Partial<T>) => T;
}): Promise<{ data: T; engine: string; durationMs: number }> {
  const offlineMode = getSetting('offline_mode', 'false') === 'true';

  if (opts.mode === 'ollama') {
    const res = await invokeOllamaJson<Partial<T>>(opts.workflow, opts.targetLabel, opts.prompt);
    const data = opts.validateOllama ? opts.validateOllama(res.data) : (res.data as T);
    return { data, engine: res.engine, durationMs: res.durationMs };
  }

  if (opts.mode === 'auto') {
    const probe = await probeOllama();
    if (probe.available) {
      const res = await invokeOllamaJson<Partial<T>>(opts.workflow, opts.targetLabel, opts.prompt);
      const data = opts.validateOllama ? opts.validateOllama(res.data) : (res.data as T);
      return { data, engine: res.engine, durationMs: res.durationMs };
    }
    throw new OllamaUnavailableError(
      probe.error || 'Ollama is unavailable. Queue this task for Ollama or run the deterministic non-LLM engine explicitly.',
      probe.host
    );
  }

  // Explicit transparent Deterministic Local NLP mode (zero LLM / zero network)
  const startedAt = Date.now();
  const data = opts.deterministicFn();
  const durationMs = Math.max(4, Date.now() - startedAt);
  const serialized = JSON.stringify(data);

  logInference({
    workflow: opts.workflow,
    target_label: opts.targetLabel,
    engine: 'deterministic-local-nlp',
    model: 'local-tfidf-rules-v1 (non-LLM)',
    endpoint: 'in-process://local-sqlite',
    offline_mode: offlineMode,
    duration_ms: durationMs,
    prompt_chars: opts.prompt.length,
    response_chars: serialized.length,
    cost_usd: 0,
    status: 'Success',
    prompt_preview: opts.prompt.slice(0, 400),
    output_preview: serialized.slice(0, 400),
  });

  return {
    data,
    engine: 'deterministic-local-nlp',
    durationMs,
  };
}

// ============================================================================
// WORKFLOW 1: BUSINESS PROFILE GENERATION
// ============================================================================
export async function generateBusinessProfile(
  company: CompanyProfile,
  products: Product[],
  mode: ExecutionMode
): Promise<{ data: GeneratedBusinessProfile; engine: string; durationMs: number }> {
  const productSummary = products
    .map((p) => `- ${p.name} (${p.category}): ${p.summary} | Pricing: ${p.pricing_model}`)
    .join('\n');

  const prompt = `You are a B2B revenue strategist running locally via Ollama.
Analyze the locally stored company documentation and return strict JSON with keys:
summary (string), core_capabilities (string[]), target_markets (string[]), differentiators (string[]), proof_points (string[]), sales_positioning (string).

Company Name: ${company.name}
Website: ${company.website}
Local Notes:
${company.raw_notes}

Products:
${productSummary}`;

  const deterministicFn = (): GeneratedBusinessProfile => {
    const sentences = splitSentences(company.raw_notes);
    const bulletLines = company.raw_notes
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('-') || l.startsWith('•'))
      .map((l) => l.replace(/^[-•]\s*/, '').trim());

    const proofSentences = sentences.filter((s) => /\d+%|\d+\s*(days|weeks|hours|accounts|employees|customers)/i.test(s));
    const marketMatches = company.raw_notes.match(
      /(industrial|manufacturing|utilities|healthcare|logistics|hvac|electrical|cold-storage|contractors|chemical|mid-market|saas|retail|finance|enterprise)[a-z\s-]*/gi
    );
    const uniqueMarkets = Array.from(
      new Set((marketMatches || ['Mid-market B2B operations teams']).map((m) => m.trim().replace(/\s+/g, ' ')))
    ).slice(0, 5);

    const coreCapabilities =
      products.length > 0
        ? products.map((p) => `${p.name}: ${p.summary}`)
        : bulletLines.slice(0, 4);

    return {
      summary:
        sentences[0] ||
        `${company.name} delivers operational software tailored for specialized B2B teams across ${products.length} commercial product lines.`,
      core_capabilities:
        coreCapabilities.length > 0
          ? coreCapabilities
          : ['Local operational workflow automation and compliance readiness'],
      target_markets: uniqueMarkets.map((m) => m.charAt(0).toUpperCase() + m.slice(1)),
      differentiators:
        bulletLines.length > 0
          ? bulletLines.slice(0, 4)
          : sentences.slice(1, 4).length > 0
            ? sentences.slice(1, 4)
            : ['Fast implementation without heavy consulting lock-in', 'Designed for real frontline workflows'],
      proof_points:
        proofSentences.length > 0
          ? proofSentences.slice(0, 3)
          : ['Documented customer deployments stored in local company dossier.'],
      sales_positioning: `${company.name} sells ${products.map((p) => p.name).join(' and ') || 'focused B2B solutions'} to operations and compliance leaders who need measurable efficiency and auditability without multi-quarter IT overhauls.`,
    };
  };

  return runWithLocalExecution({
    mode,
    workflow: 'Business Profile Generation',
    targetLabel: company.name,
    prompt,
    deterministicFn,
    validateOllama: (raw) => {
      const fb = deterministicFn();
      return {
        summary: raw.summary || fb.summary,
        core_capabilities: Array.isArray(raw.core_capabilities) && raw.core_capabilities.length ? raw.core_capabilities : fb.core_capabilities,
        target_markets: Array.isArray(raw.target_markets) && raw.target_markets.length ? raw.target_markets : fb.target_markets,
        differentiators: Array.isArray(raw.differentiators) && raw.differentiators.length ? raw.differentiators : fb.differentiators,
        proof_points: Array.isArray(raw.proof_points) && raw.proof_points.length ? raw.proof_points : fb.proof_points,
        sales_positioning: raw.sales_positioning || fb.sales_positioning,
      };
    },
  });
}

// ============================================================================
// WORKFLOW 2: PRODUCT-SPECIFIC ICP GENERATION
// ============================================================================
export async function generateProductICP(
  company: CompanyProfile,
  product: Product,
  mode: ExecutionMode
): Promise<{ data: ProductICP; engine: string; durationMs: number }> {
  const prompt = `You are a local B2B GTM analyst. Generate a product-specific Ideal Customer Profile (ICP) as strict JSON with keys:
target_industries (string[]), company_size_range (string), ideal_buyer_roles (string[]), buying_triggers (string[]), common_pain_points (string[]), disqualifiers (string[]), scoring_weights ({ industry_fit, size_fit, signal_strength, semantic_alignment } summing to 100), search_keywords (string[]).

Company: ${company.name}
Product: ${product.name}
Category: ${product.category}
Summary: ${product.summary}
Value Proposition: ${product.value_prop}
Pricing: ${product.pricing_model}
Target & Exclusion Notes: ${product.target_notes}`;

  const deterministicFn = (): ProductICP => {
    const text = `${product.category} ${product.summary} ${product.value_prop} ${product.target_notes}`;
    const sizeMatch = text.match(/(\d+\s*[–-]\s*\d+\s*employees|\d+\+\s*technicians)/i);
    const companySizeRange = sizeMatch ? sizeMatch[0] : '50–500 employees';

    // Extract roles mentioned in target_notes
    const rolePatterns = [
      /VP of [A-Za-z\s&]+/gi,
      /Director of [A-Za-z\s&]+/gi,
      /EHS Director/gi,
      /Plant Operations Manager/gi,
      /Chief Operating Officer|\bCOO\b/gi,
      /Head of [A-Za-z\s&]+/gi,
      /Quality Assurance Manager/gi,
      /Field Service Director/gi,
    ];
    const rolesFound = new Set<string>();
    for (const pattern of rolePatterns) {
      const matches = text.match(pattern);
      if (matches) {
        for (const m of matches) rolesFound.add(m.trim().replace(/,$/, ''));
      }
    }

    // Extract industries
    const industryCandidates = [
      'Commercial HVAC & Mechanical Services',
      'Industrial Electrical Contracting',
      'Industrial Refrigeration & Elevator Maintenance',
      'Precision Metal Manufacturing',
      'Food & Beverage Processing',
      'Cold-Storage Logistics',
      'Specialty Chemical Blending',
      'Utilities & Field Maintenance',
      'B2B Mid-Market Operations',
    ];
    const matchedIndustries = industryCandidates.filter(
      (ind) => cosineSimilarity(ind, text) > 0.1
    );

    const isAuditFocused = /audit|iso|osha|safety|loto|compliance|fda|vault/i.test(text);
    const isDispatchFocused = /dispatch|technician|route|sla|field|van|hvac|work order/i.test(text);

    const buyingTriggers = isAuditFocused
      ? [
          'Upcoming ISO 9001 / ISO 45001 surveillance or recertification audit within 6 months',
          'Recent OSHA inspection finding or paper lockout-tagout gap',
          'Plant expansion or new facility commissioning requiring standardized audit trails',
          'Hiring EHS Compliance or Quality Assurance roles to digitize paper binders',
        ]
      : isDispatchFocused
        ? [
            'Acquisition of another regional branch or fleet expansion past 40 field technicians',
            'Hiring regional dispatch coordinators or operations analysts to fix scheduling bottlenecks',
            'Commercial SLA contracts carrying response-time penalties',
            'Delayed billing caused by paper work orders and offline job sites',
          ]
        : [
            'Operational scaling across multiple teams or regions',
            'Hiring operations leads to modernize spreadsheet workflows',
            'Executive mandate to cut manual admin overhead',
          ];

    const painPoints = isAuditFocused
      ? [
          'Wi-Fi and cellular dead zones on plant floors or cold rooms break cloud-only checklists',
          '100+ hours spent assembling three-ring binders before compliance audits',
          'Incomplete shift sign-offs and disconnected spreadsheet corrective actions',
        ]
      : isDispatchFocused
        ? [
            'Manual dispatch whiteboards and Excel sheets fail during emergency SLA spikes',
            'Repeat truck rolls from mismatched technician certifications and missing site history',
            'Slow cash collection caused by paper field tickets taking a week to reach accounting',
          ]
        : [
            'Disconnected spreadsheets creating blind spots for leadership',
            'Manual data re-entry slowing customer delivery',
          ];

    const avoidMatch = product.target_notes.match(/Avoid\s+([^.]+)/i);
    const disqualifiers = [
      ...(avoidMatch ? [avoidMatch[1].trim()] : []),
      'Micro-businesses under 25 employees without dedicated operations leadership',
      'Software-only agencies with no physical operational footprint or audit burden',
    ];

    const keywords = Array.from(
      new Set(
        (text.match(/\b(HVAC|SLA|dispatch|technician|ISO 9001|ISO 45001|OSHA|LOTO|audit|offline|refrigeration|electrical|manufacturing|cold-storage|compliance|field service)\b/gi) || [
          product.category,
          product.name,
        ]).map((k) => k.trim())
      )
    ).slice(0, 8);

    return {
      target_industries:
        matchedIndustries.length > 0 ? matchedIndustries.slice(0, 4) : [product.category],
      company_size_range: companySizeRange,
      ideal_buyer_roles:
        rolesFound.size > 0
          ? Array.from(rolesFound).slice(0, 4)
          : ['VP of Operations', 'Director of Service Delivery', 'Operations Manager'],
      buying_triggers: buyingTriggers,
      common_pain_points: painPoints,
      disqualifiers,
      scoring_weights: {
        industry_fit: 25,
        size_fit: 15,
        signal_strength: 35,
        semantic_alignment: 25,
      },
      search_keywords: keywords,
    };
  };

  return runWithLocalExecution({
    mode,
    workflow: 'Product ICP Generation',
    targetLabel: product.name,
    prompt,
    deterministicFn,
    validateOllama: (raw) => {
      const fb = deterministicFn();
      return {
        target_industries: Array.isArray(raw.target_industries) && raw.target_industries.length ? raw.target_industries : fb.target_industries,
        company_size_range: raw.company_size_range || fb.company_size_range,
        ideal_buyer_roles: Array.isArray(raw.ideal_buyer_roles) && raw.ideal_buyer_roles.length ? raw.ideal_buyer_roles : fb.ideal_buyer_roles,
        buying_triggers: Array.isArray(raw.buying_triggers) && raw.buying_triggers.length ? raw.buying_triggers : fb.buying_triggers,
        common_pain_points: Array.isArray(raw.common_pain_points) && raw.common_pain_points.length ? raw.common_pain_points : fb.common_pain_points,
        disqualifiers: Array.isArray(raw.disqualifiers) && raw.disqualifiers.length ? raw.disqualifiers : fb.disqualifiers,
        scoring_weights: raw.scoring_weights || fb.scoring_weights,
        search_keywords: Array.isArray(raw.search_keywords) && raw.search_keywords.length ? raw.search_keywords : fb.search_keywords,
      };
    },
  });
}

// ============================================================================
// WORKFLOW 3: PROSPECT RESEARCH (FROM LOCAL DATA)
// ============================================================================
export async function runProspectResearch(
  product: Product,
  prospect: Prospect,
  mode: ExecutionMode
): Promise<{ data: ProspectResearch; engine: string; durationMs: number }> {
  const icpContext = product.icp
    ? `${product.icp.target_industries.join(', ')} ${product.icp.common_pain_points.join(' ')} ${product.icp.buying_triggers.join(' ')} ${product.icp.search_keywords.join(' ')}`
    : `${product.category} ${product.summary} ${product.value_prop} ${product.target_notes}`;

  const rawSimilarity = cosineSimilarity(
    `${prospect.industry} ${prospect.contact_role} ${prospect.raw_dossier}`,
    icpContext
  );
  // Scale cosine similarity into an interpretable 0–1 semantic alignment index
  const scaledSim = Math.min(0.98, Math.round(Math.min(1, rawSimilarity * 2.2) * 100) / 100);

  const prompt = `You are a local B2B research analyst analyzing locally archived company data.
Return strict JSON with keys:
company_overview (string), operational_context (string), detected_stack_or_processes (string[]), evidence_snippets (string[]), icp_match_notes (string).

Product Context: ${product.name} — ${product.summary}
Target ICP: ${icpContext}

Prospect: ${prospect.company_name} (${prospect.industry}, ${prospect.headcount} employees, ${prospect.location})
Contact: ${prospect.contact_name}, ${prospect.contact_role}
Local Dossier:
${prospect.raw_dossier}`;

  const deterministicFn = (): ProspectResearch => {
    const sentences = splitSentences(prospect.raw_dossier);
    const topMatches = extractTopRelevantSentences(prospect.raw_dossier, icpContext, 3);
    const stackMatches = prospect.raw_dossier.match(
      /\b(Excel|spreadsheets?|ServiceTrade|SharePoint|Figma|Notion|Linear|paper\s+[a-z\s-]+|clipboards?|three-ring\s+binders?|whiteboards?|SAP|NetSuite|QuickBooks|LTE|Wi-Fi)\b/gi
    );
    const detectedProcesses = Array.from(
      new Set((stackMatches || ['Manual operational spreadsheets']).map((s) => s.trim()))
    ).slice(0, 5);

    const isStrongSemantic = scaledSim >= 0.35;

    return {
      company_overview: `${prospect.company_name} is a ${prospect.headcount}-person ${prospect.industry || 'B2B'} organization based in ${prospect.location || 'North America'}, with ${prospect.contact_name} (${prospect.contact_role}) identified as the key stakeholder.`,
      operational_context:
        sentences.find((s) => !s.toLowerCase().startsWith('locally archived')) ||
        sentences[0] ||
        'Operational details derived from local prospect notes.',
      detected_stack_or_processes: detectedProcesses,
      evidence_snippets: topMatches.map((m) => m.sentence),
      icp_match_notes: isStrongSemantic
        ? `Strong alignment with ${product.name} (local vector similarity ${(scaledSim * 100).toFixed(0)}%). Dossier directly cites operational bottlenecks addressed by ${product.name}.`
        : `Low alignment with ${product.name} (local vector similarity ${(scaledSim * 100).toFixed(0)}%). Prospect profile falls largely outside ${product.name}'s primary operational ICP.`,
      semantic_similarity: scaledSim,
    };
  };

  return runWithLocalExecution({
    mode,
    workflow: 'Prospect Research (Local Data)',
    targetLabel: prospect.company_name,
    prompt,
    deterministicFn,
    validateOllama: (raw) => {
      const fb = deterministicFn();
      return {
        company_overview: raw.company_overview || fb.company_overview,
        operational_context: raw.operational_context || fb.operational_context,
        detected_stack_or_processes:
          Array.isArray(raw.detected_stack_or_processes) && raw.detected_stack_or_processes.length
            ? raw.detected_stack_or_processes
            : fb.detected_stack_or_processes,
        evidence_snippets:
          Array.isArray(raw.evidence_snippets) && raw.evidence_snippets.length
            ? raw.evidence_snippets
            : fb.evidence_snippets,
        icp_match_notes: raw.icp_match_notes || fb.icp_match_notes,
        semantic_similarity: scaledSim,
      };
    },
  });
}

// ============================================================================
// WORKFLOW 4: BUYING-SIGNAL CLASSIFICATION
// ============================================================================
export async function classifyBuyingSignals(
  product: Product,
  prospect: Prospect,
  mode: ExecutionMode
): Promise<{ data: BuyingSignal[]; engine: string; durationMs: number }> {
  const prompt = `You are a local B2B sales signal classifier.
Identify concrete buying signals in the prospect's local dossier relevant to ${product.name} (${product.category}).
Return strict JSON: { "signals": [{ "category": "Hiring & Expansion" | "Compliance & Audit" | "Operational Friction" | "Technology Shift" | "Leadership Change" | "Budget & Funding", "strength": "High" | "Medium" | "Low", "title": string, "evidence": string }] }.

Prospect: ${prospect.company_name} (${prospect.industry})
Dossier:
${prospect.raw_dossier}`;

  const deterministicFn = (): BuyingSignal[] => {
    const sentences = splitSentences(prospect.raw_dossier);
    const rules: Array<{
      category: BuyingSignal['category'];
      regex: RegExp;
      strength: BuyingSignal['strength'];
      title: string;
    }> = [
      {
        category: 'Compliance & Audit',
        regex: /\b(ISO\s*\d+|OSHA|FDA|FSMA|audit|citation|LOTO|lockout|compliance|surveillance|traceability)\b/i,
        strength: 'High',
        title: 'Active audit or regulatory compliance pressure',
      },
      {
        category: 'Hiring & Expansion',
        regex: /\b(acquir|hiring|posting\s+\d+\s+open|expanded|expanding|new\s+branch|sq\s*ft|service\s+vans|seeking\s+an)\b/i,
        strength: 'High',
        title: 'Active hiring, acquisition, or footprint expansion',
      },
      {
        category: 'Operational Friction',
        regex: /\b(Excel|spreadsheet|paper|clipboard|three-ring|dead\s+zones|poor\s+LTE|no\s+cell|block\s+Wi-Fi|penalties|missed|repeat\s+truck|slow\s+down\s+billing|headache)\b/i,
        strength: 'High',
        title: 'Manual workflow or offline-connectivity bottleneck',
      },
      {
        category: 'Leadership Change',
        regex: /\b(appointed|new\s+VP|newly\s+promoted|took\s+over|modernization\s+initiative)\b/i,
        strength: 'Medium',
        title: 'New operational leader driving modernization',
      },
      {
        category: 'Budget & Funding',
        regex: /\b(grant|funding|series\s+[A-D]|2026\s+.*priority|initiative|budget)\b/i,
        strength: 'Medium',
        title: 'Dedicated budget priority or funded program',
      },
      {
        category: 'Technology Shift',
        regex: /\b(digitize|digital|automate|modernize|replace\s+legacy|standardize)\b/i,
        strength: 'Medium',
        title: 'Explicit intent to replace legacy tools',
      },
    ];

    const signals: BuyingSignal[] = [];
    for (const rule of rules) {
      const matchedSentence = sentences.find((s) => rule.regex.test(s));
      if (matchedSentence) {
        signals.push({
          category: rule.category,
          strength: rule.strength,
          title: rule.title,
          evidence: matchedSentence.replace(/^[-•]\s*/, ''),
        });
      }
    }

    if (signals.length === 0) {
      signals.push({
        category: 'Operational Friction',
        strength: 'Low',
        title: 'No strong product-specific trigger detected in local dossier',
        evidence:
          sentences[0] ||
          `Stored notes for ${prospect.company_name} show minimal overlap with ${product.name} triggers.`,
      });
    }

    return signals;
  };

  const res = await runWithLocalExecution<{ signals: BuyingSignal[] }>({
    mode,
    workflow: 'Buying-Signal Classification',
    targetLabel: prospect.company_name,
    prompt,
    deterministicFn: () => ({ signals: deterministicFn() }),
    validateOllama: (raw) => ({
      signals: Array.isArray(raw.signals) && raw.signals.length > 0 ? raw.signals : deterministicFn(),
    }),
  });

  return { data: res.data.signals, engine: res.engine, durationMs: res.durationMs };
}

// ============================================================================
// WORKFLOW 5: PROBLEM STATEMENT GENERATION
// ============================================================================
export async function generateProblemStatement(
  product: Product,
  prospect: Prospect,
  signals: BuyingSignal[],
  mode: ExecutionMode
): Promise<{ data: string; engine: string; durationMs: number }> {
  const signalText = signals.map((s) => `- [${s.strength}] ${s.title}: ${s.evidence}`).join('\n');

  const prompt = `You are a local B2B account executive. Write a concise, grounded 2-3 sentence problem statement explaining the specific operational problem ${prospect.company_name} faces that ${product.name} solves. Avoid fluff and cite concrete facts from the dossier.
Return strict JSON: { "problem_statement": string }.

Product: ${product.name} — ${product.value_prop}
Prospect: ${prospect.company_name} (${prospect.headcount} employees, ${prospect.industry})
Contact: ${prospect.contact_name}, ${prospect.contact_role}
Detected Signals:
${signalText}
Dossier:
${prospect.raw_dossier}`;

  const deterministicFn = (): { problem_statement: string } => {
    const highSignals = signals.filter((s) => s.strength === 'High');
    const primaryEvidence = (highSignals[0] || signals[0])?.evidence || '';
    const secondaryEvidence = (highSignals[1] || signals[1])?.evidence || '';

    if (highSignals.length === 0) {
      return {
        problem_statement: `Based on locally archived records, ${prospect.company_name} (${prospect.industry}, ${prospect.headcount} employees) shows limited operational friction tied to ${product.name}. Recommend deprioritizing active outbound unless new field or compliance triggers emerge.`,
      };
    }

    return {
      problem_statement: `As a ${prospect.headcount}-person ${prospect.industry} operator, ${prospect.company_name} is absorbing acute workflow friction: ${primaryEvidence}${secondaryEvidence ? ` Compounding this, ${secondaryEvidence.charAt(0).toLowerCase()}${secondaryEvidence.slice(1)}` : ''} Without an offline-ready platform like ${product.name}, ${prospect.contact_role} ${prospect.contact_name} risks avoidable SLA or audit exposure as volume scales.`,
    };
  };

  const res = await runWithLocalExecution<{ problem_statement: string }>({
    mode,
    workflow: 'Problem Statement Generation',
    targetLabel: prospect.company_name,
    prompt,
    deterministicFn,
    validateOllama: (raw) => ({
      problem_statement: raw.problem_statement || deterministicFn().problem_statement,
    }),
  });

  return { data: res.data.problem_statement, engine: res.engine, durationMs: res.durationMs };
}

// ============================================================================
// WORKFLOW 7: PROSPECT SCORING & PRIORITIZATION
// ============================================================================
export async function scoreProspect(
  product: Product,
  prospect: Prospect,
  research: ProspectResearch | null,
  signals: BuyingSignal[],
  mode: ExecutionMode
): Promise<{ data: ScoreBreakdown; engine: string; durationMs: number }> {
  const weights = product.icp?.scoring_weights || {
    industry_fit: 25,
    size_fit: 15,
    signal_strength: 35,
    semantic_alignment: 25,
  };

  // Compute deterministic local vector & criteria score first (always grounded in SQLite data)
  const computeDeterministicScore = (): ScoreBreakdown => {
    const icpText = product.icp
      ? `${product.icp.target_industries.join(' ')} ${product.icp.search_keywords.join(' ')} ${product.target_notes}`
      : `${product.category} ${product.target_notes}`;

    // Check disqualifiers
    const isAgencyOrNonFit =
      /\b(creative agency|brand identity|e-commerce themes|no field crews|software-only)\b/i.test(
        `${prospect.industry} ${prospect.raw_dossier}`
      );

    // 1. Industry Fit (0..weights.industry_fit)
    const indSim = cosineSimilarity(prospect.industry, icpText);
    const industryFit = isAgencyOrNonFit
      ? 3
      : Math.min(weights.industry_fit, Math.round(weights.industry_fit * Math.min(1, indSim * 3.1 + 0.35)));

    // 2. Size Fit (0..weights.size_fit)
    let sizeFit = Math.round(weights.size_fit * 0.5);
    if (prospect.headcount >= 40 && prospect.headcount <= 900) {
      sizeFit = weights.size_fit;
    } else if (prospect.headcount < 25) {
      sizeFit = Math.round(weights.size_fit * 0.15);
    }

    // 3. Signal Strength (0..weights.signal_strength)
    const highCount = signals.filter((s) => s.strength === 'High').length;
    const medCount = signals.filter((s) => s.strength === 'Medium').length;
    const rawSignalRatio = Math.min(1, highCount * 0.35 + medCount * 0.18);
    const signalStrength = isAgencyOrNonFit
      ? 2
      : Math.round(weights.signal_strength * rawSignalRatio);

    // 4. Semantic Alignment (0..weights.semantic_alignment)
    const semScore =
      research?.semantic_similarity ??
      Math.min(0.95, cosineSimilarity(prospect.raw_dossier, `${product.summary} ${product.value_prop} ${icpText}`) * 2.2);
    const semanticAlignment = isAgencyOrNonFit
      ? 4
      : Math.min(weights.semantic_alignment, Math.round(weights.semantic_alignment * Math.min(1, semScore + 0.12)));

    const total = Math.max(5, Math.min(99, industryFit + sizeFit + signalStrength + semanticAlignment));
    const priorityTier: ScoreBreakdown['priority_tier'] =
      total >= 75 ? 'Priority A' : total >= 48 ? 'Priority B' : 'Nurture';

    const rationale =
      priorityTier === 'Priority A'
        ? `High-priority target for ${product.name}: ${highCount} strong buying signals, ideal headcount (${prospect.headcount}), and tight industry/semantic alignment.`
        : priorityTier === 'Priority B'
          ? `Qualified mid-tier fit for ${product.name}: solid operational context (${prospect.industry}), worth targeted consultative outreach.`
          : `Low priority / disqualify candidate for ${product.name}: limited industry overlap and weak product-specific triggers.`;

    return {
      industry_fit: industryFit,
      size_fit: sizeFit,
      signal_strength: signalStrength,
      semantic_alignment: semanticAlignment,
      total,
      priority_tier: priorityTier,
      rationale,
    };
  };

  const baseline = computeDeterministicScore();
  const prompt = `You are a local B2B lead scoring engine. Review the baseline local embedding score and dossier, and return strict JSON:
{ "industry_fit": number, "size_fit": number, "signal_strength": number, "semantic_alignment": number, "total": number, "priority_tier": "Priority A" | "Priority B" | "Nurture", "rationale": string }.
Keep each component within its max weight: industry_fit <= ${weights.industry_fit}, size_fit <= ${weights.size_fit}, signal_strength <= ${weights.signal_strength}, semantic_alignment <= ${weights.semantic_alignment}.

Product: ${product.name} (${product.category})
Prospect: ${prospect.company_name} (${prospect.industry}, ${prospect.headcount} employees)
Baseline Local Vector Score: ${JSON.stringify(baseline)}
Signals: ${signals.map((s) => `${s.strength}: ${s.title}`).join('; ')}`;

  return runWithLocalExecution({
    mode,
    workflow: 'Prospect Scoring & Prioritization',
    targetLabel: prospect.company_name,
    prompt,
    deterministicFn: () => baseline,
    validateOllama: (raw) => {
      const ind = typeof raw.industry_fit === 'number' ? Math.min(weights.industry_fit, Math.max(0, Math.round(raw.industry_fit))) : baseline.industry_fit;
      const sz = typeof raw.size_fit === 'number' ? Math.min(weights.size_fit, Math.max(0, Math.round(raw.size_fit))) : baseline.size_fit;
      const sig = typeof raw.signal_strength === 'number' ? Math.min(weights.signal_strength, Math.max(0, Math.round(raw.signal_strength))) : baseline.signal_strength;
      const sem = typeof raw.semantic_alignment === 'number' ? Math.min(weights.semantic_alignment, Math.max(0, Math.round(raw.semantic_alignment))) : baseline.semantic_alignment;
      const total = Math.max(0, Math.min(100, ind + sz + sig + sem));
      const tier: ScoreBreakdown['priority_tier'] =
        total >= 75 ? 'Priority A' : total >= 48 ? 'Priority B' : 'Nurture';
      return {
        industry_fit: ind,
        size_fit: sz,
        signal_strength: sig,
        semantic_alignment: sem,
        total,
        priority_tier: tier,
        rationale: raw.rationale || baseline.rationale,
      };
    },
  });
}

// ============================================================================
// WORKFLOW 6: PERSONALISED EMAIL GENERATION
// ============================================================================
export async function generatePersonalisedEmail(
  company: CompanyProfile,
  product: Product,
  prospect: Prospect,
  tone: OutreachDraft['tone'],
  mode: ExecutionMode
): Promise<{ data: { subject: string; body: string }; engine: string; durationMs: number }> {
  const topSignal = prospect.buying_signals[0];
  const prompt = `You are a thoughtful human B2B account executive at ${company.name} selling ${product.name}.
Write a concise, human-sounding cold outreach email (under 140 words, no buzzwords, no "I hope this email finds you well") in a "${tone}" tone.
Return strict JSON: { "subject": string, "body": string }.

Recipient: ${prospect.contact_name}, ${prospect.contact_role} at ${prospect.company_name} (${prospect.location})
Product: ${product.name} — ${product.value_prop}
Detected Signal: ${topSignal ? `${topSignal.title} (${topSignal.evidence})` : 'Operational scaling'}
Problem Statement: ${prospect.problem_statement || 'Manual operational workflows creating avoidable risk.'}`;

  const deterministicFn = (): { subject: string; body: string } => {
    const firstName = prospect.contact_name.split(' ')[0] || 'there';
    const evidenceLine =
      topSignal?.evidence ||
      `your ${prospect.industry.toLowerCase()} operations across ${prospect.location || 'your sites'}`;

    const shortTrigger =
      evidenceLine.length > 145 ? `${evidenceLine.slice(0, 142).trim()}...` : evidenceLine;

    if (tone === 'Brief Executive') {
      return {
        subject: `${prospect.company_name} + ${product.name}`,
        body: `Hi ${firstName},\n\nNoticed a detail on ${prospect.company_name}: ${shortTrigger}\n\n${product.name} helps ${prospect.industry.toLowerCase()} teams solve that directly — ${product.value_prop.charAt(0).toLowerCase()}${product.value_prop.slice(1)}\n\nOpen to a 12-minute walkthrough next week to see if it fits your current setup?\n\nBest,\nSales Team · ${company.name}`,
      };
    }

    if (tone === 'Technical Peer') {
      return {
        subject: `Offline workflow architecture for ${prospect.company_name}`,
        body: `Hi ${firstName},\n\nLooking through operational notes on ${prospect.company_name}, one point stood out: ${shortTrigger}\n\nMost cloud-only tools break down when frontline teams hit dead zones or have to reconcile manual spreadsheets afterward. We built ${product.name} offline-first so field data syncs cleanly without changing your core ERP.\n\nHappy to share a short technical overview or walk through how comparable ${prospect.headcount}-person teams deploy it.\n\nRegards,\n${company.name}`,
      };
    }

    return {
      subject: `Quick question on ${prospect.company_name}'s ${product.category.toLowerCase()}`,
      body: `Hi ${firstName},\n\nI was reading up on ${prospect.company_name} and saw that ${shortTrigger.charAt(0).toLowerCase()}${shortTrigger.slice(1)}\n\nWhen we speak with other ${prospect.contact_role}s at ~${prospect.headcount}-person ${prospect.industry.toLowerCase()} teams, that exact stage is where manual tracking starts creating avoidable delays. ${product.name} was built specifically for this: ${product.value_prop.charAt(0).toLowerCase()}${product.value_prop.slice(1)}\n\nWould it make sense to compare notes for 15 minutes next Tuesday or Thursday?\n\nBest,\n${company.name}`,
    };
  };

  return runWithLocalExecution({
    mode,
    workflow: 'Personalised Email Generation',
    targetLabel: `${prospect.company_name} (${tone})`,
    prompt,
    deterministicFn,
    validateOllama: (raw) => {
      const fb = deterministicFn();
      return {
        subject: raw.subject || fb.subject,
        body: raw.body || fb.body,
      };
    },
  });
}

// ============================================================================
// WORKFLOW 8: REPLY CLASSIFICATION
// ============================================================================
export async function classifyConversationReply(
  product: Product,
  thread: ConversationThread,
  mode: ExecutionMode
): Promise<{ data: ReplyClassification; engine: string; durationMs: number }> {
  const prompt = `You are a local B2B sales reply classifier for ${product.name}.
Classify the prospect's reply and draft a helpful next-step response.
Return strict JSON:
{
  "intent": "Interested — Meeting Request" | "Objection — Timing" | "Objection — Budget or Incumbent" | "Referral to Colleague" | "Question — Needs Details" | "Not Interested / Unsubscribe",
  "sentiment": "Positive" | "Neutral" | "Cautious" | "Negative",
  "confidence": number (0 to 100),
  "key_takeaway": string,
  "recommended_action": string,
  "suggested_reply": string
}

Prospect: ${thread.prospect_name} at ${thread.company_name}
Original Sent Message: ${thread.sent_message}
Prospect Reply: ${thread.reply_message}`;

  const deterministicFn = (): ReplyClassification => {
    const r = thread.reply_message;
    const firstName = thread.prospect_name.split(' ')[0] || 'there';

    if (/\b(remove\s+me|unsubscribe|stop\s+emailing|not\s+looking|no\s+thanks|take\s+me\s+off)\b/i.test(r)) {
      return {
        intent: 'Not Interested / Unsubscribe',
        sentiment: 'Negative',
        confidence: 96,
        key_takeaway: 'Prospect explicitly requested removal and confirmed an existing internal tool.',
        recommended_action: 'Suppress contact immediately in local SQLite CRM and send no further outreach.',
        suggested_reply: `Understood, ${firstName} — I have removed you from our outreach list right away. Wishing your team all the best.`,
      };
    }

    if (/\b(talk\s+to|reach\s+out\s+to|took\s+over|no\s+longer\s+run|cc['’]?d|forward|contact\s+[A-Z][a-z]+)\b/i.test(r)) {
      const emailMatch = r.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      return {
        intent: 'Referral to Colleague',
        sentiment: 'Positive',
        confidence: 93,
        key_takeaway: `Prospect referred us to the active decision-maker${emailMatch ? ` (${emailMatch[0]})` : ''}.`,
        recommended_action: `Create a new prospect entry for the referred contact${emailMatch ? ` (${emailMatch[0]})` : ''} and reference ${thread.prospect_name}'s introduction.`,
        suggested_reply: `Thanks so much for pointing me in the right direction, ${firstName} — I will reach out directly and mention you suggested connecting. Best of luck with the advisory transition.`,
      };
    }

    if (/\b(send\s+over.*times|thursday|tuesday|calendar|walkthrough|demo|join\s+as\s+well|let['’]?s\s+talk|interested)\b/i.test(r)) {
      return {
        intent: 'Interested — Meeting Request',
        sentiment: 'Positive',
        confidence: 94,
        key_takeaway: `${thread.prospect_name} confirmed active pain and requested meeting times with a colleague joining.`,
        recommended_action: 'Send two specific time slots immediately and prepare a tailored product demo.',
        suggested_reply: `Sounds great, ${firstName} — happy to have your team lead join as well. Does Thursday at 1:30 PM or 3:30 PM local time work? I'll keep it focused specifically on ${product.name} handling your workflow scenario.`,
      };
    }

    if (/\b(two\s+quick\s+questions|does\s+.*run|how\s+do\s+you\s+price|pricing|before\s+we\s+put\s+time)\b/i.test(r)) {
      return {
        intent: 'Question — Needs Details',
        sentiment: 'Cautious',
        confidence: 89,
        key_takeaway: 'Prospect is engaged but requires clear answers on offline architecture and transparent pricing before booking.',
        recommended_action: 'Answer each technical and pricing question directly in plain language before proposing a brief call.',
        suggested_reply: `Good questions, ${firstName}:\n\n1. Yes — ${product.name} operates completely offline on local devices and syncs automatically once back in range.\n2. Pricing is straightforward: ${product.pricing_model} with no per-auditor seat surprises.\n\nHappy to share a 2-page architecture sheet or walk through it in 15 minutes next week.`,
      };
    }

    if (/\b(locked\s+into|until\s+[A-Z][a-z]+|circle\s+back|Q[1-4]|renewal|buried\s+in|not\s+right\s+now|later\s+this\s+year)\b/i.test(r)) {
      return {
        intent: 'Objection — Timing',
        sentiment: 'Neutral',
        confidence: 91,
        key_takeaway: 'Confirmed pain fit, but bound by incumbent contract timing and peak seasonal workload.',
        recommended_action: 'Set a local follow-up reminder 60 days prior to their renewal window and avoid pushing for a premature demo.',
        suggested_reply: `Completely fair, ${firstName} — summer peak is the worst time to switch core systems. I'll make a note to check back ahead of your Q3 renewal window with zero pressure in the meantime.`,
      };
    }

    return {
      intent: 'Objection — Budget or Incumbent',
      sentiment: 'Cautious',
      confidence: 82,
      key_takeaway: 'Prospect expressed caution around switching cost, budget, or current toolset.',
      recommended_action: 'Share a concise ROI comparison focused on measurable time/penalty savings.',
      suggested_reply: `Thanks for the candid reply, ${firstName}. Teams usually keep their current setup until hidden overtime or audit costs pile up — happy to send a brief 1-page cost comparison for whenever it becomes relevant.`,
    };
  };

  return runWithLocalExecution({
    mode,
    workflow: 'Reply Classification',
    targetLabel: `${thread.prospect_name} (${thread.company_name})`,
    prompt,
    deterministicFn,
    validateOllama: (raw) => {
      const fb = deterministicFn();
      return {
        intent: raw.intent || fb.intent,
        sentiment: raw.sentiment || fb.sentiment,
        confidence: typeof raw.confidence === 'number' ? Math.max(1, Math.min(100, Math.round(raw.confidence))) : fb.confidence,
        key_takeaway: raw.key_takeaway || fb.key_takeaway,
        recommended_action: raw.recommended_action || fb.recommended_action,
        suggested_reply: raw.suggested_reply || fb.suggested_reply,
      };
    },
  });
}
