// Draft of dictation inside a script page. Sample scene, nothing is stored.
const $ = id => document.getElementById(id), RATE = 16000;
const make = (tag, parent, text, name) => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; parent.append(e); return e; };
const roles = { 1: 'DARIUS', 2: 'ELMAR', 3: 'MARA' }, kinds = { A: ['Atmo', 'atmo'], S: ['SFX', 'sfx'], M: ['Musik', 'musik'] };
const names = ['Darius', 'Elmar', 'Mara', 'Bisperode', 'Coppenbrügge', 'Ith'];
const before = [['head', 'INT. STOLLEN - NACHT'], ['atmo', 'Atmo: Tropfendes Wasser, ferner Luftzug, enger Hall.'],
  ['1', 'Bleib mal stehen. Hast du das gehört?'], ['2', 'Ich höre seit einer Stunde nur Wasser und dich.'],
  ['sfx', 'SFX: Dreimaliges dumpfes Klopfen, tief im Fels.'], ['1', 'Und das? War das auch ich?'], ['2', 'Das ist der Berg. Der arbeitet. Komm, wir gehen zurück.']];
const after = [['head', 'EXT. WALDRAND - NACHT'], ['atmo', 'Atmo: Nächtlicher Wald, leichter Wind.'], ['3', 'Darius? Elmar? Hört ihr mich?']];
const samples = { 1: ['Zurück? Elmar, da klopft jemand. Und zwar im Takt.', 'Pass auf. Ich klopfe jetzt dreimal zurück.', 'Es hat geantwortet.'], 2: ['Dann soll er morgen noch mal klopfen, zu normalen Uhrzeiten.', 'Ähm, Darius? Das kam jetzt aber von hinten.', 'Ich will hier raus.'], 3: ['Hier ist Mara. Ich stehe oben am Eingang, und ich höre es auch.'], A: ['Das Tropfen wird langsamer und verstummt.'], S: ['Darius schlägt dreimal mit dem Hammer gegen den Fels.', 'Die Lampe klackt und geht aus.'], M: ['Tiefer Streicherton, kaum hörbar, schwillt an.'] };

/* ---------- Script page ---------- */
const paper = $('paper'), stage = $('stage'); let caret, spoken = [];
function block(kind, text) {
  if (roles[kind]) { const role = document.createElement('p'); role.className = 'role'; role.textContent = roles[kind]; const say = document.createElement('p'); say.className = 'say'; say.textContent = text; return [role, say]; }
  const p = document.createElement('p'); p.className = kind; p.textContent = text; return [p];
}
for (const [kind, text] of before) paper.append(...block(kind, text));
caret = make('div', paper, 'Hier wird diktiert'); caret.id = 'caret';
for (const [kind, text] of after) for (const p of block(kind, text)) { p.classList.add('after'); paper.append(p); }
function number() { let n = 41; paper.querySelectorAll('.role').forEach(r => { r.dataset.no = ++n; }); paper.querySelectorAll('.say,.atmo,.sfx,.musik').forEach(p => { p.contentEditable = p.classList.contains('live') ? 'false' : 'plaintext-only'; p.spellcheck = false; }); }
/** The writing place stays at one height; the script moves, not the eyes. */
function hold(smooth = true) {
  const live = [...paper.querySelectorAll('.live')].at(-1), box = (live ?? caret).getBoundingClientRect();
  const top = box.bottom - stage.getBoundingClientRect().top - stage.clientHeight * .62;
  stage.scrollTo({ top: stage.scrollTop + top, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
}
number(); requestAnimationFrame(() => hold(false)); document.fonts.ready.then(() => hold(false)); addEventListener('resize', () => hold(false));

/* ---------- Keys: who speaks next ---------- */
const button = key => document.querySelector(`[data-key="${key}"]`);
for (const [key, name] of Object.entries(roles)) keyButton($('roles'), key, name);
for (const [key, [name]] of Object.entries(kinds)) keyButton($('kinds'), key, name);
function keyButton(parent, key, name) {
  const b = make('button', parent); make('kbd', b, key); b.append(name); b.dataset.key = key;
  b.onpointerdown = e => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); begin(key); };
  b.onpointerup = b.onpointercancel = () => end(key); b.oncontextmenu = e => e.preventDefault();
}
const order = ['1', '2', '1', '2'];
const next = () => { const last = order.at(-1); return order.findLast(k => k !== last) ?? '1'; };
let active, editing = false;
function rest() {
  document.querySelectorAll('.next').forEach(b => b.classList.remove('next')); const key = next(); button(key).classList.add('next');
  $('status').textContent = editing ? 'Du verbesserst gerade Text. Mit Esc geht es zurück zum Diktieren.' : `Halte ${key} und sprich als ${roles[key]}, oder nimm eine andere Taste. Die Leertaste ist immer die umrandete Rolle.`;
  $('undo').disabled = !spoken.length;
}

