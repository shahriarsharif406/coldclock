# ColdClock

**A safe-time clock for insulin, GLP-1 pens and EpiPen after power cuts, heat and travel.**
Pick the medicine, say where it was kept and for how long. ColdClock answers green, amber, purple or red, and every answer links to the manufacturer label rule behind it.

Track: Healthcare & Environmental. Software only, no sensor needed.

## How it decides
- A deterministic rules engine (`src/engine.ts`) reads `src/rules.json`. No AI makes the decision.
- Each rule has a source link, label revision and a status: **Verified** (read in the primary label) or **Inferred** (secondary source only). Inferred rules can never show green.
- Unknown product, unknown rule or a label that gives no allowance: the answer is **Ask a pharmacist**.
- Temperatures come from what you type, from presets (fridge off, car in sun, cooler, clay pot), or from [Open-Meteo](https://open-meteo.com) weather (free, no key). Preset temperatures are estimates and are shown as ranges.
- A separate "what studies say" panel gives context (e.g. insulin stability studies, MSF clay-pot use). It never changes the colour.
- Offline PWA, five languages (English, Bengali, Spanish, Hindi, Arabic with RTL).

## AI tools disclosure
No AI model runs inside the app. The project was designed and coded with Claude (Anthropic) as a coding assistant; label data was read from FDA and manufacturer documents (see `rules.json` and `evidence.csv`). Libraries: Three.js, Vite, TypeScript, Vitest, Fontsource Outfit.

## Related work (disclosed)
- **LIFELOG** (Hack Dearborn, Oct 2026) builds a medicine "life budget" from FDA labels using sensors and a Michigan power-outage map. ColdClock differs: no sensor needed, a source-linked rule per answer, a separate label-vs-studies view, low-resource modes (no fridge, clay pot), offline and multilingual.
- Hardware loggers (e.g. DoseGuard, SpotSee) measure temperature; ColdClock works when you have no device.
- We did not find a tool combining these, in a limited search. That is not proof that none exists.

## Limits
Decision aid, not medical advice. Indoor and car temperatures are estimates. EpiPen (FDA label 3/2026), Wegovy (6/2026) and Zepbound (Lilly Medication Guide) were read in the current label. The Lantus rule comes from the FDA 2019 label copy, which matches later secondary tables; a newer copy was not read. Saxenda and KwikPen forms are not included. A rule that is not Verified can never show green.

## Run
```
npm install
npm test
npm run dev
npm run build
```
