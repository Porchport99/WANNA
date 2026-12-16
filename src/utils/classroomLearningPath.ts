import type {
  ClassroomChapterNumber,
  ClassroomLearningPlan,
} from '../types';

export type ClassroomStageGroup = 'preTest' | 'theory' | 'practice' | 'postTest' | 'miniGame';

export interface ClassroomPathStep {
  id: string;
  isCompleted: boolean;
  isUnlocked: boolean;
}

export function stageGroupForStep(
  chapter: ClassroomChapterNumber,
  stageId: string,
): ClassroomStageGroup {
  if (chapter === 1) {
    if (stageId === 'ch1-step-1') return 'preTest';
    if (stageId === 'ch1-step-2') return 'theory';
    if (stageId === 'ch1-step-6') return 'postTest';
    return 'practice';
  }

  if (chapter === 2) {
    if (stageId === 'step-1') return 'preTest';
    if (stageId === 'step-2') return 'theory';
    if (stageId.startsWith('step-rhythm-')) return 'miniGame';
    if (stageId === 'step-8') return 'postTest';
    return 'practice';
  }

  if (stageId === 'ch3-step-1') return 'preTest';
  if (stageId === 'ch3-step-2') return 'theory';
  if (stageId === 'ch3-step-minigame') return 'miniGame';
  if (stageId === 'ch3-step-7') return 'postTest';
  return 'practice';
}

export function enabledClassroomChapters(plan: ClassroomLearningPlan): ClassroomChapterNumber[] {
  return plan.chapterOrder.filter(
    (chapter, index, all) => all.indexOf(chapter) === index && plan.chapters[String(chapter) as '1' | '2' | '3']?.enabled,
  );
}

export function filterClassroomSteps<T extends ClassroomPathStep>(
  plan: ClassroomLearningPlan,
  chapter: ClassroomChapterNumber,
  steps: T[],
): T[] {
  const chapterPlan = plan.chapters[String(chapter) as '1' | '2' | '3'];
  if (!chapterPlan?.enabled) return [];
  return steps.filter((step) => chapterPlan[stageGroupForStep(chapter, step.id)]);
}

export function classroomChapterIsComplete<T extends ClassroomPathStep>(steps: T[]): boolean {
  return steps.length > 0 && steps.every((step) => step.isCompleted);
}

export function resolveSequentialClassroomPath<T extends ClassroomPathStep>(
  steps: T[],
  chapterUnlocked: boolean,
): T[] {
  return steps.map((step, index) => ({
    ...step,
    isUnlocked: chapterUnlocked && (index === 0 || steps[index - 1].isCompleted),
  }));
}
