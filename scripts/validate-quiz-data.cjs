const esbuild = require('esbuild');

const source = `
  import {
    CH1_PRE_TEST,
    CH1_LESSON_QUESTIONS,
    CH1_POST_TEST,
    CH2_PRE_TEST,
    CH2_LESSON_QUESTIONS,
    CH2_POST_TEST,
  } from '../src/data/chapterQuizzes.ts';
  import {
    CH3_PRE_TEST,
    CH3_LESSON_QUESTIONS,
    CH3_POST_TEST,
  } from '../src/data/chapter3Curriculum.ts';
  export {
    CH1_PRE_TEST,
    CH1_LESSON_QUESTIONS,
    CH1_POST_TEST,
    CH2_PRE_TEST,
    CH2_LESSON_QUESTIONS,
    CH2_POST_TEST,
    CH3_PRE_TEST,
    CH3_LESSON_QUESTIONS,
    CH3_POST_TEST,
  };
`;

const output = esbuild.buildSync({
  stdin: {
    contents: source,
    resolveDir: __dirname,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

const bundledModule = { exports: {} };
new Function('module', 'exports', 'require', output)(bundledModule, bundledModule.exports, require);

const expectedLengths = {
  CH1_PRE_TEST: 13,
  CH1_LESSON_QUESTIONS: 13,
  CH1_POST_TEST: 13,
  CH2_PRE_TEST: 15,
  CH2_LESSON_QUESTIONS: 15,
  CH2_POST_TEST: 15,
  CH3_PRE_TEST: 10,
  CH3_LESSON_QUESTIONS: 10,
  CH3_POST_TEST: 10,
};

for (const [name, expectedLength] of Object.entries(expectedLengths)) {
  const questions = bundledModule.exports[name];
  if (questions.length !== expectedLength) {
    throw new Error(`${name}: expected ${expectedLength} questions, received ${questions.length}`);
  }
  if (new Set(questions.map((question) => question.id)).size !== questions.length) {
    throw new Error(`${name}: question ids must be unique`);
  }

  for (const question of questions.slice(10)) {
    if (question.options.length !== 4 || question.options.some((option) => !option.image)) {
      throw new Error(`${name} question ${question.id}: expected four image options`);
    }
    if (!name.includes('LESSON') && !question.options.some((option) => option.key === question.correctAnswer)) {
      throw new Error(`${name} question ${question.id}: correct answer is missing`);
    }
  }
}

console.log('Quiz data valid:', expectedLengths);
