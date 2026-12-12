# BolBahi — 3D & Motion UI Upgrade Report (Localhost Only)

- **Branch:** `feature/ui-3d` (branched cleanly from `feature/finale-build` `2485043`; **zero** pushes or live Render/DB modifications)
- **Scope:** Visual/presentation layer only — extraction, STT/TTS, audio queue, auth, routes, and schemas preserved unchanged.
- **Full Regression Gate:** `npm run typecheck` (0 errors), `npm run lint` (0 errors, 15 pre-existing warnings), `npm test` (**89/89** passing: `core` 34, `server` 43, `web` 12), and `scripts/playwright-gate.mjs` (**24/24 PASS**, including `sarvamSttCapture: PASS (REAL)` + 0 console/page/5xx errors) all re-verified after the final edit.

---

## 1. Effects Summary (1–8)

| # | Effect | Status | Evidence | Files Changed / Added | Fallbacks Tested | Performance Impact |
|---:|---|---|---|---|---|---|
| 1 | Voice Orb (Speak hero, 3D vermilion/cream orb + live AnalyserNode) | **PASS** | `web.test.ts` #12; `ORB_FALLBACK_CHECK`; `FINAL_UI_3D_VERIFY` (`3d` -> `2d`); `playwright-gate` | [VoiceOrb.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/components/VoiceOrb.tsx), [VoiceOrb3D.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/components/VoiceOrb3D.tsx), [SpeakScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/SpeakScreen.tsx), [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css), [web.test.ts](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/test/web.test.ts) | `prefers-reduced-motion: reduce`, `?webgl=0` (`no-webgl`), low `hardwareConcurrency`/`deviceMemory`, WebGL context-lost / FPS watchdog (`<22 fps`) -> 2D CSS orb | Lazy-loaded `VoiceOrb3D` chunk (`827.41 kB` / `223.00 kB` gzip) deferred off initial bundle; `dpr={[1, 1.5]}`; pauses `frameloop="never"` when tab hidden |
| 2 | Ink-Stamp Saved (vermilion stamp + optional vibrate on real save) | **PASS** | `ink-stamp-saved` verified after real `/api/assistant/turn` save (`effectsSpotCheck.inkStampOnSave=PASS`); `playwright-gate` | [SpeakScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/SpeakScreen.tsx), [ReviewScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/ReviewScreen.tsx), [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css) | Static non-bouncing stamp under `prefers-reduced-motion: reduce`; `navigator.vibrate?.(18)` safely guarded | Pure CSS 320ms keyframe transform/opacity |
| 3 | Ledger Page-Turn (`All Records` <-> `Officially Confirmed`, `<400ms`) | **PASS** | `register-ledger-sheet` (`data-page-turn="forward"` motion-on vs `"none"` reduced-motion); `playwright-gate` | [RegisterScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/RegisterScreen.tsx), [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css) | Skipped (`data-page-turn="none"`) under `prefers-reduced-motion: reduce` | 340ms compositor `rotateY` (`±14°`) + opacity |
| 4 | Tilt Cards (Dashboard hero, calendar, KPIs, Aaj Ka Hisaab, max `6.5°`) | **PASS** | Pointer hover verified `perspective(950px) rotateX(3.3deg) rotateY(3.85deg) translateZ(2px)`; `playwright-gate` | [TiltCard.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/components/TiltCard.tsx), [DashboardScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/DashboardScreen.tsx), [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css) | Static transform under `prefers-reduced-motion: reduce` | Zero extra deps; pointer-only inline transform |
| 5 | Animated Numbers & Rings | **PASS** | `OdometerNumber` on Home stats, `Speak` integrity strip (`Mentioned`/`Saved`/`Needs detail`), `Aaj Ka Hisaab` KPIs + `520ms` SVG `stroke-dashoffset` transition | [DashboardScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/DashboardScreen.tsx), [SpeakScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/SpeakScreen.tsx) | Instant final value under `prefers-reduced-motion: reduce`; animates only when value changes | Single lightweight rAF loop per changed counter |
| 6 | Staggered Entrances (first load only) | **PASS** | Mount-once `stagger-enter` class on Home stats/actions, Register rows, Review cards; `playwright-gate` (`0` errors) | [DashboardScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/DashboardScreen.tsx), [RegisterScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/RegisterScreen.tsx), [ReviewScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/ReviewScreen.tsx), [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css) | Disabled under `prefers-reduced-motion: reduce` | `240ms` CSS opacity/translateY (`<=252ms` max stagger delay) |
| 7 | Paper Depth & Dark Ink-Glow | **PASS** | Pure CSS khata paper rules (`body::before`) + slow parallax wash / dark ink-glow (`body::after`); verified Light & Dark themes | [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css) | Parallax animation disabled under `prefers-reduced-motion: reduce`; `.studio-shell` at `z-index: 1` protects legibility | Replaced SVG noise filter with pure CSS gradients, restoring Lighthouse LCP `6235ms -> 1481ms` & Perf `67 -> 90` |
| 8 | Micro-Interactions (`<300ms`: press depth, toggles, mic halo, reminders, shake) | **PASS** | Error shake verified on wrong access code (`.gentle-shake-error`); `playwright-gate` (`reminders`, `lowtext`, `speak3VisitsAndCorrection`) | [index.css](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/index.css), [SpeakScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/SpeakScreen.tsx), [DashboardScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/DashboardScreen.tsx), [ReviewScreen.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/screens/ReviewScreen.tsx), [App.tsx](file:///C:/Users/chera/Desktop/Bolbahi/packages/web/src/App.tsx) | All transitions/animations disabled under `prefers-reduced-motion: reduce`; gentle 2.4s mic halo (<1/s) | Pure CSS keyframes/transitions (`110ms–280ms` interactive effects) |

---

## 2. Bundle Delta & Lighthouse Before vs After

| Metric | Before (`feature/finale-build`) | After (`feature/ui-3d`) | Delta / Notes |
|---|---:|---:|---|
| Main JS (`dist/assets/index-*.js`) | `408.14 kB` (`111.97 kB` gzip) | `415.62 kB` (`114.84 kB` gzip) | **`+7.48 kB`** raw (**`+2.87 kB`** gzip) |
| Main CSS (`dist/assets/index-*.css`) | `20.96 kB` (`5.34 kB` gzip) | `27.42 kB` (`6.89 kB` gzip) | **`+6.46 kB`** raw (**`+1.55 kB`** gzip) |
| Lazy 3D Orb Chunk (`VoiceOrb3D-*.js`) | `—` | `827.41 kB` (`223.00 kB` gzip) | Loaded dynamically **only** on `Speak` screen when WebGL + mid/high device checks pass |
| Lighthouse Performance (`http://localhost:3000`) | `96` *(with `PROTOCOL_TIMEOUT` on one late audit)* | **`90`** *(clean run, `runtimeError: null`)* | FCP `1520ms -> 1481ms` (`-39ms`), LCP `1520ms -> 1481ms` (`-39ms`), CLS `0 -> 0.0016`, TTI `5655ms -> 6050ms` |
| Lighthouse Accessibility (`http://localhost:3000`) | `89` | **`89`** | Unchanged (`0` accessibility regressions) |

---

## 3. Matrix & Security Checks (After Final Build)

- **Viewports Tested (`360px`, `768px`, `1280px`):** `0` horizontal overflow (`scrollWidth <= innerWidth`) across `Home`, `Speak`, `Review`, `Register`.
- **Themes & Motion:** Light & Dark (`data-theme`) verified; `prefers-reduced-motion: reduce` disables 3D orb & page-turn/shake/tilt/stagger cleanly; `?webgl=0` swaps silently to 2D CSS orb (`data-orb-mode="2d"`).
- **Bundle Secret Scan:** Scanned all `8` built files in `packages/web/dist` (`0` secrets).

---

## 4. Dependencies Added

| Package | Version | Workspace | Reason |
|---|---|---|---|
| `three` | `^0.170.0` | `@bolbahi/web` | Custom warm vermilion/cream WebGL Voice Orb shader mesh (lazy-loaded) |
| `@react-three/fiber` | `^8.18.0` | `@bolbahi/web` | React 18 Three.js renderer with `dpr` cap and hidden-tab pause for Voice Orb |
| `@types/three` | `^0.170.0` | `@bolbahi/web` (`devDependencies`) | TypeScript declarations for `three` |

---

## 5. Manual Checks Required From You

- **Physical low-end Android phone check (MANUAL):** Verify visual 60fps smoothness, touch tilt feel, and ink-stamp haptic vibration (`navigator.vibrate`) on a real mid/low-end mobile device.
- **Live microphone amplitude reaction (MANUAL):** Speak into a real physical microphone on `Speak` screen and verify the 3D/2D Voice Orb swells and settles naturally with your voice volume.
