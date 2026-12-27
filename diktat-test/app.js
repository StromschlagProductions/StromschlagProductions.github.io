const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const RATE = 16000, LEAD = .4, TAIL = .3;
const keys = { 1: 'DARIUS', 2: 'ELMAR', 3: 'MARA', A: 'Atmo', S: 'SFX', M: 'Musik' };
const names = ['Darius', 'Elmar', 'Mara', 'Bisperode', 'Coppenbrügge', 'Ith'];
const script = [
  ['1', 'Elmar, hörst du das? Da unten ist jemand.'],
  ['2', 'Ich höre nur deinen Magen knurren.'],
  ['1', 'Nein, warte. Das kommt aus dem Stollen.'],
  ['S', 'Schwere Schritte auf Kies, dann ein dumpfer Schlag.'],
  ['3', 'Von Bisperode bis nach Coppenbrügge läuft man doch keine zwei Stunden!'],
  ['A', 'Nächtlicher Wald, leichter Wind, weit entfernt ein Käuzchen.'],
  ['2', 'Ähm, also, ich will ja nichts sagen, aber die Tür war vorhin noch zu.', 'zögernd, mit Ähm'],
  ['1', 'Mach die Lampe aus. Sofort.', 'flüstert'],
  ['M', 'Dunkle Streicher, langsam ansteigend, bricht abrupt ab.'],
  ['3', 'Darius! Elmar! Kommt sofort zurück!', 'ruft'],
];
const make = (tag, parent, text, name) => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; parent.append(e); return e; };
function state(engine, kind, text) { const box = $(engine + '-state'); box.dataset.state = kind; box.querySelector('span').textContent = text; }

/* ---------- Microphone: one signal for both engines ---------- */
let context, stream, source, collector, delayed, rolling = [], recording;
const worklet = `registerProcessor('collect', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(1600); this.n = 0; }
 process([i]) { const c = i[0]; if (c) for (const v of c) { this.b[this.n++] = v; if (this.n === 1600) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; } })`;
async function openAudio(deviceId) {
  if (!context) {
    context = new AudioContext({ sampleRate: RATE });
    await context.audioWorklet.addModule(URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' })));
    collector = new AudioWorkletNode(context, 'collect', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    const mute = context.createGain(); mute.gain.value = 0; collector.connect(mute).connect(context.destination);
    collector.port.onmessage = ({ data }) => {
      let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v));
      $('level').firstElementChild.style.width = Math.min(100, Math.sqrt(peak) * 100) + '%';
      if (recording) recording.parts.push(data);
      rolling.push(data); if (rolling.length > LEAD * 10) rolling.shift();
    };
    // Chrome needs a moment to start listening. It hears everything slightly later, so no first word is lost.
    const delay = context.createDelay(1); delay.delayTime.value = LEAD;
    const out = context.createMediaStreamDestination(); out.channelCount = 1; delay.connect(out); delayed = { delay, track: out.stream.getAudioTracks()[0] };
  }
  await context.resume();
  source?.disconnect(); stream?.getTracks().forEach(t => t.stop());
  if (query.has('probe')) { stream = undefined; const gain = context.createGain(); source = gain; }
  else { stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, channelCount: 1, echoCancellation: false } }); source = context.createMediaStreamSource(stream); }
  source.connect(collector); source.connect(delayed.delay);
}
async function listMics() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'communications');
  const current = stream?.getAudioTracks()[0].getSettings().deviceId;
  $('mic').replaceChildren(...list.map(d => new Option(d.label || 'Mikrofon', d.deviceId, false, d.deviceId === current)));
  $('mic').hidden = list.length < 2; $('level').hidden = false;
}
$('mic').onchange = () => openAudio($('mic').value).catch(() => { $('now').textContent = 'Dieses Mikrofon lässt sich nicht öffnen.'; });

