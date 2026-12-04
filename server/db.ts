import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BuyingSignal,
  CompanyProfile,
  ConversationThread,
  GeneratedBusinessProfile,
  InferenceLog,
  OutreachDraft,
  Product,
  ProductICP,
  Prospect,
  ProspectResearch,
  QueuedTask,
  ReplyClassification,
  ScoreBreakdown,
} from '../src/types.ts';

function resolveWritableDbPath(): string {
  const preferred = path.resolve(process.cwd(), process.env.SQLITE_DB_PATH || './data/harvey_local.db');
  try {
    fs.mkdirSync(path.dirname(preferred), { recursive: true });
    fs.accessSync(path.dirname(preferred), fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'harvey-local', 'harvey_local.db');
    fs.mkdirSync(path.dirname(fallback), { recursive: true });
    return fallback;
  }
}

const DB_PATH = resolveWritableDbPath();

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      website TEXT NOT NULL DEFAULT '',
      raw_notes TEXT NOT NULL,
      generated_profile_json TEXT,
      engine_used TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      value_prop TEXT NOT NULL,
      pricing_model TEXT NOT NULL,
      target_notes TEXT NOT NULL,
      icp_json TEXT,
      icp_engine_used TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prospects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      company_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_role TEXT NOT NULL,
      contact_email TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      headcount INTEGER NOT NULL DEFAULT 50,
      industry TEXT NOT NULL DEFAULT '',
      raw_dossier TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'local_archive',
      research_json TEXT,
      buying_signals_json TEXT,
      problem_statement TEXT,
      score INTEGER,
      score_breakdown_json TEXT,
      stage TEXT NOT NULL DEFAULT 'New',
      last_engine_used TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS outreach_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prospect_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      tone TEXT NOT NULL DEFAULT 'Consultative',
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      engine_used TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prospect_id INTEGER,
      product_id INTEGER NOT NULL,
      prospect_name TEXT NOT NULL,
      company_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      sent_message TEXT NOT NULL,
      reply_message TEXT NOT NULL,
      classification_json TEXT,
      engine_used TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS inference_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_type TEXT NOT NULL,
      target_id INTEGER,
      target_label TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Queued',
      error_message TEXT,
      created_at TEXT NOT NULL,
      processed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS inference_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      workflow TEXT NOT NULL,
      target_label TEXT NOT NULL,
      engine TEXT NOT NULL,
      model TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      offline_mode INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      prompt_chars INTEGER NOT NULL DEFAULT 0,
      response_chars INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      prompt_preview TEXT NOT NULL DEFAULT '',
      output_preview TEXT NOT NULL DEFAULT ''
    );
  `);
}

function seedInitialData(): void {
  const now = new Date().toISOString();

  // Default settings
  const insertSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
  insertSetting.run('offline_mode', 'false');
  insertSetting.run('ollama_host', process.env.OLLAMA_HOST || 'http://127.0.0.1:11434');
  insertSetting.run('selected_model', process.env.OLLAMA_MODEL || 'qwen3:4b');

  // Seed company if empty
  const existingCompany = db.prepare('SELECT id FROM company_profile WHERE id = 1').get();
  if (!existingCompany) {
    db.prepare(
      `INSERT INTO company_profile (id, name, website, raw_notes, generated_profile_json, engine_used, updated_at)
       VALUES (1, ?, ?, ?, NULL, NULL, ?)`
    ).run(
      'Meridian Field Systems',
      'https://meridianfield.example',
      `Meridian Field Systems builds practical, offline-capable operations software for mid-market industrial service contractors, utilities, and regulated manufacturing plants across North America and Europe. Founded in 2021 by former field dispatchers and EHS auditors, the company has 44 employees and serves 110+ active accounts.

