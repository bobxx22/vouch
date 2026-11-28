import * as Haptics from 'expo-haptics'

/**
 * Touch feedback. Every call is best effort: a phone without a vibration motor, or with
 * haptics switched off, must never break a tap.
 */
function quiet(run: () => Promise<void>): void {
  run().catch(() => undefined)
}

export const haptics = {
  /** A control was pressed. */
  tap: () => quiet(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A heavier, deliberate action: opening the payment sheet, confirming. */
  press: () => quiet(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A value changed: a tab, a preset amount, a keypad digit. */
  select: () => quiet(() => Haptics.selectionAsync()),
  /** Money arrived on-chain. */
  success: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
}
