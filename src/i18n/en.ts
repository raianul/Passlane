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
  'fault.turn.no-indicator': 'Turned without indicating',
  'fault.turn.indicator-late': 'Indicated too late before turning',
  'fault.turn.wrong-lane': 'Turned from the wrong lane',
  'reward.turn.clean': 'Clean turn',
  'fault.zebra.passed-crossing': 'Drove onto a zebra crossing while someone was crossing',
  'fault.zebra.passed-waiting': 'Did not let a waiting pedestrian cross',
  'fault.zebra.stopped-on-crossing': 'Stopped on the zebra crossing',
  'reward.zebra.yield': 'Let the pedestrian cross',
  'fault.collision.pedestrian': 'Hit a pedestrian',
  'nav.turn.left': 'In {distance} m, turn left',
  'nav.turn.right': 'In {distance} m, turn right',
  'nav.lane.left': 'Use the left lane',
  'nav.lane.right': 'Use the right lane',
  'nav.finish': 'In {distance} m, you reach the destination',
  'nav.arrived': 'You have arrived',
  'nav.rerouted': 'Route recalculated',
} as const;

export type StringKey = keyof typeof en;
