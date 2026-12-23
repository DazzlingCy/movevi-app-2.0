// The original 318 × 354 athlete artwork uses three pixels per scene unit.
// One cycle is a full left/right stride. All timings are fractions of a cycle.
export function gait(uphill: boolean) {
  return uphill
    ? { duration: .92, distance: 198, slope: -.175, bone: 66, hipHeight: 142 }
    : { duration: .84, distance: 244, slope: 0, bone: 65, hipHeight: 137 };
}

function ease(start: number, end: number, phase: number) {
  const x = Math.min(1, Math.max(0, (phase - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

export function legPose(uphill: boolean, phase: number) {
  const { slope, bone, distance, hipHeight } = gait(uphill);
  const p = phase % 1;
  const hipY = -hipHeight + 6 * Math.cos(4 * Math.PI * (p - .126));

  // Plant the forefoot against the moving ground. Lift the heel around that
  // pivot before toe-off, then carry the foot past the supporting leg.
  const toe = 22 - distance * p + distance * ease(.45, .977, p) + 25;
  const pitch = 1.18 * (ease(uphill ? .135 : .19, .51, p) - ease(.52, .925, p));
  const clearance = (uphill ? 41 : 36) * Math.sin(Math.PI * Math.max(0, p - .34) / .66) ** 2;
  const x = toe - 25 * Math.cos(pitch) + 17 * Math.sin(pitch);
  const y = -clearance - 17 * Math.cos(pitch) - 25 * Math.sin(pitch);
  const ankleX = x * Math.cos(slope) - y * Math.sin(slope);
  const ankleY = x * Math.sin(slope) + y * Math.cos(slope);

  // Two fixed-length bones intersect at the forward-facing knee.
  const dy = ankleY - hipY;
  const reach = Math.hypot(ankleX, dy);
  const bend = Math.sqrt(Math.max(0, bone * bone - reach * reach / 4)) / reach;
  const kneeX = ankleX / 2 + dy * bend;
  const kneeY = hipY + dy / 2 - ankleX * bend;
  return { hipY, kneeX, kneeY, ankleX, ankleY, angle: slope + pitch, clearance, toe };
}
