# BriefReady

**Turn vague client messages into verified project briefs.**

A freelancer pastes one raw client email or chat message. BriefReady quotes the client's own words and separates what is **Confirmed** from what is **Unclear** and what is **Missing**. Every confirmed or unclear point carries an exact quote that the code verifies against the original text. The draft brief and checklist are built only from confirmed details; everything else reads *To be confirmed*.

- **Live app:** https://brief-ready-ashen.vercel.app/
- **Health check:** https://brief-ready-ashen.vercel.app/api/health
- **Team:** Dynamic Duo (Jasmitha T, team leader; Dharshan S)
- **Event:** We Code Coders - TryHackingMe Hackathon

No login. No database. Nothing is stored on the server, and the request text is not logged.

---

## What it does

| Feature | What you see |
|---|---|
| Evidence and Gaps | Every item labelled Confirmed, Unclear or Missing, with counts, filters, priority (P1, P2, P3), the exact quote with its character range, and a question for the client |
| Quote guard | An item is accepted only if its quote is an exact substring of the client's message with correct start and end offsets |
| Quote Evidence Map | The original request with highlights (confirmed, unclear, conflicting) |
| Draft brief and checklist | Built only from confirmed details; unresolved sections say *To be confirmed* |
| Client questions | Prioritised, editable, copyable as one message |
| Client reply | Paste the client's answer to promote quote-supported facts; vague answers stay Unclear |
| **Contradiction detection** | Conflicting quantities, deadlines, budgets and "only X versus also Y" statements, shown with both quotes and a question. The app never picks a winner |
| **Tamil, Hindi and Tanglish support** | Language badge, vague terms in Tamil script, Devanagari and romanised text, Tamil and Devanagari digits, and an "Ask in client's language" toggle |
| **Version history and export** | A History tab with a snapshot per reply and a change log, Markdown download, and Save as PDF |

### The three Round 3 improvements

1. **Contradiction detection** - `server/conflictDetector.ts`, `client/src/components/ConflictPanel.tsx`
2. **Tamil, Hindi and Tanglish support** - Unicode-safe `server/verifier.ts`, extended `server/rules/vague-terms.json`, language detection, translated questions
3. **Brief version history and export** - `client/src/utils/versionHistory.ts`, `client/src/utils/exportBundle.ts`, `HistoryPanel.tsx`, `ExportMenu.tsx`

---

## Try it in 60 seconds

Open the live app, click **Start Your Free Review**, paste a request below, and click **Analyze Request**.

**Contradictions (expect 4 conflicts):**

```
I need a 5 page website for my bakery. Actually it should have 10 pages with a gallery. Our budget is $500. We can pay up to $2,000 if needed. We want to launch by March 10. The shop must be live by April 2. I only need a simple site. We also want a blog and online store.
```

**Tanglish (expect a Tamil / Tanglish badge; "seekiram", "romba" and "kammi" flagged Unclear):**

```
Bro oru website venum, seekiram mudikanum, budget romba kammi.
```

**Clean range (expect no conflict):**

```
I need a 5-10 page website. Budget is $500 to $800. Launch by April 2.
```

Then paste a client reply such as `Budget is fixed at $800 and we need it live by June 1.` into **Incorporate Client Reply**, click **Update Brief**, and open the **History** tab. Use **Export** to download Markdown or save as PDF.

---

## Run it locally

**Requirements:** Node.js 20 or newer, and npm.

```bash
git clone https://github.com/JasmithaT/BriefReady.git
cd BriefReady
npm install
npm run dev
```

