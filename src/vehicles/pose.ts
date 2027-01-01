import type { Mode } from '../types';

export interface VehiclePose {
  mode: Mode;
  color: string;
  /** Degrees clockwise from screen up, as projected on screen. */
  heading: number;
  /** Map pitch in degrees: 0 = seen from straight above. */
  tilt: number;
  /** Roll in degrees, positive = right wing down. */
  bank: number;
  /** Degrees nose up. */
  climb: number;
}

const RAD = Math.PI / 180;

/** View tilt in radians. Smoothly kept off the vertical so each model shows some of its side. */
export function viewTilt(mode: Mode, tilt: number): number {
  const min = mode === 'car' ? 32 : 14;
  const t = Math.max(0, tilt);
  return Math.min(74, Math.sqrt(t * t + min * min)) * RAD;
}

/** Ground yaw (radians, clockwise) whose projection at `tilt` radians points along the on-screen heading. */
export function groundYaw(headingDeg: number, tilt: number): number {
  const h = headingDeg * RAD;
  return Math.atan2(Math.sin(h) * Math.cos(tilt), Math.cos(h));
}
