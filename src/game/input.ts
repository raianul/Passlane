import Phaser from 'phaser';
import { stepKeySteer } from './keySteering';

/**
 * What the keyboard says this frame. Turned into a core CarInput by the scene.
 *
 * Layout: W accelerate, A/D steer, Space or S brake, Left/Right arrow
 * indicators, Up arrow hazard lights, T warning triangle, L low beam, E engine, H handbrake, R drive/reverse, V camera view, Esc pause.
 *
 * Holding W presses the pedal down gradually (from a light touch to full
 * throttle in about 1.6 s), so a short press accelerates gently; letting go
 * lifts off at once.
 */
export interface FrameControls {
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  /** Pressed this frame (not held). */
  toggleGear: boolean;
  toggleCamera: boolean;
  /** Indicator stalk taps this frame (used from Milestone 3). */
  indicatorLeft: boolean;
  indicatorRight: boolean;
  /** Light switch (L) pressed this frame: low beam on or off. */
  toggleLights: boolean;
  /** Ignition (E) pressed this frame: engine on or off. */
  toggleEngine: boolean;
  /** Hazard warning lights (Up arrow) pressed this frame: on or off. */
  toggleHazards: boolean;
  /** Warning triangle (T) pressed this frame: put it out (after a breakdown). */
  placeTriangle: boolean;
  /** Esc pressed this frame. */
  pause: boolean;
}

type KeyName = 'w' | 'a' | 's' | 'd' | 'space' | 'left' | 'right' | 'up' | 'h' | 'r' | 'v' | 'l' | 'e' | 't' | 'esc';
type PressName = 'r' | 'v' | 'l' | 'e' | 't' | 'up' | 'left' | 'right' | 'esc';

/** Throttle on first pressing W, and how fast it rises while W is held, per s. */
const THROTTLE_START = 0.2;
const THROTTLE_RISE = 0.5;

export class KeyboardControls {
  private readonly keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  /**
   * One-off presses are counted from 'down' events, not Phaser's JustDown:
   * JustDown loses a tap whose key-up arrives in the same frame.
   */
  private readonly presses: Record<PressName, number> = { r: 0, v: 0, l: 0, e: 0, t: 0, up: 0, left: 0, right: 0, esc: 0 };

  constructor(scene: Phaser.Scene) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('Keyboard input is not available');
    const K = Phaser.Input.Keyboard.KeyCodes;
    // addKeys captures these keys, so Space and the arrows don't scroll the page.
    this.keys = keyboard.addKeys({
      w: K.W,
      a: K.A,
      s: K.S,
      d: K.D,
      space: K.SPACE,
      left: K.LEFT,
      right: K.RIGHT,
      up: K.UP,
      h: K.H,
      r: K.R,
      v: K.V,
      l: K.L,
      e: K.E,
      t: K.T,
      esc: K.ESC,
    }) as Record<KeyName, Phaser.Input.Keyboard.Key>;
    for (const name of Object.keys(this.presses) as PressName[]) {
      this.keys[name].on('down', () => this.presses[name]++);
    }
  }

  /** Steering input built up from the A/D keys (see keySteering.ts). */
  private steer = 0;
  /** Throttle built up while W is held. */
  private throttle = 0;

  /** Reads this frame's controls; `dt` is the frame time, s, and `speed` the car's speed, m/s (for steering feel). */
  read(dt: number, speed: number): FrameControls {
    const k = this.keys;
    const p = this.presses;
    const keys = ((k.d.isDown ? 1 : 0) - (k.a.isDown ? 1 : 0)) as -1 | 0 | 1;
    this.steer = stepKeySteer(this.steer, keys, speed, dt);
    this.throttle = k.w.isDown ? Math.min(1, Math.max(THROTTLE_START, this.throttle + THROTTLE_RISE * dt)) : 0;
    const controls: FrameControls = {
      steer: this.steer,
      throttle: this.throttle,
      brake: k.space.isDown || k.s.isDown ? 1 : 0,
      handbrake: k.h.isDown,
      // An even number of taps in one frame cancels out.
      toggleGear: p.r % 2 === 1,
      toggleCamera: p.v % 2 === 1,
      toggleLights: p.l % 2 === 1,
      toggleEngine: p.e % 2 === 1,
      toggleHazards: p.up % 2 === 1,
      placeTriangle: p.t > 0,
      indicatorLeft: p.left > 0,
      indicatorRight: p.right > 0,
      pause: p.esc > 0,
    };
    p.r = p.v = p.l = p.e = p.t = p.up = p.left = p.right = p.esc = 0;
    return controls;
  }
}