Then open the address printed in the terminal (usually http://localhost:3000).

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app with the API for local development |
| `npm run build` | Production build (Vite) |
| `npm run lint` | Type-check with `tsc --noEmit` |
| `npm test` | Runs the Vitest suite |

Run `npm run lint && npm test` before pushing.

### Environment variables

The app works with **no environment variables**: the rules engine needs no API key.

| Variable | Default | Purpose |
|---|---|---|
| `AI_ENABLED` | off | Set to `true` to turn on the optional AI layer. Any other value or no value keeps it off |
| `LLM_API_KEY` | none | API key for the optional AI layer. Server-side only, never sent to the browser |
| `LLM_PROVIDER` | none | Provider for the optional AI layer (Gemini or an OpenAI-compatible service) |
| `LLM_MODEL` | provider default | Optional. Use a current model name from your provider |
| `LLM_TIMEOUT_MS` | `8000` | Hard time limit for the whole AI call. After that the app uses the rules-only result |

Copy `.env.example` to `.env` if you want to enable the AI layer. When AI is off, `GET /api/health` returns `{"ok":true,"aiConfigured":false,"provider":null}`.

---

## How it works

```
Client message
   |
   v
1. Detect project type and language (English, Tamil, Hindi, mixed)
2. Rules engine: Confirmed items, Unclear items (vague wording, ranges), Missing decisions
3. Conflict detector: compares statements in different sentences
4. Quote guard: every quote must equal text.slice(start, end), or the item is rejected
5. Templates build the brief, checklist and questions from verified items
6. A client reply re-runs the pipeline and adds a snapshot to the in-memory history
```

Items that sit inside a conflict are never shown as confirmed: they get an **In conflict** badge and an orange highlight, and appear in the brief only under *Conflicting Statements*. Header, history and export counts all come from one shared counting function.

### API

| Endpoint | Purpose |
|---|---|
| `POST /api/analyze` | Body `{ "text": "..." }`. Returns the analysis (items, conflicts, language) |
| `POST /api/update` | Adds a client reply to an existing analysis |
| `GET /api/health` | `ok` and whether the optional AI layer is on |

Limits: 4000 characters per request, 20 requests per minute per IP.

```bash
curl -X POST https://brief-ready-ashen.vercel.app/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"I need a 5 page website. Actually it should have 10 pages."}'
```

### Project structure

```
client/src/
  components/     UI: ConflictPanel, HistoryPanel, ExportMenu, evidence and brief panels
  utils/          briefFormatter, versionHistory, exportBundle
server/
  rulesEngine.ts  rules for confirmed, unclear and missing items
  verifier.ts     exact-quote guard (Unicode-aware)
  conflictDetector.ts
  pipeline.ts     ties the steps together
  llm.ts          optional AI adapter with a hard timeout
  rules/          vague-terms.json and per-project-type checklists
  tests/          Vitest tests
shared/           Zod schemas and types shared by client and server
api/              Vercel serverless handlers
```

### Tests

`npm test` runs the Vitest suite in `server/tests`: rules engine and quote guard, conflict detection, ranges and estimates, multilingual samples (Tanglish, Hinglish, Tamil, Devanagari, Tamil and Devanagari digits), conflict-aware brief filtering, and version history and export.

---

## Deploy on Vercel

1. Import the GitHub repository in Vercel.
2. Add the environment variable `AI_ENABLED=false` (optional, because AI is off by default).
3. Deploy. Every push to `main` redeploys automatically.
4. Open `/api/health` and check that it reports `aiConfigured: false`.

---

## Privacy and responsible design

- State lives in browser memory only. Clear or refresh empties everything, including the version history.
- The server does not store or log request text.
- The tool suggests; the freelancer decides. Nothing is sent to the client automatically.
- Conflicts are never resolved automatically, and no assumption is shown as a fact.
- Any API key stays on the server in environment variables, and user text is treated as untrusted.

## Known limitations

- The engine is rule-based, so unusual wording can be missed. The app prefers marking something *To be confirmed* over inventing a fact.
- Some phrasing is handled imperfectly (for example a feature written as "with a booking form", units such as "lakh" in a base-plus-stretch budget, and a logo-ownership question that can appear when the client asked us to create the logo).
- Translated Tamil and Hindi questions are template-based, so a few are close in meaning rather than word-for-word.
- Conflicts between the original message and a later client reply are not detected yet.
- PDF export uses the browser print dialog. Where printing is blocked, the app offers a printable HTML download instead.
- History is in memory by design, so a refresh clears it.

## Roadmap

1. Measure accuracy on real freelancer messages and fix the top misses.
2. Detect conflicts across a client reply and the original message; direct PDF generation; editable question templates; accessibility and mobile polish.
3. Optional, opt-in saved briefs for signed-in users; more Indian languages, each added with the same exact-quote tests.
4. Optional AI assistance, only after accuracy is measured, with every AI claim passing the same quote guard.

## AI assistance disclosure

BriefReady was built with significant help from Google AI Studio (Gemini) and its repository template (`google-gemini/aistudio-repository-template`). We designed the concept, requirements and rules, wrote the prompts, tested the app against real inputs, and decided what to keep. Much of the code was AI-generated.
