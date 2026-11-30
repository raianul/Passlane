import Phaser from 'phaser';

/** What the keyboard says this frame. Turned into a core CarInput by the scene. */
export interface FrameControls {
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  /** Pressed this frame (not held). */
  toggleGear: boolean;
  toggleCamera: boolean;
}

type KeyName = 'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'r' | 'v';

export class KeyboardControls {
  private readonly keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  /**
   * One-off presses are counted from 'down' events, not Phaser's JustDown:
   * JustDown loses a tap whose key-up arrives in the same frame.
   */
  private gearPresses = 0;
  private cameraPresses = 0;

  constructor(scene: Phaser.Scene) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('Keyboard input is not available');
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = keyboard.addKeys({
      up: K.UP,
      down: K.DOWN,
      left: K.LEFT,
      right: K.RIGHT,
      w: K.W,
      a: K.A,
      s: K.S,
      d: K.D,
      space: K.SPACE,
      r: K.R,
      v: K.V,
    }) as Record<KeyName, Phaser.Input.Keyboard.Key>;
    this.keys.r.on('down', () => this.gearPresses++);
    this.keys.v.on('down', () => this.cameraPresses++);
  }

  read(): FrameControls {
    const k = this.keys;
    const left = k.left.isDown || k.a.isDown;
    const right = k.right.isDown || k.d.isDown;
    const controls: FrameControls = {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      throttle: k.up.isDown || k.w.isDown ? 1 : 0,
      brake: k.down.isDown || k.s.isDown ? 1 : 0,
      handbrake: k.space.isDown,
      toggleGear: this.gearPresses % 2 === 1,
      toggleCamera: this.cameraPresses % 2 === 1,
    };
    this.gearPresses = 0;
    this.cameraPresses = 0;
    return controls;
  }
}
