export interface DialogueLine {
  speaker: string;
  title: string;
  portrait: string;
  text: string;
  tone?: 'ally' | 'advisor' | 'enemy';
  durationSec?: number;
}

export type DialogueTrigger = 'pre_battle' | 'wave_alert' | 'victory' | 'defeat';

export class DialogueManager {
  private queue: DialogueLine[] = [];
  private elapsed = 0;

  get activeLine(): DialogueLine | undefined {
    return this.queue[0];
  }

  get remainingCount(): number {
    return this.queue.length;
  }

  /** Normalized 0..1 progress through the active line's auto-advance duration (#069) */
  get progress(): number {
    const line = this.activeLine;
    if (!line) return 0;
    const configured = line.durationSec ?? 3.6;
    const duration = Number.isFinite(configured) && configured > 0 ? configured : 3.6;
    return Math.max(0, Math.min(1, this.elapsed / duration));
  }

  enqueue(lines: readonly DialogueLine[]): void {
    this.queue.push(...lines);
  }

  advance(): void {
    this.queue.shift();
    this.elapsed = 0;
  }

  skip(): void {
    this.clear();
  }

  clear(): void {
    this.queue.length = 0;
    this.elapsed = 0;
  }

  update(dt: number, paused: boolean): void {
    if (paused || !Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    while (this.activeLine) {
      const configured = this.activeLine.durationSec ?? 3.6;
      const duration = Number.isFinite(configured) && configured > 0 ? configured : 3.6;
      if (this.elapsed + 1e-9 < duration) return;
      this.queue.shift();
      this.elapsed = Math.max(0, this.elapsed - duration);
    }
    this.elapsed = 0;
  }
}
