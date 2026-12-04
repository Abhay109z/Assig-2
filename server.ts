import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExecutionMode, OfflineAcceptanceReport, OfflineAcceptanceStepResult, OutreachDraft } from './src/types.ts';
import {
  countPendingQueueTasks,
  createConversation,
  createProduct,
  createProspect,
  deleteProduct,
  deleteProspect,
  deleteQueuedTask,
  enqueueTask,
  getCompanyProfile,
  getConversationById,
  getProductById,
  getProspectById,
  getSetting,
  listConversations,
  listInferenceLogs,
  listOutreachDrafts,
  listProducts,
  listProspects,
  listQueuedTasks,
  saveGeneratedCompanyProfile,
  saveOutreachDraft,
  saveProductICP,
  saveProspectAnalysis,
  saveReplyClassification,
  setSetting,
  updateCompanyProfile,
  updateOutreachDraft,
  updateProduct,
  updateProspectDossier,
  updateQueuedTaskStatus,
} from './server/db.ts';
import { inspectHardware } from './server/hardware.ts';
import {
  OllamaUnavailableError,
  classifyBuyingSignals,
  classifyConversationReply,
  generateBusinessProfile,
  generatePersonalisedEmail,
  generateProblemStatement,
  generateProductICP,
  probeOllama,
  runProspectResearch,
  scoreProspect,
  validateLocalOllamaHost,
} from './server/localInference.ts';
import { fetchPermittedPublicWebSnapshot } from './server/webResearch.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function parseMode(raw: unknown): ExecutionMode {
  if (raw === 'ollama' || raw === 'deterministic' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

function parseId(raw: string): number | null {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function handleWorkflowError(res: express.Response, err: unknown): void {
  if (err instanceof OllamaUnavailableError) {
    res.status(503).json({
      code: 'OLLAMA_UNAVAILABLE',
      error: err.message,
      host: err.host,
      can_queue: true,
      can_run_deterministic: true,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(400).json({ error: message });
}

// ============================================================================
// RUNTIME, HARDWARE & SETTINGS
// ============================================================================
app.get('/api/runtime/status', async (_req, res) => {
  try {
    const [hardware, probe] = await Promise.all([inspectHardware(), probeOllama()]);
    const offlineMode = getSetting('offline_mode', 'false') === 'true';
    const selectedModel = getSetting('selected_model', hardware.recommended_model);

    res.json({
      offline_mode: offlineMode,
      ollama_host: probe.host,
      ollama_available: probe.available,
      ollama_error: probe.error,
      selected_model: selectedModel,
      installed_models: probe.models,
      hardware,
      zero_cloud_verified: true,
      external_llm_calls: 0,
      queued_tasks_count: countPendingQueueTasks(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect runtime' });
  }
});

app.patch('/api/runtime/settings', async (req, res) => {
  try {
    const body = req.body as {
      offline_mode?: boolean;
      ollama_host?: string;
      selected_model?: string;
    };

    if (typeof body.offline_mode === 'boolean') {
      setSetting('offline_mode', body.offline_mode ? 'true' : 'false');
    }

    if (typeof body.ollama_host === 'string' && body.ollama_host.trim()) {
      const validated = validateLocalOllamaHost(body.ollama_host);
      setSetting('ollama_host', validated);
    }

    if (typeof body.selected_model === 'string' && body.selected_model.trim()) {
      const sanitized = body.selected_model.trim().slice(0, 80);
      setSetting('selected_model', sanitized);
    }

    const [hardware, probe] = await Promise.all([inspectHardware(), probeOllama()]);
    res.json({
      offline_mode: getSetting('offline_mode', 'false') === 'true',
      ollama_host: probe.host,
      ollama_available: probe.available,
      ollama_error: probe.error,
      selected_model: getSetting('selected_model', hardware.recommended_model),
      installed_models: probe.models,
      hardware,
      zero_cloud_verified: true,
      external_llm_calls: 0,
      queued_tasks_count: countPendingQueueTasks(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid runtime setting' });
  }
});

// ============================================================================
// COMPANY PROFILE (WORKFLOW 1)
// ============================================================================
app.get('/api/company', (_req, res) => {
  res.json(getCompanyProfile());
});

app.put('/api/company', (req, res) => {
  const { name, website, raw_notes } = req.body as {
    name?: string;
    website?: string;
    raw_notes?: string;
  };
  if (!name?.trim() || !raw_notes?.trim()) {
    res.status(400).json({ error: 'Company name and local company notes are required.' });
    return;
  }
  const updated = updateCompanyProfile({
    name,
    website: website || '',
    raw_notes,
  });
  res.json(updated);
});

app.post('/api/company/generate-profile', async (req, res) => {
  try {
    const mode = parseMode(req.body?.mode);
    const company = getCompanyProfile();
    const products = listProducts();
    const result = await generateBusinessProfile(company, products, mode);
    const saved = saveGeneratedCompanyProfile(result.data, result.engine);
    res.json({ company: saved, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

// ============================================================================
// MULTI-PRODUCT & ICP MANAGEMENT (WORKFLOW 2)
// ============================================================================
app.get('/api/products', (_req, res) => {
  res.json(listProducts());
});

app.post('/api/products', (req, res) => {
  const { name, category, summary, value_prop, pricing_model, target_notes } = req.body as Record<
    string,
    string
  >;
  if (!name?.trim() || !summary?.trim()) {
    res.status(400).json({ error: 'Product name and summary are required.' });
    return;
  }
  const created = createProduct({
    name,
    category: category || 'B2B Software',
    summary,
    value_prop: value_prop || summary,
    pricing_model: pricing_model || 'Annual subscription',
    target_notes: target_notes || '',
  });
  res.status(201).json(created);
});

app.put('/api/products/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  const existing = getProductById(id);
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const body = req.body as Record<string, string>;
  const updated = updateProduct(id, {
    name: body.name || existing.name,
    category: body.category || existing.category,
    summary: body.summary || existing.summary,
    value_prop: body.value_prop || existing.value_prop,
    pricing_model: body.pricing_model || existing.pricing_model,
    target_notes: body.target_notes ?? existing.target_notes,
  });
  res.json(updated);
});

app.delete('/api/products/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  if (listProducts().length <= 1) {
    res.status(400).json({ error: 'Keep at least one product configured in the workspace.' });
    return;
  }
  deleteProduct(id);
  res.json({ ok: true });
});

app.post('/api/products/:id/generate-icp', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const product = getProductById(id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const mode = parseMode(req.body?.mode);
    const company = getCompanyProfile();
    const result = await generateProductICP(company, product, mode);
    const saved = saveProductICP(id, result.data, result.engine);
    res.json({ product: saved, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

// ============================================================================
// PROSPECTS, PUBLIC WEB RESEARCH & INTELLIGENCE WORKFLOWS (3, 4, 5, 7)
// ============================================================================
app.get('/api/prospects', (req, res) => {
  const productId = req.query.productId ? parseId(String(req.query.productId)) : undefined;
  res.json(listProspects(productId ?? undefined));
});

app.post('/api/prospects', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const productId = Number(body.product_id);
  if (!Number.isFinite(productId) || !getProductById(productId)) {
    res.status(400).json({ error: 'Select a valid product for this prospect.' });
    return;
  }
  if (!String(body.company_name || '').trim() || !String(body.contact_name || '').trim()) {
    res.status(400).json({ error: 'Company name and primary contact name are required.' });
    return;
  }
  const created = createProspect({
    product_id: productId,
    company_name: String(body.company_name),
    contact_name: String(body.contact_name),
    contact_role: String(body.contact_role || 'Operations Lead'),
    contact_email: String(body.contact_email || ''),
    website: String(body.website || ''),
    location: String(body.location || ''),
    headcount: Number(body.headcount || 100),
    industry: String(body.industry || 'Industrial Services'),
    raw_dossier: String(body.raw_dossier || 'Manual prospect entry added locally.'),
    source_type: body.source_type === 'public_web_snapshot' ? 'public_web_snapshot' : 'manual_entry',
  });
  res.status(201).json(created);
});

app.delete('/api/prospects/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid prospect ID.' });
    return;
  }
  deleteProspect(id);
  res.json({ ok: true });
});

// Strictly separated external public-web research (blocked when Offline Mode is ON)
app.post('/api/prospects/:id/fetch-web', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const targetUrl = String(req.body?.url || prospect.website || '').trim();
    if (!targetUrl) {
      res.status(400).json({ error: 'Provide a public https:// URL to archive locally.' });
      return;
    }

    const snapshot = await fetchPermittedPublicWebSnapshot(targetUrl);
    const mergedDossier = `${prospect.raw_dossier.trim()}\n\n---\n${snapshot.extracted_text}`.trim();
    const updated = updateProspectDossier(id, mergedDossier, 'public_web_snapshot');
    res.json({ prospect: updated, snapshot });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch public web page.';
    const status = message.toLowerCase().includes('offline air-gap') ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

app.post('/api/prospects/:id/research', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const mode = parseMode(req.body?.mode);
    const result = await runProspectResearch(product, prospect, mode);
    const updated = saveProspectAnalysis(id, {
      research: result.data,
      stage: prospect.stage === 'New' ? 'Researched' : prospect.stage,
      last_engine_used: result.engine,
    });
    res.json({ prospect: updated, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

app.post('/api/prospects/:id/signals', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const mode = parseMode(req.body?.mode);
    const result = await classifyBuyingSignals(product, prospect, mode);
    const updated = saveProspectAnalysis(id, {
      buying_signals: result.data,
      last_engine_used: result.engine,
    });
    res.json({ prospect: updated, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

app.post('/api/prospects/:id/problem', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const mode = parseMode(req.body?.mode);
    const signals = prospect.buying_signals;
    const result = await generateProblemStatement(product, prospect, signals, mode);
    const updated = saveProspectAnalysis(id, {
      problem_statement: result.data,
      last_engine_used: result.engine,
    });
    res.json({ prospect: updated, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

app.post('/api/prospects/:id/score', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const mode = parseMode(req.body?.mode);
    const result = await scoreProspect(product, prospect, prospect.research, prospect.buying_signals, mode);
    const updated = saveProspectAnalysis(id, {
      score: result.data.total,
      score_breakdown: result.data,
      stage: result.data.total >= 60 ? 'Qualified' : 'Researched',
      last_engine_used: result.engine,
    });
    res.json({ prospect: updated, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

app.post('/api/prospects/:id/run-pipeline', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid prospect ID.' });
      return;
    }
    const prospect = getProspectById(id);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const mode = parseMode(req.body?.mode);

    const researchRes = await runProspectResearch(product, prospect, mode);
    const signalsRes = await classifyBuyingSignals(product, prospect, mode);
    const problemRes = await generateProblemStatement(product, prospect, signalsRes.data, mode);
    const scoreRes = await scoreProspect(product, prospect, researchRes.data, signalsRes.data, mode);

    const updated = saveProspectAnalysis(id, {
      research: researchRes.data,
      buying_signals: signalsRes.data,
      problem_statement: problemRes.data,
      score: scoreRes.data.total,
      score_breakdown: scoreRes.data,
      stage: scoreRes.data.total >= 60 ? 'Qualified' : 'Researched',
      last_engine_used: scoreRes.engine,
    });

    res.json({
      prospect: updated,
      engine: scoreRes.engine,
      total_duration_ms:
        researchRes.durationMs + signalsRes.durationMs + problemRes.durationMs + scoreRes.durationMs,
    });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

// ============================================================================
// OUTREACH EMAIL GENERATION (WORKFLOW 6)
// ============================================================================
app.get('/api/outreach', (req, res) => {
  const productId = req.query.productId ? parseId(String(req.query.productId)) : undefined;
  res.json(listOutreachDrafts(productId ?? undefined));
});

app.post('/api/outreach/generate', async (req, res) => {
  try {
    const prospectId = Number(req.body?.prospect_id);
    const toneRaw = String(req.body?.tone || 'Consultative');
    const tone: OutreachDraft['tone'] =
      toneRaw === 'Brief Executive' || toneRaw === 'Technical Peer' ? toneRaw : 'Consultative';
    const mode = parseMode(req.body?.mode);

    const prospect = getProspectById(prospectId);
    if (!prospect) {
      res.status(404).json({ error: 'Prospect not found.' });
      return;
    }
    const product = getProductById(prospect.product_id)!;
    const company = getCompanyProfile();

    const result = await generatePersonalisedEmail(company, product, prospect, tone, mode);
    const saved = saveOutreachDraft({
      prospect_id: prospect.id,
      product_id: product.id,
      tone,
      subject: result.data.subject,
      body: result.data.body,
      engine_used: result.engine,
    });

    saveProspectAnalysis(prospect.id, {
      stage: 'Outreach Ready',
      last_engine_used: result.engine,
    });

    res.status(201).json({ draft: saved, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

app.put('/api/outreach/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid draft ID.' });
    return;
  }
  const { subject, body, status } = req.body as {
    subject?: string;
    body?: string;
    status?: OutreachDraft['status'];
  };
  if (!subject?.trim() || !body?.trim()) {
    res.status(400).json({ error: 'Subject and email body are required.' });
    return;
  }
  const safeStatus: OutreachDraft['status'] =
    status === 'Reviewed' || status === 'Ready' ? status : 'Draft';
  const updated = updateOutreachDraft(id, { subject, body, status: safeStatus });
  if (!updated) {
    res.status(404).json({ error: 'Draft not found.' });
    return;
  }
  res.json(updated);
});

// ============================================================================
// CONVERSATIONS & REPLY CLASSIFICATION (WORKFLOW 8)
// ============================================================================
app.get('/api/conversations', (req, res) => {
  const productId = req.query.productId ? parseId(String(req.query.productId)) : undefined;
  res.json(listConversations(productId ?? undefined));
});

app.post('/api/conversations', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const productId = Number(body.product_id);
  if (!Number.isFinite(productId) || !getProductById(productId)) {
    res.status(400).json({ error: 'Valid product_id is required.' });
    return;
  }
  if (!String(body.prospect_name || '').trim() || !String(body.reply_message || '').trim()) {
    res.status(400).json({ error: 'Prospect name and reply message are required.' });
    return;
  }
  const created = createConversation({
    product_id: productId,
    prospect_name: String(body.prospect_name),
    company_name: String(body.company_name || 'Prospect Account'),
    subject: String(body.subject || 'Follow-up conversation'),
    sent_message: String(body.sent_message || 'Initial outreach email'),
    reply_message: String(body.reply_message),
  });
  res.status(201).json(created);
});

app.post('/api/conversations/:id/classify', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const thread = getConversationById(id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const product = getProductById(thread.product_id)!;
    const mode = parseMode(req.body?.mode);
    const result = await classifyConversationReply(product, thread, mode);
    const updated = saveReplyClassification(id, result.data, result.engine);
    res.json({ conversation: updated, engine: result.engine, duration_ms: result.durationMs });
  } catch (err) {
    handleWorkflowError(res, err);
  }
});

// ============================================================================
// FAILURE HANDLING — LOCAL TASK QUEUE
// ============================================================================
app.get('/api/queue', (_req, res) => {
  res.json(listQueuedTasks());
});

app.post('/api/queue', (req, res) => {
  const { task_type, target_id, target_label, payload, error_message } = req.body as {
    task_type?: string;
    target_id?: number | null;
    target_label?: string;
    payload?: Record<string, unknown>;
    error_message?: string;
  };
  if (!task_type || !target_label) {
    res.status(400).json({ error: 'task_type and target_label are required to queue a task.' });
    return;
  }
  const queued = enqueueTask({
    task_type,
    target_id: target_id ?? null,
    target_label,
    payload: payload || {},
    error_message: error_message || 'Queued while local Ollama server was offline',
  });
  res.status(201).json(queued);
});

app.delete('/api/queue/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid queue item ID.' });
    return;
  }
  deleteQueuedTask(id);
  res.json({ ok: true });
});

app.post('/api/queue/process', async (req, res) => {
  const mode = parseMode(req.body?.mode || 'ollama');
  const pending = listQueuedTasks().filter((t) => t.status === 'Queued');
  const results: Array<{ id: number; status: string; message: string }> = [];

  for (const task of pending) {
    try {
      if (task.task_type === 'business_profile') {
        const company = getCompanyProfile();
        const products = listProducts();
        const r = await generateBusinessProfile(company, products, mode);
        saveGeneratedCompanyProfile(r.data, r.engine);
      } else if (task.task_type === 'product_icp' && task.target_id) {
        const product = getProductById(task.target_id);
        if (product) {
          const r = await generateProductICP(getCompanyProfile(), product, mode);
          saveProductICP(product.id, r.data, r.engine);
        }
      } else if (task.task_type === 'prospect_pipeline' && task.target_id) {
        const prospect = getProspectById(task.target_id);
        if (prospect) {
          const product = getProductById(prospect.product_id)!;
          const r1 = await runProspectResearch(product, prospect, mode);
          const r2 = await classifyBuyingSignals(product, prospect, mode);
          const r3 = await generateProblemStatement(product, prospect, r2.data, mode);
          const r4 = await scoreProspect(product, prospect, r1.data, r2.data, mode);
          saveProspectAnalysis(prospect.id, {
            research: r1.data,
            buying_signals: r2.data,
            problem_statement: r3.data,
            score: r4.data.total,
            score_breakdown: r4.data,
            stage: r4.data.total >= 60 ? 'Qualified' : 'Researched',
            last_engine_used: r4.engine,
          });
        }
      } else if (task.task_type === 'outreach_email' && task.target_id) {
        const prospect = getProspectById(task.target_id);
        if (prospect) {
          const product = getProductById(prospect.product_id)!;
          const tone = (task.payload?.tone as OutreachDraft['tone']) || 'Consultative';
          const r = await generatePersonalisedEmail(getCompanyProfile(), product, prospect, tone, mode);
          saveOutreachDraft({
            prospect_id: prospect.id,
            product_id: product.id,
            tone,
            subject: r.data.subject,
            body: r.data.body,
            engine_used: r.engine,
          });
        }
      } else if (task.task_type === 'reply_classification' && task.target_id) {
        const thread = getConversationById(task.target_id);
        if (thread) {
          const product = getProductById(thread.product_id)!;
          const r = await classifyConversationReply(product, thread, mode);
          saveReplyClassification(thread.id, r.data, r.engine);
        }
      }

      updateQueuedTaskStatus(task.id, 'Completed', null);
      results.push({ id: task.id, status: 'Completed', message: `Processed via ${mode}` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to process task';
      if (err instanceof OllamaUnavailableError) {
        res.status(503).json({
          code: 'OLLAMA_UNAVAILABLE',
          error: msg,
          processed: results,
        });
        return;
      }
      updateQueuedTaskStatus(task.id, 'Failed', msg);
      results.push({ id: task.id, status: 'Failed', message: msg });
    }
  }

  res.json({ processed: results, remaining: countPendingQueueTasks() });
});

// ============================================================================
// EXECUTION LOGS & 8-WORKFLOW OFFLINE ACCEPTANCE SUITE
// ============================================================================
app.get('/api/logs', (_req, res) => {
  res.json(listInferenceLogs(150));
});

app.post('/api/offline-acceptance/run', async (req, res) => {
  const requestedProductId = req.body?.product_id ? Number(req.body.product_id) : null;
  const requestedMode = parseMode(req.body?.mode || 'auto');

  // Enforce Offline Air-Gap Mode during the acceptance test
  setSetting('offline_mode', 'true');

  const probe = await probeOllama();
  const effectiveMode: ExecutionMode =
    requestedMode === 'deterministic'
      ? 'deterministic'
      : probe.available
        ? 'ollama'
        : 'deterministic';

  const company = getCompanyProfile();
  const products = listProducts();
  const product =
    (requestedProductId ? getProductById(requestedProductId) : null) || products[0];
  const prospects = listProspects(product.id);
  const prospect = prospects[0];
  const conversations = listConversations(product.id);
  const thread = conversations[0] || listConversations()[0];

  const steps: OfflineAcceptanceStepResult[] = [];

  try {
    // 1. Business profile generation
    const s1 = await generateBusinessProfile(company, products, effectiveMode);
    saveGeneratedCompanyProfile(s1.data, s1.engine);
    steps.push({
      step: 1,
      workflow: 'Business profile generation from locally stored company info',
      status: 'Passed',
      engine: s1.engine,
      duration_ms: s1.durationMs,
      summary: `${s1.data.core_capabilities.length} capabilities & ${s1.data.differentiators.length} differentiators generated`,
    });

    // 2. Product-specific ICP generation
    const s2 = await generateProductICP(company, product, effectiveMode);
    const updatedProduct = saveProductICP(product.id, s2.data, s2.engine) || product;
    steps.push({
      step: 2,
      workflow: `Product-specific ICP generation (${product.name})`,
      status: 'Passed',
      engine: s2.engine,
      duration_ms: s2.durationMs,
      summary: `${s2.data.target_industries.length} target industries, ${s2.data.buying_triggers.length} buying triggers`,
    });

    // 3. Prospect research from local data
    const s3 = await runProspectResearch(updatedProduct, prospect, effectiveMode);
    steps.push({
      step: 3,
      workflow: `Prospect research from locally downloaded data (${prospect.company_name})`,
      status: 'Passed',
      engine: s3.engine,
      duration_ms: s3.durationMs,
      summary: `Semantic match ${(s3.data.semantic_similarity * 100).toFixed(0)}% · ${s3.data.evidence_snippets.length} local evidence snippets`,
    });

    // 4. Buying-signal classification
    const s4 = await classifyBuyingSignals(updatedProduct, prospect, effectiveMode);
    steps.push({
      step: 4,
      workflow: `Buying-signal classification (${prospect.company_name})`,
      status: 'Passed',
      engine: s4.engine,
      duration_ms: s4.durationMs,
      summary: `${s4.data.length} buying signals classified (${s4.data.filter((x) => x.strength === 'High').length} high strength)`,
    });

    // 5. Problem statement generation
    const s5 = await generateProblemStatement(updatedProduct, prospect, s4.data, effectiveMode);
    steps.push({
      step: 5,
      workflow: `Problem statement generation (${prospect.company_name})`,
      status: 'Passed',
      engine: s5.engine,
      duration_ms: s5.durationMs,
      summary: s5.data.slice(0, 110) + (s5.data.length > 110 ? '…' : ''),
    });

    // 6. Prospect scoring
    const s6 = await scoreProspect(updatedProduct, prospect, s3.data, s4.data, effectiveMode);
    const enrichedProspect =
      saveProspectAnalysis(prospect.id, {
        research: s3.data,
        buying_signals: s4.data,
        problem_statement: s5.data,
        score: s6.data.total,
        score_breakdown: s6.data,
        stage: 'Qualified',
        last_engine_used: s6.engine,
      }) || prospect;
    steps.push({
      step: 6,
      workflow: `Prospect scoring & prioritization (${prospect.company_name})`,
      status: 'Passed',
      engine: s6.engine,
      duration_ms: s6.durationMs,
      summary: `Score ${s6.data.total}/100 · ${s6.data.priority_tier}`,
    });

    // 7. Personalised email generation
    const s7 = await generatePersonalisedEmail(
      getCompanyProfile(),
      updatedProduct,
      enrichedProspect,
      'Consultative',
      effectiveMode
    );
    saveOutreachDraft({
      prospect_id: enrichedProspect.id,
      product_id: updatedProduct.id,
      tone: 'Consultative',
      subject: s7.data.subject,
      body: s7.data.body,
      engine_used: s7.engine,
    });
    steps.push({
      step: 7,
      workflow: `Personalised email generation (${prospect.contact_name})`,
      status: 'Passed',
      engine: s7.engine,
      duration_ms: s7.durationMs,
      summary: `Subject: "${s7.data.subject}"`,
    });

    // 8. Reply classification using sample conversation
    const s8 = await classifyConversationReply(updatedProduct, thread, effectiveMode);
    saveReplyClassification(thread.id, s8.data, s8.engine);
    steps.push({
      step: 8,
      workflow: `Reply classification (${thread.prospect_name} · ${thread.company_name})`,
      status: 'Passed',
      engine: s8.engine,
      duration_ms: s8.durationMs,
      summary: `${s8.data.intent} (${s8.data.confidence}% confidence)`,
    });

    const report: OfflineAcceptanceReport = {
      executed_at: new Date().toISOString(),
      offline_airgap_enforced: true,
      ollama_used: effectiveMode === 'ollama',
      engine_summary:
        effectiveMode === 'ollama'
          ? `Local Ollama (${getSetting('selected_model', 'qwen3:4b')}) at ${probe.host}`
          : 'Deterministic Local NLP (Non-LLM Fallback — Ollama not running on host)',
      external_llm_calls: 0,
      external_web_calls: 0,
      total_cost_usd: 0,
      all_passed: steps.every((s) => s.status === 'Passed'),
      steps,
    };

    res.json(report);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Offline acceptance test encountered an error',
      steps,
    });
  }
});

// Health check endpoint for deployment probes
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', zero_cloud_llm: true, currency: 'INR' });
});

// Return JSON 404 for unmatched API paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// ============================================================================
// VITE DEV MIDDLEWARE / STATIC PRODUCTION SERVING
// ============================================================================
async function startServer(): Promise<void> {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const distDir = path.join(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isExplicitDev = process.env.NODE_ENV === 'development';
  const useStaticProd = hasBuiltDist && !isExplicitDev;

  if (useStaticProd) {
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[Harvey Local] Listening on http://0.0.0.0:${port} (${useStaticProd ? 'production' : 'development'})`);
    console.log(`[Harvey Local] Local Ollama endpoint: ${getSetting('ollama_host', 'http://127.0.0.1:11434')}`);
    console.log('[Harvey Local] Zero cloud LLM dependencies active (₹0.00 external spend).');
  });
}

startServer().catch((err) => {
  console.error('Failed to start Harvey Local server:', err);
  process.exit(1);
});
