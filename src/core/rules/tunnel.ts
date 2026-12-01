import { pointInPolygon, type Vec2 } from '../geometry';
import type { Zone } from '../world/world';
import { RULE_IDS, type RuleHit } from './types';

/**
 * Low beam in tunnels (StVO Anlage 2, Zeichen 327 Tunnel: whoever drives
 * through the tunnel must use low beam). Judged as the car enters a tunnel
 * zone: low beam on is a reward, off a fault; switched off inside, a fault,
 * once per pass.
 *
 * TODO(rules): Zeichen 327 also forbids turning round in the tunnel; not
 * judged yet.
 */

export interface TunnelRules {
  reward: boolean;
  missing: boolean;
}

export interface TunnelState {
  /** The tunnel the car is in, or null. */
  inside: string | null;
  /** A fault was given in this pass already. */
  reported: boolean;
}

export const INITIAL_TUNNEL_STATE: TunnelState = { inside: null, reported: false };

export function tunnelAt(zones: readonly Zone[], p: Vec2): Zone | null {
  return zones.find((z) => z.type === 'tunnel' && pointInPolygon(p, z.polygon)) ?? null;
}

export function checkTunnel(state: TunnelState, zones: readonly Zone[], position: Vec2, lightsOn: boolean, rules: TunnelRules): { state: TunnelState; hits: RuleHit[] } {
  const hits: RuleHit[] = [];
  const at = { x: position.x, y: position.y };
  const tunnel = tunnelAt(zones, position);
  if (!tunnel) return { state: INITIAL_TUNNEL_STATE, hits };
  if (state.inside !== tunnel.id) {
    if (lightsOn) {
      if (rules.reward) hits.push({ ruleId: RULE_IDS.tunnelLowBeam, position: at });
      return { state: { inside: tunnel.id, reported: false }, hits };
    }
    if (rules.missing) hits.push({ ruleId: RULE_IDS.tunnelLowBeamMissing, position: at });
    return { state: { inside: tunnel.id, reported: true }, hits };
  }
  if (!lightsOn && !state.reported) {
    if (rules.missing) hits.push({ ruleId: RULE_IDS.tunnelLowBeamMissing, position: at });
    return { state: { ...state, reported: true }, hits };
  }
  return { state, hits };
}
