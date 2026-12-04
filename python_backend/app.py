"""
Companion Python FastAPI Local Orchestrator for Harvey Local.
Routes 100% of LLM inference to local Ollama (e.g. qwen3:4b), computes local
embeddings with sentence-transformers (Apache 2.0), stores records in the shared
SQLite database (../data/harvey_local.db), and isolates permitted public-web
research (BeautifulSoup4) behind an explicit offline air-gap guard.
"""

from __future__ import annotations

import ipaddress
import json
import os
import platform
import shutil
import socket
import sqlite3
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
import psutil
from bs4 import BeautifulSoup
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

try:
    from sentence_transformers import SentenceTransformer
    import numpy as np

    _EMBEDDER = SentenceTransformer(os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2"))
except Exception:
    _EMBEDDER = None
    np = None  # type: ignore

DB_PATH = Path(os.getenv("SQLITE_DB_PATH", "../data/harvey_local.db")).resolve()
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
BLOCKED_CLOUD_HOSTS = (
    "api.openai.com",
    "api.anthropic.com",
    "generativelanguage.googleapis.com",
    "api.cohere.ai",
    "api.groq.com",
    "openrouter.ai",
)

app = FastAPI(title="Harvey Local Python Orchestrator", version="1.0.0")


def validate_local_ollama_host(host: str) -> str:
    parsed = urlparse(host)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Invalid Ollama host URL.")
    hostname = parsed.hostname.lower()
    if any(b in hostname for b in BLOCKED_CLOUD_HOSTS):
        raise ValueError(f"Blocked external cloud LLM host: {hostname}")
    if hostname not in ("localhost", "127.0.0.1", "::1") and not (
        hostname.startswith("10.") or hostname.startswith("192.168.") or hostname.endswith(".local")
    ):
        raise ValueError("Only loopback or private-LAN self-hosted Ollama hosts are permitted.")
    return f"{parsed.scheme}://{parsed.netloc}"


def detect_hardware() -> dict[str, Any]:
    total_ram_gb = round(psutil.virtual_memory().total / (1024**3), 1)
    cpu_cores = os.cpu_count() or 1
    gpu_name = None
    gpu_vram_gb = None

    if shutil.which("nvidia-smi"):
        try:
            out = subprocess.check_output(
                ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                timeout=2,
                text=True,
            ).strip()
            if out:
                name_raw, mem_raw = [x.strip() for x in out.splitlines()[0].split(",")]
                gpu_name = name_raw
                gpu_vram_gb = round(float(mem_raw) / 1024.0, 1)
        except Exception:
            pass

    if (gpu_vram_gb and gpu_vram_gb >= 12) or (total_ram_gb >= 32 and cpu_cores >= 8):
        tier = "High-Performance Workstation"
        model = "qwen3:14b" if (gpu_vram_gb or 0) >= 16 or total_ram_gb >= 48 else "qwen3:8b"
    elif total_ram_gb < 8:
        tier = "Lightweight Edge"
        model = "qwen3:1.7b"
    else:
        tier = "Standard Laptop"
        model = "qwen3:4b"

    return {
        "platform": platform.system(),
        "arch": platform.machine(),
        "cpu_cores": cpu_cores,
        "total_ram_gb": total_ram_gb,
        "gpu_name": gpu_name,
        "gpu_vram_gb": gpu_vram_gb,
        "tier": tier,
        "recommended_model": model,
        "recommended_model_license": "Apache 2.0",
        "embedding_engine": "sentence-transformers/all-MiniLM-L6-v2" if _EMBEDDER else "fallback-lexical",
    }


def local_cosine_similarity(text_a: str, text_b: str) -> float:
    if _EMBEDDER is not None and np is not None:
        vecs = _EMBEDDER.encode([text_a, text_b], normalize_embeddings=True)
        return float(max(0.0, min(1.0, np.dot(vecs[0], vecs[1]))))
    set_a = set(text_a.lower().split())
    set_b = set(text_b.lower().split())
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / float(len(set_a | set_b))


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


class GenerateRequest(BaseModel):
    workflow: str
    target_label: str
    prompt: str
    model: str | None = None


class WebSnapshotRequest(BaseModel):
    url: str
    offline_mode: bool = False


@app.get("/health")
async def health() -> dict[str, Any]:
    hw = detect_hardware()
    safe_host = validate_local_ollama_host(OLLAMA_HOST)
    ollama_ok = False
    models: list[str] = []
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(f"{safe_host}/api/tags")
            if resp.status_code == 200:
                ollama_ok = True
                models = [m["name"] for m in resp.json().get("models", [])]
    except Exception:
        ollama_ok = False
    return {
        "status": "ok",
        "zero_cloud_llm": True,
        "ollama_host": safe_host,
        "ollama_available": ollama_ok,
        "installed_models": models,
        "hardware": hw,
    }


@app.post("/local-inference")
async def run_local_inference(req: GenerateRequest) -> dict[str, Any]:
    safe_host = validate_local_ollama_host(OLLAMA_HOST)
    model = req.model or os.getenv("OLLAMA_MODEL", "qwen3:4b")
    started = time.monotonic()

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(
                f"{safe_host}/api/generate",
                json={
                    "model": model,
                    "prompt": req.prompt,
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0.25},
                },
            )
            resp.raise_for_status()
            payload = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "OLLAMA_UNAVAILABLE",
                "error": f"Local Ollama is unavailable at {safe_host}: {exc}",
                "no_cloud_fallback": True,
            },
        ) from exc

    duration_ms = int((time.monotonic() - started) * 1000)
    raw = str(payload.get("response", "")).strip()

    # Record traceable local inference log in shared SQLite DB if present
    if DB_PATH.exists():
        conn = get_db()
        try:
            conn.execute(
                """
                INSERT INTO inference_logs (
                  timestamp, workflow, target_label, engine, model, endpoint,
                  offline_mode, duration_ms, prompt_chars, response_chars, cost_usd,
                  status, prompt_preview, output_preview
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Success', ?, ?)
                """,
                (
                    datetime.now(timezone.utc).isoformat(),
                    req.workflow,
                    req.target_label,
                    f"ollama:{model}",
                    model,
                    f"{safe_host}/api/generate",
                    1,
                    duration_ms,
                    len(req.prompt),
                    len(raw),
                    req.prompt[:400],
                    raw[:400],
                ),
            )
            conn.commit()
        finally:
            conn.close()

    return {
        "engine": f"ollama:{model}",
        "duration_ms": duration_ms,
        "cost_usd": 0.0,
        "raw_response": raw,
        "parsed": json.loads(raw) if raw.startswith("{") else None,
    }


