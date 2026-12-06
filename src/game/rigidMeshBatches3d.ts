import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Submit independently moving rigid pieces with the same material in a single skinned draw. */
export class RigidMeshBatches {
  private readonly binds: { bone: THREE.Bone; source: THREE.Mesh; layers: number }[] = [];
  private readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly inverse = new THREE.Matrix4();
  private readonly hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  private skeleton?: THREE.Skeleton;

  constructor(private readonly target: THREE.Object3D, sources: readonly THREE.Mesh[]) {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const source of sources) {
      if (Array.isArray(source.material) || source.material.transparent || source instanceof THREE.InstancedMesh
        || source instanceof THREE.SkinnedMesh || source.customDepthMaterial || source.customDistanceMaterial
        || source.material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) continue;
      const attributes = Object.keys(source.geometry.attributes).sort().map(name => {
        const attribute = source.geometry.attributes[name];
        return [name, attribute.itemSize, attribute.normalized, attribute.array.constructor.name].join(':');
      });
      const key = [source.material.id, source.castShadow, source.receiveShadow, source.layers.mask,
        source.renderOrder, ...attributes].join('/');
      const bucket = buckets.get(key) ?? [];
      bucket.push(source);
      buckets.set(key, bucket);
    }
    for (const pieces of buckets.values()) {
      if (pieces.length < 2) continue;
      const start = this.binds.length;
      const geometries = pieces.map((source, i) => {
        const geometry = source.geometry.clone();
        const count = geometry.attributes.position.count;
        if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, index) => index));
        const indices = new Uint16Array(count * 4);
        const weights = new Float32Array(count * 4);
        for (let v = 0; v < count * 4; v += 4) {
          indices[v] = start + i;
          weights[v] = 1;
        }
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
        return geometry;
      });
      const geometry = mergeGeometries(geometries);
      geometries.forEach(part => part.dispose());
      if (!geometry) continue;
      const first = pieces[0];
      const mesh = new THREE.SkinnedMesh(geometry, first.material);
      mesh.name = 'rigid-material-batch';
      mesh.frustumCulled = false;
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.layers.mask = first.layers.mask;
      mesh.renderOrder = first.renderOrder;
      for (const source of pieces) {
        this.binds.push({ source, bone: new THREE.Bone(), layers: source.layers.mask });
        source.layers.disableAll();
      }
      this.meshes.push(mesh);
      target.add(mesh);
    }
    if (!this.binds.length) return;
    this.skeleton = new THREE.Skeleton(this.binds.map(bind => bind.bone));
    for (const mesh of this.meshes) {
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(this.skeleton, new THREE.Matrix4());
    }
    this.update();
  }

  update(): void {
    if (!this.skeleton) return;
    this.target.updateWorldMatrix(true, false);
    this.inverse.copy(this.target.matrixWorld).invert();
    for (const { bone, source } of this.binds) {
      let ancestor: THREE.Object3D | null = source;
      while (ancestor?.visible) ancestor = ancestor.parent;
      if (ancestor) {
        bone.matrixWorld.copy(this.hidden);
      } else {
        source.updateWorldMatrix(true, false);
        bone.matrixWorld.multiplyMatrices(this.inverse, source.matrixWorld);
      }
    }
  }

  dispose(): void {
    for (const { source, layers } of this.binds) source.layers.mask = layers;
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.skeleton?.dispose();
  }
}
