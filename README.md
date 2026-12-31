# Ishara Agent — Fly.io Hack-mas 2026

A personal sign-language interpreter that lives on a Fly.io Sprite: you sign on
camera, it speaks for you; someone speaks, it signs back — and it learns your signs.

Built for Bangla Sign Language (BdSL) from the start. Most sign-language tools
cover ASL only; BdSL is nearly untouched.

## The 3 demo beats (scope lock — nothing else)

1. **Sign → speak.** Sign HELLO on camera (or the demo hand) → the agent turns the
   fingerspelled letters into a natural sentence and speaks it in a natural voice.
2. **Speak → sign.** Say THANK YOU into the mic → the agent transcribes it and the
   avatar signs it back, letter by letter.
3. **Teach → recall.** Teach a brand-new BdSL sign live → the agent saves it to its
   dictionary on the Sprite's disk and recalls it at once. This is the demo finale.

Demo phrases are short on purpose: HELLO, THANK YOU, and the taught sign. The
avatar signs letter by letter, so long sentences are too slow.

## How it works

- **Front-end:** the Ishara prototype (`public/ishara.html` — camera fingerspelling
  with MediaPipe Hands in the browser, hold-to-confirm, avatar sign-back) plus a
  thin client (`public/agent.js`) that calls the agent API. A framing guide (hand
  box + lighting tips) sits over the camera so signs are done big, slow, in frame.
- **Server:** zero-dependency Node 20+ (`server.js`), port 8080. No build step:
  `node server.js` is the whole deploy.
- **Agent API** (all on the Sprite):
  - `POST /api/understand` — `{text}` → OpenRouter → `{sentence, reply}`
  - `POST /api/speak` — `{text}` → Deepgram TTS → audio bytes
  - `POST /api/say` — understand + speak in one round trip → audio bytes, with
    sentence + reply in `X-Ishara-Sentence` / `X-Ishara-Reply` headers
  - `POST /api/listen` — audio upload → Deepgram prerecorded STT → `{transcript}`
  - `GET /api/dictionary` + `POST /api/dictionary` — BdSL dictionary, JSON on disk
  - `GET /api/health` — config state (never any key material)
- **Connectors (both load-bearing):**
  - **Deepgram** — STT for incoming speech, TTS for speaking signed text aloud.
    Without it there is no voice, only text.
  - **OpenRouter** — the language brain: fingerspelled letters → natural sentence
    + short reply. Without it the agent is a lookup table, not an agent.
  - On the Sprite the agent calls the connector base URLs with **no key** — the
    Fly.io gateway injects the credential. Locally, the same code reads
    `DEEPGRAM_API_KEY` / `OPENROUTER_API_KEY` from env. No key is ever committed.

## Latency budget

The sign → speak round trip must stay **under 2 seconds end-to-end**.

- Every agent call logs its timing (`[timing] <route> upstream=… total=… budget=2000ms`,
  flagged `OVER-BUDGET` when it misses), and every agent response carries
  `X-Ishara-Latency-Ms`. The front-end shows the round-trip time under the reply.
- `/api/say` chains understand + speak server-side so the demo beat costs one
  browser round trip instead of two.
- If the round trip ever exceeds 2s, swap the model: `OPENROUTER_MODEL` is an env
  var (default `openai/gpt-4o-mini`, a small cheap model). Set it to a
  smaller/faster OpenRouter slug — see openrouter.ai/models for current options.
  The model must be a valid OpenRouter slug; the server does not validate it
  beyond passing it through.

## Run locally

```bash
node server.js            # serves http://localhost:8080
```

Without keys, the agent endpoints answer `503` with a clear message (the page
still serves, and the prototype falls back to browser speech synthesis and the
Web Speech mic). To test the live voice loop locally, copy `.env.example` to
`.env` and fill in `DEEPGRAM_API_KEY` / `OPENROUTER_API_KEY` — local dev only,
never commit `.env`.

```bash
curl localhost:8080/api/health
curl localhost:8080/api/dictionary
curl -X POST localhost:8080/api/dictionary -H 'Content-Type: application/json' \
  -d '{"word":"WATER","bangla":"পানি"}'
curl -X POST localhost:8080/api/understand -H 'Content-Type: application/json' \
  -d '{"text":"H E L L O"}'
```

## Deploy to a Sprite

See `deploy.sh` (commented, step by step). In short:

1. `fly sprites create --skip-console ishara-agent`
2. Clone this repo into the Sprite, run `node server.js`
3. Register the `http` service on port 8080, make the URL public
4. Set `SPRITE_URL` so the page footer shows the live URL
5. Set up the Deepgram + OpenRouter connectors in the Fly.io dashboard and point
   `DEEPGRAM_CONNECTOR_URL` / `OPENROUTER_CONNECTOR_URL` at them

Steps marked **UNVERIFIED** in `deploy.sh` could not be confirmed from the
official docs without an account — verify them with `fly sprites --help` /
`sprite-env --help` inside the Sprite before relying on them.

## Honest limits

- Sign language is not just hands — facial expression, grammar and space matter.
  This demo covers fingerspelling + a limited vocabulary, not full conversation.
- Live camera recognition was never tested in audit (CDN blocked) — SAIF's phone
  camera test is the gate. If the camera fails, the demo falls back to the
  on-screen demo hand + typed input, which is still real.
- Deepgram TTS voices are English-first. Bangla text is shown on screen; Bangla
  voice falls back to the browser's speech synthesis already in the prototype.
- **Bengali STT is UNVERIFIED — do not assume it.** The server sends
  `detect_language=true` to Deepgram and returns whatever language comes back,
  but Bangla transcription has not been tested. Verify during wiring (Day 3);
  until then the demo's speak → sign beat uses English, and the Bangla voice
  path is the browser speech-synthesis fallback in the prototype.
- The BdSL dictionary starts small (the 20 prototype phrases + whatever is
  taught). Growth is the point, not a claim.
- The dictionary seed contains only the 20 phrases already in the prototype
  HTML. No signs or words were invented.

## Repo layout

```
server.js            zero-dep Node server + agent API
config: in server.js (top of file) — connector-aware env resolution
public/ishara.html   prototype front-end (+ framing guide, agent.js hook)
public/agent.js      thin agent client (3 demo beats only)
data/dictionary.json BdSL dictionary, seeded from the prototype's 20 phrases
package.json         start script only, no dependencies
deploy.sh            commented Sprite deploy steps
.env.example         placeholder env names only
```
