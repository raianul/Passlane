/**
 * Runs the simulation at a fixed rate (default 60 Hz), independent of the
 * render frame rate. Rendering interpolates with the returned alpha.
 */
export class FixedStepper {
  private accumulator = 0;

  constructor(
    readonly stepSeconds = 1 / 60,
    /** Caps catch-up after a long frame (tab switch), to avoid a spiral. */
    readonly maxStepsPerFrame = 5,
  ) {}

  /**
   * Adds `frameSeconds` of real time and calls `step` for each whole fixed
   * step that fits. Returns the interpolation alpha in [0, 1).
   */
  advance(frameSeconds: number, step: (dt: number) => void): number {
    const maxFrame = this.stepSeconds * this.maxStepsPerFrame;
    this.accumulator += Math.min(Math.max(frameSeconds, 0), maxFrame);
    // Small epsilon so float error never drops a step at exact multiples.
    const epsilon = 1e-9;
    while (this.accumulator + epsilon >= this.stepSeconds) {
      step(this.stepSeconds);
      this.accumulator -= this.stepSeconds;
    }
    if (this.accumulator < 0) this.accumulator = 0;
    return this.accumulator / this.stepSeconds;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