@app.post("/public-web-snapshot")
async def fetch_public_web_snapshot(req: WebSnapshotRequest) -> dict[str, Any]:
    if req.offline_mode:
        raise HTTPException(status_code=403, detail="Offline air-gap mode blocks external web requests.")

    parsed = urlparse(req.url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Valid http:// or https:// URL required.")

    # SSRF protection: reject loopback, private, and link-local resolved IPs
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast:
                raise HTTPException(status_code=400, detail="Private or loopback hosts are blocked.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"DNS resolution failed: {exc}") from exc

    async with httpx.AsyncClient(timeout=8.0, follow_redirects=False) as client:
        resp = await client.get(
            req.url,
            headers={"User-Agent": "HarveyLocalResearchBot/1.0 (+public-web-snapshot)"},
        )
        if resp.status_code >= 300:
            raise HTTPException(status_code=400, detail=f"HTTP {resp.status_code} from target URL.")
        soup = BeautifulSoup(resp.text[:512_000], "html.parser")
        for tag in soup(["script", "style", "noscript", "nav", "footer", "header"]):
            tag.decompose()
        title = soup.title.string.strip() if soup.title and soup.title.string else parsed.hostname
        text = " ".join(soup.get_text(" ").split())[:3500]
        return {"url": req.url, "title": title, "extracted_text": text}
