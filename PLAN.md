# Ishara Agent — Build Plan (Hack-mas, 27 Dec 2026 – 1 Jan 2027)

Deadline: **before midnight PST, Fri 1 Jan 2027 = 14:00 Dhaka, 1 Jan 2027.**
Rule: submit early if ready. 31 Dec is buffer, not build day.

## Status — 30 Dec 22:45 (evening build session)
- Day 1 DONE (research, design, scaffold, QA, sign-language research + server.js fixes).
- **Day 2 wiring DONE 30 Dec 22:45:** `public/agent.js` (the 3-beat client, written Day 1) is now loaded by `public/ishara.html` — verified live locally: `/` 200, `/agent.js` 200, `/api/health` 200 (20 dictionary entries, both connectors "missing" as designed without keys), `/api/understand` + `/api/say` clean 503s, teach→recall tested end-to-end (WATER saved, total 21, test entry reverted — dictionary back to 20). No headless-browser run was available on this machine, so the in-browser agent pill/panel is still to be eyeballed on SAIF's phone.
- **New realistic hand synced into the hackathon build 30 Dec 22:26** (same hand SAIF asked for in the prototype at 22:21) — `public/ishara.html` updated, old skeleton hand gone.
- Still NOT STARTED: Sprite deploy, GitHub repo, demo video, submission post. No file changed 27 Dec–30 Dec except the two above.
- Blocked on SAIF: Fly.io account + Deepgram key + OpenRouter key (still not confirmed — asked 30 Dec 22:19 in the Ishara chat, no answer yet; the 14:37 main-chat plan message also carried the same choice, unanswered).
- ~39 hours to the 1 Jan 14:00 Dhaka deadline. 31 Dec is the last full build day.
- 30 Dec 22:21: SAIF phone-tested the prototype's section 2 (Reply in sign) — works, "Done — HELLO". Section 1 live-camera test still pending.

## Day 1 — Sat 27 Dec (today)
- [x] Research Fly.io Sprites + connectors from Fly.io's own pages (verified: Sprite = hardware-isolated Linux computer, persistent disk, own `https://<name>.sprites.app` URL, serves on port 8080; connectors: Deepgram STT/TTS, OpenRouter, GitHub, Slack, custom HTTP; keys never enter the Sprite).
- [x] Design (DESIGN.md) + connector choice: **Deepgram + OpenRouter**.
- [x] Repo scaffold: Node server + agent API (`/api/understand`, `/api/speak`, `/api/listen`, `/api/dictionary`) + front-end from the exported Ishara prototype + local-dev key fallback + deploy script + README. **Done 27 Dec 10:08 — verified: syntax OK, all 6 endpoints present, dictionary 20 entries seeded from the prototype, clean 503s without keys. Live voice loop still UNVERIFIED (needs keys).**
- [x] Design sent to second Muse for QA (Strong point / Weak point / Specific fix / New idea). **Done — two QA rounds, both applied to DESIGN.md + PLAN.md + scaffold.**
- [x] Plan reported to the main chat, with SAIF's steps (Fly.io account, Deepgram key, OpenRouter key) — **do them today, not Day 2**.
- [x] **SAIF (27 Dec 11:06): proper sign-language research FIRST, then build — DONE 27 Dec.** Findings: BdSL = 38 signs for 51 letters, one- + two-handed, ASL recogniser does NOT transfer; realistic accuracy 70–90% rehearsed, ~45–51% real webcam; no product translates free continuous signing two-way; Deepgram Nova-3 STT supports Bengali `bn`, Aura TTS does NOT, Flux TTS `flux-{voice}-bn` does (Early Access). Demo words: YES/NO/PLEASE/SORRY/WATER — handshapes must be checked against the BdSL dictionary/signer before demoing. Full report: artifact `sign-language-research-bdsl`. **Applied to the build: server.js now defaults to nova-3, routes Bangla text to Flux (when DEEPGRAM_TTS_MODEL_BN is set), /api/listen takes ?language=bn; DESIGN.md + PLAN.md updated.**

## Day 2 — Sun 28 Dec
- [x] Wire the front-end to the agent endpoints (sign → understand → speak; speak → listen → sign-back). **DONE 30 Dec 22:45 — `agent.js` loaded by `public/ishara.html`, verified locally (see Status).**
- [x] Dictionary learn/recall working on disk. **Verified 30 Dec 22:45 — POST /api/dictionary saves + recalls at once (WATER test, reverted).**
- [ ] **Latency check: end-to-end under 2s; if slower, smaller model or streaming.** (Needs keys + live run — cannot be checked locally.)
- [ ] **First live camera check right after deploy (moved earlier from Day 3).**
- [ ] **Deepgram Bengali check: Nova-3 + `language=bn` live test; one Flux Bengali voice test (`flux-{voice}-bn`) — if untested, Bangla voice locks to the browser fallback.**
- [ ] Deploy to the Sprite (`ishara-agent`), make the URL public, first live test on the Sprite URL.

## Day 3 — Mon 29 Dec
- [ ] SAIF phone camera test on the Sprite URL (the gate). Fix what breaks.
- [ ] **On-screen camera guide (hand box + lighting tips); signs big and slow.**
- [ ] **Pre-record clean takes of each beat as backup (real live takes, retakes allowed).**
- [ ] Record 5–10 real BdSL signs with SAIF into the dictionary — **first check each handshape (YES/NO/PLEASE/SORRY/WATER) against the BdSL dictionary or a BdSL signer; never copy ASL handshapes.**
- [ ] Verify Deepgram Bengali STT support; lock the Bangla voice fallback.
- [ ] Demo script locked (the 4 beats in DESIGN.md).

## Day 4 — Tue 30 Dec
- [ ] Demo video recorded (SAIF's phone screen recording, live, no staging).
- [ ] Code pushed to GitHub `Siam007-ayuno/ishara-agent`, README complete.
- [ ] Submission post drafted (X, tagging @flydotio).

## Day 5 — Wed 31 Dec (buffer)
- [ ] Fixes only. No new features.
- [ ] Submit early if everything is green.

## Thu 1 Jan 2027 — deadline day
- [ ] **14:00 Dhaka: submissions close.** Everything must already be in.

## Submission checklist
- [ ] Code link (GitHub repo, public).
- [ ] Demo link (video post tagging @flydotio).
- [ ] 1–2 sentence description of what the agent does.
- [ ] Google Form from fly.io/hackmas submitted.
- [ ] Agent runs on a Sprite + uses at least one connector (Deepgram + OpenRouter — both live in the demo).

## Open risks
1. Phone camera untested — gate is SAIF's test on 29 Dec. Fallback: demo hand + typed input.
2. Connector setup needs SAIF's accounts/keys — deploy is blocked until then.
3. Deepgram Bengali: STT verified (Nova-3, `bn`); TTS is Flux, Early Access — test one Flux Bengali voice on 28 Dec. Handshapes for the 5 BdSL demo words still need a dictionary/signer check before the demo.
