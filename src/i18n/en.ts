/** English UI strings. Every player-facing text uses one of these keys. */
export const en = {
  'hud.unit.kmh': 'km/h',
  'hud.unit.mph': 'mph',
  'hud.gear.D': 'D',
  'hud.gear.R': 'R',
  'hud.camera.car-up': 'View: car-up',
  'hud.camera.north-up': 'View: north-up',
  'hud.controls':
    'W accelerate   A/D steer   Space/S brake   ←/→ indicators\nH handbrake   R drive/reverse (when stopped)   V camera view',
  'fault.lane.solid-line': 'Crossed a solid line',
  'fault.lane.change-no-indicator': 'Changed lanes without indicating',
  'fault.lane.change-indicator-late': 'Indicated too late',
  'fault.lane.straddling': 'Drove on the lane line too long',
} as const;

export type StringKey = keyof typeof en;
