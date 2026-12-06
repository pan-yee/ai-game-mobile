import * as THREE from 'three';

export function createHaloBatchMaterial(sprite: THREE.SpriteMaterial): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    map: sprite.map, color: sprite.color, opacity: sprite.opacity, blending: sprite.blending,
    depthWrite: sprite.depthWrite, transparent: sprite.transparent, toneMapped: sprite.toneMapped,
    fog: sprite.fog
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      mat4 world = modelMatrix * instanceMatrix;
      vec4 mvPosition = viewMatrix * world[3];
      mvPosition.xy += transformed.xy * vec2(length(world[0].xyz), length(world[1].xyz));
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  return material;
}

/** Keep each source transform and parent visibility while submitting the decals or billboards together. */
export class DecorativeInstances {
  private readonly mesh: THREE.InstancedMesh;
  private readonly matrices: THREE.Matrix4[];
  private readonly sourceLayers: number[];

  constructor(scene: THREE.Scene, private readonly sources: readonly THREE.Object3D[],
    geometry: THREE.BufferGeometry, material: THREE.Material, private readonly ownsResources = false,
    name = ownsResources ? 'scenery-halo-batch' : 'scenery-contact-batch') {
    this.matrices = sources.map(() => new THREE.Matrix4());
    this.mesh = new THREE.InstancedMesh(geometry, material, sources.length);
    this.mesh.name = name;
    this.mesh.renderOrder = sources[0].renderOrder;
    this.mesh.castShadow = sources[0].castShadow;
    this.mesh.receiveShadow = sources[0].receiveShadow;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sourceLayers = sources.map(source => source.layers.mask);
    for (const source of sources) source.layers.disableAll();
    scene.add(this.mesh);
    this.update();
  }

  update(): void {
    let count = 0;
    let changed = false;
    for (const source of this.sources) {
      let ancestor: THREE.Object3D | null = source;
      while (ancestor?.visible) ancestor = ancestor.parent;
      if (ancestor) continue;
      source.updateWorldMatrix(true, false);
      const last = this.matrices[count];
      if (!last.equals(source.matrixWorld) || count >= this.mesh.count) {
        last.copy(source.matrixWorld);
        this.mesh.setMatrixAt(count, last);
        changed = true;
      }
      count++;
    }
    this.mesh.count = count;
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.sources.forEach((source, index) => { source.layers.mask = this.sourceLayers[index]; });
    this.mesh.removeFromParent();
    this.mesh.dispose();
    if (this.ownsResources) {
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
    }
  }
}
