// Ishara Agent — Fly.io Hack-mas 2026 entry
// Zero-dependency Node 20+ server. Serves the Ishara prototype front-end
// and the agent API (see DESIGN.md).
//
// Config (connector-aware):
//   On a Fly.io Sprite, set DEEPGRAM_CONNECTOR_URL and OPENROUTER_CONNECTOR_URL
//   to the connector base URLs from the Fly.io dashboard. The gateway injects
//   the credential, so NO key is sent from this code.
//   Locally (dev only), leave those unset and set DEEPGRAM_API_KEY /
//   OPENROUTER_API_KEY instead. Never commit a key or a .env file.
//   OPENROUTER_MODEL selects the LLM (default openrouter/free — OpenRouter's
//   auto-router over free models: $0, 50 requests/day on a free account, no
//   card needed; enough for the demo. Swap in a paid model via env, e.g.
//   openai/gpt-4o-mini, once credits exist — see README).
//   SPRITE_URL is the Sprite's public URL, shown on the page footer.
//   Deepgram models (verified 27 Dec from Deepgram's own docs):
//   STT: nova-3 supports Bengali (language=bn). Nova-2 Bengali is unverified.
//   TTS: Aura/Aura-2 do NOT support Bengali. Bengali TTS is Flux
//   (flux-<voice>-bn) on /v2/speak — Early Access, spell numbers/dates out
//   in words. Set DEEPGRAM_TTS_MODEL_BN to a Flux voice name from Deepgram's
//   TTS docs; Bangla text uses it automatically, English keeps Aura-2.
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 8080);
const HOST = "0.0.0.0";

// ---- latency budget (QA fix) ----
const LATENCY_BUDGET_MS = Number(process.env.LATENCY_BUDGET_MS || 2000);

// ---- connector-aware config ----
const DEEPGRAM_CONNECTOR_URL = (process.env.DEEPGRAM_CONNECTOR_URL || "").trim() || null;
const OPENROUTER_CONNECTOR_URL = (process.env.OPENROUTER_CONNECTOR_URL || "").trim() || null;
const DEEPGRAM_API_KEY = (process.env.DEEPGRAM_API_KEY || "").trim() || null;
const OPENROUTER_API_KEY = (process.env.OPENROUTER_API_KEY || "").trim() || null;
const SPRITE_URL = (process.env.SPRITE_URL || "").trim() || null;

const DEEPGRAM_BASE = DEEPGRAM_CONNECTOR_URL || "https://api.deepgram.com";
const OPENROUTER_BASE = OPENROUTER_CONNECTOR_URL || "https://openrouter.ai";
const TTS_MODEL = process.env.DEEPGRAM_TTS_MODEL || "aura-2-thalia-en";
const TTS_MODEL_BN = (process.env.DEEPGRAM_TTS_MODEL_BN || "").trim() || null;
const STT_MODEL = process.env.DEEPGRAM_STT_MODEL || "nova-3";
const LLM_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";

const PUBLIC_DIR = path.join(__dirname, "public");
const DICT_PATH = path.join(__dirname, "data", "dictionary.json");

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}
function timingLog(route, upstream, ms, totalMs) {
  const flag = totalMs > LATENCY_BUDGET_MS ? " OVER-BUDGET" : "";
  log(`[timing] ${route} upstream=${upstream} ${ms}ms total=${totalMs}ms budget=${LATENCY_BUDGET_MS}ms${flag}`);
}
function deepgramConfigured() {
  return DEEPGRAM_CONNECTOR_URL ? "connector" : DEEPGRAM_API_KEY ? "key" : "missing";
}
function openrouterConfigured() {
  return OPENROUTER_CONNECTOR_URL ? "connector" : OPENROUTER_API_KEY ? "key" : "missing";
}
function deepgramHeaders() {
  // Connector mode: no key — the Fly.io gateway injects the credential.
  return DEEPGRAM_CONNECTOR_URL ? {} : { Authorization: `Token ${DEEPGRAM_API_KEY}` };
}
function openrouterHeaders() {
  return OPENROUTER_CONNECTOR_URL ? {} : { Authorization: `Bearer ${OPENROUTER_API_KEY}` };
}