/* ---------- Chrome ---------- */
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
let chrome = '', phrases = true;
async function prepareChrome() {
  if (!Recognition) return state('chrome', 'error', 'Dieser Browser bietet keine eigene Erkennung an. Öffne die Seite bitte in Chrome.');
  if (!Recognition.available) return chromeMissing('Diese Chrome-Version kann nur über Google-Server erkennen.');
  for (const quality of ['dictation', undefined]) {
    const wish = { langs: ['de-DE'], processLocally: true, ...(quality && { quality }) };
    try {
      if (await Recognition.available(wish) === 'unavailable') continue;
      state('chrome', 'busy', 'Deutsches Sprachpaket wird geladen …');
      if (await Recognition.install(wish)) { chrome = 'local'; $('cloud').parentElement.hidden = true; state('chrome', 'ready', 'Bereit, arbeitet auf diesem Rechner'); return; }
    } catch (error) { console.warn('Chrome', quality, error); }
  }
  chromeMissing('Das deutsche Sprachpaket ließ sich hier nicht laden.');
}
function chromeMissing(text) { state('chrome', 'error', text); $('cloud').parentElement.hidden = false; }
$('cloud').onclick = () => { chrome = 'cloud'; $('cloud').parentElement.hidden = true; state('chrome', 'ready', 'Bereit. Achtung: Der Ton geht an Google-Server.'); ready(); };
function listen(take) {
  if (!chrome) return;
  const rec = new Recognition(); let finals = '', interim = '', closed = false;
  rec.lang = 'de-DE'; rec.continuous = true; rec.interimResults = true;
  if ('processLocally' in rec) rec.processLocally = chrome === 'local';
  if (phrases && 'phrases' in rec && window.SpeechRecognitionPhrase) try { rec.phrases = names.map(n => new SpeechRecognitionPhrase(n, 3)); } catch { phrases = false; }
  const finish = error => { if (closed) return; closed = true; clearTimeout(take.limit); show(take, 'chrome', { text: (finals + ' ' + interim).replace(/\s+/g, ' ').trim(), error }); };
  rec.onresult = event => { finals = interim = ''; for (const r of event.results) if (r.isFinal) finals += ' ' + r[0].transcript; else interim += ' ' + r[0].transcript; if (!closed) take.live.textContent = line(take.key, (finals + interim).trim()); };
  rec.onerror = event => {
    if (event.error === 'phrases-not-supported' && phrases) { phrases = false; closed = true; listen(take); return; }
    if (event.error !== 'no-speech' && event.error !== 'aborted') finish(event.error);
  };
  rec.onend = () => finish();
  take.stop = () => { try { rec.stop(); } catch { finish(); } take.limit = setTimeout(() => { finish(); rec.abort(); }, 8000); };
  if (take.released) setTimeout(() => take.stop(), LEAD * 1000);
  try { rec.start(delayed.track); } catch { try { rec.start(); } catch (error) { finish(error.message); } }
}

/* ---------- Whisper ---------- */
let worker, whisper = false;
const waiting = new Map();
function prepareWhisper() {
  const bar = $('whisper-state').querySelector('progress');
  state('whisper', 'busy', 'Wird geladen …'); bar.hidden = false;
  worker = new Worker('worker.js?v=1', { type: 'module' });
  worker.onerror = () => { bar.hidden = true; settled.whisper = true; ready(); state('whisper', 'error', 'Whisper ließ sich nicht starten. Lade die Seite bitte einmal neu.'); };
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') { bar.value = data.loaded / data.total * 100; state('whisper', 'busy', `Wird geladen: ${Math.round(data.loaded / 1e6)} von ${Math.round(data.total / 1e6)} MB`); }
    if (data.type === 'warm') { bar.hidden = true; state('whisper', 'busy', 'Geladen, wird gestartet …'); }
    if (data.type === 'ready') { bar.hidden = true; whisper = data.name; settled.whisper = true; void stored(); state('whisper', 'ready', `Bereit (${data.name})`); if (data.problem) console.warn(data.problem); ready(); }
    if (data.type === 'failed') { bar.hidden = true; settled.whisper = true; state('whisper', 'error', 'Whisper läuft auf diesem Rechner nicht: ' + data.problem); ready(); }
    if (data.type === 'text') { const take = waiting.get(data.id); waiting.delete(data.id); if (take) show(take, 'whisper', data); }
  };
  worker.postMessage({ type: 'load', want: query.get('model') });
}

