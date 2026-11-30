import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../src/core/geometry';
import { detectMarkingContacts } from '../../../src/core/rules/markingContact';
import { INITIAL_SOLID_LINE_STATE, checkSolidLines, type SolidLineState } from '../../../src/core/rules/solidLine';
import type { Marking } from '../../../src/core/world/world';

const solid: Marking = { id: 'S', type: 'solid', width: 0.12, points: [{ x: 0, y: 0 }, { x: 0, y: 100 }], bikeEdge: false };
const dashed: Marking = { id: 'D', type: 'dashed', width: 0.12, points: [{ x: 10, y: 0 }, { x: 10, y: 100 }], bikeEdge: false };
const markings = [solid, dashed];
const byId = new Map(markings.map((m) => [m.id, m]));

/** One wheel at x, moving from prevX. */
function step(state: SolidLineState, prevX: number, x: number) {
  const contacts = detectMarkingContacts([{ x: prevX, y: 50 }], [{ x, y: 50 }], markings);
  return checkSolidLines(state, contacts, byId);
}

describe('detectMarkingContacts', () => {
  it('touches a line when the wheel is within paint + tyre width', () => {
    const at = (x: number): Map<string, Vec2> => detectMarkingContacts([{ x, y: 50 }], [{ x, y: 50 }], [solid]);
    expect(at(0.15).has('S')).toBe(true);
    expect(at(0.2).has('S')).toBe(false);
  });

  it('catches a wheel that jumped over a line in one step', () => {
    const contacts = detectMarkingContacts([{ x: -1, y: 50 }], [{ x: 1, y: 50 }], [solid]);
    expect(contacts.get('S')).toEqual({ x: 0, y: 50 });
  });

  it('counts a line running between the wheels as contact (car straddling it)', () => {
    // Car diagonal over x = 0: left wheels at x = -1, right wheels at x = +1.
    const wheels = [
      { x: -1, y: 48 },
      { x: 1, y: 48 },
      { x: -1, y: 51 },
      { x: 1, y: 51 },
    ];
    expect(detectMarkingContacts(wheels, wheels, [solid]).has('S')).toBe(true);
  });

  it('ignores lines beyond their ends', () => {
    const contacts = detectMarkingContacts([{ x: -1, y: 150 }], [{ x: 1, y: 150 }], [solid]);
    expect(contacts.size).toBe(0);
  });
});

describe('checkSolidLines', () => {
  it('reports one hit when a wheel touches a solid line', () => {
    const r = step(INITIAL_SOLID_LINE_STATE, -1, 0);
    expect(r.hits).toEqual([{ ruleId: 'lane.solid-line', position: { x: 0, y: 50 } }]);
  });

  it('does not repeat while the wheel stays on the line', () => {
    const first = step(INITIAL_SOLID_LINE_STATE, -1, 0);
    const second = step(first.state, 0, 0.05);
    expect(second.hits).toHaveLength(0);
  });

  it('reports again after leaving and touching the line again', () => {
    const on = step(INITIAL_SOLID_LINE_STATE, -1, 0);
    const leaving = step(on.state, 0, 0.3); // path starts on the line: still in contact
    const off = step(leaving.state, 0.3, 2);
    const back = step(off.state, 2, 0);
    expect(leaving.hits).toHaveLength(0);
    expect(off.state.touching.size).toBe(0);
    expect(back.hits).toHaveLength(1);
  });

  it('ignores dashed lines', () => {
    const r = step(INITIAL_SOLID_LINE_STATE, 9, 11);
    expect(r.hits).toHaveLength(0);
  });
});
