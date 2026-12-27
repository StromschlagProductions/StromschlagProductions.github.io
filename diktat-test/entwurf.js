// Draft of dictation inside a script page. Sample scene, nothing is stored.
const $ = id => document.getElementById(id), RATE = 16000;
const make = (tag, parent, text, name) => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; parent.append(e); return e; };
// Every role of the project, and the ones on the keys: first is 1, second is 2 …
const project = ['DARIUS', 'ELMAR', 'MARA', 'ERZÄHLER', 'WIRTIN', 'POLIZIST'];
let cast = ['DARIUS', 'ELMAR'], empty = false;
const onKey = key => /^[1-9]$/.test(key) ? cast[key - 1] : undefined;
const kinds = { A: ['Atmo', 'atmo'], S: ['SFX', 'sfx'], M: ['Musik', 'musik'] };
const places = ['Bisperode', 'Coppenbrügge', 'Ith'];
const names = () => [...project.map(n => n[0] + n.slice(1).toLowerCase()), ...places];
const before = [['head', 'INT. STOLLEN - NACHT'], ['atmo', 'Atmo: Tropfendes Wasser, ferner Luftzug, enger Hall.'],
  ['DARIUS', 'Bleib mal stehen. Hast du das gehört?'], ['ELMAR', 'Ich höre seit einer Stunde nur Wasser und dich.'],
  ['sfx', 'SFX: Dreimaliges dumpfes Klopfen, tief im Fels.'], ['DARIUS', 'Und das? War das auch ich?'], ['ELMAR', 'Das ist der Berg. Der arbeitet. Komm, wir gehen zurück.']];
const after = [['head', 'EXT. WALDRAND - NACHT'], ['atmo', 'Atmo: Nächtlicher Wald, leichter Wind.'], ['MARA', 'Darius? Elmar? Hört ihr mich?']];
const samples = { DARIUS: ['Zurück? Elmar, da klopft jemand. Und zwar im Takt.', 'Pass auf. Ich klopfe jetzt dreimal zurück.', 'Es hat geantwortet.'], ELMAR: ['Dann soll er morgen noch mal klopfen, zu normalen Uhrzeiten.', 'Ähm, Darius? Das kam jetzt aber von hinten.', 'Ich will hier raus.'], MARA: ['Hier ist Mara. Ich stehe oben am Eingang, und ich höre es auch.'], A: ['Das Tropfen wird langsamer und verstummt.'], S: ['Darius schlägt dreimal mit dem Hammer gegen den Fels.', 'Die Lampe klackt und geht aus.'], M: ['Tiefer Streicherton, kaum hörbar, schwillt an.'] };

