import { describe, expect, it } from 'vitest';
import { INITIAL_FOLLOWING_STATE, checkFollowing, gapAhead, type FollowingState, type Pose } from '../../../src/core/rules/following';
import { parseRegionRules, ruleParam } from '../../../src/core/region';
import euDeRules from '../../../src/regions/eu-de/rules.json';

const EAST = 0;
const LENGTH = 4.3;
const region = parseRegionRules(euDeRules);
const params = {
  minSeconds: ruleParam(region, 'following.too-close', 'minSeconds'),
  holdSeconds: ruleParam(region, 'following.too-close', 'holdSeconds'),
  minSpeed: ruleParam(region, 'following.too-close', 'minSpeed') / 3.6,
  carLength: LENGTH,
};
const kmh = (v: number) => v / 3.6;

/** Follows a car `gap` m ahead (bumper to bumper) at `speed` for `seconds`; returns the faults. */
function follow(gap: number, speed: number, seconds: number, others?: Pose[]) {
  let state: FollowingState = INITIAL_FOLLOWING_STATE;
  const hits: string[] = [];
  const dt = 0.1;
  for (let t = 0; t <= seconds; t += dt) {
    const lead = others ?? [{ x: gap + LENGTH, y: 0, heading: EAST }];
    const r = checkFollowing(state, { x: 0, y: 0, heading: EAST, speed }, lead, t, params, true);
    state = r.state;
    hits.push(...r.hits.map((h) => h.ruleId));
  }
  return hits;
}

describe('gapAhead', () => {
  it('measures bumper to bumper to the nearest car ahead in the lane', () => {
    expect(gapAhead({ x: 0, y: 0, heading: EAST }, [{ x: 30, y: 0, heading: EAST }, { x: 20, y: 0.5, heading: EAST }], LENGTH)).toBeCloseTo(20 - LENGTH);
  });

  it('ignores cars in the next lane, oncoming or behind', () => {
    const car = { x: 0, y: 0, heading: EAST };
    expect(gapAhead(car, [{ x: 20, y: 3.5, heading: EAST }], LENGTH)).toBeNull();
    expect(gapAhead(car, [{ x: 20, y: 0, heading: Math.PI }], LENGTH)).toBeNull();
    expect(gapAhead(car, [{ x: -20, y: 0, heading: EAST }], LENGTH)).toBeNull();
  });
});

describe('checkFollowing (eu-de settings: under 1 s for 3 s, above 20 km/h)', () => {
  it('a 1 s gap or more is fine: about 14 m at 50 km/h', () => {
    expect(follow(15, kmh(50), 10)).toEqual([]);
  });

  it('closer than 1 s for 3 s is one fault', () => {
    expect(follow(10, kmh(50), 10)).toEqual(['following.too-close']);
  });

  it('a short moment too close is not a fault', () => {
    expect(follow(10, kmh(50), 2)).toEqual([]);
  });

  it('slow traffic (20 km/h or less) is not judged', () => {
    expect(follow(3, kmh(15), 10)).toEqual([]);
  });
});
