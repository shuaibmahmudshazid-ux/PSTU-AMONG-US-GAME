export type QualityMode = 'auto' | 'low' | 'medium' | 'high';
export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityPreset {
  tier: QualityTier;
  maxDpr: number;
  maxAniso: number;
  texSize: 256 | 512;
  shadows: boolean;
  shadowSize: number;
  shadowRadius: number;
  shadowBlur: number;
  shadowAtNight: boolean;
  bloomAtNight: boolean;
  waterReflect: boolean;
  waterReflectSize: number;
  waterReflectCadence: number;
  maxPointLights: number;
  grassCount: number;
  treeNear: number;
  treeFar: number;
  cameraFar: number;
  precipCount: number;
}

export const PRESETS: Record<QualityTier, QualityPreset> = {
  low: {
    tier: 'low',
    maxDpr: 1.0,
    maxAniso: 2,
    texSize: 256,
    shadows: false,
    shadowSize: 512,
    shadowRadius: 1,
    shadowBlur: 0,
    shadowAtNight: false,
    bloomAtNight: false,
    waterReflect: false,
    waterReflectSize: 192,
    waterReflectCadence: 6,
    maxPointLights: 0,
    grassCount: 0,
    treeNear: 28,
    treeFar: 230,
    cameraFar: 320,
    precipCount: 320,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.25,
    maxAniso: 4,
    texSize: 256,
    shadows: true,
    shadowSize: 1024,
    shadowRadius: 2.0,
    shadowBlur: 4,
    shadowAtNight: false,
    bloomAtNight: false,
    waterReflect: false,
    waterReflectSize: 256,
    waterReflectCadence: 4,
    maxPointLights: 2,
    grassCount: 900,
    treeNear: 44,
    treeFar: 330,
    cameraFar: 460,
    precipCount: 600,
  },
  high: {
    tier: 'high',
    maxDpr: 1.5,
    maxAniso: 8,
    texSize: 512,
    shadows: true,
    shadowSize: 1536,
    shadowRadius: 3.0,
    shadowBlur: 6,
    shadowAtNight: true,
    bloomAtNight: true,
    waterReflect: true,
    waterReflectSize: 320,
    waterReflectCadence: 3,
    maxPointLights: 3,
    grassCount: 2025,
    treeNear: 64,
    treeFar: 420,
    cameraFar: 600,
    precipCount: 950,
  },
};

const STORAGE_KEY = 'pstu_quality';

/** Detects GPU/device capability so phones, integrated laptops, and MacBooks start smooth with zero hang. */
export function detectInitialTier(gl: WebGLRenderingContext | WebGL2RenderingContext, touch: boolean): QualityTier {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  let gpu = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
  } catch { /* privacy restricted */ }

  // Software renderers or very weak mobile/integrated GPUs -> Low immediately
  if (/swiftshader|llvmpipe|software|angle.*basic|mali-4|mali-t|adreno\s*[345]\d\d|powervr|sgx|intel.*hd\s*(3000|4000|4400|500|515|520|530|610)/.test(gpu)) {
    return 'low';
  }
  if (touch) {
    // Low-RAM or low-core phones -> Low; modern phones -> Medium (never High on mobile battery/thermal budget)
    if (mem <= 3 || cores <= 4) return 'low';
    return 'medium';
  }
  // Dedicated discrete desktop GPUs -> High
  if (/nvidia|geforce|rtx|gtx|radeon\s*rx|radeon\s*pro|arc\s*a\d/.test(gpu) && cores >= 6 && mem >= 8) {
    return 'high';
  }
  // Apple Silicon / Intel Iris / AMD Vega laptops & MacBooks -> Medium (silky 60 FPS, zero heat/hang!)
  if (cores <= 4 || mem <= 4) return 'low';
  return 'medium';
}

/**
 * Manages graphics quality presets + automatic runtime FPS protection.
 * If FPS drops below 34 for two consecutive windows in Auto mode, smoothly downgrades resolution/tier.
 */
export class QualityManager {
  mode: QualityMode;
  active: QualityPreset;
  dprScale = 1.0; // dynamic resolution multiplier (1.0 -> 0.85 -> 0.72) when FPS dips
  private autoTier: QualityTier;
  private slowWindows = 0;
  private fastWindows = 0;
  private listeners: ((p: QualityPreset) => void)[] = [];

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext, touch: boolean) {
    this.autoTier = detectInitialTier(gl, touch);
    const saved = localStorage.getItem(STORAGE_KEY) as QualityMode | null;
    this.mode = saved && ['auto', 'low', 'medium', 'high'].includes(saved) ? saved : 'auto';
    this.active = PRESETS[this.mode === 'auto' ? this.autoTier : this.mode];
  }

  onChange(fn: (p: QualityPreset) => void) {
    this.listeners.push(fn);
  }

  setMode(mode: QualityMode) {
    this.mode = mode;
    localStorage.setItem(STORAGE_KEY, mode);
    this.dprScale = 1.0;
    this.slowWindows = 0;
    this.fastWindows = 0;
    const next = PRESETS[mode === 'auto' ? this.autoTier : mode];
    this.active = next;
    for (const fn of this.listeners) fn(next);
  }

  /** Effective pixel ratio capped by tier and dynamic resolution scaling. */
  effectivePixelRatio(touch: boolean): number {
    const cap = touch ? Math.min(this.active.maxDpr, 1.15) : this.active.maxDpr;
    return Math.max(0.7, Math.min(devicePixelRatio || 1, cap) * this.dprScale);
  }

  /** Called every ~1.5s with measured FPS while the tab is visible. */
  reportFps(fps: number): boolean {
    if (this.mode !== 'auto' || fps <= 0) return false;
    if (fps < 34) {
      this.fastWindows = 0;
      if (++this.slowWindows < 2) return false;
      this.slowWindows = 0;
      if (this.active.tier === 'high') {
        this.autoTier = 'medium';
        this.active = PRESETS.medium;
        for (const fn of this.listeners) fn(this.active);
        return true;
      }
      if (this.active.tier === 'medium') {
        this.autoTier = 'low';
        this.active = PRESETS.low;
        for (const fn of this.listeners) fn(this.active);
        return true;
      }
      if (this.dprScale > 0.75) {
        this.dprScale = Math.max(0.75, this.dprScale - 0.12);
        for (const fn of this.listeners) fn(this.active);
        return true;
      }
    } else if (fps > 54 && this.dprScale < 1.0) {
      this.slowWindows = 0;
      if (++this.fastWindows >= 4) {
        this.fastWindows = 0;
        this.dprScale = Math.min(1.0, this.dprScale + 0.1);
        for (const fn of this.listeners) fn(this.active);
        return true;
      }
    } else {
      this.slowWindows = 0;
    }
    return false;
  }
}