// ---- small HTTP helpers ----
function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...extraHeaders });
  res.end(body);
}
function sendError(res, status, code, message, extraHeaders = {}) {
  sendJson(res, status, { error: code, message }, extraHeaders);
}
function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJsonBody(req, maxBytes = 64 * 1024) {
  const buf = await readBody(req, maxBytes);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch {
    const e = new Error("invalid_json");
    e.status = 400;
    throw e;
  }
}
async function fetchWithTimeout(url, opts, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// ---- dictionary (JSON on disk) ----
function loadDictionary() {
  try {
    const raw = fs.readFileSync(DICT_PATH, "utf8");
    const data = JSON.parse(raw);
    if (!Array.isArray(data.entries)) return { version: 1, entries: [] };
    return data;
  } catch {
    return { version: 1, entries: [] };
  }
}
function saveDictionary(data) {
  fs.mkdirSync(path.dirname(DICT_PATH), { recursive: true });
  const tmp = DICT_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, DICT_PATH);
}

// ---- upstream: OpenRouter (language brain) ----
async function callOpenRouter(text) {
  const started = Date.now();
  const res = await fetchWithTimeout(`${OPENROUTER_BASE}/api/v1/chat/completions`, {
    method: "POST",
    headers: { ...openrouterHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      model: LLM_MODEL,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are Ishara, a sign-language interpreter agent. The user fingerspelled " +
            "some letters or short words (they may be spaced letters, partial words, or a " +
            "short phrase). 1) Reconstruct the most likely natural sentence the user meant, " +
            "in the same language as the input (English or Bangla). 2) Write a short reply " +
            "of at most 8 words, warm and natural, in the same language, as if you are the " +
            "person being spoken to. Keep it short: the reply is signed back letter by " +
            "letter, so long sentences are too slow. Respond with JSON only, exactly " +
            '{"sentence": "...", "reply": "..."}. No other text.',
        },
        { role: "user", content: text },
      ],
    }),
  }, 20000);
  const ms = Date.now() - started;
  if (!res.ok) {
    const err = new Error(`openrouter_${res.status}`);
    err.status = res.status === 401 || res.status === 403 ? 502 : 502;
    err.detail = await res.text().catch(() => "");
    err.ms = ms;
    throw err;
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    const err = new Error("openrouter_empty");
    err.ms = ms;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    // Some models wrap JSON in fences despite response_format; strip them once.
    const stripped = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
    parsed = JSON.parse(stripped);
  }
  return { sentence: String(parsed.sentence || text), reply: String(parsed.reply || ""), ms };
}

// ---- upstream: Deepgram TTS ----
async function callDeepgramTTS(text) {
  const started = Date.now();
  // Bangla text -> Flux Bengali voice (Aura has no Bengali). English -> Aura-2.
  // Flux models are served on /v2/speak, Aura on /v1/speak.
  const hasBangla = /[\u0980-\u09FF]/.test(text);
  const model = hasBangla && TTS_MODEL_BN ? TTS_MODEL_BN : TTS_MODEL;
  const speakPath = model.startsWith("flux-") ? "/v2/speak" : "/v1/speak";
  const url = `${DEEPGRAM_BASE}${speakPath}?model=${encodeURIComponent(model)}&encoding=mp3`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { ...deepgramHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  }, 20000);
  const ms = Date.now() - started;
  if (!res.ok) {
    const err = new Error(`deepgram_tts_${res.status}`);
    err.status = 502;
    err.detail = await res.text().catch(() => "");
    err.ms = ms;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { audio: buf, contentType: res.headers.get("content-type") || "audio/mpeg", ms };
}

// ---- upstream: Deepgram prerecorded STT ----
async function callDeepgramSTT(audioBuf, contentType, language) {
  const started = Date.now();
  // Explicit language (e.g. bn) beats auto-detect for Bengali on Nova-3.
  const langParam = language
    ? `&language=${encodeURIComponent(language)}`
    : "&detect_language=true";
  const url =
    `${DEEPGRAM_BASE}/v1/listen?model=${encodeURIComponent(STT_MODEL)}` +
    `&smart_format=true${langParam}`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { ...deepgramHeaders(), "Content-Type": contentType || "audio/webm" },
    body: audioBuf,
  }, 60000);
  const ms = Date.now() - started;
  if (!res.ok) {
    const err = new Error(`deepgram_stt_${res.status}`);
    err.status = 502;
    err.detail = await res.text().catch(() => "");
    err.ms = ms;
    throw err;
  }
  const data = await res.json();
  const alt = data?.results?.channels?.[0]?.alternatives?.[0];
  return { transcript: String(alt?.transcript || ""), language: alt?.languages?.[0] || null, ms };
}