/* ---------- Guided reading ---------- */
let step = 0; const takes = [], settled = { chrome: false, whisper: false };
$('prepare').onclick = async () => {
  $('prepare').disabled = true;
  // Both start from this click: Chrome only installs its language pack right after one.
  const pack = chrome ? undefined : prepareChrome();
  if (!worker) prepareWhisper();
  try { await openAudio(); if (!query.has('probe')) await listMics(); }
  catch (error) {
    $('prepare').disabled = false; $('prepare').textContent = 'Mikrofon noch mal versuchen';
    $('now').textContent = ''; alertLine(error.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.' : 'Das Mikrofon ist nicht freigegeben. Klicke links neben der Adresse auf das Symbol und erlaube es.'); return;
  }
  alertLine(''); $('prepare').hidden = true; 
  // A language pack that never arrives must not hold up the test. It joins in as soon as it is there.
  const slow = setTimeout(() => { settled.chrome = true; chromeMissing('Das Sprachpaket lädt noch. Du kannst schon anfangen, Chrome kommt dazu, sobald es da ist.'); state('chrome', 'busy', $('chrome-state').querySelector('span').textContent); ready(); }, query.has('probe') ? 5000 : 60000);
  await pack; clearTimeout(slow); settled.chrome = true; ready();
};
function alertLine(text) { let p = $('mic-error'); if (!p) { p = make('p', $('setup')); p.id = 'mic-error'; p.role = 'alert'; } p.textContent = text; }
function ready() { if (source && settled.chrome && settled.whisper && (chrome || whisper)) { const first = $('speak').hidden; $('speak').hidden = false; if (first) { prompt(); $('speak').scrollIntoView({ behavior: 'smooth' }); } } }
for (const [key, label] of Object.entries(keys)) {
  const b = make('button', $('keys')); make('b', b, key); b.append(label); b.dataset.key = key;
  b.onpointerdown = e => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); begin(key); };
  b.onpointerup = b.onpointercancel = () => end(key);
  b.oncontextmenu = e => e.preventDefault();
}
const button = key => $('keys').querySelector(`[data-key="${key}"]`);
function prompt() {
  const [key, text, hint] = script[step] ?? [];
  $('keys').querySelectorAll('.next').forEach(b => b.classList.remove('next'));
  const box = $('sentence'); box.replaceChildren();
  if (key) {
    $('speak-title').textContent = `2. Vorlesen · ${step + 1} von ${script.length}`;
    button(key).classList.add('next'); make('span', box, keys[key], 'who'); if (hint) make('span', box, `(${hint})`, 'hint'); make('span', box, text, 'say');
  } else { $('speak-title').textContent = '3. Frei sprechen'; make('span', box, 'Fertig. Jetzt kannst du frei sprechen, zum Beispiel einen Dialog aus dem Kopf. Oder du kopierst unten das Ergebnis.', 'say'); }
  $('skip').disabled = !key; $('back').disabled = !step;
}
$('skip').onclick = () => { step++; prompt(); };
$('back').onclick = () => { step--; prompt(); };
const line = (key, text) => !text ? '' : 'ASM'.includes(key) ? `${keys[key]}: ${text}` : text;
function begin(key) {
  if (recording || $('speak').hidden) return;
  const [, text] = script[step] ?? []; const take = { id: takes.length + 1, key, target: text, pressed: performance.now(), parts: [...rolling], results: {} };
  recording = take; takes.push(take); button(key).classList.add('on'); $('now').textContent = `Aufnahme läuft: ${keys[key]}`; card(take);
  if (query.has('probe')) playProbe();
  listen(take);
}
async function end(key) {
  const take = recording; if (!take || take.key !== key || take.released) return;
  take.released = performance.now(); const held = take.released - take.pressed; button(key).classList.remove('on'); $('now').textContent = 'Wird erkannt …';
  setTimeout(() => take.stop?.(), (LEAD + TAIL) * 1000);
  await new Promise(done => setTimeout(done, TAIL * 1000));
  recording = undefined;
  const audio = new Float32Array(take.parts.length * 1600); take.parts.forEach((p, i) => audio.set(p, i * 1600));
  let peak = 0; for (const v of audio) peak = Math.max(peak, Math.abs(v));
  take.audio.src = URL.createObjectURL(wav(audio)); take.play.hidden = false; take.parts = undefined; take.seconds = audio.length / RATE;
  if (held < 400 || peak < .01) { $('now').textContent = peak < .01 ? 'Es kam kein Ton an. Stimmt das Mikrofon oben?' : 'Das war sehr kurz. Halte die Taste, solange du sprichst.'; take.void = true; take.card.remove(); return; }
  if (whisper) { waiting.set(take.id, take); worker.postMessage({ type: 'take', id: take.id, audio }, [audio.buffer]); }
  $('now').textContent = ''; if (script[step]) step++; prompt();
}
addEventListener('keydown', e => { const key = e.key.toUpperCase(); if (!keys[key] || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('select')) return; e.preventDefault(); if (!e.repeat) begin(key); });
addEventListener('keyup', e => { const key = e.key.toUpperCase(); if (keys[key]) end(key); });
addEventListener('blur', () => recording && end(recording.key));