/* ---------- Script page ---------- */
const paper = $('paper'), stage = $('stage'); let caret, spoken = [];
function block(kind, text) {
  if (kind === kind.toUpperCase()) { const role = document.createElement('p'); role.className = 'role'; role.textContent = kind; const say = document.createElement('p'); say.className = 'say'; say.textContent = text; return [role, say]; }
  const p = document.createElement('p'); p.className = kind; p.textContent = text; return [p];
}
/** Two situations: in the middle of a scene, or right after its heading. */
function page() {
  paper.replaceChildren(); spoken = []; paper.style.paddingTop = empty ? '36vh' : '';
  if (empty) paper.append(...before.slice(0, -1).flatMap(([k, t]) => block(k, t)).slice(-5), ...block('head', 'INT. WIRTSHAUS - NACHT'));
  else for (const [kind, text] of before) paper.append(...block(kind, text));
  caret = make('div', paper, 'Hier wird diktiert'); caret.id = 'caret';
  if (!empty) for (const [kind, text] of after) for (const p of block(kind, text)) { p.classList.add('after'); paper.append(p); }
}
page();
function number() { let n = 41; paper.querySelectorAll('.role').forEach(r => { r.dataset.no = ++n; }); paper.querySelectorAll('.say,.atmo,.sfx,.musik').forEach(p => { p.contentEditable = p.classList.contains('live') ? 'false' : 'plaintext-only'; p.spellcheck = false; }); }
/** The writing place stays at one height; the script moves, not the eyes. */
function hold(smooth = true) {
  const live = [...paper.querySelectorAll('.live')].at(-1), box = (live ?? caret).getBoundingClientRect();
  const top = box.bottom - stage.getBoundingClientRect().top - stage.clientHeight * .62;
  stage.scrollTo({ top: stage.scrollTop + top, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
}
number(); requestAnimationFrame(() => hold(false)); document.fonts.ready.then(() => hold(false)); addEventListener('resize', () => hold(false));

/* ---------- Keys: who is on them, who speaks next ---------- */
const button = key => document.querySelector(`#dock [data-key="${key}"]`);
function keyButton(parent, key, name) {
  const b = make('button', parent); make('kbd', b, key); b.append(name); b.dataset.key = key;
  b.onpointerdown = e => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); begin(key); };
  b.onpointerup = b.onpointercancel = () => end(key); b.oncontextmenu = e => e.preventDefault();
}
for (const [key, [name]] of Object.entries(kinds)) keyButton($('kinds'), key, name);
let order = ['DARIUS', 'ELMAR', 'DARIUS', 'ELMAR'];
/** Usually the one who spoke before the last speaker answers. */
const next = () => { const last = order.at(-1), name = order.findLast(n => n !== last && cast.includes(n)) ?? cast.find(n => n !== last) ?? cast[0]; return name && String(cast.indexOf(name) + 1); };
function showCast() {
  $('roles').replaceChildren(); $('assigned').replaceChildren(); $('others').replaceChildren();
  cast.forEach((name, i) => {
    if (i < 9) keyButton($('roles'), String(i + 1), name);
    const row = make('div', $('assigned'), '', 'cast'); make('kbd', row, i < 9 ? String(i + 1) : '–'); make('span', row, name, 'name');
    const up = make('button', row, '↑'); up.title = 'Eine Taste nach vorn'; up.ariaLabel = `${name} eine Taste nach vorn`; up.disabled = !i; up.onclick = () => { [cast[i - 1], cast[i]] = [cast[i], cast[i - 1]]; changed(); };
    const off = make('button', row, '×'); off.title = 'Von der Taste nehmen'; off.ariaLabel = `${name} von der Taste nehmen`; off.onclick = () => { cast.splice(i, 1); changed(); };
  });
  for (const name of project.filter(n => !cast.includes(n))) { const row = make('div', $('others'), '', 'cast'), b = make('button', row, '+ ' + name, 'name'); b.onclick = () => { cast.push(name); changed(); }; }
  if (!cast.length) make('span', $('roles'), 'Noch keine Rolle gewählt');
  $('cast-hint').textContent = cast.length ? 'Wer in der Szene schon spricht, liegt von selbst hier.' : 'Wer kommt in der Szene vor? Klicke die Rollen der Reihe nach an.';
  $('as-before').hidden = !!cast.length;
}
function changed() { document.activeElement?.blur?.(); showCast(); rest(); }
$('as-before').onclick = () => { cast = ['DARIUS', 'ELMAR']; changed(); };
$('new-role').onkeydown = e => {
  e.stopPropagation(); if (e.key === 'Escape') { e.target.blur(); return; } if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault(); const name = e.target.value.trim().toUpperCase(); if (!name) return; if (!project.includes(name)) project.push(name); if (!cast.includes(name)) cast.push(name); e.target.value = ''; changed();
};
for (const id of ['roles', 'ideas']) $('tab-' + id).onclick = () => { for (const other of ['roles', 'ideas']) { $('tab-' + other).ariaSelected = String(other === id); $('panel-' + other).hidden = other !== id; } $('tab-' + id).blur(); };
let active, editing = false;
function rest() {
  document.querySelectorAll('.next').forEach(b => b.classList.remove('next')); const key = next(); if (mode && key) button(key)?.classList.add('next');
  $('status').textContent = !mode ? 'Diktieren ist beendet. Du kannst ganz normal weiterschreiben.' : editing ? 'Du verbesserst gerade Text. Mit Esc geht es zurück zum Diktieren.' : key ? `Halte eine Taste gedrückt und sprich. Als Nächstes wahrscheinlich ${key} für ${onKey(key)}.` : 'Wähle rechts die Rollen der Szene, dann kann es losgehen.';
  $('undo').disabled = !spoken.length; $('undo').hidden = $('stop').hidden = !mode; $('resume').hidden = !!mode;
  document.querySelectorAll('#dock .keys button').forEach(b => { b.disabled = !mode; });
}

