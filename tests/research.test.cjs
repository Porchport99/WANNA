// Exercise the actual TypeScript exports using only synthetic measurements.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');

const code = esbuild.buildSync({
  stdin: {
    contents: `
      export * as banks from '../src/data/chapterQuizzes';
      export * as song from '../src/data/chapter3Curriculum';
      export { getPoseModelName } from '../src/utils/poseModelNames';
      export { calculate2DAngle } from '../src/utils/customPoseTrainer';
      export { calc3DAngle, angleKeysForMode, prepareAngleFrames, exactDtwPath,
        evaluateStudentAnglesLocally } from '../src/components/Chapter3DancePractice';
    `,
    resolveDir: __dirname,
    loader: 'ts',
  },
  define: { 'import.meta.env': '{}' },
  jsx: 'automatic',
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;
const compiled = { exports: {} };
new Function('module', 'exports', 'require', code)(compiled, compiled.exports, require);
const {
  banks,
  song,
  getPoseModelName,
  calculate2DAngle,
  calc3DAngle,
  angleKeysForMode,
  prepareAngleFrames,
  exactDtwPath,
  evaluateStudentAnglesLocally,
} = compiled.exports;

test('each chapter has 10 text questions per activity with one answer', () => {
  for (const chapter of [1, 2, 3]) {
    const data = chapter === 3 ? song : banks;
    for (const kind of ['PRE_TEST', 'LESSON_QUESTIONS', 'POST_TEST']) {
      const key = 'CH' + chapter + '_' + kind;
      const questions = data[key].filter((q) => q.options.every((o) => !o.image));
      assert.equal(questions.length, 10, key);
      for (const q of questions) {
        assert.ok(q.text.trim());
        assert.equal(q.options.length, 4, key);
        assert.ok(q.options.every((o) => o.text.trim()));
        const answers = q.options.filter((o) =>
          kind === 'LESSON_QUESTIONS' ? o.isCorrect : o.key === q.correctAnswer,
        );
        assert.equal(answers.length, 1, key + ' #' + q.id);
      }
    }
  }
});

test('UI indices map to the correct API names, including the two different jib orders', () => {
  assert.deepEqual(
    [0, 1, 2].map((i) => getPoseModelName('wong', i)),
    ['upwong', 'middlewong', 'bottomwong'],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => getPoseModelName('jib', i)),
    ['jibup', 'jibface', 'jibside', 'jibdown', 'jibback'],
  );
});

test('2D and 3D joint angles use the middle point as the vertex', () => {
  const origin = { x: 0, y: 0, z: 0 };
  const x = { ...origin, x: 1 };
  assert.equal(calculate2DAngle(x, origin, { ...origin, y: 1 }), 90);
  assert.equal(calculate2DAngle(x, origin, { ...origin, x: -1 }), 180);
  assert.equal(calculate2DAngle(origin, origin, x), 0);
  assert.equal(calc3DAngle(x, origin, { ...origin, z: 1 }), 90);
});

const keys = angleKeysForMode('full');
const frames = (angle, n = 21) =>
  Array.from({ length: n }, (_, i) => ({
    timestamp: 7 + i * 0.15,
    ...Object.fromEntries(keys.map((k) => [k, angle])),
  }));

test('angle preparation filters invalid readings, sorts and smooths spikes', () => {
  assert.equal(keys.length, 14);
  assert.equal(angleKeysForMode('upper').length, 8);
  const sample = frames(75, 6);
  sample[3].left_elbow = 164;
  sample[0].right_elbow = -5;
  const clean = prepareAngleFrames([...sample.reverse(), sample[0]], keys);
  assert.equal(clean.length, 5);
  assert.ok(clean.every((f) => f.left_elbow === 75));
  assert.ok(clean[0].timestamp < clean.at(-1).timestamp);
});

test('DTW aligns repeated samples monotonically and penalizes dissimilar angles', () => {
  const a = frames(70);
  const b = frames(70, 24);
  const { distance, path } = exactDtwPath(a, b, keys);
  assert.equal(exactDtwPath(a, a, keys).distance, 0);
  assert.ok(distance > 0); // Relative timing differs for unequal sample counts.
  assert.deepEqual(path[0], [0, 0]);
  assert.deepEqual(path.at(-1), [20, 23]);
  for (let i = 1; i < path.length; i++) {
    const diff = path[i].map((v, k) => v - path[i - 1][k]);
    assert.ok(diff.every((v) => v === 0 || v === 1) && diff.includes(1));
  }
  assert.ok(exactDtwPath(a, frames(100), keys).distance > distance);
});

test('browser scoring selects the closest synthetic reference and rejects unusable data', async (t) => {
  const sources = [40, 60, 80, 100].map((x) => frames(x));
  t.mock.method(globalThis, 'fetch', async (url) => {
    const match = /^\/chapter3-database\/teacher_([1-4])\.json$/.exec(url);
    assert.ok(match);
    return Response.json(sources[Number(match[1]) - 1]);
  });
  const matched = await evaluateStudentAnglesLocally(frames(80), 'full');
  assert.equal(matched.matched_teacher_idx, 3);
  assert.equal(matched.score, 100);
  assert.equal(matched.frames_analyzed, 21);
  assert.equal(matched.feedbacks.length, 0);
  const different = await evaluateStudentAnglesLocally(frames(140), 'upper');
  assert.ok(different.score < matched.score);
  await assert.rejects(evaluateStudentAnglesLocally(frames(80, 11), 'full'), /Not enough/);
  sources.fill([]);
  await assert.rejects(evaluateStudentAnglesLocally(frames(80), 'full'), /No usable/);
});
