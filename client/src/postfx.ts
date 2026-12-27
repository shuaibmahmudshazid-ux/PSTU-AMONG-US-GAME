import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * High-performance ACES Filmic rendering + lazy quarter-resolution Emissive Bloom.
 * - On Low / Medium tiers or in Daylight: renders directly in ONE single forward pass
 *   using Three.js native ACESFilmicToneMapping + hardware AA (eliminates 15 full-screen passes!).
 * - On High tier at Sunset / Night: lazily initializes a zero-MSAA HalfFloat composer with
 *   quarter-res UnrealBloomPass for smooth cinematic glow without MacBook/mobile blit stalls.
 */
export class PostFx {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private mode: 'day' | 'sunset' | 'night' = 'day';
  private allowBloom = false;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    allowBloom: boolean,
  ) {
    this.allowBloom = allowBloom;
  }

  get active(): boolean {
    return this.allowBloom && this.mode !== 'day';
  }

  setEnabled(allowBloom: boolean) {
    this.allowBloom = allowBloom;
    if (this.active) this.ensureComposer();
  }

  /** Adjusts bloom for lush outward glow at night/sunset; daytime always uses fast 1-pass direct ACES. */
  setMode(mode: 'day' | 'sunset' | 'night') {
    this.mode = mode;
    if (!this.active) return;
    this.ensureComposer();
    if (!this.bloom) return;
    if (mode === 'night') {
      this.bloom.threshold = 0.78;
      this.bloom.strength = 0.56;
      this.bloom.radius = 0.68;
    } else {
      this.bloom.threshold = 0.98;
      this.bloom.strength = 0.36;
      this.bloom.radius = 0.52;
    }
  }

  private ensureComposer() {
    if (this.composer) return;
    // samples: 0 avoids catastrophic WebGL2 HalfFloat MSAA blit stalls on Apple Silicon / Intel / mobile GPUs.
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(this.width * this.pixelRatio)),
      Math.max(1, Math.floor(this.height * this.pixelRatio)),
      { type: THREE.HalfFloatType, samples: 0 },
    );
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(this.width / 4)), Math.max(1, Math.floor(this.height / 4))),
      0.5,
      0.62,
      0.8,
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.setMode(this.mode);
  }

  resize(w: number, h: number, pixelRatio: number) {
    this.width = w;
    this.height = h;
    this.pixelRatio = pixelRatio;
    if (!this.composer || !this.bloom) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    // Quarter-resolution bloom: 4x fewer pixels blurred, creamier glow, minimal GPU cost
    this.bloom.resolution.set(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));
  }

  render() {
    if (this.active && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
