/**
 * The demo workspace watches endpoints that misbehave on a fixed timetable, so
 * the incidents it shows are real detections of real failures.
 */
export const DRILL_CYCLE_MINUTES = 30;
export const DRILL_OUTAGE_MINUTES = 5;

export function drillIsDown(now: Date): boolean {
  return now.getUTCMinutes() % DRILL_CYCLE_MINUTES < DRILL_OUTAGE_MINUTES;
}