Key strengths:
- Zero cloud lock-in and full offline mobile sync for technicians in basements, substations, and rural plants.
- Average customer reduces missed SLA penalties by 34% within 90 days and trims audit preparation time from 3 weeks to 2 days.
- Native connectors to NetSuite, SAP Business One, and QuickBooks without six-month ERP consulting projects.
- Two distinct commercial products sold to separate buying committees: Meridian Dispatch (for VP of Operations / Field Service Directors) and Meridian Vault (for EHS Directors / Quality & ISO Compliance Managers).`,
      now
    );
  }

  // Seed products if empty
  const productCountRow = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number };
  if (productCountRow.cnt === 0) {
    const insertProduct = db.prepare(
      `INSERT INTO products (name, category, summary, value_prop, pricing_model, target_notes, icp_json, icp_engine_used, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
    );

    const p1 = insertProduct.run(
      'Meridian Dispatch',
      'Field Service & SLA Scheduling',
      'Route optimization, skill-based crew dispatch, and live SLA breach prevention for multi-region mechanical, HVAC, and electrical service teams.',
      'Cuts windshield time by 22%, eliminates paper work orders, and prevents commercial SLA penalty fees when scaling past 35 field technicians.',
      '₹3,999/technician/month billed annually (₹20L–₹72L ACV)',
      'Best fit for commercial HVAC, industrial refrigeration, elevator maintenance, and electrical service contractors with 40–450 employees operating across 2+ regional branches. Avoid residential solo handymen or software-only consultancies. Primary buyers: VP of Field Operations, Director of Service Delivery, COO.',
      now,
      now
    );

    const p2 = insertProduct.run(
      'Meridian Vault',
      'Offline Safety & ISO Audit Ledger',
      'Tamper-evident safety inspection checklists, lockout-tagout verification, and one-click ISO 9001 / OSHA audit binders that work with zero cell signal.',
      'Replaces binder checklists and scattered spreadsheets, reducing OSHA citation exposure and shrinking ISO recertification prep from 120 hours to under 8 hours.',
      '₹1,15,000/site/month tiered by facility count (₹27L–₹92L ACV)',
      'Best fit for precision manufacturers, food & beverage bottling plants, chemical blenders, and cold-storage logistics hubs with 80–900 employees facing OSHA, FDA, or ISO 9001/45001 audits. Primary buyers: EHS Director, VP of Quality Assurance, Plant Operations Manager.',
      now,
      now
    );

    const dispatchId = Number(p1.lastInsertRowid);
    const vaultId = Number(p2.lastInsertRowid);

    // Seed locally downloaded prospect dossiers for offline workflow testing
    const insertProspect = db.prepare(
      `INSERT INTO prospects (
        product_id, company_name, contact_name, contact_role, contact_email,
        website, location, headcount, industry, raw_dossier, source_type,
        stage, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local_archive', 'New', ?)`
    );

    // Product 1 (Meridian Dispatch) prospects
    insertProspect.run(
      dispatchId,
      'Northstar Mechanical & HVAC',
      'Hannah Kowalski',
      'VP of Field Operations',
      'h.kowalski@northstarmech.example',
      'https://northstarmech.example',
      'Columbus, OH',
      210,
      'Commercial HVAC & Mechanical Services',
      `Locally archived company snapshot (collected prior to offline session):
Northstar Mechanical operates 4 regional branches across Ohio, Indiana, and Kentucky with 135 commercial HVAC and chiller technicians servicing hospitals and data centers.
Recent press & hiring notices:
- Acquired Buckeye Refrigeration Service in Q3, adding 42 technicians and 180 hospital maintenance contracts.
- Currently posting 3 open roles for "Regional Dispatch Coordinator" mentioning manual Excel scheduling boards and overtime coordination headaches.
- Hospital SLA contracts specify 2-hour emergency response times with monetary penalties for missed windows.
- COO mentioned in a local trade podcast that legacy ServiceTrade spreadsheets and paper inspection forms slow down billing by 11 days after job completion.`,
      now
    );

    insertProspect.run(
      dispatchId,
      'Redwood Industrial Electric',
      'Devon Morales',
      'Director of Service Delivery',
      'dmorales@redwoodelectric.example',
      'https://redwoodelectric.example',
      'Sacramento, CA',
      115,
      'Industrial Electrical Contracting',
      `Locally archived company snapshot:
Redwood Industrial Electric maintains backup generators, switchgear, and solar microgrids for agricultural processing facilities and cold warehouses across Northern California.
Observed details from public job board & website:
- Expanded fleet from 48 to 74 service vans over the last 14 months following new utility reliability grants.
- Technicians routinely work in rural substations with poor LTE coverage, forcing crews to text photos back to the dispatch desk at the end of shifts.
- Seeking an Operations Analyst to "reduce repeat truck rolls and standardize preventive maintenance checklists across branches."`,
      now
    );

    insertProspect.run(
      dispatchId,
      'Cinderblock Digital Studio',
      'Liam Patel',
      'Managing Partner',
      'liam@cinderblockstudio.example',
      'https://cinderblockstudio.example',
      'Brooklyn, NY',
      18,
      'Digital Brand & Web Agency',
      `Locally archived company snapshot:
Cinderblock Digital Studio is an 18-person creative agency specializing in brand identity, e-commerce themes, and social media campaigns for consumer goods startups. Fully remote team using Figma, Notion, and Linear. No field crews, no physical equipment maintenance, and no commercial service SLAs.`,
      now
    );

    // Product 2 (Meridian Vault) prospects
    insertProspect.run(
      vaultId,
      'Great Lakes Precision Casting',
      'Marcus Lindqvist',
      'Director of EHS & Compliance',
      'mlindqvist@glcasting.example',
      'https://glcasting.example',
      'Milwaukee, WI',
      340,
      'Precision Metal Manufacturing',
      `Locally archived company snapshot:
Great Lakes Precision Casting runs 3 foundry and CNC machining plants producing aerospace and agricultural hydraulic housings.
Compliance & operational notes:
- Upcoming ISO 9001:2015 surveillance audit and ISO 45001 readiness review scheduled in 4 months.
- Recent OSHA inspection log highlighted incomplete paper lockout-tagout (LOTO) sign-off sheets on night shifts across Plant 2.
- Wi-Fi dead zones inside the furnace bays and foundry floor prevent cloud-only web apps from loading during walkdowns.
- Hiring an EHS Compliance Specialist to "digitize safety observations, automate corrective action tracking, and replace three-ring audit binders."`,
      now
    );

    insertProspect.run(
      vaultId,
      'Cascade Cold Chain Logistics',
      'Priya Subramanian',
      'VP of Quality Assurance',
      'priya.s@cascadecold.example',
      'https://cascadecold.example',
      'Tacoma, WA',
      265,
      'Cold-Storage Logistics & Food Distribution',
      `Locally archived company snapshot:
Cascade Cold Chain operates 5 temperature-controlled warehousing hubs handling frozen seafood and biologics shipments across the Pacific Northwest.
Operational signals:
- Expanding Tacoma Hub B by 90,000 sq ft this quarter with FDA FSMA traceability and cold-room sanitation log mandates.
- Supervisors currently record freezer temperature and ammonia-safety walkdowns on clipboards because steel insulated cold rooms block Wi-Fi and cellular signal.
- Preparing for two major grocery retailer supplier audits requiring instant retrieval of 12-month corrective action logs.`,
      now
    );

    insertProspect.run(
      vaultId,
      'Alderbrook Polymer Blenders',
      'Teresa Alvarez',
      'Plant Operations Manager',
      'talvarez@alderbrookpoly.example',
      'https://alderbrookpoly.example',
      'Houston, TX',
      145,
      'Specialty Chemical Blending',
      `Locally archived company snapshot:
Alderbrook Polymer Blenders operates a single specialty chemical blending facility serving coatings and adhesives buyers along the Gulf Coast.
Operational context:
- Recently appointed Teresa Alvarez as Plant Operations Manager following a corporate safety modernization initiative.
- Uses shared Excel workbooks on a plant file server for near-miss reporting and monthly PSM equipment checks.
- Noted on their careers page that digital shift-handover and audit trail modernization is a 2026 plant priority.`,
      now
    );

    // Seed sample conversations for Reply Classification workflow
    const insertConv = db.prepare(
      `INSERT INTO conversations (
        prospect_id, product_id, prospect_name, company_name, subject,
        sent_message, reply_message, classification_json, engine_used, created_at, updated_at
      ) VALUES (NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
    );

    insertConv.run(
      dispatchId,
      'Hannah Kowalski',
      'Northstar Mechanical & HVAC',
      'Cutting dispatch friction after the Buckeye acquisition',
      'Hi Hannah — saw Northstar brought 42 Buckeye Refrigeration techs onboard. When multi-branch HVAC teams absorb an acquisition, spreadsheet dispatch usually breaks around hospital SLA windows. Worth a 15-minute walkthrough of how Meridian Dispatch handles offline skill-based routing?',
      'Thanks for reaching out. Honestly, merging Buckeye’s dispatch board into ours has been our biggest headache this month — we missed two hospital response windows last week. Could you send over a couple times on Thursday afternoon? I’d like our Columbus dispatch lead to join as well.',
      now,
      now
    );

    insertConv.run(
      dispatchId,
      'Devon Morales',
      'Redwood Industrial Electric',
      'Offline field checklists for your Northern CA substation crews',
      'Hi Devon — noticed Redwood grew past 70 service vans while servicing rural substations. Curious how your team is handling work orders when crews lose cell signal?',
      'Appreciate the note. We definitely feel the rural connectivity pain, but we are locked into our current scheduling vendor until October and my team is buried in summer peak installs right now. Circle back in early Q3 before our renewal review.',
      now,
      now
    );

    insertConv.run(
      dispatchId,
      'Brent Holloway',
      'Tri-County Mechanical',
      'SLA tracking across your 3 Ohio branches',
      'Hi Brent — reaching out because multi-branch HVAC teams often lose 8–10 days of invoicing speed to paper work orders. Open to seeing how Meridian Dispatch compares?',
      'I’m actually moving into an advisory role next month and no longer run field dispatch day-to-day. You should talk to Carla Mendez (cmendez@tricountymech.example) — she just took over as Director of Field Service and is evaluating dispatch tools right now.',
      now,
      now
    );

    insertConv.run(
      vaultId,
      'Marcus Lindqvist',
      'Great Lakes Precision Casting',
      'Offline LOTO sign-offs before your ISO 9001 surveillance audit',
      'Hi Marcus — saw Great Lakes is gearing up for ISO 45001 readiness across three foundry sites. Since foundry bays usually kill Wi-Fi, how are night shifts logging lockout-tagout checks today?',
      'Interesting timing. Two quick questions before we put time on the calendar: does Meridian Vault run completely on local tablets without cloud connectivity inside steel bays, and how do you price per facility vs per auditor seat? We had budget pushback last year on an enterprise EHS suite.',
      now,
      now
    );

    insertConv.run(
      vaultId,
      'Greg Tannen',
      'Summit Packaging Corp',
      'Replacing paper OSHA audit binders',
      'Hi Greg — quick question on how Summit Packaging compiles corrective action logs ahead of annual safety audits.',
      'Please remove me from your list. We built an internal SharePoint tool last year and are not looking at external vendors.',
      now,
      now
    );
  }
}

initSchema();
seedInitialData();

// Migrate any previously seeded USD pricing strings to Indian Rupees (₹)
db.prepare(
  "UPDATE products SET pricing_model = '₹3,999/technician/month billed annually (₹20L–₹72L ACV)' WHERE pricing_model LIKE '$48/technician%'"
).run();
db.prepare(
  "UPDATE products SET pricing_model = '₹1,15,000/site/month tiered by facility count (₹27L–₹92L ACV)' WHERE pricing_model LIKE '$1,400/site%'"
).run();

// Helper parsers
function safeParseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// Settings helpers
export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

// Company Profile
export function getCompanyProfile(): CompanyProfile {
  const row = db.prepare('SELECT * FROM company_profile WHERE id = 1').get() as Record<string, unknown>;
  return {
    id: Number(row.id),
    name: String(row.name),
    website: String(row.website || ''),
    raw_notes: String(row.raw_notes || ''),
    generated_profile: safeParseJson<GeneratedBusinessProfile>(row.generated_profile_json),
    engine_used: row.engine_used ? String(row.engine_used) : null,
    updated_at: String(row.updated_at),
  };
}

export function updateCompanyProfile(data: {
  name: string;
  website: string;
  raw_notes: string;
}): CompanyProfile {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE company_profile SET name = ?, website = ?, raw_notes = ?, updated_at = ? WHERE id = 1'
  ).run(data.name.trim(), data.website.trim(), data.raw_notes.trim(), now);
  return getCompanyProfile();
}

export function saveGeneratedCompanyProfile(
  profile: GeneratedBusinessProfile,
  engineUsed: string
): CompanyProfile {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE company_profile SET generated_profile_json = ?, engine_used = ?, updated_at = ? WHERE id = 1'
  ).run(JSON.stringify(profile), engineUsed, now);
  return getCompanyProfile();
}

// Products
function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: Number(row.id),
    name: String(row.name),
    category: String(row.category),
    summary: String(row.summary),
    value_prop: String(row.value_prop),
    pricing_model: String(row.pricing_model),
    target_notes: String(row.target_notes),
    icp: safeParseJson<ProductICP>(row.icp_json),
    icp_engine_used: row.icp_engine_used ? String(row.icp_engine_used) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listProducts(): Product[] {
  const rows = db.prepare('SELECT * FROM products ORDER BY id ASC').all() as Record<string, unknown>[];
  return rows.map(mapProduct);
}

export function getProductById(id: number): Product | null {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapProduct(row) : null;
}

export function createProduct(input: {
  name: string;
  category: string;
  summary: string;
  value_prop: string;
  pricing_model: string;
  target_notes: string;
}): Product {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO products (name, category, summary, value_prop, pricing_model, target_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.name.trim(),
      input.category.trim(),
      input.summary.trim(),
      input.value_prop.trim(),
      input.pricing_model.trim(),
      input.target_notes.trim(),
      now,
      now
    );
  return getProductById(Number(res.lastInsertRowid))!;
}

export function updateProduct(
  id: number,
  input: {
    name: string;
    category: string;
    summary: string;
    value_prop: string;
    pricing_model: string;
    target_notes: string;
  }
): Product | null {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE products SET name = ?, category = ?, summary = ?, value_prop = ?, pricing_model = ?, target_notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    input.name.trim(),
    input.category.trim(),
    input.summary.trim(),
    input.value_prop.trim(),
    input.pricing_model.trim(),
    input.target_notes.trim(),
    now,
    id
  );
  return getProductById(id);
}

export function deleteProduct(id: number): void {
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
}

export function saveProductICP(id: number, icp: ProductICP, engineUsed: string): Product | null {
  const now = new Date().toISOString();
  db.prepare('UPDATE products SET icp_json = ?, icp_engine_used = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(icp),
    engineUsed,
    now,
    id
  );
  return getProductById(id);
}

// Prospects
function mapProspect(row: Record<string, unknown>): Prospect {
  return {
    id: Number(row.id),
    product_id: Number(row.product_id),
    company_name: String(row.company_name),
    contact_name: String(row.contact_name),
    contact_role: String(row.contact_role),
    contact_email: String(row.contact_email || ''),
    website: String(row.website || ''),
    location: String(row.location || ''),
    headcount: Number(row.headcount || 0),
    industry: String(row.industry || ''),
    raw_dossier: String(row.raw_dossier || ''),
    source_type: (row.source_type as Prospect['source_type']) || 'local_archive',
    research: safeParseJson<ProspectResearch>(row.research_json),
    buying_signals: safeParseJson<BuyingSignal[]>(row.buying_signals_json) || [],
    problem_statement: row.problem_statement ? String(row.problem_statement) : null,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    score_breakdown: safeParseJson<ScoreBreakdown>(row.score_breakdown_json),
    stage: (row.stage as Prospect['stage']) || 'New',
    last_engine_used: row.last_engine_used ? String(row.last_engine_used) : null,
    updated_at: String(row.updated_at),
  };
}

export function listProspects(productId?: number): Prospect[] {
  const rows = productId
    ? (db
        .prepare('SELECT * FROM prospects WHERE product_id = ? ORDER BY COALESCE(score, -1) DESC, id ASC')
        .all(productId) as Record<string, unknown>[])
    : (db
        .prepare('SELECT * FROM prospects ORDER BY COALESCE(score, -1) DESC, id ASC')
        .all() as Record<string, unknown>[]);
  return rows.map(mapProspect);
}

export function getProspectById(id: number): Prospect | null {
  const row = db.prepare('SELECT * FROM prospects WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapProspect(row) : null;
}

export function createProspect(input: {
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
  source_type?: Prospect['source_type'];
}): Prospect {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO prospects (
        product_id, company_name, contact_name, contact_role, contact_email,
        website, location, headcount, industry, raw_dossier, source_type, stage, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?)`
    )
    .run(
      input.product_id,
      input.company_name.trim(),
      input.contact_name.trim(),
      input.contact_role.trim(),
      input.contact_email.trim(),
      input.website.trim(),
      input.location.trim(),
      Math.max(1, Math.round(Number(input.headcount) || 50)),
      input.industry.trim(),
      input.raw_dossier.trim(),
      input.source_type || 'manual_entry',
      now
    );
  return getProspectById(Number(res.lastInsertRowid))!;
}

