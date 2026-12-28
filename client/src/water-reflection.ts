import * as THREE from 'three';

export const WATER_Y = -1.15; // the banks and the bed in ground.ts follow it

/**
 * Lightweight real-time planar mirror reflection for the campus ponds/lakes (y = WATER_Y).
 * Renders a mirrored virtual camera into a compact render target every 2nd frame so buildings,
 * trees, bridges, and sky reflect genuinely on the water without hurting FPS.
 */
export class WaterReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  readonly hasReflection = { value: 0 };
  private mirrorCam = new THREE.PerspectiveCamera();
  private lookTarget = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private upVec = new THREE.Vector3();
  private frame = 0;
  private stale = true;
  private ponds: THREE.Box3[] = [];
  private view = new THREE.Frustum();
  private clip = new THREE.Matrix4();

  constructor(private waterMesh: THREE.Mesh, touch: boolean) {
    const size = touch ? 256 : 384;
    this.target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    // Boxes around the pieces of water: one box around all of them would nearly always be in view.
    const { position } = waterMesh.geometry.attributes, index = waterMesh.geometry.index!, cells = new Map<string, THREE.Box3>(), p = new THREE.Vector3();
    waterMesh.updateMatrixWorld();
    for (let i = 0; i < index.count; i += 3) {
      const at = [0, 1, 2].map((k) => index.getX(i + k)), key = `${Math.floor(position.getX(at[0]) / 40)},${Math.floor(position.getZ(at[0]) / 40)}`;
      if (!cells.has(key)) cells.set(key, new THREE.Box3());
      for (const k of at) cells.get(key)!.expandByPoint(p.fromBufferAttribute(position, k).applyMatrix4(waterMesh.matrixWorld));
    }
    this.ponds = [...cells.values()];
  }

  private inView(camera: THREE.PerspectiveCamera) {
    this.view.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return this.ponds.some((b) => this.view.intersectsBox(b));
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, topView: boolean) {
    if (topView || camera.position.y < WATER_Y + 0.15) {
      this.hasReflection.value = 0;
      return;
    }
    // Render every 2nd frame (rippling water hides the cadence and halves GPU cost).
    const rest = (this.frame++ & 1) === 1 && this.hasReflection.value > 0.5;
    if (!this.inView(camera)) { this.stale = true; return; } // nobody sees the water, so nobody sees the mirror
    if (rest && !this.stale) return;
    this.stale = false;

    // Reflect camera position, forward vector, and up vector across the horizontal plane y = WATER_Y.
    this.mirrorCam.fov = camera.fov;
    this.mirrorCam.aspect = camera.aspect;
    this.mirrorCam.near = camera.near;
    this.mirrorCam.far = Math.min(camera.far, 420);
    this.mirrorCam.updateProjectionMatrix();

    this.mirrorCam.position.copy(camera.position);
    this.mirrorCam.position.y = 2 * WATER_Y - camera.position.y;

    camera.getWorldDirection(this.forward);
    this.forward.y = -this.forward.y;
    this.lookTarget.copy(this.mirrorCam.position).add(this.forward);

    this.upVec.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.upVec.y = -this.upVec.y;
    this.mirrorCam.up.copy(this.upVec);
    this.mirrorCam.lookAt(this.lookTarget);
    this.mirrorCam.updateMatrixWorld();

    // Bias matrix maps clip-space [-1, 1] -> UV [0, 1]
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.textureMatrix.multiply(this.mirrorCam.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCam.matrixWorldInverse);

    // Render reflected scene into offscreen render target (hiding water itself + disabling shadow re-render)
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevWaterVis = this.waterMesh.visible;
    this.waterMesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.mirrorCam);
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.waterMesh.visible = prevWaterVis;
    this.hasReflection.value = 1;
  }
}
