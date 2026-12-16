// Test against a local production build with a temporary browser profile.
// Chrome supplies synthetic video. Abort all non-loopback HTTP requests.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { resolve } = require('node:path');

const mode = process.argv[2];
if (!['guest', 'camera'].includes(mode)) throw new Error('Expected guest or camera mode.');

async function run(scenario) {
  const { preview } = await import('vite');
  const server = await preview({
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 4189, strictPort: true },
  });
  let browser;
  try {
    const executablePath = process.env.WANNA_TEST_BROWSER;
    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : { channel: 'chrome' }),
      headless: true,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--disable-background-networking',
        '--disable-sync',
        '--no-first-run',
      ],
    });
    const context = await browser.newContext({
      locale: 'th-TH',
      viewport: { width: 1440, height: 972 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const base = server.resolvedUrls.local[0];
    const page = await context.newPage();
    const errors = [],
      requests = [];
    page.setDefaultTimeout(16000);
    await context.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(base).origin && !['blob:', 'data:'].includes(u.protocol)) {
        errors.push('Unexpected origin ' + u.origin);
        return route.abort();
      }
      requests.push(u.pathname);
      return route.continue();
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400)
        errors.push(response.status() + ' ' + new URL(response.url()).pathname);
    });
    const btn = (name) =>
      page.getByRole('button', { name, exact: typeof name === 'string' }).first();
    const content = () => page.locator('body').innerText();
    await scenario({ page, btn, content, requests, base });
    assert.deepEqual(errors, []);
    console.log('No page errors, failed HTTP responses or external requests.');
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

function lessonQuestions() {
  const bundle = buildSync({
    entryPoints: [resolve('src/data/chapterQuizzes.ts')],
    platform: 'node',
    format: 'cjs',
    bundle: true,
    write: false,
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(
    mod,
    mod.exports,
    require,
  );
  return mod.exports.CH1_LESSON_QUESTIONS.filter((q) => q.options.every((o) => !o.image));
}

async function guest({ page, base, btn, content, requests }) {
  const go = async () => {
    await page.goto(base, { waitUntil: 'networkidle' });
    await btn('เส้นทางการเรียนรู้').waitFor();
  };
  const pretest = async () => {
    const overlay = page.locator('#quiz-screen-overlay');
    await overlay.waitFor();
    for (let i = 0; i < 10; i++) {
      await overlay.getByText('ข้อที่ ' + (i + 1) + ' จาก 10', { exact: true }).waitFor();
      await overlay.getByRole('button', { name: /^ก\s/ }).first().click();
      await overlay.getByRole('button', { name: i === 9 ? 'ส่งแบบทดสอบ' : 'ข้อต่อไป' }).click();
    }
  };
  await go();
  assert.equal(
    await page.evaluate(() => localStorage.getItem('wanna_ch1_pretest_score_study-local-v1')),
    null,
  );
  await page.evaluate(() => localStorage.setItem('keep-me', 'other'));
  for (let chapter = 1; chapter <= 3; chapter++) {
    await btn(new RegExp('บทที่ ' + chapter + ' •')).click();
    await page.waitForTimeout(300);
    const n = await page.locator('.wanna-path-node').count();
    assert.equal(n, [6, 8, 3][chapter - 1]);
    await btn(/1\. แบบทดสอบก่อนเรียน/).click();
    await pretest();
    await page.waitForTimeout(950);
    const score = await page.evaluate(
      (c) => localStorage.getItem('wanna_ch' + c + '_pretest_score_study-local-v1'),
      chapter,
    );
    assert.ok(score !== null);
    console.log('Pretest complete for chapter', chapter);
    await go();
  }
  await btn(/ทบทวนท้ายบท .*พร้อมเรียน|ทบทวนท้ายบท พร้อมเรียน/).click();
  await pretest();
  await page.getByText(/คะแนนทบทวน [0-9]+ จาก/).waitFor();
  await btn('ตกลงค่ะ').click();
  await go();
  await btn(/แบบฝึกหัดระหว่างเรียน พร้อมเรียน/).click();
  await btn('เริ่มแบบฝึกหัด').click();
  const quiz = page.locator('#step-2-lesson-overlay');
  const qs = lessonQuestions();
  for (let i = 0; i < 11; i++) {
    await page.waitForTimeout(430);
    const shown = await quiz.innerText();
    const current = qs.find((q) => shown.includes(q.text));
    if (!current) throw Error('Unable to match lesson on screen ' + shown.slice(0, 140));
    await quiz
      .getByText(current.options.find((o) => o.isCorrect === (i !== 0)).text, { exact: true })
      .first()
      .click();
    await btn('ส่งคำตอบ').click();
    await btn(i === 10 ? 'ดูผลการเรียน' : 'ข้อถัดไป').click();
  }
  await page.waitForTimeout(700);
  await btn('กลับสู่เส้นทางการเรียนรู้').click();
  const acts = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('wanna_history_study-local-v1')),
  );
  assert.equal(acts[0].score, 9);
  assert.equal(acts[0].maxScore, 10);
  console.log('Lesson retry score: 9/10 as expected.');
  await btn('ความคืบหน้า').click();
  await page.waitForTimeout(600);
  await btn('คลังคำศัพท์ท่ารำไทย').click();
  await page.waitForTimeout(600);
  const list = page.getByRole('navigation', { name: 'รายการท่ารำ' }).getByRole('button');
  assert.equal(await list.count(), 9);
  await list.last().click();
  assert.match(await content(), /เพลงและข้อมูลอ้างอิง/);
  await list.first().click();
  await btn('วิธีเปิดใช้การฝึกด้วยกล้อง').click();
  await page.getByText('npm run vision:setup', { exact: true }).waitFor();
  await btn('ปิดโหมดฝึก').click();
  await btn('การตั้งค่า').click();
  await page.waitForTimeout(620);
  assert.doesNotMatch(await content(), /ลบบัญชีผู้เรียน|เข้าร่วมชั้นเรียน/);
  page.once('dialog', (d) => d.accept());
  await btn('ล้างผลการฝึกในเครื่อง').click();
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => localStorage.getItem('keep-me')), 'other');
  assert.equal(
    await page.evaluate(
      () => Object.keys(localStorage).filter((k) => k.includes('study-local-v1')).length,
    ),
    0,
  );
  const widths = [320, 390, 768, 1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 864 });
    await page.waitForTimeout(100);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(scroll <= width, 'overflow ' + width + ' => ' + scroll);
  }
  assert.deepEqual(
    requests.filter((s) => /\.(task|mp4|mp3|webp|wav|jpg|png)$/.test(s)),
    [],
  );
  console.log(
    'Guest persistence, reset isolation, glossary, storage, local media and viewport checks passed.',
  );
}

