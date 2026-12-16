export interface VoicePrompt {
  id: string;
  text: string;
  src: string;
}

const createVoicePrompt = (id: string, text: string): VoicePrompt => ({
  id,
  text,
  src: '', // Recorded audio is excluded. Keep the original caption.
});

export const VOICE_PROMPTS = {
  holdPose: createVoicePrompt('hold-pose', 'ค้างท่าไว้ค่ะ'),
  countdown4: createVoicePrompt('countdown-4', 'สี่'),
  countdown3: createVoicePrompt('countdown-3', 'สาม'),
  countdown2: createVoicePrompt('countdown-2', 'สอง'),
  countdown1: createVoicePrompt('countdown-1', 'หนึ่ง'),
  turnSide: createVoicePrompt('turn-side', 'หันตัวข้างให้กล้องเห็นครึ่งตัวค่ะ'),
  rightElbowRelax: createVoicePrompt('right-elbow-relax', 'คลายศอกขวาออกเล็กน้อยค่ะ'),
  rightElbowBend: createVoicePrompt('right-elbow-bend', 'งอศอกขวาให้มากขึ้นค่ะ'),
  rightElbowExtend: createVoicePrompt('right-elbow-extend', 'ยืดศอกขวาออกให้มากขึ้นค่ะ'),
  rightElbowIn: createVoicePrompt('right-elbow-in', 'หุบศอกขวาเข้าหาตัวค่ะ'),
  leftElbowRelax: createVoicePrompt('left-elbow-relax', 'คลายศอกซ้ายออกเล็กน้อยค่ะ'),
  leftElbowBend: createVoicePrompt('left-elbow-bend', 'งอศอกซ้ายให้มากขึ้นค่ะ'),
  leftElbowExtend: createVoicePrompt('left-elbow-extend', 'ยืดศอกซ้ายออกให้มากขึ้นค่ะ'),
  leftElbowIn: createVoicePrompt('left-elbow-in', 'หุบศอกซ้ายเข้าหาตัวค่ะ'),
  rightHandBackDown: createVoicePrompt('right-hand-back-down', 'ลดมือขวาไปใกล้ระดับสะโพกด้านหลังค่ะ'),
  rightHandBackUp: createVoicePrompt('right-hand-back-up', 'ยกมือขวาขึ้นจากด้านหลังเล็กน้อยค่ะ'),
  rightHandBackClose: createVoicePrompt('right-hand-back-close', 'วางมือขวาไว้ด้านหลังให้ใกล้ลำตัวค่ะ'),
  rightHandDown: createVoicePrompt('right-hand-down', 'ขยับมือขวาลงมาค่ะ'),
  rightHandUp: createVoicePrompt('right-hand-up', 'ยกมือขวาขึ้นไปค่ะ'),
  rightHandIn: createVoicePrompt('right-hand-in', 'ขยับมือขวาเข้าหาตัวค่ะ'),
  rightHandOut: createVoicePrompt('right-hand-out', 'ยื่นมือขวาออกไปค่ะ'),
  leftHandBackDown: createVoicePrompt('left-hand-back-down', 'ลดมือซ้ายไปใกล้ระดับสะโพกด้านหลังค่ะ'),
  leftHandBackUp: createVoicePrompt('left-hand-back-up', 'ยกมือซ้ายขึ้นจากด้านหลังเล็กน้อยค่ะ'),
  leftHandBackClose: createVoicePrompt('left-hand-back-close', 'วางมือซ้ายไว้ด้านหลังให้ใกล้ลำตัวค่ะ'),
  leftHandDown: createVoicePrompt('left-hand-down', 'ขยับมือซ้ายลงมาค่ะ'),
  leftHandUp: createVoicePrompt('left-hand-up', 'ยกมือซ้ายขึ้นไปค่ะ'),
  leftHandIn: createVoicePrompt('left-hand-in', 'ขยับมือซ้ายเข้าหาตัวค่ะ'),
  leftHandOut: createVoicePrompt('left-hand-out', 'ยื่นมือซ้ายออกไปค่ะ'),
  rightFingersClose: createVoicePrompt('right-fingers-close', 'ชิดนิ้วมือขวาให้แน่นค่ะ'),
  leftFingersClose: createVoicePrompt('left-fingers-close', 'ชิดนิ้วมือซ้ายให้แน่นค่ะ'),
  rightJibPalmUp: createVoicePrompt('right-jib-palm-up', 'หงายฝ่ามือขึ้นและจัดนิ้วจีบให้ถูกต้องค่ะ'),
  rightJibPalmDown: createVoicePrompt('right-jib-palm-down', 'คว่ำฝ่ามือลงและจัดนิ้วจีบให้ถูกต้องค่ะ'),
  rightJibShape: createVoicePrompt('right-jib-shape', 'ชิดนิ้วมือขวาให้เป็นรูปจีบค่ะ'),
  leftJibPalmUp: createVoicePrompt('left-jib-palm-up', 'หงายฝ่ามือขึ้นและจัดนิ้วจีบมือซ้ายให้ถูกต้องค่ะ'),
  leftJibPalmDown: createVoicePrompt('left-jib-palm-down', 'คว่ำฝ่ามือลงและจัดนิ้วจีบมือซ้ายให้ถูกต้องค่ะ'),
  leftJibShape: createVoicePrompt('left-jib-shape', 'ชิดนิ้วมือซ้ายให้เป็นรูปจีบค่ะ'),
} as const;

export const COUNTDOWN_VOICE_PROMPTS: Record<number, VoicePrompt> = {
  4: VOICE_PROMPTS.countdown4,
  3: VOICE_PROMPTS.countdown3,
  2: VOICE_PROMPTS.countdown2,
  1: VOICE_PROMPTS.countdown1,
};

export const VOICE_PROMPT_LIST = Object.values(VOICE_PROMPTS);
