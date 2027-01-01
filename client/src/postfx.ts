import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** Ultra-lightweight 1-tap cinematic color grading + soft vignette (zero depth reads, zero loops). */
const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uLift: { value: new THREE.Vector3(0, 0, 0.002) },
    uGain: { value: new THREE.Vector3(1.02, 1.01, 0.98) },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.07 },
    uVignette: { value: 0.14 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uLift, uGain;
    uniform float uContrast, uSaturation, uVignette;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = max(base.rgb + uLift, 0.0) * uGain;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSaturation);
      col = mix(col, pow(max(col, 0.0), vec3(uContrast)), 0.45);
      vec2 v = vUv - 0.5;
      col *= clamp(1.0 - dot(v, v) * uVignette * 2.2, 0.65, 1.0);
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

/**
 * Lightweight HDR post-processing pipeline:
 * RenderPass -> selective Emissive Bloom -> 1-tap Color Grading -> OutputPass (ACES Filmic Tone Mapping + sRGB).
 */
export class PostFx {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    touch: boolean,
  ) {
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: touch ? 0 : 2,
      stencilBuffer: true, // keeps the shadow of a person from getting darker where arms and body overlap
      resolveDepthBuffer: false, // no pass reads the depth -> zero depth-blit overhead
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.36, 0.45, 1.38);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(ColorGradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.setMode('day');
  }

  /** Adjusts bloom & lightweight color grading for each time of day. */
  setMode(mode: 'sunrise' | 'day' | 'sunset' | 'night') {
    const u = this.grade.uniforms;
    if (mode === 'night') {
      this.bloom.threshold = 0.9;
      this.bloom.strength = 0.26;
      this.bloom.radius = 0.6;
      (u.uLift.value as THREE.Vector3).set(-0.004, 0.0, 0.008);
      (u.uGain.value as THREE.Vector3).set(0.95, 0.99, 1.07);
      u.uContrast.value = 1.07;
      u.uSaturation.value = 1.06;
      u.uVignette.value = 0.22;
    } else if (mode === 'sunset') {
      this.bloom.threshold = 0.96;
      this.bloom.strength = 0.3;
      this.bloom.radius = 0.56;
      (u.uLift.value as THREE.Vector3).set(0.006, 0.0, -0.005);
      (u.uGain.value as THREE.Vector3).set(1.07, 0.99, 0.91);
      u.uContrast.value = 1.06;
      u.uSaturation.value = 1.12;
      u.uVignette.value = 0.18;
    } else if (mode === 'sunrise') {
      this.bloom.threshold = 1.25;
      this.bloom.strength = 0.34;
      this.bloom.radius = 0.5;
      (u.uLift.value as THREE.Vector3).set(-0.002, 0.002, 0.006);
      (u.uGain.value as THREE.Vector3).set(1.04, 1.01, 0.96);
      u.uContrast.value = 1.05;
      u.uSaturation.value = 1.08;
      u.uVignette.value = 0.16;
    } else {
      this.bloom.threshold = 1.38;
      this.bloom.strength = 0.36;
      this.bloom.radius = 0.45;
      (u.uLift.value as THREE.Vector3).set(0.0, 0.0, 0.002);
      (u.uGain.value as THREE.Vector3).set(1.02, 1.01, 0.98);
      u.uContrast.value = 1.04;
      u.uSaturation.value = 1.07;
      u.uVignette.value = 0.13;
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