/* ---------- Recognition ---------- */
let mode, context, recorder, rolling = [], worker, busy = false, queue = [], jobs = new Map(), jobId = 0;
const worklet = `registerProcessor('c',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1600);this.n=0}process([i]){const c=i[0];if(c)for(const v of c){this.b[this.n++]=v;if(this.n===1600){this.port.postMessage(this.b.slice());this.n=0}}return true}})`;
async function openMicrophone() {
  let stream = await listen();
  context = new AudioContext({ sampleRate: RATE }); await context.audioWorklet.addModule(URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' })));
  recorder = new AudioWorkletNode(context, 'c', { channelCount: 1, channelCountMode: 'explicit' }); const mute = context.createGain(); mute.gain.value = 0; recorder.connect(mute).connect(context.destination);
  recorder.port.onmessage = ({ data }) => { let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v)); $('level').firstElementChild.style.width = Math.min(100, Math.sqrt(peak) * 100) + '%'; if (active) { active.peak = Math.max(active.peak, peak); active.parts.push(data); preview(active); } rolling.push(data); if (rolling.length > 4) rolling.shift(); };
  let source = context.createMediaStreamSource(stream); source.connect(recorder); await context.resume();
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'communications'), current = stream.getAudioTracks()[0].getSettings().deviceId;
  $('mic').replaceChildren(...list.map(d => new Option(d.label || 'Mikrofon', d.deviceId, false, d.deviceId === current))); $('mic').hidden = list.length < 2;
  $('mic').onchange = async () => { try { const other = await listen($('mic').value); source.disconnect(); stream.getTracks().forEach(t => t.stop()); stream = other; source = context.createMediaStreamSource(stream); source.connect(recorder); } catch { $('status').textContent = 'Dieses Mikrofon lässt sich nicht öffnen.'; } $('mic').blur(); };
}
const listen = id => navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, channelCount: 1, echoCancellation: false } });
function loadWhisper() {
  return new Promise((done, fail) => {
    worker = new Worker('worker.js?v=3', { type: 'module' }); worker.onerror = () => fail(Error('Whisper ließ sich nicht starten.'));
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') { $('bar').hidden = false; $('bar').value = data.loaded / data.total * 100; $('progress-text').textContent = `Whisper wird geladen: ${Math.round(data.loaded / 1e6)} von ${Math.round(data.total / 1e6)} MB`; }
      if (data.type === 'warm') { $('bar').hidden = true; $('progress-text').textContent = 'Whisper wird gestartet …'; }
      if (data.type === 'ready') done(data.name); if (data.type === 'failed') fail(Error(data.problem));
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
  return text.replace(/\p{Lu}\p{L}{3,}/gu, word => names.includes(word) ? word : names.find(name => name.length > 4 && distance(sound(word), sound(name)) <= (name.length > 8 ? 2 : name.length > 4 && word[0] === name[0] ? 1 : 0)) ?? word);
}

/* ---------- One take ---------- */
function begin(key) {
  if (active || !mode) return; document.activeElement?.blur?.(); editing = false;
  const kind = roles[key] ? key : kinds[key][1], parts = block(kind, ''); const take = active = { key, nodes: parts, body: parts.at(-1), parts: [...rolling], peak: 0, pressed: performance.now() };
  for (const p of parts) { p.classList.add('live'); paper.insertBefore(p, caret); }
  make('span', take.body, 'hört zu …', 'wait'); number(); caret.hidden = true; hold();
  button(key).classList.add('on'); $('dock').classList.add('rec'); $('status').textContent = `${roles[key] ?? kinds[key][0]}: Sprich, und lass die Taste danach los.`;
  if (mode === 'look') act(take);
}
function write(take, text) { take.shown = tidy(text); take.body.textContent = (kinds[take.key] ? kinds[take.key][0] + ': ' : '') + take.shown; hold(); }
async function end(key) {
  const take = active; if (!take || take.key !== key || take.ending) return; take.ending = true; const held = performance.now() - take.pressed;
  if (mode === 'mic') await new Promise(r => setTimeout(r, 250)); active = undefined; button(key).classList.remove('on'); $('dock').classList.remove('rec');
  if (held < 350 || mode === 'mic' && take.peak < .01) { drop(take); rest(); $('status').textContent = held < 350 ? 'Halte die Taste gedrückt, solange du sprichst.' : 'Es kam kein Ton an. Ist das richtige Mikrofon eingestellt?'; return; }
  if (roles[key]) order.push(key); spoken.push(take); rest();
  if (mode === 'look') { clearInterval(take.timer); finish(take, take.full); return; }
  queue.push({ audio: joined(take.parts), done: text => { take.final = true; const clean = text && tidy(text); if (clean) finish(take, text); else if (take.shown) finish(take, take.shown); else { forget(take); rest(); $('status').textContent = 'Das habe ich nicht verstanden. Sprich den Take bitte noch mal.'; } } }); pump();
}
function finish(take, text) { take.final = true; if (!take.nodes[0].isConnected) return; write(take, text); for (const p of take.nodes) { p.classList.remove('live'); p.classList.add('done'); } take.parts = []; number(); caret.hidden = !!active; hold(); }
function drop(take) { take.final = true; for (const p of take.nodes) p.remove(); caret.hidden = !!active; number(); hold(); }
function forget(take) { drop(take); spoken = spoken.filter(t => t !== take); if (roles[take.key]) order.splice(order.lastIndexOf(take.key), 1); }
function act(take) { const list = samples[take.key]; take.full = list.shift(); list.push(take.full); const words = take.full.split(' '); let n = 0; take.timer = setInterval(() => { if (n < words.length) write(take, words.slice(0, ++n).join(' ')); }, 260); }
$('undo').onclick = () => { const take = spoken.at(-1); if (take && !active) { forget(take); rest(); } };

/* ---------- Keyboard ---------- */
const typing = () => document.activeElement?.isContentEditable || document.activeElement?.tagName === 'SELECT'; let spaceKey;
addEventListener('keydown', e => {
  if (!mode || e.ctrlKey || e.altKey || e.metaKey) { if (mode && e.ctrlKey && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); $('undo').click(); } return; }
  if (typing()) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); document.activeElement.blur(); } return; }
  if (e.key === ' ') { e.preventDefault(); if (!e.repeat && !active) begin(spaceKey = next()); return; }
  const key = e.key.toUpperCase(); if (roles[key] || kinds[key]) { e.preventDefault(); if (!e.repeat) begin(key); }
});
addEventListener('keyup', e => { if (e.key === ' ' && spaceKey) { e.preventDefault(); end(spaceKey); spaceKey = undefined; } else { const key = e.key.toUpperCase(); if (roles[key] || kinds[key]) end(key); } });
addEventListener('blur', () => active && end(active.key));
paper.addEventListener('focusin', () => { editing = true; rest(); }); paper.addEventListener('focusout', () => { editing = false; if (!active) rest(); });

/* ---------- Start ---------- */
function open(as) { mode = as; $('start').hidden = true; $('level').hidden = as === 'look'; rest(); hold(false); }
$('look').onclick = () => open('look');
$('with').onclick = async () => {
  $('with').disabled = true;
  try { $('progress-text').textContent = 'Erlaube bitte das Mikrofon.'; if (!context) await openMicrophone(); $('progress-text').textContent = 'Whisper wird vorbereitet …'; await loadWhisper(); open('mic'); }
  catch (error) { $('bar').hidden = true; $('with').disabled = false; $('progress-text').textContent = error.name === 'NotAllowedError' ? 'Das Mikrofon ist nicht freigegeben. Klicke links neben der Adresse auf das Symbol und erlaube es.' : error.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.' : 'Das hat nicht geklappt: ' + error.message; }
};
rest();
export { tidy };
