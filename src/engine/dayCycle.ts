export const DAY_CYCLE_SECONDS = 180;
export const SUN_ORBIT_TILT = 0.36;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export function computeSunPhaseOffset(x: number, y: number, z: number): number {
  const len = Math.hypot(x, y, z);
  if (len < 0.001) {
    return 0.6;
  }
  const ux = x / len;
  const uy = y / len;
  const uz = z / len;
  const peakTheta = Math.atan2(
    uy * Math.sin(SUN_ORBIT_TILT) + uz * Math.cos(SUN_ORBIT_TILT),
    ux,
  );
  // Start in bright morning/mid-morning moving toward noon -> sunset -> night
  return peakTheta - 0.5;
}

export function computeSunDir<T extends Vec3Like>(
  elapsed: number,
  sunPhaseOffset: number,
  out: T,
): T {
  const theta =
    sunPhaseOffset + elapsed * ((Math.PI * 2) / DAY_CYCLE_SECONDS);
  const sinT = Math.sin(theta);
  const x = Math.cos(theta);
  const y = sinT * Math.sin(SUN_ORBIT_TILT);
  const z = sinT * Math.cos(SUN_ORBIT_TILT);
  const len = Math.hypot(x, y, z) || 1;
  out.x = x / len;
  out.y = y / len;
  out.z = z / len;
  return out;
}
