export type WannaFeedbackKind =
  | 'correct'
  | 'wrong'
  | 'complete'
  | 'uncomplete'
  | 'tempo-faster'
  | 'tempo-slower';

export const WANNA_FEEDBACK_EVENT = 'wanna:feedback';
export const WANNA_FEEDBACK_UNLOCK_EVENT = 'wanna:feedback-unlock';

export function playWannaFeedback(kind: WannaFeedbackKind) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<WannaFeedbackKind>(WANNA_FEEDBACK_EVENT, { detail: kind }));
}

export function unlockWannaFeedbackAudio() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(WANNA_FEEDBACK_UNLOCK_EVENT));
}
