export const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type Status = (typeof STAGES)[number] | "CANCELLED";

/**
 * The delivery simulator. Status is a pure function of time since the order was
 * placed, so it works on serverless with no background worker or cron.
 */
export function statusAt(placedAt: number, now: number, stepSeconds = Number(process.env.SIM_STEP_SECONDS || 30)): Status {
  const step = Math.floor(Math.max(0, now - placedAt) / (stepSeconds * 1000));
  return STAGES[Math.min(step, STAGES.length - 1)];
}

export const CANCELLABLE: Status[] = ["PLACED", "ACCEPTED"];
