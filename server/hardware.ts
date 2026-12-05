import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type { HardwareProfile } from '../src/types.ts';

const execFileAsync = promisify(execFile);

interface GpuInfo {
  detected: boolean;
  name: string | null;
  vramGb: number | null;
}

async function detectGpu(): Promise<GpuInfo> {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 1500 }
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const [nameRaw, memRaw] = firstLine.split(',').map((s) => s.trim());
      const memMb = Number.parseFloat(memRaw || '0');
      if (nameRaw && Number.isFinite(memMb) && memMb > 0) {
        return {
          detected: true,
          name: nameRaw,
          vramGb: Math.round((memMb / 1024) * 10) / 10,
        };
      }
    }
  } catch {
    // No NVIDIA GPU or nvidia-smi not installed
  }

  if (os.platform() === 'darwin' && os.arch() === 'arm64') {
    const totalGb = os.totalmem() / 1024 ** 3;
    return {
      detected: true,
      name: 'Apple Silicon Unified Metal GPU',
      vramGb: Math.round(totalGb * 0.7 * 10) / 10,
    };
  }

  return { detected: false, name: null, vramGb: null };
}

export async function inspectHardware(): Promise<HardwareProfile> {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  const cpuCores = cpus.length || 1;
  const totalRamGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const freeRamGb = Math.round((os.freemem() / 1024 ** 3) * 10) / 10;
  const gpu = await detectGpu();

  let tier: HardwareProfile['tier'] = 'Standard Laptop';
  let recommendedModel = 'qwen3:4b';
  let recommendedEmbedding = 'all-MiniLM-L6-v2';
  let recommendedEmbeddingLicense = 'Apache 2.0';

  if (
    (gpu.detected && (gpu.vramGb ?? 0) >= 12) ||
    (totalRamGb >= 32 && cpuCores >= 8)
  ) {
    tier = 'High-Performance Workstation';
    recommendedModel = (gpu.vramGb ?? 0) >= 16 || totalRamGb >= 48 ? 'qwen3:14b' : 'qwen3:8b';
    recommendedEmbedding = 'BAAI/bge-small-en-v1.5';
    recommendedEmbeddingLicense = 'MIT';
  } else if (totalRamGb < 8) {
    tier = 'Lightweight Edge';
    recommendedModel = 'qwen3:1.7b';
    recommendedEmbedding = 'all-MiniLM-L6-v2';
    recommendedEmbeddingLicense = 'Apache 2.0';
  } else {
    tier = 'Standard Laptop';
    recommendedModel = totalRamGb >= 16 ? 'qwen3:4b' : 'qwen3:1.7b';
    recommendedEmbedding = 'all-MiniLM-L6-v2';
    recommendedEmbeddingLicense = 'Apache 2.0';
  }

  return {
    platform: os.platform(),
    arch: os.arch(),
    cpu_model: cpuModel,
    cpu_cores: cpuCores,
    total_ram_gb: totalRamGb,
    free_ram_gb: freeRamGb,
    gpu_detected: gpu.detected,
    gpu_name: gpu.name,
    gpu_vram_gb: gpu.vramGb,
    tier,
    recommended_model: recommendedModel,
    recommended_model_license: 'Apache 2.0 (Qwen3 Open-Weight)',
    recommended_embedding_model: recommendedEmbedding,
    recommended_embedding_license: recommendedEmbeddingLicense,
    standard_config: {
      model: 'qwen3:4b',
      quantization: 'Q4_K_M (~2.6 GB footprint)',
      min_ram_gb: 8,
      embedding_model: 'sentence-transformers/all-MiniLM-L6-v2 (Apache 2.0)',
      notes: 'Runs reliably on ordinary CPU-only laptops with 8–16 GB RAM without a dedicated GPU.',
    },
    high_perf_config: {
      model: 'qwen3:14b (or qwen3:8b)',
      quantization: 'Q4_K_M (~5.2–9.0 GB footprint)',
      min_ram_gb: 32,
      min_vram_gb: 8,
      embedding_model: 'BAAI/bge-small-en-v1.5 (MIT)',
      notes: 'Recommended for machines with 32+ GB RAM or a dedicated NVIDIA/Metal GPU (8+ GB VRAM).',
    },
  };
}
