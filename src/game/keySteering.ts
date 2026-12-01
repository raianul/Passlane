/**
 * Keyboard steering feel. A/D are on/off keys, but a car needs gradual
 * steering: holding a key builds the steering up, letting go re-centres it,
 * and at speed the keys steer less, so a short tap at 50 km/h is a small
 * correction, not a swerve. Input shaping only: the car model and the rules
 * are unchanged. Tuned by playtesting.
 */
export const KEY_STEERING = {
  /** Steering input builds up at this rate while a key is held, per s (full in 1/3 s). */
  rampUp: 3,
  /** And returns to straight at this rate when released (or reversed), per s. */
  recentre: 7,
  /** Up to this speed the keys give full steering, m/s (18 km/h): junction turns stay tight. */
  fullBelow: 5,
  /** From this speed (100 km/h) on, the keys give this share of full steering. */
  fastSpeed: 27.8,
  atFast: 0.4,
};

/** Largest steering input the keys give at this speed (m/s): 1 slow, down to `atFast` at speed. */
export function keySteerLimit(speed: number): number {
  const { fullBelow, fastSpeed, atFast } = KEY_STEERING;
  const t = Math.min(1, Math.max(0, (Math.abs(speed) - fullBelow) / (fastSpeed - fullBelow)));
  return 1 + (atFast - 1) * t;
}

/**
 * Next steering input (-1..1) from the keys held (`keys`: -1 left, 0 none, 1
 * right), the current input, the car's speed and the frame time.
 */
export function stepKeySteer(current: number, keys: -1 | 0 | 1, speed: number, dt: number): number {
  const target = keys * keySteerLimit(speed);
  // Building up towards a held key is gradual; letting go or switching sides re-centres quickly.
  const towardsCentre = Math.abs(target) < Math.abs(current) || (current !== 0 && Math.sign(target) !== Math.sign(current));
  const rate = towardsCentre ? KEY_STEERING.recentre : KEY_STEERING.rampUp;
  const step = rate * dt;
  return Math.abs(target - current) <= step ? target : current + Math.sign(target - current) * step;
}
