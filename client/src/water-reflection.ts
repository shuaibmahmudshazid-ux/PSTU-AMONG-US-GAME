import * as THREE from 'three';
import type { GameMap } from '../../shared/map.ts';

export const WATER_Y = -0.58;

/**
 * Smart frustum- and distance-culled real-time planar reflection for campus ponds/lakes (y = WATER_Y).
 * - Zero GPU cost when no water is within 95 m or visible inside the camera frustum!
 * - Skips grass & weather particles during the reflection pass and throttles cadence (every 3-4 frames).
 */
export class WaterReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  readonly hasReflection = { value: 0 };
  enabled = true;
  cadence = 4;

  private mirrorCam = new THREE.PerspectiveCamera();
  private lookTarget = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private upVec = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();
  private ponds: THREE.Sphere[] = [];
  private frame = 0;
  private skipDuringReflect: THREE.Object3D[] = [];

  constructor(private waterMesh: THREE.Mesh, map: GameMap, size = 256) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    // Precompute bounding spheres for every pond/canal so frustum + distance checks are O(ponds) (~0.01ms).
    for (const w of map.water) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of w.ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
      const r = Math.hypot(maxX - cx, maxZ - cz) + 4;
      this.ponds.push(new THREE.Sphere(new THREE.Vector3(cx, WATER_Y, cz), r));
    }
  }

  /** Registers heavy secondary objects (grass, snow/rain) to hide during the mirror pass. */
  ignore(...objs: (THREE.Object3D | null | undefined)[]) {
    for (const o of objs) if (o) this.skipDuringReflect.push(o);
  }

  setConfig(enabled: boolean, size: number, cadence: number) {
    this.enabled = enabled;
    this.cadence = Math.max(2, cadence);
    if (!enabled) {
      this.hasReflection.value = 0;
      return;
    }
    if (this.target.width !== size) {
      this.target.setSize(size, size);
    }
  }

  private isWaterVisible(camera: THREE.PerspectiveCamera): boolean {
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    const cam = camera.position;
    for (const s of this.ponds) {
      const dist = cam.distanceTo(s.center) - s.radius;
      if (dist < 46 && this.frustum.intersectsSphere(s)) return true;
    }
    return false;
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, topView: boolean) {
    if (!this.enabled || topView || camera.position.y < WATER_Y + 0.15) {
      this.hasReflection.value = 0;
      return;
    }
    if (!this.isWaterVisible(camera)) {
      this.hasReflection.value = 0;
      return;
    }
    // Render every Nth frame while water is in view (ripples seamlessly hide cadence).
    if ((this.frame++ % this.cadence) !== 0 && this.hasReflection.value > 0.5) return;

    this.mirrorCam.fov = camera.fov;
    this.mirrorCam.aspect = camera.aspect;
    this.mirrorCam.near = Math.max(camera.near, 0.5);
    this.mirrorCam.far = Math.min(camera.far, 220);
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

    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.textureMatrix.multiply(this.mirrorCam.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCam.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevWaterVis = this.waterMesh.visible;
    const prevVis = this.skipDuringReflect.map((o) => o.visible);

    this.waterMesh.visible = false;
    for (const o of this.skipDuringReflect) o.visible = false;
    // IMPORTANT: never toggle renderer.shadowMap.enabled here — that forces Three.js to compile a 2nd set of all shaders!
    renderer.shadowMap.autoUpdate = false;

    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.mirrorCam);
    renderer.setRenderTarget(prevTarget);

    renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.waterMesh.visible = prevWaterVis;
    for (let i = 0; i < this.skipDuringReflect.length; i++) this.skipDuringReflect[i].visible = prevVis[i];
    this.hasReflection.value = 1;
  }
}
