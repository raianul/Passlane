/** English UI strings. Every player-facing text uses one of these keys. */
export const en = {
  'hud.unit.kmh': 'km/h',
  'hud.unit.mph': 'mph',
  'hud.gear.D': 'D',
  'hud.gear.R': 'R',
  'hud.camera.car-up': 'View: car-up',
  'hud.camera.north-up': 'View: north-up',
  'hud.controls':
    '↑/W accelerate   ↓/S brake   ←→/A D steer\nSpace handbrake   R drive/reverse (when stopped)   V camera view',
} as const;

export type StringKey = keyof typeof en;