export function updateProspectDossier(
  id: number,
  rawDossier: string,
  sourceType: Prospect['source_type']
): Prospect | null {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE prospects SET raw_dossier = ?, source_type = ?, updated_at = ? WHERE id = ?'
  ).run(rawDossier, sourceType, now, id);
  return getProspectById(id);
}

export function saveProspectAnalysis(
  id: number,
  updates: {
    research?: ProspectResearch;
    buying_signals?: BuyingSignal[];
    problem_statement?: string;
    score?: number;
    score_breakdown?: ScoreBreakdown;
    stage?: Prospect['stage'];
    last_engine_used: string;
  }
): Prospect | null {
  const existing = getProspectById(id);
  if (!existing) return null;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE prospects SET
      research_json = ?,
      buying_signals_json = ?,
      problem_statement = ?,
      score = ?,
      score_breakdown_json = ?,
      stage = ?,
      last_engine_used = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    updates.research ? JSON.stringify(updates.research) : existing.research ? JSON.stringify(existing.research) : null,
    updates.buying_signals
      ? JSON.stringify(updates.buying_signals)
      : existing.buying_signals.length > 0
        ? JSON.stringify(existing.buying_signals)
        : null,
    updates.problem_statement ?? existing.problem_statement,
    updates.score ?? existing.score,
    updates.score_breakdown
      ? JSON.stringify(updates.score_breakdown)
      : existing.score_breakdown
        ? JSON.stringify(existing.score_breakdown)
        : null,
    updates.stage ?? existing.stage,
    updates.last_engine_used,
    now,
    id
  );
  return getProspectById(id);
}