async function camera({ page, base, btn, requests }) {
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => {
    window.cameraTest = { tracks: [], requests: [], mode: 'allow', ready: false };
    const log = window.cameraTest;
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (options) => {
      log.requests.push(options);
      if (log.mode === 'deny') throw new DOMException('Synthetic denial', 'NotAllowedError');
      const stream = await capture(options);
      log.tracks.push(...stream.getTracks());
      if (log.mode === 'delay')
        await new Promise((resolve) => {
          log.release = resolve;
          log.ready = true;
        });
      return stream;
    };
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await btn('คลังคำศัพท์ท่ารำไทย').click();
  const start = page.locator('#step3-start-btn');
  const enter = async () => {
    await btn('เตรียมฝึกท่ารำ').click();
    await start.waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForFunction(
      () => document.getElementById('step3-start-btn')?.disabled === false,
      undefined,
      { timeout: 90000 },
    );
  };
  const states = () =>
    page.evaluate(() => window.cameraTest.tracks.map((t) => [t.kind, t.readyState]));
  const leave = async () => {
    await btn('ปิดโหมดฝึก').click();
    await btn('เตรียมฝึกท่ารำ').waitFor();
    await page.waitForTimeout(600);
  };
  await enter();
  assert.equal(await page.evaluate(() => window.cameraTest.requests.length), 0);
  console.log(
    'Prepared without opening camera. Tasks:',
    requests.filter((s) => s.endsWith('.task')),
  );
  await start.click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('video')].some((v) => v.srcObject && v.currentTime > 0.2),
  );
  assert.deepEqual(await states(), [['video', 'live']]);
  await page.waitForTimeout(1000);
  assert.ok(await page.evaluate(() => window.cameraTest.requests.every((v) => v.audio === false)));
  await leave();
  assert.deepEqual(await states(), [['video', 'ended']]);
  console.log('Fake video only. Closed live camera.');
  await page.evaluate(() => {
    window.cameraTest.mode = 'delay';
  });
  await enter();
  await start.click();
  await page.waitForFunction(() => window.cameraTest.ready);
  await leave();
  await page.evaluate(() => window.cameraTest.release());
  await page.waitForTimeout(800);
  assert.deepEqual(await states(), [
    ['video', 'ended'],
    ['video', 'ended'],
  ]);
  console.log('Delayed camera grant after closing was stopped.');
  await page.evaluate(() => {
    window.cameraTest.mode = 'deny';
  });
  await enter();
  await start.click();
  await page
    .getByText(/ไม่สามารถเข้าถึงกล้องได้/)
    .first()
    .waitFor();
  await leave();
  console.log(
    'Denied access handled. Local requests',
    Array.from(new Set(requests.filter((v) => /wasm|task|prediction|mp3|wav/.test(v)))),
  );
  assert.equal(requests.filter((s) => /prediction|mp3|wav/.test(s)).length, 0);
}

run(mode === 'guest' ? guest : camera).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
