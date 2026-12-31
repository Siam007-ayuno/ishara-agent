# Ishara Agent — Fly.io Hack-mas 2026 Entry

## One line
A personal sign-language interpreter that lives on a Fly.io Sprite: you sign on camera, it speaks for you; someone speaks, it signs back — and it learns your signs.

## The problem (real)
Most sign-language tools cover ASL only. Bangla Sign Language (BdSL) is nearly untouched, and deaf people in Bangladesh have no two-way interpreter that speaks for them in everyday situations. Ishara starts from that gap — with an honest scope (see "Sign-language research, 27 Dec"): the fingerspelling recogniser in the prototype is ASL-based, and the BdSL part of the demo is a small set of real BdSL everyday words, taught and recalled live.

## What the agent does (all real, demoed live)
1. **Sign → speech.** Camera fingerspelling (MediaPipe Hands in the browser, A–Z + 20 common words, hold-to-confirm) sends recognised text to the agent on the Sprite. The agent turns the raw letters into a natural sentence (OpenRouter LLM) and speaks it aloud in a natural voice (Deepgram TTS). The A–Z fingerspelling is ASL-based (the prototype's alphabet); the BdSL words in the demo are YES / NO / PLEASE / SORRY / WATER — each handshape must be checked against the BdSL dictionary or a BdSL signer before the demo, never copied from ASL handshapes.
2. **Speech → sign.** Someone speaks into the mic. Deepgram STT transcribes it, the agent replies, and the avatar signs the reply back letter by letter.
3. **It learns.** Teach it a new BdSL sign and it saves it to its dictionary on the Sprite's persistent disk — and remembers it next time you open it. The dictionary is the agent's memory, not a static list.

## Sign-language research (27 Dec — proper research before building)
- **BdSL is a different language, not Bengali-spelled ASL.** Its manual alphabet is **38 hand signs for 51 Bengali letters** (9 vowels, 29 consonants), in **one-handed AND two-handed** forms, British-influenced — vs ASL's one-handed 26 letters. ~4,000 signs standardised by BSTI; official language since 2009. Daily users: ~1–3 million (no authoritative single count; hearing-loss figures ~13.7M are NOT user counts).
- **An ASL recogniser does NOT transfer to BdSL.** Only the MediaPipe landmark pipeline transfers. Honest BdSL recognition needs BdSL-labelled data from real signers, two-hand tracking, and a Bangla language model (51 letters → 38 signs is many-to-one).
- **Realistic accuracy:** 95–99% lab figures are leaky (random splits of near-duplicate frames). Honest numbers: ~92% leave-one-signer-out, 71–78% on new signers, ~45–51% on a real webcam. BdSL word recognition tops out at ~75% (BdSLW60, 60 words). Demo expectation: 70–90% on a small rehearsed vocabulary, same signer, good light.
- **No consumer product translates free continuous signing two-way in real time, in any language — and none covers BdSL.** Google's SL2T (Pixel 11) is ASL→English only, BLEU 25 zero-shot, explicitly not for medical/legal use. WFD/WASLI 2018: avatars cannot replace human interpreters.
- **Deepgram (verified from Deepgram's own docs, 27 Dec):** Nova-3 STT **supports Bengali (`bn`)** — use `nova-3`, not `nova-2` (unverified). Aura/Aura-2 TTS **does NOT support Bengali**. Bengali TTS is **Flux** (`flux-{voice}-bn`, `/v2/speak`), Early Access — spell numbers/dates out in words. server.js now routes Bangla text to the Flux model automatically when `DEEPGRAM_TTS_MODEL_BN` is set.
- **Demo words (beyond HELLO / THANK YOU):** YES (হ্যাঁ), NO (না), PLEASE (দয়া করে), SORRY (দুঃখিত / মাফ করবেন), WATER (পানি) — a tiny usable interaction ("Do you want water? — Yes, please / No, sorry"). Their exact BdSL handshapes are UNVERIFIED in the research and must be checked against the BdSL dictionary or a signer before demoing.
- Full report: artifact `sign-language-research-bdsl` (page) + `~/workspace/research_notes/sign-language-bdsl-research-20261227-0506/report.md`.

## Connectors (both load-bearing, none bolted on)
| Connector | What the agent uses it for | Why it's genuine |
|---|---|---|
| **Deepgram** (partner connector) | Prerecorded STT for incoming speech; TTS for speaking signed text aloud | The entire voice loop runs through it. Without it there is no voice, only text. Key is held by Fly.io, never enters the Sprite. |
| **OpenRouter** (first-class connector) | The agent's language brain: turns fingerspelled letters into natural sentences, writes replies | Without it the agent is a lookup table, not an agent. Key is held by Fly.io, never enters the Sprite. |

No other connector is claimed. The code repo lives on GitHub, but GitHub is not part of the agent's runtime.

## Architecture
- **One Sprite**, name `ishara-agent`. Node server on port 8080, registered as the `http` service, public URL `https://<name>.sprites.app` (exact URL assigned at creation).
- **Front-end:** the Ishara prototype (exported from the Muse artifact, `public/ishara.html`) + a thin JS client that calls the agent's API. Camera + MediaPipe run in the browser; everything else runs on the Sprite.
- **Agent API (all on the Sprite):**
  - `POST /api/understand` — fingerspelled text → OpenRouter → natural sentence + reply text.
  - `POST /api/speak` — text → Deepgram TTS → audio back to the browser.
  - `POST /api/listen` — audio upload → Deepgram STT → transcript.
  - `GET /api/dictionary` + `POST /api/dictionary` — BdSL sign dictionary, persisted as JSON on the Sprite disk (survives sleeps/restarts).
- **Keys:** on the Sprite the agent calls the connector base URLs with no key in code (the gateway injects the credential). Locally, the same code reads `DEEPGRAM_API_KEY` / `OPENROUTER_API_KEY` from env vars. No key is ever committed to the repo.

## QA fixes (second Muse, 27 Dec — applied)
- **Recognition risk (biggest):** live sign recognition can fail on camera angle, light or hand position. Fix: on-screen camera guide (fixed hand box + lighting tips), signs done big and slow, and pre-recorded clean takes of each beat as backup — the submitted video uses a real live take, retakes allowed.
- **Scope lock:** 3 demo beats only (sign → speak, speak → sign, teach → recall). No new features after 28 Dec. Avatar + voice + learning are already 3 systems.
- **Latency budget:** end-to-end under 2 seconds. Measure on 28 Dec; if OpenRouter is slower, switch to a smaller model or stream the reply.
- **Finale (new idea):** the demo ends with SAIF teaching a brand-new BdSL sign live and the agent recalling it — the winning shot.

## Detail QA fixes (second Muse, 27 Dec — applied)
- **Camera gate moved earlier:** first live camera check happens on Day 2 (28 Dec) right after deploy — not 29 Dec. The 29 Dec phone test stays as the full gate. Live camera was never tested, so waiting until 29 Dec is too late.
- **SAIF's accounts today:** Fly.io account + Deepgram key + OpenRouter key move to Day 1 (today), not Day 2 — deploy is blocked until they exist, and one stuck step would slip the whole plan.
- **Bengali STT (resolved by research, 27 Dec):** Nova-3 supports Bengali `bn` — verified from Deepgram's own docs. Demo uses `nova-3` with `language=bn`. Bengali TTS is Flux (`flux-{voice}-bn`); test one Flux Bengali voice on 28 Dec — if it is not tested, the demo locks Bangla voice to the browser fallback, never to Aura (Aura has no Bengali voice).
- **Short phrases only:** demo phrases are HELLO / THANK YOU / teach+recall. The avatar signs letter by letter, so long sentences are too slow on camera.
- **New idea:** one demo shot shows the Sprite URL and the dictionary save happening together — proof the agent lives on the Sprite and remembers.

## Honest limits (stated in the demo, not hidden)
- Sign language is not just hands — facial expression, grammar and space matter. This demo covers fingerspelling + a limited vocabulary, not full conversation.
- Live camera recognition was never tested in audit (CDN blocked) — SAIF's phone camera test is the gate. If the camera fails on the day, the demo falls back to the on-screen demo hand + typed input, which is still real.
- Deepgram: Bengali STT is verified — Nova-3 supports `bn` (use `nova-3`, never `nova-2`). Bengali TTS is Flux (`flux-{voice}-bn`), Early Access — numbers/dates must be spelled out in words. Aura has no Bengali voice. If the Flux voice is not tested before the demo, Bangla voice falls back to the browser's speech synthesis already in the prototype.
- This is a prototype, not an interpreter or translator: a small fixed rehearsed vocabulary, one signer, good lighting. It does not replace human interpreters, and the demo says so on screen.
- The BdSL dictionary starts small (the 20 prototype words + whatever SAIF records). Growth is the point, not a claim.

## Demo story (60–90 second video, all live)
1. SAIF signs HELLO on camera → Ishara speaks it in a natural voice.
2. SAIF speaks "Thank you" → the avatar signs it back.
3. SAIF teaches a new BdSL sign → the agent saves it, then recalls it.
4. One shot shows the Sprite URL and the dictionary save happening together — proof the agent lives on the Sprite and remembers.
Phrases stay short (HELLO / THANK YOU / teach+recall) — the avatar signs letter by letter, so long sentences are too slow on camera.

## What SAIF must do (no one else can)
1. **Fly.io account** (free plan). Note: the Free plan's $5/month usage needs a card on file after the small welcome balance expires; the card is not charged under $5/month.
2. **Deepgram account + API key** → set up the Deepgram connector in the Fly.io dashboard (org level, once).
3. **OpenRouter account + key + a few dollars of credit** → set up the OpenRouter connector in the Fly.io dashboard.
4. **Phone camera test** of the demo on the Sprite URL.
5. **Post the demo + submit the form** before 1 Jan 14:00 Dhaka (midnight PST).

## Submission
- Code link: GitHub repo `Siam007-ayuno/ishara-agent` (created when the scaffold is ready).
- Demo: video post on X tagging @flydotio + the Google Form linked from fly.io/hackmas.
- Deadline: before midnight PST, Friday 1 Jan 2027 = **14:00 Dhaka, 1 Jan 2027**.
- Prizes: Grand $2,500 / Second $1,500 / Ugliest Sweater $1,000. Partner prizes: Box $1,500, Pinecone AirPods Pro 3, WorkOS M5Stack StopWatch, Deepgram Startup Program admission. Bangladesh is eligible (not on the excluded-jurisdictions list).
