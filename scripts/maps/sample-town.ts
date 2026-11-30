import { MapBuilder } from '../roads/builder.ts';

/**
 * Builder showcase (not a level): a small town with a signal junction, a
 * T-junction with a stop sign, a one-way street, a Zone 30, a play street,
 * a zebra, a rural stretch leaving town, and some traffic. Open it in the
 * dev server with ?map=sample-town.
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 420 })
      // Main street west-east at y = 120, a cross street north-south at x = 200.
      .node('W', 20, 120)
      .node('X', 200, 120)
      .node('E', 330, 120)
      .node('FarE', 410, 120)
      .node('N', 200, 20)
      .node('S', 200, 260)
      .node('SW', 60, 260)
      .node('SE', 330, 260)
      .road('main-w', { from: 'W', to: 'X' })
      .road('main-e', { from: 'X', to: 'E' })
      .road('rural', { from: 'E', to: 'FarE' })
      .road('north', { from: 'N', to: 'X' })
      .road('south', { from: 'X', to: 'S' })
      // A one-way street (westbound only) along the bottom, and a residential loop.
      .road('oneway', { from: 'SE', to: 'S', lanes: { fwd: 1, rev: 0 } })
      .road('resi', { from: 'S', to: 'SW' })
      .road('east-link', { from: 'E', to: 'SE' })
      .junction('X', { type: 'signals', greenSeconds: 10, groups: { 'main-w': 'A', 'main-e': 'A', north: 'B', south: 'B' } })
      .junction('E', { type: 'stop', roads: ['east-link'] })
      .junction('S', { type: 'give-way', roads: ['south'] })
      // Town ends at x = 350: the rural stretch beyond is 100.
      .area('town', 'built-up', [[0, 0], [350, 0], [350, 420], [0, 420]], { townName: 'Musterstadt' })
      .area('zone30', 'speed-zone', [[0, 200], [350, 200], [350, 420], [0, 420]], { limit: 30 })
      .area('play', 'play-street', [[40, 230], [110, 230], [110, 290], [40, 290]])
      .zebra('zebra-main', 'main-w', 110)
      .pedestrian('ped-main', 'zebra-main', 'right', 50)
      .vehicle('lead', { path: [['main-w', 'fwd', 1], ['main-e', 'fwd', 1], ['rural', 'fwd', 1]], at: 40, speed: 45 })
      .vehicle('cross', { path: [['north', 'fwd', 1], ['south', 'fwd', 1]], at: 20, speed: 40, startSeconds: 4 })
      .start('main-w', 'fwd', 1, 10)
      .finish('rural', 'fwd', 1, 40)
      .build()
  );
}
