# Technical Documentation — Harvey Local Multi-Product AI Sales Agent

## 1. Architecture Overview

Harvey Local strictly separates **Local AI Inference & Persistence** from **Optional External Public-Web Research**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     React 19 + Tailwind CSS Workspace                   │
│  Overview · Products & ICP · Prospects · Outreach · Replies · Runtime   │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTP (127.0.0.1:3000)
┌───────────────────────────────────▼─────────────────────────────────────┐
│             Local Application Server (Express + SQLite)                 │
│                                                                         │
│  ┌──────────────────────────────┐  ┌─────────────────────────────────┐  │
│  │ Local AI Inference Boundary  │  │ Optional Public-Web Boundary    │  │
│  │ (100% Offline Capable)       │  │ (Hard-Blocked in Air-Gap Mode)  │  │
│  │                              │  │                                 │  │
│  │ • Ollama HTTP Client         │  │ • SSRF-protected HTML fetcher   │  │
│  │   (loopback/LAN guard only)  │  │ • Cheerio / BS4 text extractor  │  │
│  │ • Local TF-IDF Cosine Engine │  │ • Writes clean text to SQLite   │  │
│  │ • Deterministic Non-LLM      │  │   for offline downstream AI use │  │
│  │   Fallback (explicitly       │  └─────────────────────────────────┘  │
│  │   opt-in & clearly labeled)  │                                       │
│  └──────────────┬───────────────┘                                       │
│                 ▼                                                       │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ Local SQLite Database (./data/harvey_local.db)                    │  │
│  │ company_profile · products · prospects · outreach_drafts          │  │
│  │ conversations · inference_queue · inference_logs · app_settings   │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

A companion Python FastAPI + Sentence-Transformers + BeautifulSoup4 orchestrator is provided in `python_backend/app.py` targeting the exact same SQLite database schema and local Ollama server.

---

## 2. Zero-LLM-Cost & No-Cloud-Fallback Proof

1. **No commercial LLM SDK calls:** Neither the backend (`server.ts`, `server/*.ts`) nor the frontend (`src/*.ts*`) imports or invokes OpenAI, Anthropic, Gemini, Cohere, Mistral Cloud, Groq, OpenRouter, or any paid enrichment/prospecting service.
2. **Endpoint Validation Guard:** `validateLocalOllamaHost()` in `server/localInference.ts` maintains an explicit deny-list of cloud LLM domains and enforces that the configured Ollama host resolves strictly to loopback (`127.0.0.1`, `localhost`, `::1`) or private LAN addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
3. **Traceable Execution Logging:** Every inference run is written to the SQLite `inference_logs` table with timestamp, workflow name, engine/model identifier, local endpoint URL, offline air-gap flag, latency in milliseconds, character counts, and `₹0.00` cost verification.

---

## 3. Model & Dependency License Audit

> **Open-Weight vs. Open-Source Distinction:** Open-weight models such as Qwen3 distribute model weights and inference configs under the permissive **Apache 2.0** license (allowing local offline commercial and non-commercial use with zero royalties), even though raw pre-training corpora are not published under an OSI open-source software definition. We document this distinction explicitly.

| Component / Model | Category | Exact License | Runtime Cost |
| :--- | :--- | :--- | :--- |
| **Qwen3 (1.7B / 4B / 8B / 14B)** | Local open-weight LLM | Apache 2.0 | ₹0.00 |
| **Ollama** | Local model inference runtime | MIT | ₹0.00 |
| **sentence-transformers/all-MiniLM-L6-v2** | Local embeddings (Python stack) | Apache 2.0 | ₹0.00 |
| **BAAI/bge-small-en-v1.5** | High-accuracy local embeddings (Python stack) | MIT | ₹0.00 |
| **In-Process TF-IDF Cosine Engine** | Zero-dependency local semantic scoring (Node stack) | MIT | ₹0.00 |
| **SQLite (`node:sqlite` / `sqlite3`)** | Local relational storage | Public Domain | ₹0.00 |
| **React 19 + Vite + Tailwind CSS v4** | Frontend dashboard | MIT | ₹0.00 |
| **Express + Cheerio** | Local API & HTML parsing | MIT | ₹0.00 |
| **FastAPI + Uvicorn + BeautifulSoup4** | Companion Python backend | MIT / BSD-3-Clause | ₹0.00 |
| **Playwright / Scrapy (optional)** | Permitted public-web research | Apache 2.0 / BSD-3-Clause | ₹0.00 |

---

## 4. Hardware Awareness & Model Selection Logic

`server/hardware.ts` inspects the local machine via Node's `os` module (`totalmem`, `freemem`, `cpus`, `platform`, `arch`) plus safe non-shell GPU detection (`nvidia-smi` / Apple Silicon Metal detection):

| Detected Hardware Tier | Threshold | Recommended Model | Local Embeddings | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Lightweight Edge** | `< 8 GB RAM`, CPU-only | `qwen3:1.7b` (Q4_K_M) | `all-MiniLM-L6-v2` | Runs smoothly on older laptops without GPU |
| **Standard Laptop** | `8–31 GB RAM`, CPU-only or integrated GPU | `qwen3:4b` (Q4_K_M, ~2.6 GB) | `all-MiniLM-L6-v2` | Default recommended configuration for ordinary laptops |
| **High-Performance Workstation** | `>= 32 GB RAM` (8+ cores) or dedicated GPU `>= 12 GB VRAM` | `qwen3:8b` or `qwen3:14b` (Q4_K_M) | `BAAI/bge-small-en-v1.5` | Higher reasoning depth for complex multi-branch dossiers |

---

## 5. Failure Handling When Ollama Is Unavailable

When `probeOllama()` cannot reach `OLLAMA_HOST/api/tags` within 1.8 seconds:

1. **HTTP 503 (`OLLAMA_UNAVAILABLE`)** is returned with an explicit error message and the exact host attempted.
2. The UI opens the **Local Ollama Unavailable** recovery dialog (no silent retries to any cloud API).
3. The user can:
   - **Queue the task** into SQLite `inference_queue` and batch-process queued tasks once `ollama serve` is running.
   - **Explicitly run the Deterministic Local NLP Engine**, which performs real local TF-IDF cosine alignment, structured regex/signal extraction, weighted scoring, and template synthesis over the SQLite dossier—transparently tagged as `deterministic-local-nlp` in the UI and audit logs.

---

## 6. Known Limitations & Honest Disclosure

- **Preview Container Without Ollama:** Hosted web preview sandboxes typically do not run an Ollama daemon on `127.0.0.1:11434`. In those environments, the application honestly reports Ollama as unavailable and lets evaluators test both failure-handling queueing and the deterministic non-LLM engine. Full local LLM generation via Qwen3 works immediately when run on a laptop/workstation with `ollama serve`.
- **External Public-Web Archiving:** Fetching a fresh external URL requires internet connectivity and is disabled by design when **Offline air-gap** is toggled on. Pre-archived local prospect dossiers are included in SQLite so all 8 offline workflows can be demonstrated immediately with zero internet access.
- **Email Sending:** Generated emails and reply drafts are stored in SQLite for review/copying rather than connected to a paid or external SMTP service.
