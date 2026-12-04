# Harvey Local — Multi-Product Local AI Sales Agent

Harvey Local extends the open-source Harvey AI Sales Agent concept into a **fully local, multi-product B2B sales workspace** with **zero paid LLM dependencies** and **zero cloud AI inference**.

Every sales workflow—business profile generation, product-specific ICP synthesis, local prospect research, buying-signal classification, problem-statement drafting, multi-factor prospect scoring, personalised email generation, and reply classification—runs locally on your hardware and persists to a local SQLite database (`./data/harvey_local.db`).

---

## Zero-LLM-Cost Compliance

- **No OpenAI, Anthropic, Gemini, Cohere, Groq, OpenRouter, or paid enrichment APIs.**
- **Hard-coded cloud-host blocklist** (`server/localInference.ts`) rejects commercial LLM domains and only permits loopback (`127.0.0.1`, `localhost`) or self-hosted private-LAN Ollama endpoints.
- **No silent cloud fallback:** If Ollama is stopped or unreachable, the UI surfaces an explicit error dialog allowing you to:
  1. **Queue the task in SQLite** (`inference_queue`) for later execution when Ollama is back online, or
  2. **Explicitly run the deterministic local NLP engine** (non-LLM, clearly labeled `deterministic-local-nlp` in every UI card and execution log).

---

## Quick Start (Local Machine)

### 1. Install and start Ollama (Local Open-Weight Inference)

```bash
# Install Ollama (macOS / Linux)
curl -fsSL https://ollama.com/install.sh | sh

# Start local Ollama server on http://127.0.0.1:11434
ollama serve

# Pull an Apache 2.0 open-weight model suited to your machine:
# Standard laptop (8–16 GB RAM, CPU-only):
ollama pull qwen3:4b

# High-performance workstation (32+ GB RAM or >=8 GB GPU VRAM):
ollama pull qwen3:14b
```

### 2. Run the Web Application (Node 22+ & SQLite)

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Optional Companion Python FastAPI Orchestrator

For teams running the Python + FastAPI + Sentence-Transformers + BeautifulSoup4 stack directly:

```bash
cd python_backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

---

## Running the Final Offline Acceptance Test

1. Start the application and verify your local Ollama model is downloaded (`ollama list`).
2. **Disconnect your computer from the internet** (or enable **Offline air-gap: On** in the top bar, which also hard-blocks the optional public-web research endpoint in server code).
3. On the **Overview** screen, click **Run offline acceptance test**.
4. All 8 required workflows execute sequentially against local SQLite records:
   1. Business profile generation from local company notes
   2. Product-specific ICP generation
   3. Prospect research from locally archived company data
   4. Buying-signal classification
   5. Problem statement generation
   6. Prospect scoring & prioritization
   7. Personalised email generation
   8. Reply classification on sample threads
5. Export the generated JSON audit evidence from **Overview** and full execution logs from **Execution Logs**.

---

## Documentation

See [`TECHNICAL_DOCS.md`](./TECHNICAL_DOCS.md) for the complete architecture, model & library license audit, hardware sizing logic, failure-handling design, and known limitations.