/* ---------- Recognition ---------- */
let mode, as, stream, context, recorder, rolling = [], worker, busy = false, queue = [], jobs = new Map(), jobId = 0;
const worklet = `registerProcessor('c',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1600);this.n=0}process([i]){const c=i[0];if(c)for(const v of c){this.b[this.n++]=v;if(this.n===1600){this.port.postMessage(this.b.slice());this.n=0}}return true}})`;
async function openMicrophone() {
  stream = await listen();
  context = new AudioContext({ sampleRate: RATE }); await context.audioWorklet.addModule(URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' })));
  recorder = new AudioWorkletNode(context, 'c', { channelCount: 1, channelCountMode: 'explicit' }); const mute = context.createGain(); mute.gain.value = 0; recorder.connect(mute).connect(context.destination);
  recorder.port.onmessage = ({ data }) => { let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v)); $('level').firstElementChild.style.width = Math.min(100, Math.sqrt(peak) * 100) + '%'; if (active) { active.peak = Math.max(active.peak, peak); active.parts.push(data); preview(active); } rolling.push(data); if (rolling.length > 4) rolling.shift(); };
  source = context.createMediaStreamSource(stream); source.connect(recorder); await context.resume();
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'communications'), current = stream.getAudioTracks()[0].getSettings().deviceId;
  $('mic').replaceChildren(...list.map(d => new Option(d.label || 'Mikrofon', d.deviceId, false, d.deviceId === current))); $('mic').hidden = list.length < 2;
  $('mic').onchange = async () => { try { const other = await listen($('mic').value); source.disconnect(); stream.getTracks().forEach(t => t.stop()); stream = other; source = context.createMediaStreamSource(stream); source.connect(recorder); } catch { $('status').textContent = 'Dieses Mikrofon lässt sich nicht öffnen.'; } $('mic').blur(); };
}
let source;
const listen = id => navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, channelCount: 1, echoCancellation: false } });
let whisperReady = false;
function loadWhisper() {
  return new Promise((done, fail) => {
    worker = new Worker('worker.js?v=3', { type: 'module' }); worker.onerror = () => fail(Error('Whisper ließ sich nicht starten.'));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') { $('bar').hidden = false; $('bar').value = data.loaded / data.total * 100; $('progress-text').textContent = `Whisper wird geladen: ${Math.round(data.loaded / 1e6)} von ${Math.round(data.total / 1e6)} MB`; }
      if (data.type === 'warm') { $('bar').hidden = true; $('progress-text').textContent = 'Whisper wird gestartet …'; }
      if (data.type === 'ready') { whisperReady = true; done(data.name); } if (data.type === 'failed') fail(Error(data.problem));
      if (data.type === 'text') { busy = false; const job = jobs.get(data.id); jobs.delete(data.id); job?.(data.error ? undefined : data.text); pump(); }
    };
    worker.postMessage({ type: 'load' });
  });
}
const joined = parts => { const a = new Float32Array(parts.length * 1600); parts.forEach((p, i) => a.set(p, i * 1600)); return a; };
function pump() { if (busy || !queue.length) return; const { audio, done } = queue.shift(); busy = true; jobs.set(++jobId, done); worker.postMessage({ type: 'take', id: jobId, audio }, [audio.buffer]); }
/** While the key is held: recognise what is there so far, as soon as the engine is free. */
function preview(take) {
  if (mode !== 'mic' || busy || queue.length || take.parts.length < 12 || take.parts.length - (take.seen ?? 0) < 4 || take.peak < .01) return;
  take.seen = take.parts.length; queue.push({ audio: joined(take.parts), done: text => { if (text && !take.final) write(take, text); } }); pump();
}

