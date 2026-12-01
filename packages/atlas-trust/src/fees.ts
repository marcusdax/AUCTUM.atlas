/**
 * Canonical fee schedule — single source of truth for the AUCTUM platform.
 *
 * Platform fee: 15% (requester-paid, never deducted from worker payout)
 * Instant payout: 1.5% (worker-paid, min $0.50, max $5.00)
 * Triage fee: 2.5%
 *
 * Basis points avoid floating-point disagreements across devices.
 * This matches fieldwright/core/model Engines.kt FeeEngine.
 */

export const FeeSchedule = {
  PLATFORM_FEE_BP: 1_500,
  INSTANT_PAYOUT_FEE_BP: 150,
  INSTANT_PAYOUT_MIN_FEE_CENTS: 50,
  INSTANT_PAYOUT_MAX_FEE_CENTS: 500,
  TRIAGE_FEE_BP: 250,
  MILEAGE_RATE_CENTS_PER_MILE: 67,
} as const;

export function applyBasisPoints(amountCents: number, bp: number): number {
  return Math.floor((amountCents * bp + 5_000) / 10_000);
}

export function platformFeeCents(bountyCents: number): number {
  if (bountyCents <= 0) return 0;
  return applyBasisPoints(bountyCents, FeeSchedule.PLATFORM_FEE_BP);
}

export function instantPayoutFeeCents(amountCents: number): number {
  if (amountCents <= 0) return 0;
  const raw = applyBasisPoints(amountCents, FeeSchedule.INSTANT_PAYOUT_FEE_BP);
  return Math.min(
    amountCents,
    Math.max(FeeSchedule.INSTANT_PAYOUT_MIN_FEE_CENTS, Math.min(FeeSchedule.INSTANT_PAYOUT_MAX_FEE_CENTS, raw)),
  );
}