// ---- static files ----
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
function serveStatic(req, res, pathname) {
  let rel = pathname === "/" ? "ishara.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) {
    sendError(res, 403, "forbidden", "Invalid path.");
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      sendError(res, 404, "not_found", "Not found.");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
    fs.createReadStream(file).pipe(res);
  });
}

// ---- routes ----
const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const u = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = u.pathname;
  const latencyHeader = () => ({ "X-Ishara-Latency-Ms": String(Date.now() - started) });

  try {
    // GET /api/health — no keys needed; reports config state only (never values).
    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        service: "ishara-agent",
        version: "0.1.0",
        deepgram: deepgramConfigured(),
        openrouter: openrouterConfigured(),
        llmModel: LLM_MODEL,
        latencyBudgetMs: LATENCY_BUDGET_MS,
        spriteUrl: SPRITE_URL,
        dictionaryEntries: loadDictionary().entries.length,
      }, latencyHeader());
      return;
    }

    // GET /api/dictionary — the agent's memory.
    if (req.method === "GET" && pathname === "/api/dictionary") {
      sendJson(res, 200, loadDictionary(), latencyHeader());
      return;
    }

    // POST /api/dictionary — teach a new sign. Immediate recall: the saved
    // entry is returned in the response and the list is re-read right after.
    if (req.method === "POST" && pathname === "/api/dictionary") {
      const body = await readJsonBody(req);
      const word = typeof body.word === "string" ? body.word.trim() : "";
      const bangla = typeof body.bangla === "string" ? body.bangla.trim() : "";
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      if (!word || word.length > 80) {
        sendError(res, 400, "invalid_word", "word is required (1-80 characters).", latencyHeader());
        return;
      }
      if (bangla.length > 80 || notes.length > 500) {
        sendError(res, 400, "invalid_field", "bangla is max 80 chars, notes max 500 chars.", latencyHeader());
        return;
      }
      const data = loadDictionary();
      const existing = data.entries.find((e) => e.word.toLowerCase() === word.toLowerCase());
      let entry;
      if (existing) {
        existing.bangla = bangla || existing.bangla || "";
        existing.notes = notes || existing.notes || "";
        entry = existing;
      } else {
        entry = { word, bangla, source: "taught", notes, added: new Date().toISOString() };
        data.entries.push(entry);
      }
      saveDictionary(data);
      // Immediate recall: re-read from disk to prove the save landed.
      const recalled = loadDictionary().entries.find(
        (e) => e.word.toLowerCase() === word.toLowerCase()
      );
      if (!recalled) {
        sendError(res, 500, "recall_failed", "Saved but could not be read back.", latencyHeader());
        return;
      }
      log(`[dictionary] saved "${word}" (total ${data.entries.length})`);
      sendJson(res, 200, { saved: recalled, total: data.entries.length }, latencyHeader());
      return;
    }

    // POST /api/understand — fingerspelled text -> natural sentence + reply.
    if (req.method === "POST" && pathname === "/api/understand") {
      if (openrouterConfigured() === "missing") {
        sendError(res, 503, "openrouter_not_configured",
          "OpenRouter is not configured. Set OPENROUTER_CONNECTOR_URL (Sprite) or OPENROUTER_API_KEY (local dev).",
          latencyHeader());
        return;
      }
      const body = await readJsonBody(req);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 500) {
        sendError(res, 400, "invalid_text", "text is required (1-500 characters).", latencyHeader());
        return;
      }
      const out = await callOpenRouter(text);
      timingLog("/api/understand", "openrouter", out.ms, Date.now() - started);
      sendJson(res, 200, { sentence: out.sentence, reply: out.reply, model: LLM_MODEL }, latencyHeader());
      return;
    }

    // POST /api/speak — text -> Deepgram TTS audio bytes.
    if (req.method === "POST" && pathname === "/api/speak") {
      if (deepgramConfigured() === "missing") {
        sendError(res, 503, "deepgram_not_configured",
          "Deepgram is not configured. Set DEEPGRAM_CONNECTOR_URL (Sprite) or DEEPGRAM_API_KEY (local dev).",
          latencyHeader());
        return;
      }
      const body = await readJsonBody(req);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 2000) {
        sendError(res, 400, "invalid_text", "text is required (1-2000 characters, Deepgram limit).", latencyHeader());
        return;
      }
      const out = await callDeepgramTTS(text);
      timingLog("/api/speak", "deepgram-tts", out.ms, Date.now() - started);
      res.writeHead(200, { "Content-Type": out.contentType, ...latencyHeader() });
      res.end(out.audio);
      return;
    }

    // POST /api/say — understand + speak in ONE round trip (latency budget:
    // the sign->speak demo beat must stay under 2s end-to-end). Returns audio
    // bytes; sentence + reply travel in base64 response headers.
    if (req.method === "POST" && pathname === "/api/say") {
      if (openrouterConfigured() === "missing") {
        sendError(res, 503, "openrouter_not_configured",
          "OpenRouter is not configured. Set OPENROUTER_CONNECTOR_URL (Sprite) or OPENROUTER_API_KEY (local dev).",
          latencyHeader());
        return;
      }
      if (deepgramConfigured() === "missing") {
        sendError(res, 503, "deepgram_not_configured",
          "Deepgram is not configured. Set DEEPGRAM_CONNECTOR_URL (Sprite) or DEEPGRAM_API_KEY (local dev).",
          latencyHeader());
        return;
      }
      const body = await readJsonBody(req);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 500) {
        sendError(res, 400, "invalid_text", "text is required (1-500 characters).", latencyHeader());
        return;
      }
      const understood = await callOpenRouter(text);
      const spoken = await callDeepgramTTS(understood.sentence);
      const total = Date.now() - started;
      timingLog("/api/say", `openrouter ${understood.ms}ms + deepgram-tts ${spoken.ms}ms`, understood.ms + spoken.ms, total);
      const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
      res.writeHead(200, {
        "Content-Type": spoken.contentType,
        "X-Ishara-Sentence": b64(understood.sentence),
        "X-Ishara-Reply": b64(understood.reply),
        "X-Ishara-Latency-Ms": String(total),
      });
      res.end(spoken.audio);
      return;
    }

    // POST /api/listen — audio upload -> Deepgram prerecorded STT -> transcript.
    if (req.method === "POST" && pathname === "/api/listen") {
      if (deepgramConfigured() === "missing") {
        sendError(res, 503, "deepgram_not_configured",
          "Deepgram is not configured. Set DEEPGRAM_CONNECTOR_URL (Sprite) or DEEPGRAM_API_KEY (local dev).",
          latencyHeader());
        return;
      }
      const audio = await readBody(req, 10 * 1024 * 1024);
      if (!audio.length) {
        sendError(res, 400, "empty_audio", "No audio was uploaded.", latencyHeader());
        return;
      }
      // Optional ?language=bn — pass an explicit language for Bengali speech.
      const langParam = u.searchParams.get("language") || "";
      const language = /^[a-z]{2}(-[A-Z]{2})?$/.test(langParam) ? langParam : "";
      const out = await callDeepgramSTT(audio, req.headers["content-type"], language);
      timingLog("/api/listen", "deepgram-stt", out.ms, Date.now() - started);
      sendJson(res, 200, { transcript: out.transcript, language: out.language }, latencyHeader());
      return;
    }

    // Static front-end (public/).
    if (req.method === "GET") {
      serveStatic(req, res, pathname);
      return;
    }

    sendError(res, 404, "not_found", "Not found.", latencyHeader());
  } catch (err) {
    if (err && err.message === "body_too_large") {
      sendError(res, 413, "body_too_large", "Request body is too large.", latencyHeader());
      return;
    }
    if (err && err.status === 400) {
      sendError(res, 400, "invalid_json", "Request body is not valid JSON.", latencyHeader());
      return;
    }
    // Upstream failures: generic 502, no provider detail or key material leaks.
    log("[error]", req.method, pathname, err && err.message);
    sendError(res, 502, "upstream_error", "The agent's upstream service failed. Try again.", latencyHeader());
  }
});

server.listen(PORT, HOST, () => {
  log(`Ishara Agent listening on http://${HOST}:${PORT}`);
  log(`deepgram=${deepgramConfigured()} openrouter=${openrouterConfigured()} llm=${LLM_MODEL} budget=${LATENCY_BUDGET_MS}ms`);
  if (deepgramConfigured() === "missing" || openrouterConfigured() === "missing") {
    log("NOTE: a connector is missing — /api/understand, /api/say, /api/speak, /api/listen will answer 503 with a clear message until it is configured.");
  }
});
