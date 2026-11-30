import type { StringKey } from './en';

/** German UI strings. Must define every key that en.ts defines. */
export const de: Record<StringKey, string> = {
  'hud.unit.kmh': 'km/h',
  'hud.unit.mph': 'mph',
  'hud.gear.D': 'D',
  'hud.gear.R': 'R',
  'hud.camera.car-up': 'Ansicht: Fahrzeug oben',
  'hud.camera.north-up': 'Ansicht: Norden oben',
  'hud.controls':
    'W Gas   A/D lenken   Leertaste/S Bremse   ←/→ Blinker\nH Handbremse   R Vorwärts/Rückwärts (im Stand)   V Kameraansicht',
  'fault.lane.solid-line': 'Durchgezogene Linie überfahren',
  'fault.lane.change-no-indicator': 'Fahrstreifenwechsel ohne Blinker',
  'fault.lane.change-indicator-late': 'Zu spät geblinkt',
  'fault.lane.straddling': 'Zu lange auf der Fahrstreifenmarkierung gefahren',
  'fault.turn.no-indicator': 'Abgebogen ohne zu blinken',
  'fault.turn.indicator-late': 'Vor dem Abbiegen zu spät geblinkt',
  'fault.turn.wrong-lane': 'Vom falschen Fahrstreifen abgebogen',
  'reward.turn.clean': 'Sauber abgebogen',
  'fault.zebra.passed-crossing': 'Auf den Zebrastreifen gefahren, während jemand ihn überquerte',
  'fault.zebra.passed-waiting': 'Wartende Person am Zebrastreifen nicht über die Straße gelassen',
  'fault.zebra.stopped-on-crossing': 'Auf dem Zebrastreifen angehalten',
  'reward.zebra.yield': 'Fußgänger über die Straße gelassen',
  'fault.collision.pedestrian': 'Fußgänger angefahren',
  'nav.turn.left': 'In {distance} m links abbiegen',
  'nav.turn.right': 'In {distance} m rechts abbiegen',
  'nav.lane.left': 'Linken Fahrstreifen benutzen',
  'nav.lane.right': 'Rechten Fahrstreifen benutzen',
  'nav.finish': 'In {distance} m haben Sie Ihr Ziel erreicht',
  'nav.arrived': 'Sie haben Ihr Ziel erreicht',
  'nav.rerouted': 'Route neu berechnet',
};