/* ---------- Text clean-up: quotation marks and almost-right names ---------- */
const sound = w => w.toLowerCase().replace(/ck/g, 'k').replace(/[cgq]/g, 'k').replace(/ph|v/g, 'f').replace(/th|dt|d/g, 't').replace(/b/g, 'p').replace(/ü/g, 'u').replace(/(.)\1+/g, '$1');
function distance(a, b) { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n.push(Math.min(n[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = n; } return row[b.length]; }
function tidy(text) {
  text = text.replace(/^[\s»«„“”"]+|[\s»«„“”"]+$/g, '');
  return text.replace(/\p{Lu}\p{L}{3,}/gu, word => names().includes(word) ? word : names().find(name => name.length > 4 && distance(sound(word), sound(name)) <= (name.length > 8 ? 2 : name.length > 4 && word[0] === name[0] ? 1 : 0)) ?? word);
}

/* ---------- One take ---------- */
function begin(key) {
  if (active || !mode) return; document.activeElement?.blur?.(); editing = false;
  const role = onKey(key); if (!role && !kinds[key]) { $('status').textContent = `Auf der ${key} liegt noch niemand. Klicke rechts eine Rolle an.`; return; }
  const parts = block(role ?? kinds[key][1], ''); const take = active = { key, role, nodes: parts, body: parts.at(-1), parts: [...rolling], peak: 0, pressed: performance.now() };
  for (const p of parts) { p.classList.add('live'); paper.insertBefore(p, caret); }
  make('span', take.body, 'hört zu …', 'wait'); number(); caret.hidden = true; hold();
  button(key).classList.add('on'); $('dock').classList.add('rec'); $('status').textContent = `${role ?? kinds[key][0]}: Sprich, und lass die Taste danach los.`;
  if (mode === 'look') act(take);
}
function write(take, text) { take.shown = tidy(text); take.body.textContent = (kinds[take.key] ? kinds[take.key][0] + ': ' : '') + take.shown; hold(); }
async function end(key) {
  const take = active; if (!take || take.key !== key || take.ending) return; take.ending = true; const held = performance.now() - take.pressed;
  if (mode === 'mic') await new Promise(r => setTimeout(r, 250)); active = undefined; button(key).classList.remove('on'); $('dock').classList.remove('rec');
  if (held < 350 || mode === 'mic' && take.peak < .01) { drop(take); rest(); $('status').textContent = held < 350 ? 'Halte die Taste gedrückt, solange du sprichst.' : 'Es kam kein Ton an. Ist das richtige Mikrofon eingestellt?'; return; }
  if (take.role) order.push(take.role); spoken.push(take); rest();
  if (mode === 'look') { clearInterval(take.timer); finish(take, take.full); return; }
  queue.push({ audio: joined(take.parts), done: text => { take.final = true; const clean = text && tidy(text); if (clean) finish(take, text); else if (take.shown) finish(take, take.shown); else { forget(take); rest(); $('status').textContent = 'Das habe ich nicht verstanden. Sprich den Take bitte noch mal.'; } } }); pump();
}
function finish(take, text) { take.final = true; if (!take.nodes[0].isConnected) return; write(take, text); for (const p of take.nodes) { p.classList.remove('live'); p.classList.add('done'); } take.parts = []; number(); caret.hidden = !!active || !mode; hold(); }
function drop(take) { take.final = true; for (const p of take.nodes) p.remove(); caret.hidden = !!active || !mode; number(); hold(); }
function forget(take) { drop(take); spoken = spoken.filter(t => t !== take); if (take.role) order.splice(order.lastIndexOf(take.role), 1); }
function act(take) { const list = samples[take.role ?? take.key] ?? ['Hier steht dann, was du als ' + take.role + ' sprichst.']; take.full = list.shift(); list.push(take.full); const words = take.full.split(' '); let n = 0; take.timer = setInterval(() => { if (n < words.length) write(take, words.slice(0, ++n).join(' ')); }, 260); }
$('undo').onclick = () => { const take = spoken.at(-1); if (take && !active) { forget(take); rest(); } };

/* ---------- Keyboard ---------- */
const typing = () => document.activeElement?.isContentEditable || /^(SELECT|INPUT)$/.test(document.activeElement?.tagName ?? '') && document.activeElement.type !== 'checkbox';
addEventListener('keydown', e => {
  if (!mode || e.ctrlKey || e.altKey || e.metaKey) { if (mode && e.ctrlKey && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); $('undo').click(); } return; }
  if (typing()) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); document.activeElement.blur(); } return; }
  if (e.key === ' ' || e.key === 'Escape') { e.preventDefault(); if (!e.repeat) stop(); return; }
  const key = e.key.toUpperCase(); if (/^[1-9]$/.test(key) || kinds[key]) { e.preventDefault(); if (!e.repeat) begin(key); }
});
addEventListener('keyup', e => end(e.key.toUpperCase()));
addEventListener('blur', () => active && end(active.key));
paper.addEventListener('focusin', () => { editing = true; rest(); }); paper.addEventListener('focusout', () => { editing = false; if (!active) rest(); });

