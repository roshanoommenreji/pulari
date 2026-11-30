/** Initial-calibration failures after which the keyboard is offered. */
export const CALIBRATION_FAILURES_BEFORE_OFFER = 3;

/** True once initial calibration has failed three times. */
export function shouldOfferKeyboard(failCount: number): boolean {
  return failCount >= CALIBRATION_FAILURES_BEFORE_OFFER;
}
