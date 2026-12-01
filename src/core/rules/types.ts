import type { Vec2 } from '../geometry';

export type Severity = 'reward' | 'minor' | 'serious' | 'critical';
export const SEVERITIES: readonly Severity[] = ['reward', 'minor', 'serious', 'critical'];

/**
 * What a rule checker reports: which rule and where. Severity, points and
 * the message come from the region's scoring.json, never from code.
 */
export interface RuleHit {
  ruleId: string;
  position: Vec2;
}

/** A hit resolved against scoring.json (CLAUDE.md, "Rules to implement"). */
export interface RuleEvent {
  ruleId: string;
  severity: Severity;
  points: number;
  messageKey: string;
  position: Vec2;
}

/** Rule IDs, so checkers, config and tests agree on spelling. */
export const RULE_IDS = {
  solidLine: 'lane.solid-line',
  laneChangeNoIndicator: 'lane.change-no-indicator',
  laneChangeLate: 'lane.change-indicator-late',
  straddling: 'lane.straddling',
  turnNoIndicator: 'turn.no-indicator',
  turnLate: 'turn.indicator-late',
  turnWrongLane: 'turn.wrong-lane',
  turnClean: 'turn.clean',
  zebraPassedCrossing: 'zebra.passed-crossing',
  zebraPassedWaiting: 'zebra.passed-waiting',
  zebraStoppedOnCrossing: 'zebra.stopped-on-crossing',
  zebraYield: 'zebra.yield',
  collisionPedestrian: 'collision.pedestrian',
  signalRedRun: 'signal.red-run',
  signalStoppedPastLine: 'signal.stopped-past-line',
  signalAmberRun: 'signal.amber-run',
  signalStoppedAtRed: 'signal.stopped-at-red',
  stopSignNoStop: 'sign.stop-no-stop',
  stopSignCorrect: 'sign.stop-correct',
  speedOverMinor: 'speed.over-minor',
  speedOverSerious: 'speed.over-serious',
  collisionVehicle: 'collision.vehicle',
  followingTooClose: 'following.too-close',
  wrongWay: 'sign.wrong-way',
  giveWayFailed: 'priority.give-way-failed',
  giveWayRightFailed: 'priority.give-way-right-failed',
  turnOncomingFailed: 'turn.oncoming-failed',
  turnPedestrianFailed: 'turn.pedestrian-failed',
  turnCyclistFailed: 'turn.cyclist-failed',
  collisionCyclist: 'collision.cyclist',
  cyclistPassingDistance: 'overtaking.cyclist-distance',
  hazardReacted: 'hazard.reacted',
  hazardNoReaction: 'hazard.no-reaction',
  busPassedCarefully: 'bus.passed-carefully',
  busPassedTooFast: 'bus.passed-too-fast',
  kerb: 'road.kerb',
  offRoad: 'road.off-road',
  bikeLane: 'lane.bike-lane',
  noOvertaking: 'sign.no-overtaking',
  motorwayMerged: 'motorway.merged',
  motorwayMergeFailed: 'motorway.merge-failed',
  overtakeRight: 'overtaking.right',
  keepRight: 'lane.keep-right',
  fogSpeedMinor: 'speed.fog-minor',
  fogSpeedSerious: 'speed.fog-serious',
  lowBeamOn: 'lights.low-beam',
  lowBeamMissing: 'lights.low-beam-missing',
  roundaboutEntryIndicator: 'roundabout.entry-indicator',
  ecoWarmup: 'eco.engine-warmup',
  ecoHarshAcceleration: 'eco.harsh-acceleration',
  ecoCoasted: 'eco.coasted',
  ecoEconomical: 'eco.economical',
  breakdownHazardLights: 'breakdown.hazard-lights',
  breakdownHazardLightsLate: 'breakdown.hazard-lights-late',
  breakdownStoppedAtSide: 'breakdown.stopped-at-side',
  breakdownStoppedInLane: 'breakdown.stopped-in-lane',
  breakdownTriangle: 'breakdown.warning-triangle',
  breakdownTriangleMissing: 'breakdown.warning-triangle-missing',
  emergencyStopped: 'hazard.emergency-stop',
  obstacleCollision: 'collision.obstacle',
  emergencyHazardLights: 'hazard.warning-lights',
  emergencyHazardLightsMissing: 'hazard.warning-lights-missing',
  tunnelLowBeam: 'lights.tunnel',
  tunnelLowBeamMissing: 'lights.tunnel-missing',
  warningStopped: 'car.warning-stopped',
  warningIgnored: 'car.warning-ignored',
  warningEngineOff: 'car.warning-engine-off',
  warningEngineRunning: 'car.warning-engine-running',
} as const;
