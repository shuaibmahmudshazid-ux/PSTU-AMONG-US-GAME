import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Lightweight HDR post-processing pipeline:
 * RenderPass -> selective Emissive Bloom (threshold > 1.02 so only emissive lights & sun glints bloom)
 * -> OutputPass (ACES Filmic Tone Mapping + sRGB output).
 */
export class PostFx {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private touch: boolean;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    touch: boolean,
  ) {
    this.touch = touch;
    // Half-float render target preserves HDR values (> 1.0) so bloom triggers cleanly on lights & night windows.
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: touch ? 0 : 2,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), touch ? 0.24 : 0.36, 0.45, 1.38);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** Adjusts bloom for lush outward glow at night/sunset while keeping bright daytime marble crisp. */
  setMode(mode: 'day' | 'sunset' | 'night') {
    if (mode === 'night') {
      this.bloom.threshold = 0.72;
      this.bloom.strength = this.touch ? 0.48 : 0.68;
      this.bloom.radius = 0.72;
    } else if (mode === 'sunset') {
      this.bloom.threshold = 0.96;
      this.bloom.strength = this.touch ? 0.32 : 0.46;
      this.bloom.radius = 0.56;
    } else {
      this.bloom.threshold = 1.38;
      this.bloom.strength = this.touch ? 0.24 : 0.36;
      this.bloom.radius = 0.45;
    }
  }

  resize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
  }

  render() {
    this.composer.render();
  }
}