/* ---------- Start, end, and the speech model on this computer ---------- */
const MODEL_CACHE = 'transformers-cache';
async function modelInfo() {
  let size = 0; if (await caches.has(MODEL_CACHE)) { const cache = await caches.open(MODEL_CACHE); for (const key of await cache.keys()) size += Number((await cache.match(key))?.headers.get('content-length')) || 0; }
  $('model-text').textContent = size ? `Whisper ist schon auf diesem Rechner und belegt rund ${Math.round(size / 1e6)} MB. Es bleibt dort, bis du es entfernst. Deine Stimme verlässt den Rechner nicht.` : 'Dafür wird einmalig Whisper geladen, rund 560 MB. Es bleibt auf deinem Rechner, bis du es hier wieder entfernst. Deine Stimme verlässt den Rechner nicht.';
  $('remove').hidden = !size;
}
$('remove').onclick = async () => { worker?.terminate(); worker = undefined; busy = false; queue = []; jobs.clear(); await caches.delete(MODEL_CACHE); await modelInfo(); $('progress-text').textContent = 'Whisper ist entfernt. Deine Skripte sind davon nicht betroffen.'; };
function open(kind) { mode = as = kind; $('start').hidden = true; $('level').hidden = kind === 'look'; caret.hidden = false; rest(); hold(false); }
async function stop() {
  if (!mode) return; if (active) await end(active.key);
  mode = undefined; caret.hidden = true; rest(); $('mic').hidden = $('level').hidden = true;
  // The microphone is really released, not only ignored.
  stream?.getTracks().forEach(t => t.stop()); source?.disconnect(); await context?.close(); context = stream = source = undefined; rolling = [];
}
$('stop').onclick = () => { $('stop').blur(); void stop(); };
$('resume').onclick = async () => { $('resume').blur(); if (as === 'look') { open('look'); return; } await start(); };
$('look').onclick = () => { $('look').blur(); open('look'); };
async function start() {
  $('with').disabled = $('resume').disabled = true;
  try { if (!worker) $('progress-text').textContent = 'Erlaube bitte das Mikrofon.'; if (!context) await openMicrophone(); if (!worker) { $('progress-text').textContent = 'Whisper wird vorbereitet …'; await loadWhisper(); } $('with').blur(); open('mic'); }
  catch (error) { if (!whisperReady) { worker?.terminate(); worker = undefined; } $('start').hidden = false; $('bar').hidden = true; $('progress-text').textContent = error.name === 'NotAllowedError' ? 'Das Mikrofon ist nicht freigegeben. Klicke links neben der Adresse auf das Symbol und erlaube es.' : error.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.' : 'Das hat nicht geklappt: ' + error.message; }
  $('with').disabled = $('resume').disabled = false;
}
$('with').onclick = start;
$('scene').onclick = () => {
  if (active) return; empty = !empty; $('scene').textContent = empty ? 'Laufende Szene zeigen' : 'Neue, leere Szene zeigen'; $('scene').blur();
  cast = empty ? [] : ['DARIUS', 'ELMAR']; order = empty ? [] : ['DARIUS', 'ELMAR', 'DARIUS', 'ELMAR']; page(); caret.hidden = !mode; $('tab-roles').click(); showCast(); number(); rest(); hold(false);
};
showCast(); rest(); void modelInfo();
