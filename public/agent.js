// Ishara Agent client — thin wiring between the prototype and the agent API.
// Scope lock (demo only, 3 beats):
//   1. sign -> speak: committed message -> POST /api/say -> audio plays.
//   2. speak -> sign: mic -> POST /api/listen -> transcript -> avatar signs it.
//   3. teach -> recall: teach form -> POST /api/dictionary -> list re-reads at once.
// Everything else stays exactly as the prototype built it. If the agent is
// offline or any call fails, the prototype's own behaviour is used instead
// (browser speech synthesis / Web Speech mic). Nothing is faked: a failed
// agent call is shown as failed, never as a success.
"use strict";
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var agentOnline = false;
  var spriteUrl = null;

  function b64decode(s) {
    try { return decodeURIComponent(escape(window.atob(s))); } catch (e) { return ""; }
  }
  function secs(ms) { return (ms / 1000).toFixed(1) + "s"; }

  /* ---------- agent status pill (next to the camera status) ---------- */
  var statusEl = document.createElement("div");
  statusEl.className = "status";
  statusEl.style.marginLeft = "8px";
  statusEl.innerHTML = '<span class="pip"></span><span>Agent: checking…</span>';
  var headerStatus = $("status");
  if (headerStatus && headerStatus.parentNode) {
    headerStatus.parentNode.insertBefore(statusEl, headerStatus.nextSibling);
  }
  function setAgentStatus(text, ok) {
    statusEl.querySelector("span:last-child").textContent = text;
    statusEl.classList.toggle("live", !!ok);
    statusEl.classList.toggle("err", ok === false);
  }

  /* ---------- agent panel (sentence + reply + timing) ---------- */
  var panel = document.createElement("div");
  panel.id = "agentPanel";
  panel.className = "privacy";
  panel.style.display = "none";
  panel.style.marginTop = "12px";
  panel.style.fontSize = "1rem";
  var speakRow = $("speakBtn") && $("speakBtn").closest(".row");
  if (speakRow && speakRow.parentNode) speakRow.parentNode.insertBefore(panel, speakRow.nextSibling);
  function showPanel(html) {
    panel.innerHTML = html;
    panel.style.display = "block";
  }

  /* ---------- footer line: Sprite URL + dictionary count ---------- */
  var footerLine = document.createElement("p");
  footerLine.id = "agentFooter";
  footerLine.style.marginTop = "8px";
  var footer = document.querySelector("footer");
  if (footer) footer.appendChild(footerLine);
  function renderFooter(count) {
    var url = spriteUrl || "local dev — set SPRITE_URL on the Sprite";
    footerLine.textContent = "Ishara Agent · Sprite: " + url +
      (typeof count === "number" ? " · Dictionary: " + count + " signs" : "");
  }
  renderFooter();

  /* ---------- health check ---------- */
  fetch("/api/health").then(function (r) { return r.json(); }).then(function (h) {
    agentOnline = !!(h && h.ok);
    spriteUrl = (h && h.spriteUrl) || null;
    setAgentStatus(agentOnline ? "Agent: online" : "Agent: offline", agentOnline);
    if (agentOnline) loadDictionary();
    renderFooter(h && h.dictionaryEntries);
  }).catch(function () {
    agentOnline = false;
    setAgentStatus("Agent: offline", false);
  });

  /* ---------- beat 1: sign -> speak ---------- */
  var speakBtn = $("speakBtn");
  var origSpeak = speakBtn ? speakBtn.onclick : null;
  if (speakBtn) {
    speakBtn.onclick = function () {
      var text = (window.message || "").trim();
      if (!text) { showPanel("Nothing signed yet."); return; }
      if (!agentOnline) { if (origSpeak) origSpeak(); return; }
      showPanel("Agent: thinking…");
      fetch("/api/say", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text }),
      }).then(function (res) {
        if (!res.ok) throw new Error("say_" + res.status);
        var sentence = b64decode(res.headers.get("X-Ishara-Sentence") || "");
        var reply = b64decode(res.headers.get("X-Ishara-Reply") || "");
        var ms = Number(res.headers.get("X-Ishara-Latency-Ms") || 0);
        return res.blob().then(function (blob) {
          return { sentence: sentence, reply: reply, ms: ms, blob: blob };
        });
      }).then(function (out) {
        var audio = new Audio(URL.createObjectURL(out.blob));
        showPanel("<b>“" + escapeHtml(out.sentence) + "”</b>" +
          (out.reply ? "<br>Reply: “" + escapeHtml(out.reply) + "”" : "") +
          "<br>Agent: " + secs(out.ms) + (out.ms > 2000 ? " — over 2s budget" : ""));
        audio.play().catch(function () { window.speak(out.sentence); });
      }).catch(function () {
        // Fall back to the prototype's own browser voice. Never fake success.
        showPanel("Agent voice failed — browser voice instead.");
        if (origSpeak) origSpeak();
      });
    };
  }

  /* ---------- beat 2: speak -> sign (mic via agent STT) ---------- */
  var micBtn = $("micBtn");
  var origMic = micBtn ? micBtn.onclick : null;
  var recorder = null, chunks = [], micStream = null, recording = false;
  function stopMicUI() {
    recording = false;
    if (micBtn) micBtn.textContent = "🎙 Speak instead";
  }
  if (micBtn) {
    micBtn.onclick = function () {
      var canAgentMic = agentOnline && window.MediaRecorder &&
        navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
      if (!canAgentMic) { if (origMic) origMic(); return; }
      if (recording) {
        if (recorder && recorder.state !== "inactive") recorder.stop();
        return; // onstop below does the upload
      }
      $("micNote").textContent = "Listening via agent… tap again to stop.";
      micBtn.textContent = "■ Stop";
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        micStream = stream;
        chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        recorder.onstop = function () {
          stopMicUI();
          stream.getTracks().forEach(function (t) { t.stop(); });
          var blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (!blob.size) { $("micNote").textContent = "Nothing heard — try again."; return; }
          $("micNote").textContent = "Heard something — asking the agent…";
          fetch("/api/listen", { method: "POST", body: blob }).then(function (r) {
            if (!r.ok) throw new Error("listen_" + r.status);
            return r.json();
          }).then(function (data) {
            var text = (data.transcript || "").trim();
            if (!text) { $("micNote").textContent = "Nothing heard — try again."; return; }
            $("replyInput").value = text;
            $("micNote").textContent = "Heard: “" + text + "” — signing it now.";
            window.signText(text);
          }).catch(function () {
            $("micNote").textContent = "Agent listen failed — type the reply instead.";
          });
        };
        recorder.start();
        recording = true;
      }).catch(function () {
        stopMicUI();
        if (origMic) origMic(); // fall back to the prototype's Web Speech mic
      });
    };
  }

  /* ---------- beat 3: teach -> recall ---------- */
  var phrasesSection = $("phrases") && $("phrases").closest("section");
  var teachCard = document.createElement("section");
  teachCard.className = "card";
  teachCard.innerHTML =
    '<h2>Teach a new sign</h2>' +
    '<p class="sub">Show SAIF a new BdSL sign, save it, and Ishara recalls it.</p>' +
    '<div class="type-row" style="margin-top:0">' +
    '<input id="teachWord" type="text" placeholder="Word — e.g. WATER" autocomplete="off" />' +
    '<input id="teachBangla" type="text" placeholder="বাংলা (optional)" autocomplete="off" />' +
    '</div>' +
    '<div class="row"><button class="btn primary" id="teachBtn">Save sign</button></div>' +
    '<p class="privacy" id="teachStatus"></p>' +
    '<div class="phrases" id="dictList"></div>';
  if (phrasesSection && phrasesSection.parentNode) {
    phrasesSection.parentNode.insertBefore(teachCard, phrasesSection.nextSibling);
  }

  function renderDictList(entries, highlightWord) {
    var list = $("dictList");
    if (!list) return;
    list.innerHTML = "";
    entries.forEach(function (e) {
      var b = document.createElement("button");
      b.className = "phrase";
      if (highlightWord && e.word.toLowerCase() === highlightWord.toLowerCase()) {
        b.style.borderColor = "#2ea87a";
        b.style.background = "#e3ebe2";
      }
      b.innerHTML = "<b></b><span></span>";
      b.querySelector("b").textContent = e.word + (e.word.toLowerCase() === (highlightWord || "").toLowerCase() ? " ✓ saved" : "");
      b.querySelector("span").textContent = e.bangla || (e.source === "taught" ? "Taught sign" : "");
      b.onclick = function () {
        $("replyInput").value = e.word;
        window.signText(e.word);
      };
      list.appendChild(b);
    });
  }
  function loadDictionary(highlightWord) {
    fetch("/api/dictionary").then(function (r) { return r.json(); }).then(function (data) {
      var entries = (data && data.entries) || [];
      renderDictList(entries, highlightWord);
      renderFooter(entries.length);
    }).catch(function () { /* list stays as-is; dictionary is not faked */ });
  }
  var teachBtn = $("teachBtn");
  if (teachBtn) {
    teachBtn.onclick = function () {
      var word = ($("teachWord").value || "").trim();
      var bangla = ($("teachBangla").value || "").trim();
      var status = $("teachStatus");
      if (!word) { status.textContent = "Type the word first."; return; }
      status.textContent = "Saving…";
      fetch("/api/dictionary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: word, bangla: bangla }),
      }).then(function (r) {
        if (!r.ok) throw new Error("dict_" + r.status);
        return r.json();
      }).then(function (data) {
        // Visible "dictionary saved" indicator + immediate recall:
        // re-read the dictionary at once and highlight the new entry.
        status.textContent = "✓ Saved — “" + data.saved.word + "” is now in the dictionary (" + data.total + " signs).";
        $("teachWord").value = "";
        $("teachBangla").value = "";
        loadDictionary(data.saved.word);
      }).catch(function () {
        status.textContent = "Save failed — is the agent online?";
      });
    };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
})();
