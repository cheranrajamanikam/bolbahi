#!/usr/bin/env node
/**
 * Final Acceptance Verification Script (Localhost + Real Gemini + Real Postgres)
 * Covers:
 *   1. All 6 native-script UI languages (hi, kn, ta, te, ml, en) on Unlock screen
 *   2. Real 7-language debrief capture & extraction (en, hi, hinglish, kn, ta, te, ml)
 *   3. Explicit audio consent starts unchecked on Speak screen; zero raw audio stored
 *   4. Two-worker session isolation (records & mutations strictly isolated per worker)
 *   5. Desktop Light/Dark theme switch + Mobile (390x844) layout overflow check across Home/Speak/Review/Register
 *
 * Usage: node scripts/final-acceptance-check.mjs [--url=http://127.0.0.1:3000]
 */
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const urlArg = process.argv.find((a) => a.startsWith('--url='))?.slice(6);
const BASE_URL = urlArg || 'http://127.0.0.1:3000';
const CHROME_PATH =
  process.env.CHROME_EXECUTABLE_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const envRaw = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const accessCode =
  (envRaw.match(/^BOLBAHI_ACCESS_CODE=(.+)$/m) || [])[1]?.trim() ||
  process.env.BOLBAHI_ACCESS_CODE ||
  '';

function assert(cond, msg) {
  if (!cond) throw new Error(`ACCEPTANCE CHECK FAILED: ${msg}`);
}

const LANG_SCENARIOS = [
  {
    code: 'en',
    expectedName: 'Lakshmi',
    text: 'Today I visited Lakshmi in Rampur village. She is 6 months pregnant and has no fever.'
  },
  {
    code: 'hi',
    expectedName: 'सविता',
    text: 'आज मैं रामपुर गाँव में सविता से मिली। वह 7 महीने की गर्भवती है और उसका वजन 52 किलो है।'
  },
  {
    code: 'hinglish',
    expectedName: 'Rekha',
    text: 'Aaj main Kalyanpur gayi thi. Rekha 5 months pregnant hai aur uska checkup ho gaya.'
  },
  {
    code: 'kn',
    expectedName: 'ಕಾವ್ಯ',
    text: 'ಇಂದು ನಾನು ಕಲ್ಯಾಣಪುರ ಗ್ರಾಮದಲ್ಲಿ ಕಾವ್ಯ ಅವರನ್ನು ಭೇಟಿಯಾದೆ. ಅವರು 6 ತಿಂಗಳ ಗರ್ಭಿಣಿ ಆಗಿದ್ದಾರೆ.'
  },
  {
    code: 'ta',
    expectedName: 'கவிதா',
    text: 'இன்று நான் ராம்பூர் கிராமத்தில் கவிதாவை பார்த்தேன். அவர் 7 மாத கர்ப்பிணியாக உள்ளார்.'
  },
  {
    code: 'te',
    expectedName: 'రమ్య',
    text: 'ఈరోజు నేను రాంపూర్ గ్రామంలో రమ్యను కలిశాను. ఆమె 8 నెలల గర్భిణిగా ఉన్నారు.'
  },
  {
    code: 'ml',
    expectedName: 'മീര',
    text: 'ഇന്ന് ഞാൻ രാംപൂർ ഗ്രാമത്തിൽ മീരയെ കണ്ടു. അവർ 6 മാസം ഗർഭിണിയാണ്.'
  }
];

