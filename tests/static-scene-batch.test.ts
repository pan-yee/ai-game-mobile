import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MountAnimation, mountClip } from '../src/game/mountAnimation3d';
import { mergeStaticSceneByMaterial } from '../src/game/staticSceneBatch3d';

describe('static scenery material batches', () => {
  it('bakes nested transforms and reconciles indexed, UV and color attributes', () => {
    const root = new THREE.Group();
    root.position.set(25, 0, 4);
    const group = new THREE.Group();
    group.position.set(2, 3, 4);
    root.add(group);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true });
    const plane = new THREE.PlaneGeometry();
    const positions = plane.getAttribute('position');
    const colors = new Uint8Array(positions.count * 3).fill(128);
    plane.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
    const first = new THREE.Mesh(plane, material);
    first.rotation.x = -Math.PI / 2;
    group.add(first);
    const bare = new THREE.PlaneGeometry().toNonIndexed();
    bare.deleteAttribute('uv');
    bare.deleteAttribute('normal');
    root.add(new THREE.Mesh(bare, material));

    mergeStaticSceneByMaterial(root);

    const result = root.getObjectByName('merged-static') as THREE.Mesh;
    expect(root.children).toEqual([group, result]);
    expect(group.children).toHaveLength(0);
    expect(result.material).toBe(material);
    expect(result.geometry.getIndex()?.count).toBe(12);
    const { position, normal, uv, color } = result.geometry.attributes;
    expect(position.count).toBe(10);
    expect([position.getX(0), position.getY(0), position.getZ(0)]).toEqual([1.5, 3, 3.5]);
    expect(normal.getY(0)).toBeCloseTo(1);
    expect(normal.getZ(4)).toBeCloseTo(1);
    expect([uv.getX(0), uv.getY(0), uv.getY(4)]).toEqual([0, 1, 0]);
    expect(color.getX(0)).toBeCloseTo(128 / 255);
    expect(color.getX(4)).toBe(1);
    expect(plane.getAttribute('color').array).toBe(colors);
  });

  it('preserves shadow signatures, live subtrees and existing instances', () => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    const geometry = new THREE.PlaneGeometry();
    const animated = new THREE.Group();
    const dynamic = new THREE.Mesh(geometry, material);
    animated.add(dynamic);
    const instance = new THREE.InstancedMesh(geometry, material, 2);
    const caster = new THREE.Mesh(geometry, material);
    caster.castShadow = true;
    const receiver = new THREE.Mesh(geometry, material);
    receiver.receiveShadow = true;
    root.add(animated, instance, caster, receiver, new THREE.Mesh(geometry, material),
      new THREE.Mesh(geometry, material));
    mergeStaticSceneByMaterial(root, new Set([animated]));
    expect(root.children).toEqual([animated, instance, caster, receiver, root.getObjectByName('merged-static')]);
    expect(animated.children).toEqual([dynamic]);
  });
});

describe('mounted glTF clips', () => {
  it('joins Blender NLA tracks and blends an attack back to the gallop', () => {
    const root = new THREE.Group();
    const arm = new THREE.Group();
    arm.name = 'WeaponArm';
    root.add(arm);
    const gallop = mountClip([
      new THREE.AnimationClip('Gallop_WeaponArm', 1, [new THREE.NumberKeyframeTrack('WeaponArm.position[x]', [0, 1], [1, 1])]),
      new THREE.AnimationClip('Gallop_HorseBody', 1, [new THREE.NumberKeyframeTrack('.position[z]', [0, 1], [1, 1])])
    ], 'Gallop');
    const attack = new THREE.AnimationClip('Attack', 1,
      [new THREE.NumberKeyframeTrack('WeaponArm.position[x]', [0, 0.5, 1], [0, 3, 0])]);
    expect(gallop?.tracks).toHaveLength(2);
    const animation = new MountAnimation(root, gallop, attack);
    for (let i = 0; i < 30; i++) animation.update(0.05, 1, false, 0.4);
    expect(arm.position.x).toBeCloseTo(1);
    animation.update(0.05, 1, true, 0.4);
    for (let i = 0; i < 3; i++) animation.update(0.05, 1, false, 0.4);
    expect(arm.position.x).toBeCloseTo(3);
    for (let i = 0; i < 10; i++) animation.update(0.05, 1, false, 0.4);
    expect(arm.position.x).toBeCloseTo(1);
    animation.dispose();
    expect(arm.position.x).toBe(0);
  });
});
