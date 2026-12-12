#!/usr/bin/env node
/**
 * Reusable Localhost Playwright Regression Gate (Rule 5)
 * Uses system Chrome + synthetic Sarvam TTS WAV audio fixture via --use-file-for-fake-audio-capture.
 * Usage: node scripts/playwright-gate.mjs [--url=http://127.0.0.1:3000] [--extra=comma,separated,flags]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const urlArg = process.argv.find((a) => a.startsWith('--url='))?.slice(6);
const extraArg = process.argv.find((a) => a.startsWith('--extra='))?.slice(8) || '';
const extras = new Set(extraArg.split(',').map((s) => s.trim()).filter(Boolean));

const BASE_URL = urlArg || 'http://127.0.0.1:3000';
const CHROME_PATH = process.env.CHROME_EXECUTABLE_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const envRaw = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const accessCode = (envRaw.match(/^BOLBAHI_ACCESS_CODE=(.+)$/m) || [])[1]?.trim() || process.env.BOLBAHI_ACCESS_CODE || '';

const fixtureDir = path.resolve('.tmp-gate-fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });
const wavPath = path.join(fixtureDir, '3visits_gap_en.wav');

async function ensureFixture() {
  if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 2000) return wavPath;
  const ttsRes = await fetch(`${BASE_URL}/api/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {})
    },
    body: JSON.stringify({
      text: 'First visit Sunita, 7 months pregnant at Kalyanpur village. Second visit Meena has fever. Third visit Radha, newborn baby 10 days old at Rampur.',
      languageCode: 'en-IN',
      pace: 1.0
    })
  });
  const json = await ttsRes.json();
  if (!json.audioBase64) {
    throw new Error(`Could not synthesize synthetic gate WAV fixture: ${JSON.stringify(json)}`);
  }
  fs.writeFileSync(wavPath, Buffer.from(json.audioBase64, 'base64'));
  return wavPath;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`GATE ASSERTION FAILED: ${msg}`);
}

async function main() {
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
  const result = { url: BASE_URL, checks: {}, consoleErrors: 0, pageErrors: 0, api5xx: 0 };

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['microphone']
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500 && res.url().includes('/api/')) {
        api5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    // 1. Feature 1: Login language picker + speaker button + invalid/valid unlock
    const unlockDialog = page.getByTestId('unlock-dialog');
    await unlockDialog.waitFor({ state: 'visible', timeout: 10000 });
    for (const code of ['hi', 'kn', 'ta', 'te', 'ml', 'en']) {
      await page.getByTestId(`login-lang-${code}`).waitFor({ state: 'visible' });
    }
    await page.getByTestId('login-lang-kn').click();
    assert((await unlockDialog.innerText()).includes('ಬೋಲ್‌ಬಹಿ'), 'Kannada login UI did not render');
    await page.getByTestId('login-lang-en').click();
    assert((await unlockDialog.innerText()).includes('Unlock BolBahi Workspace'), 'English login UI did not render');
    await page.getByTestId('unlock-speaker-btn').click();
    await page.waitForTimeout(300);

    // Invalid code rejected, valid unlocks via HttpOnly cookie
    await page.getByTestId('access-code-input').fill('invalid-code-000');
    await page.getByTestId('unlock-submit-btn').click();
    await page.getByText(/Invalid BolBahi access code/i).waitFor({ state: 'visible', timeout: 8000 });

    await page.getByTestId('access-code-input').fill(accessCode);
    await page.getByTestId('unlock-submit-btn').click();
    await unlockDialog.waitFor({ state: 'hidden', timeout: 10000 });
    result.checks.loginLanguageAndAuth = 'PASS';

    // Reset prior errors from intentional 401 negative test
    consoleErrors.length = 0;

    // Clean workspace for fresh regression state
    await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));

    // Check real STT availability (Sarvam primary or OpenAI Whisper fallback) before voice capture step
    const healthRes = await fetch(`${BASE_URL}/api/health/integrations`).then((r) => r.json()).catch(() => null);
    const sttHealthy = healthRes?.integrations?.sarvamStt?.status === 'HEALTHY';
    const openAiHealthy = healthRes?.integrations?.openai?.status === 'HEALTHY';

    // Core 3-visit spoken journey on Speak screen
    await page.locator('[data-nav="speak"]').click();
    const consentBox = page.locator('input[type="checkbox"]').first();
    assert(!(await consentBox.isChecked()), 'Consent must start unchecked');
    await consentBox.check();

    const chatInput = page.getByPlaceholder('Or type what happened in your visit...');
    const sendBtn = page.getByRole('button', { name: 'Send and process' });

    if (sttHealthy || openAiHealthy) {
      const micBtn = page.locator('main button[aria-label*="Recording"], main button[aria-label*="Start"], main button[aria-label*="माइक"]');
      await micBtn.first().click();
      await page.getByRole('button', { name: /Stop and process/i }).waitFor({ state: 'visible', timeout: 25000 });
      await page.waitForTimeout(10500);

      const turnPromise = page.waitForResponse(
        (r) => r.url().includes('/api/assistant/turn') && r.status() === 200,
        { timeout: 35000 }
      );
      await page.getByRole('button', { name: /Finish & Process/i }).click();
      await turnPromise;
      result.checks.sarvamSttCapture = sttHealthy
        ? 'PASS (REAL)'
        : `NOT VERIFIED (${healthRes?.integrations?.sarvamStt?.error || 'Sarvam degraded'}; REAL audio capture PASS via OpenAI Whisper)`;
    } else {
      result.checks.sarvamSttCapture = `NOT VERIFIED (${healthRes?.integrations?.sarvamStt?.error || 'Sarvam STT unavailable'})`;
      const turnPromise = page.waitForResponse(
        (r) => r.url().includes('/api/assistant/turn') && r.status() === 200,
        { timeout: 35000 }
      );
      await chatInput.fill('Today I visited three homes. First Sunita in Kalyanpur is 7 months pregnant. Second Meena. Third Radha has a 10 day old newborn in Rampur.');
      await sendBtn.click();
      await turnPromise;
    }
    await page.waitForFunction(() => /Captured in Session \([1-9]\d*\)/.test(document.body.innerText), { timeout: 10000 });

    if (extras.has('integrity')) {
      const speakText = await page.locator('main').innerText();
      assert(/Mentioned|Saved|Needs detail/i.test(speakText), 'Integrity counter missing on Speak screen');
      result.checks.integrityCounter = 'PASS';
    }
    if (extras.has('soundcues')) {
      const cueBtn = page.getByTestId('sound-cues-toggle');
      await cueBtn.waitFor({ state: 'visible', timeout: 5000 });
      await cueBtn.click();
      assert(/Cues: Muted/i.test(await cueBtn.innerText()), 'Sound cues did not mute cleanly');
      await cueBtn.click();
      assert(/Cues: On/i.test(await cueBtn.innerText()), 'Sound cues did not unmute cleanly');
      result.checks.soundCues = 'PASS';
    }
    // Verbal correction (Sunita -> Savita)
    const c1 = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
    await chatInput.fill('Correction, her name is Savita, not Sunita');
    await sendBtn.click();
    await c1;
    await page.waitForTimeout(500);

    // Spoken Aaj Ka Hisaab
    const c2 = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
    await chatInput.fill('Aaj Ka Hisaab batao');
    await sendBtn.click();
    await c2;
    await page.waitForTimeout(500);

    if (extras.has('duelist')) {
      const cDue = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('kal kiske ghar jaana hai?');
      await sendBtn.click();
      await cDue;
      await page.getByTestId('voice-due-list-card').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.voiceDueList = 'PASS';
    }

    if (extras.has('voicesearch')) {
      const cSearch = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill("show Savita's visits");
      await sendBtn.click();
      const sJson = await (await cSearch).json();
      assert(Array.isArray(sJson.searchResults) && sJson.searchResults.some((x) => /Savita/i.test(x.name)), 'Voice search missed Savita');
      await page.getByTestId('voice-search-card').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.voiceSearch = 'PASS';
    }

    if (extras.has('langswitch')) {
      const cKn = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('Kannada mein bolo');
      await sendBtn.click();
      const knJson = await (await cKn).json();
      assert(knJson.clientCommand?.type === 'switch_language' && knJson.clientCommand?.language === 'kn', 'Spoken switch to Kannada failed');
      // Switch back to English so downstream labels remain consistent
      const cEn = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('English mein bolo');
      await sendBtn.click();
      await cEn;
      result.checks.spokenLangSwitch = 'PASS';
    }

    if (extras.has('commands')) {
      const cSlow = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('slower');
      await sendBtn.click();
      const slowRes = await (await cSlow).json();
      assert(slowRes.clientCommand?.type === 'slower' && slowRes.clientCommand?.speechRate < 1, 'Expected slower command rate reduction');

      const cRep = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('repeat');
      await sendBtn.click();
      await cRep;

      const cUndo = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('undo');
      await sendBtn.click();
      const undoBody = await (await cUndo).json();
      assert(/Confirm undo/i.test(undoBody.reply?.text || ''), 'Expected undo to ask for confirmation first');

      const cNo = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
      await chatInput.fill('no');
      await sendBtn.click();
      await cNo;
      result.checks.spokenCommands = 'PASS';
    }

    // Complete missing clarification for Meena
    const c3 = page.waitForResponse((r) => r.url().includes('/api/assistant/turn') && r.status() === 200, { timeout: 30000 });
    await chatInput.fill('Meena is a 2 year old child in Ramnagar');
    await sendBtn.click();
    await c3;
    await page.waitForTimeout(1200);
    result.checks.speak3VisitsAndCorrection = 'PASS';

    // Navigate to Review & confirm 1st record only (leave others incomplete/unconfirmed)
    await page.locator('[data-nav="review"]').click();
    await page.waitForTimeout(600);
    if (extras.has('roletemplate')) {
      await page.getByTestId('role-template-strip').waitFor({ state: 'visible', timeout: 5000 });
      await page.getByTestId('role-template-ANM').click();
      const stripTxt = await page.getByTestId('role-template-strip').innerText();
      assert(/ANM Immunization/i.test(stripTxt) && /Vaccinations Given/i.test(stripTxt), 'ANM role template did not activate');
      await page.getByTestId('role-template-ASHA').click();
      result.checks.roleTemplates = 'PASS';
    }
    if (extras.has('evidence')) {
      const tapField = page.locator('[data-testid="evidence-field-btn"]').first();
      await tapField.click();
      await page.getByTestId('evidence-tap-drawer').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.evidenceOnTap = 'PASS';
    }

    if (extras.has('history')) {
      const histResPromise = page.waitForResponse((r) => r.url().includes('/history') && r.status() === 200, { timeout: 10000 });
      await page.locator('[data-testid="record-history-btn"]').first().click();
      await histResPromise;
      await page.getByTestId('record-history-drawer').waitFor({ state: 'visible', timeout: 5000 });
      const histText = await page.getByTestId('record-history-drawer').innerText();
      assert(/RECORD_CAPTURED/i.test(histText), 'Append-only record history missing RECORD_CAPTURED');
      result.checks.recordHistory = 'PASS';
    }

    const confirmBtn = page.getByRole('button', { name: /Confirm Record|Confirm/i }).first();
    await confirmBtn.click();
    await page.waitForTimeout(1200);

    // Register: All Records has 3, Officially Confirmed excludes unconfirmed drafts
    await page.locator('[data-nav="register"]').click();
    await page.waitForTimeout(600);
    const allText = await page.locator('main').innerText();
    assert(/Savita/i.test(allText) && /Meena/i.test(allText) && /Radha/i.test(allText), 'Missing visit in All Records');
    if (extras.has('areasummary')) {
      await page.getByTestId('register-area-summary').waitFor({ state: 'visible', timeout: 5000 });
      const areaTxt = await page.getByTestId('register-area-summary').innerText();
      assert(/Kalyanpur/i.test(areaTxt) && /Ramnagar/i.test(areaTxt), 'Register area summary missing Kalyanpur/Ramnagar');
    }
    await page.getByRole('button', { name: /Officially Confirmed/i }).click();
    await page.waitForTimeout(500);
    const confText = await page.locator('main').innerText();
    assert(!/Radha/i.test(confText) || !/Meena/i.test(confText), 'Unconfirmed draft leaked into Officially Confirmed view');
    if (extras.has('export')) {
      const pdfResPromise = page.waitForResponse((r) => r.url().includes('/api/export.pdf?view=confirmed') && r.status() === 200, { timeout: 15000 });
      await page.getByTestId('export-pdf-btn').click();
      const pdfRes = await pdfResPromise;
      const buf = await pdfRes.body();
      assert(buf.slice(0, 5).toString() === '%PDF-', 'Export PDF did not return valid %PDF binary');
      const csvResPromise = page.waitForResponse((r) => r.url().includes('/api/export.csv?view=confirmed') && r.status() === 200, { timeout: 15000 });
      await page.getByTestId('export-csv-btn').click();
      await csvResPromise;
      result.checks.exportPdfCsv = 'PASS';
    }
    result.checks.registerOfficialSeparation = 'PASS';

    // Aaj Ka Hisaab
    await page.locator('[data-nav="summary"]').click();
    await page.getByText(/Beneficiary-Wise Summary/i).waitFor({ state: 'visible', timeout: 10000 });
    const sumText = await page.locator('main').innerText();
    assert(/Aaj Ka Hisaab/i.test(sumText) && /Beneficiary-Wise Summary/i.test(sumText), 'Aaj Ka Hisaab summary incomplete');
    if (extras.has('areasummary')) {
      await page.getByTestId('hisaab-area-summary').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.areaSummary = 'PASS';
    }
    if (extras.has('share')) {
      await page.getByTestId('hisaab-privacy-notice').waitFor({ state: 'visible', timeout: 5000 });
      const waAnon = await page.getByTestId('hisaab-wa-link').getAttribute('href');
      assert(waAnon && waAnon.startsWith('https://wa.me/?text='), 'Missing wa.me share link');
      assert(!/Savita|Meena|Radha/i.test(decodeURIComponent(waAnon)), 'Hide-names default leaked beneficiary name in wa.me link');
      const hisaabPdfPromise = page.waitForResponse((r) => r.url().includes('/api/aaj-ka-hisaab.pdf?hideNames=true') && r.status() === 200, { timeout: 15000 });
      await page.getByTestId('hisaab-pdf-btn').click();
      const hisaabPdf = await hisaabPdfPromise;
      assert((await hisaabPdf.body()).slice(0, 5).toString() === '%PDF-', 'Aaj Ka Hisaab PDF binary invalid');
      await page.getByTestId('hisaab-hide-names-toggle').uncheck();
      const waNamed = await page.getByTestId('hisaab-wa-link').getAttribute('href');
      assert(/Savita/i.test(decodeURIComponent(waNamed || '')), 'Unchecking hide-names should include beneficiary names');
      result.checks.shareSummary = 'PASS';
    }
    result.checks.aajKaHisaab = 'PASS';

    // Reload persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    assert(!(await unlockDialog.isVisible().catch(() => false)), 'Session cookie did not persist across reload');
    await page.locator('[data-nav="register"]').click();
    await page.waitForTimeout(600);
    assert(/Savita/i.test(await page.locator('main').innerText()), 'Records did not persist after reload');
    result.checks.reloadPersistence = 'PASS';

    if (extras.has('reminders')) {
      // Ensure at least one follow-up exists on Savita's record, then open Home to verify Reminder Cards
      await page.evaluate(async () => {
        const listRes = await fetch('/api/records', { credentials: 'include' });
        const listData = await listRes.json();
        const records = Array.isArray(listData) ? listData : (listData.records || []);
        const savita = records.find((r) => /Savita/i.test(r.fields?.name?.value || '')) || records[0];
        if (savita && !savita.fields?.followUp?.value?.text) {
          await fetch(`/api/records/${encodeURIComponent(savita.id)}`, {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ followUp: { text: 'BP checkup tomorrow', relativeTime: 'Tomorrow' } })
          });
        }
      });
      await page.locator('[data-nav="dashboard"]').click();
      await page.getByTestId('todo-reminders-panel').waitFor({ state: 'visible', timeout: 5000 });
      await page.locator('[data-testid="reminder-card"]').first().waitFor({ state: 'visible', timeout: 5000 });
      const cards = page.locator('[data-testid="reminder-card"]');
      const cardCountBefore = await cards.count();
      assert(cardCountBefore >= 1, 'Expected at least 1 reminder card on Home screen');
      const cardText = await cards.first().innerText();
      assert(!/Savita|Meena|Radha/i.test(cardText), 'Privacy leak: beneficiary name appeared on generic reminder card');
      await page.getByTestId('speak-reminders-btn').click();
      await page.waitForTimeout(300);
      await page.locator('[data-testid="reminder-snooze-btn"]').first().click();
      await page.waitForTimeout(700);
      await page.getByTestId('snoozed-reminders-badge').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.todoReminders = 'PASS';
    }

    if (extras.has('timesaved')) {
      await page.locator('[data-nav="dashboard"]').click();
      await page.getByTestId('time-saved-card').waitFor({ state: 'visible', timeout: 5000 });
      const beforeTxt = await page.getByTestId('time-saved-card').innerText();
      assert(/estimate/i.test(beforeTxt), 'Time-saved card must clearly label itself as an estimate');
      await page.getByTestId('edit-time-saved-btn').click();
      await page.getByTestId('home-minutes-per-visit-input').fill('10');
      const afterTxt = await page.getByTestId('time-saved-card').innerText();
      assert(/10 min\/visit/.test(afterTxt), 'Time-saved minutes/visit config did not update');
      result.checks.timeSavedCounter = 'PASS';
    }

    if (extras.has('supervisor')) {
      await page.locator('[data-nav="supervisor"]').click();
      await page.getByTestId('supervisor-role-gate').waitFor({ state: 'visible', timeout: 5000 });
      result.checks.supervisorRoleGate = 'PASS';
    }

    if (extras.has('lowtext')) {
      await page.locator('[data-nav="settings"]').click();
      await page.getByTestId('settings-low-text-toggle').waitFor({ state: 'visible', timeout: 5000 });
      await page.getByTestId('settings-low-text-toggle').click();
      const attr = await page.evaluate(() => document.documentElement.getAttribute('data-low-text'));
      assert(attr === 'true', 'data-low-text attribute not enabled');
      const btnBox = await page.getByTestId('settings-low-text-toggle').boundingBox();
      assert(btnBox && btnBox.height >= 54, `Expected >=54px height in Big-Button mode, got ${btnBox?.height}`);
      await page.getByTestId('settings-low-text-toggle').click();
      result.checks.bigButtonLowText = 'PASS';
    }

    if (extras.has('pwa')) {
      const manRes = await fetch(`${BASE_URL}/manifest.webmanifest`);
      assert(manRes.status === 200, 'manifest.webmanifest missing');
      const manJson = await manRes.json();
      assert(manJson.display === 'standalone' && manJson.short_name === 'BolBahi', 'manifest.webmanifest invalid');
      const swRes = await fetch(`${BASE_URL}/sw.js`);
      assert(swRes.status === 200, 'sw.js missing');

      await page.locator('[data-nav="speak"]').click();
      const consent = page.locator('input[type="checkbox"]').first();
      if (!(await consent.isChecked())) await consent.check();
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));
      await page.waitForTimeout(200);
      await page.getByPlaceholder('Or type what happened in your visit...').fill('Geeta ke ghar gaye 6 mahine garbhwati Sitapur gaon mein.');
      await page.getByRole('button', { name: 'Send and process' }).click();
      await page.getByTestId('offline-queue-panel').waitFor({ state: 'visible', timeout: 5000 });
      const syncPromise = page.waitForResponse((r) => r.url().includes('/api/sessions') && r.status() === 201, { timeout: 20000 });
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await syncPromise;
      result.checks.pwaAndOfflineQueue = 'PASS';
    }

    if (extras.has('dangerflags')) {
      const dfRes = await page.evaluate(async () => {
        const res = await fetch('/api/sessions', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            consentGiven: true,
            language: 'en',
            transcript: 'Pooja in Sitapur is 8 months pregnant with severe headache and blurred vision.'
          })
        });
        return { ok: res.ok, body: await res.json() };
      });
      assert(dfRes.ok && dfRes.body.records?.[0]?.dangerFlags?.length >= 1, `Expected danger-sign observation on severe headache/blurred vision; got: ${JSON.stringify(dfRes)}`);
      await page.locator('[data-nav="notifications"]').click();
      await page.waitForTimeout(600);
      const notifTxt = await page.locator('main').innerText();
      assert(/Pooja/i.test(notifTxt) && /Official MoHFW Source/i.test(notifTxt) && /not a medical diagnosis/i.test(notifTxt), 'Danger-sign source citation or disclaimer missing in Notifications');
      result.checks.dangerSignFlags = 'PASS';
    }

    // Cleanup test worker data
    await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));
  } finally {
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
  }

  result.consoleErrors = consoleErrors.length;
  result.pageErrors = pageErrors.length;
  result.api5xx = api5xx.length;
  if (consoleErrors.length || pageErrors.length || api5xx.length) {
    console.error('Console/Page/5xx errors detected:', { consoleErrors, pageErrors, api5xx });
    process.exit(1);
  }
  console.log('PLAYWRIGHT_GATE_PASS:', JSON.stringify(result));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
