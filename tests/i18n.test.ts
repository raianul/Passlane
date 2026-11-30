import { afterEach, describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { isStringKey, setLocale, t } from '../src/i18n';
import euDeRules from '../src/regions/eu-de/rules.json';
import euDeScoring from '../src/regions/eu-de/scoring.json';
import regions from '../src/regions/regions.json';

describe('i18n', () => {
  afterEach(() => setLocale('en'));

  it('German defines exactly the English keys', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it('switches locale', () => {
    setLocale('de');
    expect(t('hud.camera.north-up')).toBe('Ansicht: Norden oben');
  });

  it('every scored event has its message, and every fault an explanation (eu-de)', () => {
    for (const [ruleId, entry] of Object.entries(euDeScoring.events)) {
      expect(isStringKey(entry.messageKey), entry.messageKey).toBe(true);
      if (entry.severity !== 'reward') expect(isStringKey(`why.${ruleId}`), `why.${ruleId}`).toBe(true);
    }
    expect(Object.keys(euDeRules.rules).every((id) => id in euDeScoring.events)).toBe(true);
  });

  it('every region in regions.json has a name and a description', () => {
    for (const { id } of regions.regions) {
      expect(isStringKey(`region.${id}.name`), id).toBe(true);
      expect(isStringKey(`region.${id}.detail`), id).toBe(true);
    }
  });
});
