# BriefReady

**BriefReady** helps freelancers turn one vague client project message (email, DM, or chat) into a verified, evidence-backed project brief.

- **Confirmed vs. Unclear vs. Missing**: Separates explicit facts from vague adjectives (`modern`, `quickly`, `affordable`, `etc.`) and missing scoping decisions.
- **Quote-Verification Guard**: Every `confirmed` and `unclear` item must include an exact verbatim substring from the client's message with verified character offsets (`start..end`). Any unverified or paraphrased AI claim is automatically rejected.
- **Confirmed-Only Draft Brief & Checklist**: Unresolved areas literally read `"To be confirmed"`—never presenting assumptions as facts.
- **Prioritised Client Questions**: Generates an editable, priority-ranked (`P1`, `P2`, `P3`) clarification message ready to copy and send, plus a reply-incorporation flow (`POST /api/update`).
- **Stateless & Private**: Browser-memory state only. No database, no login, no request text logged on the server.

---

## AI assistance and templates

BriefReady was built with significant help from Google AI Studio (Gemini) and its repository template (google-gemini/aistudio-repository-template). We designed the product concept, requirements and rules, wrote the prompts, tested the app, and refined it over several iterations. Much of the code was AI-generated.

**Disclosure summary**
- **Template used:** Google AI Studio repository template
- **AI tools used:** Google AI Studio (Gemini) for code generation
- **Our contribution:** product idea and plan, requirements, rules and checklists, prompts, testing, and iteration
- **Deployment:** Vercel

---

## Folder Structure

```text
/client         React + TypeScript + Tailwind CSS UI
/server         Express API, Quote-Verification Guard, rules engine, LLM adapter
  /rules        Vague-term lexicon and per-project-type checklist JSON files
  /tests        Vitest test suite
/shared         Shared Zod schemas and TypeScript contracts
```

---

## Local Development

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables (optional AI layer)**

   Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

   BriefReady works out of the box with its deterministic rules engine even without an API key. To enable the optional structured-output AI layer on the backend:

   ```env
   # Off by default; set to "true" to enable the optional AI layer
   AI_ENABLED=false
   LLM_PROVIDER=gemini
   LLM_API_KEY=your_gemini_api_key
   # Optional: override the default Gemini model (leave unset to use the server default)
   # LLM_MODEL=
   # Optional: hard timeout in milliseconds for the whole AI call (default: 8000)
   # LLM_TIMEOUT_MS=8000
   ```

   To swap to OpenAI or any OpenAI-compatible provider:

   ```env
   LLM_PROVIDER=openai
   LLM_API_KEY=your_openai_api_key
   LLM_MODEL=gpt-4o-mini
   LLM_BASE_URL=https://api.openai.com/v1
   ```

3. **Start frontend + backend with one command**

   ```bash
   npm run dev
   ```

   The app and API run together on `http://localhost:3000`.

4. **Run tests & typecheck**

   ```bash
   npm test
   npm run lint
   ```

---

## API Endpoints

- `POST /api/analyze` — Body: `{ text: string (5..4000), projectType?: "website" | "app" | "design" | "content" | "video" | "other" }`
- `POST /api/update` — Body: `{ originalText: string, replyText: string, existingAnalysis: Analysis }`
- `GET /api/health` — Returns `{ ok: true, aiConfigured: boolean, provider: string | null }`

All `/api/*` routes are rate-limited to 20 requests/minute per IP and never log client request text.

---

## Deployment

### Option A: Render (Recommended for Full-Stack Express + Vite)

1. Push this repository to GitHub.
2. In Render, create a new **Web Service** connected to your repo.
3. Configure:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
4. Add Environment Variables in Render (`LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, and `NODE_ENV=production`).
5. Deploy. Render automatically sets `PORT`, which `server/index.ts` reads.

### Option B: Vercel

1. Push this repository to GitHub and import the project in Vercel.
2. Vercel automatically detects `vercel.json`, builds the client with `npm run build` (`dist/`), and deploys the serverless Express handlers under `/api/*` (`/api/analyze`, `/api/update`, `/api/health`).
3. Optionally set `AI_ENABLED=true`, `LLM_PROVIDER`, `LLM_API_KEY`, and `LLM_MODEL` in Vercel Project Settings -> Environment Variables to enable the AI layer (AI is off by default in production), then deploy.
