import * as THREE from 'three';

export function mountClip(clips: readonly THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  const exact = clips.find(clip => clip.name === name);
  if (exact) return exact;
  // Blender 4.5 exports one NLA clip per object when the track names cannot be shared.
  const tracks = clips.filter(clip => clip.name.startsWith(name + '_')).flatMap(clip => clip.tracks);
  return tracks.length ? new THREE.AnimationClip(name, -1, tracks) : undefined;
}

export class MountAnimation {
  private readonly mixer: THREE.AnimationMixer;
  private readonly gallop?: THREE.AnimationAction;
  private readonly attack?: THREE.AnimationAction;
  private speed = 0;
  private attackTime = Infinity;

  constructor(model: THREE.Object3D, gallop?: THREE.AnimationClip, attack?: THREE.AnimationClip) {
    this.mixer = new THREE.AnimationMixer(model);
    this.gallop = gallop && this.mixer.clipAction(gallop).play();
    this.attack = attack && this.mixer.clipAction(attack).setLoop(THREE.LoopOnce, 1);
    if (this.attack) this.attack.clampWhenFinished = true;
  }

  update(dt: number, speed: number, swing: boolean, swingDuration: number): void {
    this.speed = THREE.MathUtils.damp(this.speed, THREE.MathUtils.clamp(speed, 0, 1.3), 12, dt);
    if (this.attack && swing) {
      this.attackTime = 0;
      this.attack.reset().play().setEffectiveTimeScale(this.attack.getClip().duration / swingDuration);
    }
    this.attackTime += dt / swingDuration;
    const weight = THREE.MathUtils.smoothstep(this.attackTime, 0, 0.18)
      * (1 - THREE.MathUtils.smoothstep(this.attackTime, 0.62, 1));
    this.attack?.setEffectiveWeight(weight);
    this.gallop?.setEffectiveTimeScale(0.36 + 1.25 * this.speed)
      .setEffectiveWeight((0.13 + 0.87 * Math.min(1, this.speed)) * (1 - weight));
    this.mixer.update(dt);
    if (this.attackTime >= 1 && this.attack?.isScheduled()) this.attack.stop();
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
