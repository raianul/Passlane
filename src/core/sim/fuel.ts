/**
 * Fuel use (level 5, eco-driving): a simple model for the fuel meter and the
 * economical-driving reward. Game physics, not a real engine map.
 *
 * With the engine running the car burns an idle amount, plus fuel for the
 * work the engine does pushing the car along (mass × engine acceleration ×
 * speed). The engine is less efficient under heavy load, so flooring the
 * throttle costs more for the same speed gained.
 */

export interface FuelParams {
  /** Idle consumption, l/h. */
  idleLitersPerHour: number;
  massKg: number;
  /** Share of the fuel's energy that moves the car at light load, and how much of it is lost at full load. */
  efficiency: number;
  fullLoadLoss: number;
  /** Energy in a litre of petrol, J. */
  joulesPerLiter: number;
}

/** A compact petrol car. Tuned so a calm town drive reads 7 to 9 l/100 km (the arcade car model has high rolling resistance, so the efficiency is set high to match); not a real engine map. */
export const DEFAULT_FUEL_PARAMS: Readonly<FuelParams> = {
  idleLitersPerHour: 0.6,
  massKg: 1300,
  efficiency: 0.4,
  fullLoadLoss: 0.4,
  joulesPerLiter: 32e6,
};

export interface FuelState {
  /** Fuel used so far, l. */
  liters: number;
  /** Distance driven so far, m. */
  meters: number;
  /** Consumption right now, l/s. */
  rate: number;
}

export const INITIAL_FUEL: FuelState = { liters: 0, meters: 0, rate: 0 };

/**
 * Fuel used per second, l/s. `driveAccel` is what the engine adds (m/s²,
 * before rolling resistance and brakes), `load` the share of full throttle.
 */
export function fuelRate(engineOn: boolean, driveAccel: number, speed: number, load: number, params: FuelParams): number {
  if (!engineOn) return 0;
  const power = Math.max(0, params.massKg * driveAccel * Math.abs(speed));
  const efficiency = params.efficiency * (1 - params.fullLoadLoss * Math.min(1, Math.max(0, load)) ** 2);
  return params.idleLitersPerHour / 3600 + power / (efficiency * params.joulesPerLiter);
}

export function stepFuel(state: FuelState, rate: number, speed: number, dt: number): FuelState {
  return { liters: state.liters + rate * dt, meters: state.meters + Math.abs(speed) * dt, rate };
}

/** Below this distance there is no meaningful average, m. */
const MIN_AVERAGE_DISTANCE = 100;

/** Average consumption over the drive, l/100 km, or null before the car has gone far enough. */
export function averageConsumption(state: FuelState): number | null {
  return state.meters < MIN_AVERAGE_DISTANCE ? null : (state.liters / state.meters) * 100_000;
}

/** Below this speed consumption per distance is meaningless (the meter shows l/h), m/s. */
const MIN_INSTANT_SPEED = 1;

/** Consumption right now, l/100 km, or null when (almost) standing. */
export function instantConsumption(rate: number, speed: number): number | null {
  return Math.abs(speed) < MIN_INSTANT_SPEED ? null : (rate / Math.abs(speed)) * 100_000;
}