/* ---------- Results ---------- */
function card(take) {
  const box = take.card = make('article', document.createDocumentFragment(), '', 'take'); $('takes').prepend(box);
  const head = make('header', box); make('strong', head, `${take.id}. ${keys[take.key]}`); if (take.target) make('span', head, take.target, 'engine');
  take.audio = new Audio(); take.play = make('button', head, 'Anhören'); take.play.hidden = true; take.play.onclick = () => { take.audio.currentTime = 0; take.audio.play(); };
  const pair = make('div', box, '', 'pair'); take.cells = {};
  for (const [engine, label, on] of [['chrome', 'Chrome', chrome], ['whisper', 'Whisper', whisper]]) {
    const cell = make('div', pair); const info = make('div', cell, label, 'engine'), text = make('div', cell, on ? '…' : 'nicht verfügbar', 'result' + (on ? '' : ' off')); take.cells[engine] = { info, text, label };
  }
  take.live = take.cells.chrome.text;
}
const words = text => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
function hits(target, heard) {
  const a = words(target), b = words(heard); let row = b.map((_, i) => i + 1); row.unshift(0);
  a.forEach((word, i) => { const next = [i + 1]; b.forEach((other, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (word === other ? 0 : 1)))); row = next; });
  return Math.max(0, 1 - row[b.length] / a.length);
}
const percent = x => Math.round(x * 100) + ' %', seconds = x => x.toFixed(1).replace('.', ',') + ' s';
function show(take, engine, { text, error }) {
  const cell = take.cells[engine], wait = (performance.now() - (take.released ?? performance.now())) / 1000;
  take.results[engine] = { text, error, wait, score: take.target && !error ? hits(take.target, text ?? '') : undefined };
  cell.text.classList.toggle('off', !text); cell.text.textContent = error ? 'Fehler: ' + error : text ? line(take.key, text) : 'nichts verstanden';
  cell.info.textContent = [cell.label, take.results[engine].score === undefined ? '' : percent(take.results[engine].score) + ' der Wörter richtig', seconds(wait) + ' Wartezeit'].filter(Boolean).join(' · ');
  summary();
}
function totals(engine) {
  const all = takes.filter(t => !t.void && t.results[engine]).map(t => t.results[engine]), scored = all.filter(r => r.score !== undefined), mean = (list, f) => list.length ? list.reduce((s, x) => s + f(x), 0) / list.length : undefined;
  return { count: all.length, score: mean(scored, r => r.score), wait: mean(all, r => r.wait) };
}
function summary() {
  const c = totals('chrome'), w = totals('whisper'), cell = (x, f) => x === undefined ? '–' : f(x);
  $('summary').hidden = false; const body = $('summary').querySelector('tbody'); body.replaceChildren();
  for (const [label, a, b] of [['Wörter richtig', cell(c.score, percent), cell(w.score, percent)], ['Wartezeit im Schnitt', cell(c.wait, seconds), cell(w.wait, seconds)], ['Ausgewertete Takes', String(c.count), String(w.count)]]) { const tr = make('tr', body); make('th', tr, label); make('td', tr, a); make('td', tr, b); }
}
$('copy').onclick = async () => {
  const c = totals('chrome'), w = totals('whisper'), one = r => r ? `${r.error ? 'Fehler ' + r.error : r.text || '(nichts)'} [${r.score === undefined ? '–' : percent(r.score)}, ${seconds(r.wait)}]` : 'nicht verfügbar';
  const text = [`Diktat-Test ${new Date().toLocaleString('de-DE')}`, `Chrome: ${chrome || 'nicht verfügbar'}, Namenshilfe ${phrases ? 'an' : 'aus'} · Whisper: ${whisper || 'nicht verfügbar'}`, navigator.userAgent,
    `Schnitt Chrome ${c.score === undefined ? '–' : percent(c.score)} / Whisper ${w.score === undefined ? '–' : percent(w.score)}`, '',
    ...takes.filter(t => !t.void).flatMap(t => [`${t.id}. ${keys[t.key]}${t.target ? ' · Vorlage: ' + t.target : ' · frei'}`, `   Chrome:  ${one(t.results.chrome)}`, `   Whisper: ${one(t.results.whisper)}`])].join('\n');
  try { await navigator.clipboard.writeText(text); $('copied').textContent = 'Kopiert'; } catch { $('copied').textContent = 'Kopieren hat nicht geklappt.'; }
  setTimeout(() => { $('copied').textContent = ''; }, 3000);
};
function wav(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2)), put = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); put(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); put(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}
async function playProbe() { const buffer = await context.decodeAudioData(await (await fetch('probe.wav')).arrayBuffer()); const node = context.createBufferSource(); node.buffer = buffer; node.connect(source); node.start(); }

/* ---------- Clean up: only the cache of the speech model, never STROMSCRIPT ---------- */
const MODEL_CACHE = 'transformers-cache';
async function stored() {
  if (!await caches.has(MODEL_CACHE)) { $('stored').hidden = true; return; }
  const cache = await caches.open(MODEL_CACHE); let size = 0;
  for (const request of await cache.keys()) { const answer = await cache.match(request); size += Number(answer?.headers.get('content-length')) || 0; }
  $('size').textContent = size ? `rund ${Math.max(1, Math.round(size / 1e6))} MB` : 'Größe unbekannt'; $('stored').hidden = false;
}
$('remove').onclick = async () => {
  $('remove').disabled = true; worker?.terminate(); worker = undefined; whisper = false; waiting.clear();
  await caches.delete(MODEL_CACHE); await stored(); $('remove').disabled = false;
  $('removed').textContent = 'Whisper ist von diesem Rechner entfernt. Beim nächsten „Vorbereiten“ wird es neu geladen.';
  if ($('whisper-state').dataset.state) state('whisper', 'error', 'Entfernt. Zum Weitertesten die Seite neu laden.');
};
void stored();