export function deleteProspect(id: number): void {
  db.prepare('DELETE FROM prospects WHERE id = ?').run(id);
}

// Outreach Drafts
export function listOutreachDrafts(productId?: number): OutreachDraft[] {
  const sql = productId
    ? `SELECT d.*, p.company_name AS prospect_company, p.contact_name, p.contact_role, p.contact_email
       FROM outreach_drafts d
       JOIN prospects p ON p.id = d.prospect_id
       WHERE d.product_id = ?
       ORDER BY d.updated_at DESC`
    : `SELECT d.*, p.company_name AS prospect_company, p.contact_name, p.contact_role, p.contact_email
       FROM outreach_drafts d
       JOIN prospects p ON p.id = d.prospect_id
       ORDER BY d.updated_at DESC`;

  const rows = (productId ? db.prepare(sql).all(productId) : db.prepare(sql).all()) as Record<
    string,
    unknown
  >[];
  return rows.map((r) => ({
    id: Number(r.id),
    prospect_id: Number(r.prospect_id),
    product_id: Number(r.product_id),
    prospect_company: String(r.prospect_company || ''),
    contact_name: String(r.contact_name || ''),
    contact_role: String(r.contact_role || ''),
    contact_email: String(r.contact_email || ''),
    tone: (r.tone as OutreachDraft['tone']) || 'Consultative',
    subject: String(r.subject),
    body: String(r.body),
    engine_used: String(r.engine_used),
    status: (r.status as OutreachDraft['status']) || 'Draft',
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  }));
}

