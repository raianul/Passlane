import Phaser from 'phaser';

/**
 * What the keyboard says this frame. Turned into a core CarInput by the scene.
 *
 * Layout: W accelerate, A/D steer, Space or S brake, Left/Right arrow
 * indicators, H handbrake, R drive/reverse, V camera view.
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
}

type KeyName = 'w' | 'a' | 's' | 'd' | 'space' | 'left' | 'right' | 'h' | 'r' | 'v';
type PressName = 'r' | 'v' | 'left' | 'right';

export class KeyboardControls {
  private readonly keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  /**
   * One-off presses are counted from 'down' events, not Phaser's JustDown:
   * JustDown loses a tap whose key-up arrives in the same frame.
   */
  private readonly presses: Record<PressName, number> = { r: 0, v: 0, left: 0, right: 0 };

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
      h: K.H,
      r: K.R,
      v: K.V,
    }) as Record<KeyName, Phaser.Input.Keyboard.Key>;
    for (const name of Object.keys(this.presses) as PressName[]) {
      this.keys[name].on('down', () => this.presses[name]++);
    }
  }

  read(): FrameControls {
    const k = this.keys;
    const p = this.presses;
    const controls: FrameControls = {
      steer: (k.d.isDown ? 1 : 0) - (k.a.isDown ? 1 : 0),
      throttle: k.w.isDown ? 1 : 0,
      brake: k.space.isDown || k.s.isDown ? 1 : 0,
      handbrake: k.h.isDown,
      // An even number of taps in one frame cancels out.
      toggleGear: p.r % 2 === 1,
      toggleCamera: p.v % 2 === 1,
      indicatorLeft: p.left > 0,
      indicatorRight: p.right > 0,
    };
    p.r = p.v = p.left = p.right = 0;
    return controls;
  }
}
