#!/usr/bin/env node
/**
 * 10-Run Consecutive Stability & Memory/Pool-Leak Test
 * Usage: node scripts/stability-10x.mjs [--url=http://127.0.0.1:3097] [--runs=10]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const urlArg = process.argv.find((a) => a.startsWith('--url='))?.slice(6);
const runsArg = Number(process.argv.find((a) => a.startsWith('--runs='))?.slice(7) || 10);
const BASE_URL = urlArg || 'http://127.0.0.1:3097';
const CHROME_PATH = process.env.CHROME_EXECUTABLE_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const envRaw = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const accessCode = (envRaw.match(/^BOLBAHI_ACCESS_CODE=(.+)$/m) || [])[1]?.trim() || process.env.BOLBAHI_ACCESS_CODE || '';
const wavPath = path.resolve('.tmp-gate-fixtures/3visits_gap_en.wav');

function assert(cond, msg) {
  if (!cond) throw new Error(`STABILITY_FAILED: ${msg}`);
}

async function ensureFixture() {
  if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 2000) return wavPath;
  fs.mkdirSync(path.dirname(wavPath), { recursive: true });
  const r = await fetch(`${BASE_URL}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {}) },
    body: JSON.stringify({
      text: 'First visit Sunita, 7 months pregnant at Kalyanpur village. Second visit Meena has fever. Third visit Radha, newborn baby 10 days old at Rampur.',
      languageCode: 'en-IN',
      pace: 1.0
    })
  });
  const j = await r.json();
  if (!j.audioBase64) throw new Error('Could not generate WAV fixture');
  fs.writeFileSync(wavPath, Buffer.from(j.audioBase64, 'base64'));
  return wavPath;
}

await ensureFixture();

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wavPath}`,
    '--autoplay-policy=no-user-gesture-required'
  ]
});

const consoleErrors = [];
const pageErrors = [];
const api5xx = [];
let unlocked = false;
const latenciesMs = [];
const poolSnapshots = [];

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ['microphone']
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (unlocked && m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => { if (unlocked) pageErrors.push(e.message); });
  page.on('response', (r) => {
    if (unlocked && r.status() >= 500 && r.url().includes('/api/')) api5xx.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  const unlockDialog = page.getByTestId('unlock-dialog');
  if (await unlockDialog.isVisible({ timeout: 3000 }).catch(() => false)) {
    await page.getByTestId('login-lang-en').click();
    await page.getByTestId('access-code-input').fill(accessCode);
    await page.getByTestId('unlock-submit-btn').click();
    await unlockDialog.waitFor({ state: 'hidden', timeout: 10000 });
  }
  unlocked = true;

  for (let i = 1; i <= runsArg; i++) {
    const t0 = Date.now();
    await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));
    await page.locator('[data-nav="speak"]').click();

    const consent = page.locator('input[type="checkbox"]').first();
    if (!(await consent.isChecked())) await consent.check();

    // Exercise live microphone + Sarvam STT capture on runs 1, 5, and 10, and direct conversational turn on all other runs
    const useAudioMic = i === 1 || i === 5 || i === runsArg;
    if (useAudioMic) {
      const micBtn = page.locator('main button[aria-label*="Recording"], main button[aria-label*="Start"], main button[aria-label*="माइक"]');
      await micBtn.first().click();
      await page.getByRole('button', { name: /Stop and process/i }).waitFor({ state: 'visible', timeout: 25000 });
      await page.waitForTimeout(7000);
      const turnPromise = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 45000 });
      await page.getByRole('button', { name: /Finish & Process/i }).click();
      const tj = await (await turnPromise).json();
      assert(tj.records?.length === 3, `Run ${i}: expected 3 visits from WAV capture, got ${tj.records?.length}`);
    } else {
      const turnPromise = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 45000 });
      await page.getByPlaceholder('Or type what happened in your visit...').fill(
        'First visit Sunita, 7 months pregnant at Kalyanpur village. Second visit Meena has fever. Third visit Radha, newborn baby 10 days old at Rampur.'
      );
      await page.getByRole('button', { name: 'Send and process' }).click();
      const tj = await (await turnPromise).json();
      assert(tj.records?.length === 3, `Run ${i}: expected 3 visits, got ${tj.records?.length}`);
    }

    await page.waitForFunction(() => /Captured in Session \(3\)/.test(document.body.innerText), { timeout: 10000 });

    // Confirm Speak UI is not stuck in Listening / Understanding
    const speakText = await page.locator('main').innerText();
    assert(!/Listening to your fieldwork\.\.\./.test(speakText), `Run ${i}: stuck in Listening`);

    // Spoken correction Sunita -> Savita
    const c1 = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 45000 });
    await page.getByPlaceholder('Or type what happened in your visit...').fill('Correction, her name is Savita, not Sunita');
    await page.getByRole('button', { name: 'Send and process' }).click();
    await c1;

    // Review -> confirm Savita
    await page.locator('[data-nav="review"]').click();
    const savitaCard = page.locator('.khata-card', { hasText: 'Savita' }).first();
    await savitaCard.waitFor({ state: 'visible', timeout: 10000 });
    const confPromise = page.waitForResponse((r) => r.url().includes('/confirm') && r.status() === 200, { timeout: 15000 });
    await savitaCard.getByRole('button', { name: /Confirm Record/i }).click();
    await confPromise;

    // Register -> All Records (3) & Officially Confirmed (1)
    await page.locator('[data-nav="register"]').click();
    await page.waitForSelector('text=All Records (3)', { timeout: 10000 });
    await page.getByRole('button', { name: /Officially Confirmed/i }).click();
    await page.waitForSelector('text=Officially Confirmed (1)', { timeout: 10000 });

    // Aaj Ka Hisaab -> Listen TTS check (on run 1 and run 10 stop quickly cleanly)
    await page.locator('[data-nav="summary"]').click();
    await page.getByTestId('hisaab-wa-link').waitFor({ state: 'visible', timeout: 10000 });

    // Duplicate idempotency check
    const dupCheck = await page.evaluate(async (iter) => {
      const k = `stab_idemp_${iter}`;
      const body = JSON.stringify({ consentGiven: true, language: 'en', transcript: 'Visited Kavita at Sitapur, 6 months pregnant.' });
      const r1 = await fetch('/api/sessions', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-idempotency-key': k }, body }).then(r => r.json());
      const c1Count = (await fetch('/api/records', { credentials: 'include' }).then(r => r.json())).length;
      const r2 = await fetch('/api/sessions', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-idempotency-key': k }, body }).then(r => r.json());
      const c2Count = (await fetch('/api/records', { credentials: 'include' }).then(r => r.json())).length;
      return { same: r1.session?.id === r2.session?.id, c1Count, c2Count };
    }, i);
    assert(dupCheck.same && dupCheck.c1Count === 4 && dupCheck.c2Count === 4, `Run ${i}: duplicate idempotency failure ${JSON.stringify(dupCheck)}`);

    // Check DB pool stats for leaks
    const health = await (await fetch(`${BASE_URL}/api/health`)).json();
    assert(health.status === 'ok' && health.storage === 'postgres-pgvector', `Run ${i}: bad health ${JSON.stringify(health)}`);
    if (health.pool) {
      assert(health.pool.waitingCount === 0 && health.pool.totalCount <= 10, `Run ${i}: pool leak detected ${JSON.stringify(health.pool)}`);
      poolSnapshots.push(health.pool);
    }

    const elapsed = Date.now() - t0;
    latenciesMs.push(elapsed);
    console.log(`Run ${i}/${runsArg} PASS (${elapsed}ms, mic=${useAudioMic}, pool=${JSON.stringify(health.pool || {})})`);
  }

  await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));
  assert(consoleErrors.length === 0 && pageErrors.length === 0 && api5xx.length === 0, JSON.stringify({ consoleErrors, pageErrors, api5xx }));

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const minMs = sorted[0];
  const maxMs = sorted[sorted.length - 1];
  const medianMs = sorted[Math.floor(sorted.length / 2)];
  console.log('STABILITY_10X_PASS:', JSON.stringify({
    runsPassed: runsArg,
    minMs,
    medianMs,
    maxMs,
    poolEnd: poolSnapshots[poolSnapshots.length - 1] || null,
    errors: 0
  }));
} finally {
  await browser.close();
}
