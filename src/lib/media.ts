const configuredMediaBaseUrl = '/private-media';
const configuredTeacherVideoUrl = '';

function mediaUrl(path: string): string {
  const normalizedPath = path.replace(/^\/+/, '');
  return configuredMediaBaseUrl
    ? `${configuredMediaBaseUrl}/${normalizedPath}`
    : `/${normalizedPath}`;
}

export const TEACHER_VIDEO_URL = configuredTeacherVideoUrl || mediaUrl('wannadata2.mp4');
export const CHAPTER_1_LESSON_VIDEO_URL = '';
export const CHAPTER_2_LESSON_VIDEO_URL = '';
export const CHAPTER_3_LESSON_VIDEO_URL = '';
