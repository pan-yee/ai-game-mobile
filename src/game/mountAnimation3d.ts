import * as THREE from 'three';

export function mountClip(clips: readonly THREE.AnimationClip[], name: string, aliases: readonly string[] = []): THREE.AnimationClip | undefined {
  const candidates = [name, ...aliases].map(s => s.toLowerCase());
  for (const target of candidates) {
    const exact = clips.find(clip => clip.name.toLowerCase() === target);
    if (exact) return exact;
  }
  // Blender 4.5 exports one NLA clip per object when the track names cannot be shared.
  const tracks = clips.filter(clip => clip.name.startsWith(name + '_')).flatMap(clip => clip.tracks);
  return tracks.length ? new THREE.AnimationClip(name, -1, tracks) : undefined;
}

export class MountAnimation {
  private readonly mixer: THREE.AnimationMixer;
  private readonly idle?: THREE.AnimationAction;
  private readonly gallop?: THREE.AnimationAction;
  private readonly attack?: THREE.AnimationAction;
  private speed = 0;
  private attackTime = Infinity;

  constructor(
    model: THREE.Object3D,
    gallop?: THREE.AnimationClip,
    attack?: THREE.AnimationClip,
    idle?: THREE.AnimationClip
  ) {
    this.mixer = new THREE.AnimationMixer(model);
    this.idle = idle && this.mixer.clipAction(idle).play();
    this.gallop = gallop && this.mixer.clipAction(gallop).play();
    this.attack = attack && this.mixer.clipAction(attack).setLoop(THREE.LoopOnce, 1);
    if (this.attack) this.attack.clampWhenFinished = true;
    if (this.idle) {
      this.idle.setEffectiveWeight(1);
      this.gallop?.setEffectiveWeight(0);
    }
  }

  update(dt: number, speed: number, swing: boolean, swingDuration: number): void {
    this.speed = THREE.MathUtils.damp(this.speed, THREE.MathUtils.clamp(speed, 0, 1.3), 12, dt);
    if (this.attack && swing) {
      this.attackTime = 0;
      const dur = Math.max(0.18, swingDuration);
      this.attack.reset().play().setEffectiveTimeScale(Math.max(0.75, this.attack.getClip().duration / dur));
    }
    this.attackTime += dt / Math.max(0.18, swingDuration);
    const weight = THREE.MathUtils.smoothstep(this.attackTime, 0, 0.16)
      * (1 - THREE.MathUtils.smoothstep(this.attackTime, 0.68, 1));
    this.attack?.setEffectiveWeight(weight);

    if (this.idle) {
      const moveWeight = THREE.MathUtils.clamp(this.speed * 1.25, 0, 1);
      this.idle.setEffectiveWeight((1 - moveWeight) * (1 - weight));
      this.gallop?.setEffectiveTimeScale(0.78 + 0.62 * this.speed)
        .setEffectiveWeight(moveWeight * (1 - weight));
    } else {
      this.gallop?.setEffectiveTimeScale(0.36 + 1.25 * this.speed)
        .setEffectiveWeight((0.13 + 0.87 * Math.min(1, this.speed)) * (1 - weight));
    }

    this.mixer.update(dt);
    if (this.attackTime >= 1 && this.attack?.isScheduled()) this.attack.stop();
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
