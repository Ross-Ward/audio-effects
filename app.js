/* FOUNDRY-BUILT · Equalizer / Effects Applier — Foundry Tools (web surface).
   Native Web Audio graph (3-band EQ + gain + reverb). Live preview, then render the
   processed audio offline and export our own WAV. Everything stays local. */
(function () {
  "use strict";
  const { el, download, dropzone, readFile } = RW;
  const app = document.getElementById("app");
  let decoded = null, name = "audio", ctx, srcNode, nodes = {};

  function encodeWav(channels, sampleRate) {
    const numCh = channels.length, len = channels[0].length, blockAlign = numCh * 2, dataSize = len * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize), dv = new DataView(buf); let p = 0;
    const str = s => { for (let i = 0; i < s.length; i++) dv.setUint8(p++, s.charCodeAt(i)); };
    const u32 = v => { dv.setUint32(p, v, true); p += 4; }, u16 = v => { dv.setUint16(p, v, true); p += 2; };
    str("RIFF"); u32(36 + dataSize); str("WAVE"); str("fmt "); u32(16); u16(1); u16(numCh); u32(sampleRate); u32(sampleRate * blockAlign); u16(blockAlign); u16(16); str("data"); u32(dataSize);
    for (let i = 0; i < len; i++) for (let c = 0; c < numCh; c++) { let s = channels[c][i]; s = s < -1 ? -1 : s > 1 ? 1 : s; dv.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7FFF, true); p += 2; }
    return new Uint8Array(buf);
  }

  const FX = [["bass", "Bass", -20, 20, 0], ["mid", "Mid", -20, 20, 0], ["treble", "Treble", -20, 20, 0], ["gain", "Gain", -20, 12, 0], ["reverb", "Reverb mix", 0, 100, 0]];

  function render() {
    const dz = el("div.rw-drop", null, "Drop an audio file, or click to choose.");
    dropzone(dz, load, { accept: "audio/*" });
    app.replaceChildren(el("div.rw-card", null, dz,
      el("div", { id: "controls", style: { marginTop: "1rem" } },
        ...FX.map(([id, label, min, max, val]) => el("div.rw-field", { style: { margin: ".3rem 0" } },
          el("label.rw-label", null, label, " (", el("span", { id: id + "v" }, val), id === "reverb" ? "%" : " dB", ")"),
          el("input", { id, type: "range", min, max, value: val, oninput: e => { document.getElementById(id + "v").textContent = e.target.value; } })))),
      el("div.rw-row", { style: { marginTop: ".5rem" } },
        el("button.rw-btn", { id: "play", onclick: play, disabled: "" }, "▶ Preview"),
        el("button.rw-btn.ghost", { id: "stopb", onclick: stop, disabled: "" }, "■ Stop"),
        el("button.rw-btn.ghost", { id: "exp", onclick: exportWav, disabled: "" }, "Render & download WAV"))));
    document.getElementById("rw-year").textContent = new Date().getFullYear();
  }

  async function load(files) {
    const f = files[0]; name = f.name.replace(/\.[^.]+$/, "");
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    decoded = await ctx.decodeAudioData(await readFile(f, "buffer"));
    ["play", "exp"].forEach(id => document.getElementById(id).disabled = false);
  }

  function buildGraph(audioCtx, source, online) {
    const bass = audioCtx.createBiquadFilter(); bass.type = "lowshelf"; bass.frequency.value = 200; bass.gain.value = +document.getElementById("bass").value;
    const mid = audioCtx.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000; mid.Q.value = 1; mid.gain.value = +document.getElementById("mid").value;
    const treble = audioCtx.createBiquadFilter(); treble.type = "highshelf"; treble.frequency.value = 3500; treble.gain.value = +document.getElementById("treble").value;
    const gain = audioCtx.createGain(); gain.gain.value = Math.pow(10, (+document.getElementById("gain").value) / 20);
    source.connect(bass); bass.connect(mid); mid.connect(treble); treble.connect(gain);
    const wet = +document.getElementById("reverb").value / 100;
    if (wet > 0) {
      const conv = audioCtx.createConvolver(); conv.buffer = impulse(audioCtx);
      const wetG = audioCtx.createGain(); wetG.gain.value = wet;
      const dryG = audioCtx.createGain(); dryG.gain.value = 1 - wet * 0.5;
      gain.connect(dryG); gain.connect(conv); conv.connect(wetG);
      dryG.connect(audioCtx.destination); wetG.connect(audioCtx.destination);
    } else gain.connect(audioCtx.destination);
  }
  function impulse(audioCtx) {
    const len = audioCtx.sampleRate * 1.5, buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
    return buf;
  }

  function play() {
    stop(); ctx.resume();
    srcNode = ctx.createBufferSource(); srcNode.buffer = decoded;
    buildGraph(ctx, srcNode, true); srcNode.start();
    document.getElementById("stopb").disabled = false;
    srcNode.onended = () => document.getElementById("stopb").disabled = true;
  }
  function stop() { if (srcNode) try { srcNode.stop(); } catch {} }

  async function exportWav() {
    const off = new OfflineAudioContext(decoded.numberOfChannels, decoded.length, decoded.sampleRate);
    const src = off.createBufferSource(); src.buffer = decoded; buildGraph(off, src, false); src.start();
    const rendered = await off.startRendering();
    const chans = []; for (let c = 0; c < rendered.numberOfChannels; c++) chans.push(rendered.getChannelData(c));
    download(new Blob([encodeWav(chans, rendered.sampleRate)], { type: "audio/wav" }), name + "-fx.wav");
  }
  render();
})();
