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
};
