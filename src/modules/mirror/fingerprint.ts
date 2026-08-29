import { fnv1a } from '../../lib/hash';

export interface DeviceTelemetry {
  userAgent: string;
  languages: readonly string[];
  platform: string;
  cores: number;
  memoryGb: number | null;
  screenResolution: string;
  colorDepth: number;
  devicePixelRatio: number;
  timezone: string;
  gpuRenderer: string | null;
  canvasHash: string;
  audioHash: string;
  installedFonts: string[];
  estimatedEntropyBits: number;
}

function getCanvasFingerprint(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'canvas_unsupported';

    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(125, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('WhatTheyKnow! <canvas> ⚡ 123', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('WhatTheyKnow! <canvas> ⚡ 123', 4, 17);

    return fnv1a(canvas.toDataURL());
  } catch {
    return 'canvas_blocked';
  }
}

async function getAudioFingerprint(): Promise<string> {
  try {
    const AudioContextClass = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!AudioContextClass) return 'audio_unsupported';

    const context = new AudioContextClass(1, 44100, 44100);
    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(10000, context.currentTime);

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-50, context.currentTime);
    compressor.knee.setValueAtTime(40, context.currentTime);
    compressor.ratio.setValueAtTime(12, context.currentTime);
    compressor.attack.setValueAtTime(0, context.currentTime);
    compressor.release.setValueAtTime(0.25, context.currentTime);

    oscillator.connect(compressor);
    compressor.connect(context.destination);
    oscillator.start(0);

    const buffer = await context.startRendering();
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) {
      sum += Math.abs(buffer.getChannelData(0)[i]);
    }
    return fnv1a(sum.toString());
  } catch {
    return 'audio_blocked';
  }
}

function detectCandidateFonts(): string[] {
  const baseFonts = ['monospace', 'sans-serif', 'serif'];
  const candidateFonts = [
    'Arial', 'Calibri', 'Cambria', 'Consolas', 'Courier New',
    'Georgia', 'Helvetica', 'Impact', 'Lucida Console', 'Segoe UI',
    'Times New Roman', 'Trebuchet MS', 'Verdana', 'Roboto', 'Ubuntu', 'Menlo'
  ];

  const span = document.createElement('span');
  span.style.fontSize = '72px';
  span.style.position = 'absolute';
  span.style.left = '-9999px';
  span.innerHTML = 'mmmmmmmmmmlli';
  document.body.appendChild(span);

  const baseWidths: Record<string, number> = {};
  for (const base of baseFonts) {
    span.style.fontFamily = base;
    baseWidths[base] = span.offsetWidth;
  }

  const detected: string[] = [];
  for (const font of candidateFonts) {
    let matched = false;
    for (const base of baseFonts) {
      span.style.fontFamily = `"${font}", ${base}`;
      if (span.offsetWidth !== baseWidths[base]) {
        matched = true;
        break;
      }
    }
    if (matched) detected.push(font);
  }
  document.body.removeChild(span);
  return detected;
}

export async function collectDeviceTelemetry(): Promise<DeviceTelemetry> {
  const glCanvas = document.createElement('canvas');
  const gl = glCanvas.getContext('webgl') || glCanvas.getContext('experimental-webgl');
  let gpuRenderer: string | null = null;
  if (gl && 'getExtension' in gl) {
    const dbg = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      gpuRenderer = (gl as WebGLRenderingContext).getParameter(dbg.UNMASKED_RENDERER_WEBGL);
    }
  }

  const canvasHash = getCanvasFingerprint();
  const audioHash = await getAudioFingerprint();
  const installedFonts = detectCandidateFonts();

  let entropy = 12;
  if (gpuRenderer) entropy += 8;
  if (canvasHash !== 'canvas_blocked') entropy += 6;
  if (audioHash !== 'audio_blocked') entropy += 5;
  entropy += Math.min(installedFonts.length * 0.8, 10);

  return {
    userAgent: navigator.userAgent,
    languages: navigator.languages || [navigator.language],
    platform: navigator.platform,
    cores: navigator.hardwareConcurrency || 1,
    memoryGb: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null,
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    colorDepth: window.screen.colorDepth,
    devicePixelRatio: window.devicePixelRatio,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    gpuRenderer,
    canvasHash,
    audioHash,
    installedFonts,
    estimatedEntropyBits: Math.round(entropy)
  };
}
