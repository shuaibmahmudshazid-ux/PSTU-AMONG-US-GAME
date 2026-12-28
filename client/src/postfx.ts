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

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    touch: boolean,
  ) {
    // Half-float render target preserves HDR values (> 1.0) so bloom triggers cleanly on lights & night windows.
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: touch ? 0 : 2,
      stencilBuffer: true, // keeps the shadow of a person from getting darker where arms and body overlap
      resolveDepthBuffer: false, // no pass reads the depth
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.36, 0.45, 1.38);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** Adjusts bloom for lush outward glow at night/sunset while keeping bright daytime marble crisp. The same on phones: it changes the colours. */
  setMode(mode: 'sunrise' | 'day' | 'sunset' | 'night') {
    if (mode === 'night') {
      this.bloom.threshold = 0.72;
      this.bloom.strength = 0.68;
      this.bloom.radius = 0.72;
    } else if (mode === 'sunset') {
      this.bloom.threshold = 0.96;
      this.bloom.strength = 0.46;
      this.bloom.radius = 0.56;
    } else {
      this.bloom.threshold = 1.38;
      this.bloom.strength = 0.36;
      this.bloom.radius = 0.45;
    }
  }

  /** Prepares the shaders of the scene together, for the picture they will be drawn into. */
  async compile(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    renderer.setRenderTarget(this.composer.readBuffer);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await ready;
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