export function saveOutreachDraft(input: {
  prospect_id: number;
  product_id: number;
  tone: OutreachDraft['tone'];
  subject: string;
  body: string;
  engine_used: string;
}): OutreachDraft {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO outreach_drafts (prospect_id, product_id, tone, subject, body, engine_used, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Draft', ?, ?)`
    )
    .run(input.prospect_id, input.product_id, input.tone, input.subject, input.body, input.engine_used, now, now);

  const id = Number(res.lastInsertRowid);
  const all = listOutreachDrafts(input.product_id);
  return all.find((d) => d.id === id)!;
}

export function updateOutreachDraft(
  id: number,
  input: { subject: string; body: string; status: OutreachDraft['status'] }
): OutreachDraft | null {
  const now = new Date().toISOString();
  db.prepare('UPDATE outreach_drafts SET subject = ?, body = ?, status = ?, updated_at = ? WHERE id = ?').run(
    input.subject,
    input.body,
    input.status,
    now,
    id
  );
  const all = listOutreachDrafts();
  return all.find((d) => d.id === id) || null;
}

// Conversations / Replies
function mapConversation(row: Record<string, unknown>): ConversationThread {
  return {
    id: Number(row.id),
    prospect_id: row.prospect_id === null ? null : Number(row.prospect_id),
    product_id: Number(row.product_id),
    prospect_name: String(row.prospect_name),
    company_name: String(row.company_name),
    subject: String(row.subject),
    sent_message: String(row.sent_message),
    reply_message: String(row.reply_message),
    classification: safeParseJson<ReplyClassification>(row.classification_json),
    engine_used: row.engine_used ? String(row.engine_used) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listConversations(productId?: number): ConversationThread[] {
  const rows = productId
    ? (db
        .prepare('SELECT * FROM conversations WHERE product_id = ? ORDER BY id DESC')
        .all(productId) as Record<string, unknown>[])
    : (db.prepare('SELECT * FROM conversations ORDER BY id DESC').all() as Record<string, unknown>[]);
  return rows.map(mapConversation);
}

export function getConversationById(id: number): ConversationThread | null {
  const row = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapConversation(row) : null;
}

export function createConversation(input: {
  product_id: number;
  prospect_name: string;
  company_name: string;
  subject: string;
  sent_message: string;
  reply_message: string;
}): ConversationThread {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO conversations (product_id, prospect_name, company_name, subject, sent_message, reply_message, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.product_id,
      input.prospect_name.trim(),
      input.company_name.trim(),
      input.subject.trim(),
      input.sent_message.trim(),
      input.reply_message.trim(),
      now,
      now
    );
  return getConversationById(Number(res.lastInsertRowid))!;
}

export function saveReplyClassification(
  id: number,
  classification: ReplyClassification,
  engineUsed: string
): ConversationThread | null {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE conversations SET classification_json = ?, engine_used = ?, updated_at = ? WHERE id = ?'
  ).run(JSON.stringify(classification), engineUsed, now, id);
  return getConversationById(id);
}

// Inference Queue
export function enqueueTask(input: {
  task_type: string;
  target_id: number | null;
  target_label: string;
  payload: Record<string, unknown>;
  error_message?: string;
}): QueuedTask {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO inference_queue (task_type, target_id, target_label, payload_json, status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'Queued', ?, ?)`
    )
    .run(
      input.task_type,
      input.target_id,
      input.target_label,
      JSON.stringify(input.payload),
      input.error_message || null,
      now
    );
  const id = Number(res.lastInsertRowid);
  return listQueuedTasks().find((t) => t.id === id)!;
}

export function listQueuedTasks(): QueuedTask[] {
  const rows = db
    .prepare('SELECT * FROM inference_queue ORDER BY id DESC LIMIT 100')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    task_type: String(r.task_type),
    target_id: r.target_id === null ? null : Number(r.target_id),
    target_label: String(r.target_label),
    payload: safeParseJson<Record<string, unknown>>(r.payload_json) || {},
    status: (r.status as QueuedTask['status']) || 'Queued',
    error_message: r.error_message ? String(r.error_message) : null,
    created_at: String(r.created_at),
    processed_at: r.processed_at ? String(r.processed_at) : null,
  }));
}

export function updateQueuedTaskStatus(
  id: number,
  status: QueuedTask['status'],
  errorMessage: string | null = null
): void {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE inference_queue SET status = ?, error_message = ?, processed_at = ? WHERE id = ?'
  ).run(status, errorMessage, now, id);
}

export function deleteQueuedTask(id: number): void {
  db.prepare('DELETE FROM inference_queue WHERE id = ?').run(id);
}

export function countPendingQueueTasks(): number {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM inference_queue WHERE status = 'Queued'")
    .get() as { cnt: number };
  return Number(row.cnt || 0);
}

// Execution Logs
export function logInference(entry: Omit<InferenceLog, 'id' | 'timestamp'>): InferenceLog {
  const timestamp = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO inference_logs (
        timestamp, workflow, target_label, engine, model, endpoint,
        offline_mode, duration_ms, prompt_chars, response_chars, cost_usd,
        status, prompt_preview, output_preview
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      timestamp,
      entry.workflow,
      entry.target_label,
      entry.engine,
      entry.model,
      entry.endpoint,
      entry.offline_mode ? 1 : 0,
      entry.duration_ms,
      entry.prompt_chars,
      entry.response_chars,
      entry.cost_usd,
      entry.status,
      entry.prompt_preview.slice(0, 600),
      entry.output_preview.slice(0, 600)
    );
  return {
    id: Number(res.lastInsertRowid),
    timestamp,
    ...entry,
  };
}

export function listInferenceLogs(limit = 120): InferenceLog[] {
  const rows = db
    .prepare('SELECT * FROM inference_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    timestamp: String(r.timestamp),
    workflow: String(r.workflow),
    target_label: String(r.target_label),
    engine: String(r.engine),
    model: String(r.model),
    endpoint: String(r.endpoint),
    offline_mode: Number(r.offline_mode) === 1,
    duration_ms: Number(r.duration_ms),
    prompt_chars: Number(r.prompt_chars),
    response_chars: Number(r.response_chars),
    cost_usd: Number(r.cost_usd),
    status: (r.status as InferenceLog['status']) || 'Success',
    prompt_preview: String(r.prompt_preview || ''),
    output_preview: String(r.output_preview || ''),
  }));
}
