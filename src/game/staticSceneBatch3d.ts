import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type SourceMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/** Bake static children in root-local space. Exclude subtrees whose transforms or visibility can change. */
export function mergeStaticSceneByMaterial(
  root: THREE.Group,
  excluded: ReadonlySet<THREE.Object3D> = new Set(),
  disposeGeometry: (mesh: SourceMesh) => void = () => {}
): void {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const orientation = inverse.determinant();
  const buckets = new Map<string, SourceMesh[]>();
  const visit = (node: THREE.Object3D) => {
    if (excluded.has(node) || !node.visible || node instanceof THREE.LOD || (node instanceof THREE.Group && node.renderOrder !== 0)) return;
    if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh)
      && !(node instanceof THREE.SkinnedMesh) && !(node instanceof THREE.BatchedMesh)
      && !Array.isArray(node.material) && !node.material.transparent && !(node.material instanceof THREE.MeshPhysicalMaterial && node.material.transmission > 0)
      && node.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
      && !node.customDepthMaterial && !node.customDistanceMaterial && !node.morphTargetInfluences
      && node.children.length === 0 && node.matrixWorld.determinant() * orientation > 0) {
      const geometry: THREE.BufferGeometry = node.geometry;
      const attributes = Object.keys(geometry.attributes).sort().map(name => {
        const attr = geometry.attributes[name];
        return name === 'uv' || name === 'normal' || name === 'color' ? '' : [name, attr.itemSize, attr.normalized, attr.array.constructor.name].join(':');
      }).filter(Boolean);
      if (geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity
        && Object.keys(geometry.morphAttributes).length === 0) {
        const key = [node.material.id, node.castShadow, node.receiveShadow, node.layers.mask,
          node.renderOrder, node.frustumCulled, ...attributes].join('/');
        const bucket = buckets.get(key) ?? [];
        bucket.push(node);
        buckets.set(key, bucket);
      }
    }
    node.children.forEach(visit);
  };
  root.children.forEach(visit);
  const transform = new THREE.Matrix4();
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(mesh => mesh.geometry.clone());
    for (const name of ['uv', 'normal', 'color']) {
      const itemSize = Math.max(0, ...parts.map(part => part.getAttribute(name)?.itemSize ?? 0));
      if (!itemSize) continue;
      for (const part of parts) {
        const original = part.getAttribute(name);
        if (!original && name === 'normal') part.computeVertexNormals();
        const attr = part.getAttribute(name);
        const data = new Float32Array(part.getAttribute('position').count * itemSize);
        for (let i = 0; i < data.length; i++) {
          const component = i % itemSize;
          data[i] = attr && component < attr.itemSize ? attr.getComponent(Math.floor(i / itemSize), component)
            : name === 'color' ? 1 : 0;
        }
        part.setAttribute(name, new THREE.BufferAttribute(data, itemSize));
      }
    }
    parts.forEach((geometry, i) => {
      geometry.applyMatrix4(transform.multiplyMatrices(inverse, meshes[i].matrixWorld));
      if (!geometry.index) {
        const count = geometry.getAttribute('position').count;
        geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: count }, (_, index) => index), 1));
      }
    });
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    if (!geometry) continue;
    const [source] = meshes;
    const mesh = new THREE.Mesh(geometry, source.material);
    mesh.name = 'merged-static';
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    mesh.renderOrder = source.renderOrder;
    mesh.layers.mask = source.layers.mask;
    mesh.frustumCulled = source.frustumCulled;
    mesh.matrixAutoUpdate = false;
    mesh.userData.sharedMaterial = meshes.some(mesh => mesh.userData.sharedMaterial || mesh.userData.sharedResources);
    root.add(mesh);
    for (const original of meshes) {
      original.removeFromParent();
      disposeGeometry(original);
    }
  }
}