async function registerOrLoginWorker(workerSpec) {
  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {})
    },
    body: JSON.stringify(workerSpec)
  });
  if (regRes.ok) {
    return regRes.json();
  }
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {})
    },
    body: JSON.stringify({ phone: workerSpec.phone, pin: workerSpec.pin })
  });
  if (!loginRes.ok) {
    throw new Error(`Worker auth failed (${loginRes.status}): ${await loginRes.text()}`);
  }
  return loginRes.json();
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  const consoleErrors = [];
  const pageErrors = [];
  const api5xx = [];
  const results = {
    url: BASE_URL,
    unlockLanguages: {},
    sevenLangExtraction: {},
    themeToggle: 'PENDING',
    mobile390Layout: {},
    workerIsolation: 'PENDING',
    consentAndNoRawAudio: 'PENDING',
    consoleErrors: 0,
    pageErrors: 0,
    api5xx: 0
  };

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (res) => {
      if (res.status() >= 500 && res.url().includes('/api/')) {
        api5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    const unlockDialog = page.getByTestId('unlock-dialog');
    await unlockDialog.waitFor({ state: 'visible', timeout: 10000 });

    const langSnippets = {
      hi: 'बोलबही',
      kn: 'ಬೋಲ್‌ಬಹಿ',
      ta: 'போல்பஹி',
      te: 'బోల్‌బహీ',
      ml: 'ബോൽബഹി',
      en: 'Unlock BolBahi Workspace'
    };
    for (const [code, marker] of Object.entries(langSnippets)) {
      await page.getByTestId(`login-lang-${code}`).click();
      const txt = await unlockDialog.innerText();
      assert(txt.includes(marker), `Unlock UI missing marker for ${code}`);
      results.unlockLanguages[code] = 'PASS';
    }

    await page.getByTestId('login-lang-en').click();
    await page.getByTestId('access-code-input').fill(accessCode);
    await page.getByTestId('unlock-submit-btn').click();
    await unlockDialog.waitFor({ state: 'hidden', timeout: 10000 });
    // Clear expected pre-unlock 401 probe errors from console
    consoleErrors.length = 0;

    // Verify explicit audio consent starts unchecked on Speak screen
    await page.locator('[data-nav="speak"]').click();
    const consentBox = page.locator('input[type="checkbox"]').first();
    assert(!(await consentBox.isChecked()), 'Explicit audio consent must start unchecked');

    // Light & Dark theme toggle on Desktop
    const darkBtn = page.getByRole('button', { name: 'Toggle dark mode' });
    await darkBtn.waitFor({ state: 'visible', timeout: 5000 });
    const beforeTheme = await page.evaluate(() => ({
      attr: document.documentElement.getAttribute('data-theme'),
      bg: getComputedStyle(document.body).backgroundColor
    }));
    await darkBtn.click();
    await page.waitForTimeout(200);
    const afterTheme = await page.evaluate(() => ({
      attr: document.documentElement.getAttribute('data-theme'),
      bg: getComputedStyle(document.body).backgroundColor
    }));
    assert(
      beforeTheme.attr !== afterTheme.attr || beforeTheme.bg !== afterTheme.bg,
      `Theme toggle had no visual/attribute effect (${JSON.stringify(beforeTheme)} vs ${JSON.stringify(afterTheme)})`
    );
    await darkBtn.click();
    await page.waitForTimeout(150);
    results.themeToggle = `PASS (${beforeTheme.attr ?? 'light'} -> ${afterTheme.attr ?? 'dark'})`;

    // Real 7-language extraction via /api/assistant/turn inside authenticated browser context
    // Space calls cleanly (and retry once after 15s if Gemini RPM rate-limits) so every language is verified REAL (not rules-fallback).
    await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));
    for (let i = 0; i < LANG_SCENARIOS.length; i++) {
      const sc = LANG_SCENARIOS[i];
      if (i > 0) await page.waitForTimeout(5500);
      const runTurn = () =>
        page.evaluate(async (payload) => {
          const res = await fetch('/api/assistant/turn', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: payload.text,
              language: payload.code,
              consentGiven: true
            })
          });
          const body = await res.json();
          return { status: res.status, body };
        }, sc);
      let resp = await runTurn();
      if (resp.status === 200 && resp.body.extractorUsed !== 'llm') {
        await page.waitForTimeout(16000);
        resp = await runTurn();
      }
      assert(resp.status === 200, `7-lang turn failed for ${sc.code}: ${resp.status} ${JSON.stringify(resp.body)}`);
      assert(
        resp.body.extractorUsed === 'llm',
        `7-lang turn for ${sc.code} did not use real LLM (${resp.body.extractorUsed}: ${resp.body.fallbackReason || 'no detail'})`
      );
      const recs = resp.body.records || [];
      assert(recs.length >= 1, `No record extracted for ${sc.code}`);
      const names = recs.map((r) => r.fields?.name?.value || null);
      assert(
        names.some((n) => typeof n === 'string' && n.includes(sc.expectedName)),
        `7-lang turn for ${sc.code} extracted ${JSON.stringify(names)}, expected ${sc.expectedName}`
      );
      results.sevenLangExtraction[sc.code] = {
        status: 'PASS (REAL)',
        recordsExtracted: recs.length,
        names
      };
    }

    // Verify no raw audio stored on records & drafts never leak into Officially Confirmed
    const storageCheck = await page.evaluate(async () => {
      const recRes = await fetch('/api/records', { credentials: 'include' }).then((r) => r.json());
      const officialRes = await fetch('/api/records?officialOnly=true', { credentials: 'include' }).then((r) => r.json()).catch(() => []);
      const blob = JSON.stringify({ recRes });
      return {
        recordCount: Array.isArray(recRes) ? recRes.length : 0,
        officialCount: Array.isArray(officialRes) ? officialRes.filter((r) => r.status === 'confirmed').length : 0,
        unconfirmedInOfficial: Array.isArray(officialRes) ? officialRes.filter((r) => r.status !== 'confirmed').length : 0,
        hasAudioBase64: /audioBase64|rawAudio|data:audio/i.test(blob)
      };
    });
    assert(storageCheck.recordCount >= 7, `Expected >=7 saved records across 7 languages, got ${storageCheck.recordCount}`);
    assert(!storageCheck.hasAudioBase64, 'Found raw audio payload in stored records!');
    assert(storageCheck.officialCount === 0, 'Unconfirmed 7-lang drafts leaked into confirmed status!');
    results.consentAndNoRawAudio = `PASS (consent unchecked on load, ${storageCheck.recordCount} saved drafts, 0 raw audio, 0 premature confirmed)`;

    // Mobile 390x844 layout check across Home, Speak, Review, Register
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    for (const tabLabel of ['Home', 'Speak', 'Review', 'Register']) {
      await page.locator('nav.mobile-bottom-dock button', { hasText: tabLabel }).click();
      await page.waitForTimeout(250);
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }));
      assert(
        dims.scrollWidth <= dims.innerWidth + 1,
        `Mobile horizontal overflow on ${tabLabel}: scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`
      );
      results.mobile390Layout[tabLabel] = `PASS (${dims.scrollWidth}<=390)`;
    }

    // Two-worker session isolation check (via API with real worker JWT tokens)
    const wA = await registerOrLoginWorker({
      name: 'Iso Worker Alpha',
      phone: '9990001111',
      role: 'ASHA',
      village: 'IsoVillageA',
      preferredLanguage: 'en',
      pin: '1234'
    });
    const wB = await registerOrLoginWorker({
      name: 'Iso Worker Beta',
      phone: '9990002222',
      role: 'ASHA',
      village: 'IsoVillageB',
      preferredLanguage: 'en',
      pin: '5678'
    });
    const headersA = {
      'Content-Type': 'application/json',
      ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {}),
      Authorization: `Bearer ${wA.token}`
    };
    const headersB = {
      'Content-Type': 'application/json',
      ...(accessCode ? { 'x-bolbahi-access-code': accessCode } : {}),
      Authorization: `Bearer ${wB.token}`
    };
    await fetch(`${BASE_URL}/api/data`, { method: 'DELETE', headers: headersA });
    await fetch(`${BASE_URL}/api/data`, { method: 'DELETE', headers: headersB });

    const createIsoRes = await fetch(`${BASE_URL}/api/assistant/turn`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        message: 'Visited IsolatedBeneficiaryAlpha in IsoVillageA, 6 months pregnant.',
        language: 'en',
        consentGiven: true
      })
    });
    assert(createIsoRes.ok, `Worker A turn failed: ${createIsoRes.status}`);
    const createIsoJson = await createIsoRes.json();
    const aRecordId = createIsoJson.records?.[0]?.id;
    assert(Boolean(aRecordId), 'Worker A did not produce a record ID');

    const bList = await fetch(`${BASE_URL}/api/records`, { headers: headersB }).then((r) => r.json());
    assert(Array.isArray(bList) && !bList.some((r) => r.id === aRecordId), 'Worker B saw Worker A record!');

    const bPatch = await fetch(`${BASE_URL}/api/records/${aRecordId}`, {
      method: 'PATCH',
      headers: headersB,
      body: JSON.stringify({ fields: { name: { value: 'Tampered', provenance: 'human_confirmed', evidenceText: 'manual' } } })
    });
    assert(bPatch.status === 403 || bPatch.status === 404, `Cross-worker PATCH should be 403/404, got ${bPatch.status}`);
    await fetch(`${BASE_URL}/api/data`, { method: 'DELETE', headers: headersA });
    await fetch(`${BASE_URL}/api/data`, { method: 'DELETE', headers: headersB });
    await page.evaluate(() => fetch('/api/data', { method: 'DELETE', credentials: 'include' }));
    results.workerIsolation = `PASS (A=${aRecordId}, cross-PATCH HTTP ${bPatch.status})`;

    results.consoleErrors = consoleErrors.length;
    results.pageErrors = pageErrors.length;
    results.api5xx = api5xx.length;
    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
    assert(api5xx.length === 0, `API 5xx: ${api5xx.join('; ')}`);

    console.log('FINAL_ACCEPTANCE_PASS:', JSON.stringify(results));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('FINAL_ACCEPTANCE_FAIL:', err);
  process.exit(1);
});
