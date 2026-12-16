export const hasVision = import.meta.env.WANNA_HAS_VISION === true;
export const predictionPath =
  import.meta.env.VITE_LOCAL_PREDICTION === 'true' ? '/local-prediction' : '';

// A non-email key isolates local study progress from account records.
export const studyKey = 'study-local-v1';

export function resetStudyProgress() {
  if (!window.confirm('ล้างคำตอบ คะแนน และประวัติของชุดศึกษาบนเบราว์เซอร์นี้หรือไม่')) return;
  const keys = Object.keys(localStorage).filter(
    (key) => key.startsWith('wanna_') && key.endsWith('_' + studyKey),
  );
  keys.forEach((key) => localStorage.removeItem(key));
  window.location.reload();
}
