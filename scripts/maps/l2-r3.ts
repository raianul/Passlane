import { MapBuilder, bend } from '../roads/builder.ts';

/**
 * Level 2, route 3 (Road signs, hard): a country road with a no-overtaking
 * stretch behind a slow car, a 70 limit, into town; a stop sign at the ring
 * road (turn right), give way to the high street traffic and turn left onto
 * it, then turn right into a one-way street. The street opposite is a
 * one-way street coming towards you (no entry).
 *
 *                           N2
 *                           |
 *              QW --quarry->J3 --church-> CE
 *                           |
 *   RW ------ K ---ring---- J2
 *            |  \           |
 *           (stop)          S2
 *            |
 *   CW ---~ country
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 600 })
      .node('CW', 10, 580)
      .node('K', 300, 330)
      .node('CN', 300, 10)
      .node('RW', 150, 330)
      .node('J2', 470, 330)
      .node('S2', 470, 590)
      .node('J3', 470, 150)
      .node('N2', 470, 10)
      .node('QW', 330, 150)
      .node('CE', 590, 150)
      .road('country', { from: 'CW', to: 'K', via: [[120, 580], ...bend([120, 580], [250, 580], [280, 480], 10), ...bend([280, 480], [300, 413], [300, 380], 10)] })
      .road('country-n', { from: 'K', to: 'CN' })
      .road('ring-w', { from: 'K', to: 'RW' })
      .road('ring-e', { from: 'K', to: 'J2' })
      .road('high-s', { from: 'J2', to: 'S2' })
      .road('high-n', { from: 'J2', to: 'J3' })
      .road('high-n2', { from: 'J3', to: 'N2' })
      .road('quarry', { from: 'QW', to: 'J3', lanes: { fwd: 1, rev: 0 } })
      .road('church', { from: 'J3', to: 'CE', lanes: { fwd: 1, rev: 0 } })
      .junction('K', { type: 'stop', roads: ['country', 'country-n'] })
      .junction('J2', { type: 'give-way', roads: ['ring-e'] })
      .junction('J3', { type: 'give-way', roads: ['quarry'] })
      .noOvertaking('no-overtaking', 'country', 'both', 40, 250)
      .limit('limit-70', 'country', 'both', 250, 330, 70)
      .area('town', 'built-up', [[100, -10], [610, -10], [610, 430], [100, 430]], { townName: 'Birkenfeld' })
      // A slow car ahead on the country road: no overtaking. It goes straight on at K (after stopping).
      .vehicle('slow', { path: [['country', 'fwd', 1], ['country-n', 'fwd', 1]], at: 60, speed: 60 })
      .vehicle('oncoming', { path: [['country-n', 'rev', 1], ['country', 'rev', 1]], at: 200, speed: 50, startSeconds: 5 })
      // High street traffic around J2.
      .vehicle('north-1', { path: [['high-s', 'rev', 1], ['high-n', 'fwd', 1], ['high-n2', 'fwd', 1]], at: 20, speed: 45, triggerDistance: 330 })
      .vehicle('south-1', { path: [['high-n2', 'rev', 1], ['high-n', 'rev', 1], ['high-s', 'fwd', 1]], at: 10, speed: 45, triggerDistance: 380 })
      .vehicle('south-2', { path: [['high-n2', 'rev', 1], ['high-n', 'rev', 1], ['high-s', 'fwd', 1]], at: 10, speed: 45, triggerDistance: 260 })
      .start('country', 'fwd', 1, 12)
      .finish('church', 'fwd', 1, 80)
      .build()
  );
}
