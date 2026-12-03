// rasso-worker.js: a ready Web Worker around rasso.js (rasso-ocaml compiled by
// js_of_ocaml) and the consumer's copy of minizinc-js (plans/_applied/browser-caller/, roadmap
// step 5). A classic worker: new Worker("rasso-worker.js"), rasso.js beside it.
//
// Messages to the worker:
//   {start: {minizinc: {worker, wasm, data}, trace, load_timeout_ms}}
//     the URLs of minizinc-js's three files (minizinc-worker.js, minizinc.wasm,
//     minizinc.data; tested with minizinc-js 4.4.3), whether each response carries a
//     trace, and how long MiniZinc may take to load (default 120000). Answered
//     {started: {ocaml}}. Optional: a request that reaches no solver needs none.
//   {request: TEXT, id}
//     a request, JSON text in rasso-ocaml-observe --minizinc's shape (Observe.Response):
//     {"document": D, "backend": B, "time_limit_ms": MS, "pragmas": P}. Text, not an
//     object, so that numbers reach rasso-ocaml as written. id is optional.
//
// Messages from the worker:
//   {response: TEXT, id}
//     one for each request, in the order they were posted, the id echoed: JSON text,
//     {"document", "answer", "models", "refusal"}, {"document", "unread"}, or
//     {"document", "error"}. With trace, the response also has "trace": {"solves":
//     [{"args": [...]}, ...]}, the arguments each solve gave minizinc-js.
//
// One request at a time (design question 8): requests are queued. Every request is
// answered, never met with silence: a refusal by minizinc-js, a MiniZinc worker that
// fails or never loads, a fault in rasso.js, or an unhandled error or rejection in
// this worker each come back as the request's response (roadmap step 5).
//
// solve(args, text), MiniZinc for rasso.js (design questions 7, 16, 18, 19): minizinc-js's
// two files fetched once, the first time a solve needs them, and kept in this worker as
// blob: URLs; one MiniZinc worker, loaded from them and kept for the next solve, up to
// REUSE solves (minizinc-js keeps a worker for 10 runs of check and interface), then
// replaced; one that fails or reports no exit status is replaced at once. The
// message {jsonStream: false, files: {"model.mzn": text}, args}, the arguments as
// rasso-ocaml gives them but --input-from-stdin, the model named last as the file
// model.mzn; and minizinc-js's answer, MiniZinc's exit status and its standard output
// as text, as the native transport reads them.

'use strict';

importScripts('rasso.js');

let config = { minizinc: null, trace: false, load_timeout_ms: 120000 };
const queue = [];
let busy = null; // the request being answered: {id, trace, done}
const REUSE = 10;
let ready = null; // the MiniZinc worker for the next solve, loading or loaded: a promise of {worker, runs}
let files = null; // a promise of minizinc-js's two files, as blob: URLs {wasm, data}

function say(message) {
  return message instanceof Error ? message.message : String(message);
}

// minizinc-js's files, fetched once for this worker: every MiniZinc worker loads from
// these blob: URLs, so a solve asks the network (or the browser's cache) for nothing. A file
// that does not fetch is the request's error; minizinc-js's own worker would only write it
// to the console.
function fetched() {
  if (!files) {
    const urls = config.minizinc;
    files = Promise.all(['wasm', 'data'].map(async k => {
      let r;
      try {
        r = await fetch(urls[k]);
      } catch (e) {
        throw new Error(`minizinc-js's ${k} file ${urls[k]} could not be fetched: ${say(e)}`);
      }
      if (!r.ok) throw new Error(`minizinc-js's ${k} file ${urls[k]} could not be fetched: HTTP ${r.status}`);
      const blob = await r.blob();
      return URL.createObjectURL(k === 'wasm' ? new Blob([blob], { type: 'application/wasm' }) : blob);
    })).then(([wasm, data]) => ({ wasm, data }));
    files.catch(() => { files = null; });
  }
  return files;
}

// a MiniZinc worker, loaded: a promise of {worker, runs: 0}
function load() {
  return fetched().then(blobs => new Promise((resolve, reject) => {
    const urls = config.minizinc;
    let w;
    try {
      w = new Worker(urls.worker);
    } catch (e) {
      reject(new Error(`minizinc-js's worker ${urls.worker} could not be started: ${say(e)}`));
      return;
    }
    const timer = setTimeout(() => {
      w.terminate();
      reject(new Error(`MiniZinc did not load within ${config.load_timeout_ms} ms`));
    }, config.load_timeout_ms);
    w.onmessage = e => {
      if (e.data && e.data.type === 'ready') {
        clearTimeout(timer);
        w.onmessage = null;
        w.onerror = null;
        resolve({ worker: w, runs: 0 });
      }
    };
    w.onerror = e => {
      if (e && e.preventDefault) e.preventDefault();
      clearTimeout(timer);
      w.terminate();
      reject(new Error(`minizinc-js's worker ${urls.worker} failed: ${say(e && e.message ? e.message : e)}`));
    };
    w.postMessage({ wasmURL: blobs.wasm, dataURL: blobs.data });
  }));
}

// the worker for this solve: the one kept, or a new one
function take() {
  const m = ready || load();
  ready = null;
  return m;
}

// after a solve: kept for the next, or replaced, loading in the background
function give(m, ok) {
  m.runs += 1;
  if (ok && m.runs < REUSE) { ready = Promise.resolve(m); return; }
  m.worker.terminate();
  if (ok) {
    ready = load();
    ready.catch(() => { ready = null; });
  }
}

async function solve(args, text) {
  if (!config.minizinc) throw new Error('the worker was not given minizinc-js\'s URLs ({start: {minizinc: {worker, wasm, data}}})');
  const given = Array.from(args).filter(a => a !== '--input-from-stdin').concat(['model.mzn']);
  if (busy && busy.trace) busy.trace.push({ args: given });
  const m = await take();
  const w = m.worker;
  let ok = false;
  try {
    const exit = await new Promise((resolve, reject) => {
      w.onmessage = e => { if (e.data && e.data.type === 'exit') resolve(e.data); };
      w.onerror = e => {
        if (e && e.preventDefault) e.preventDefault();
        reject(new Error(`MiniZinc's worker failed: ${say(e && e.message ? e.message : e)}`));
      };
      w.postMessage({ jsonStream: false, files: { 'model.mzn': text }, args: given });
    });
    // a run that threw inside minizinc-js: its message, not an empty stream
    if (typeof exit.code !== 'number' || (exit.message && !exit.stdout)) {
      throw new Error(`MiniZinc's worker gave no result: ${exit.message || JSON.stringify(exit)}`);
    }
    ok = true;
    return { exit: exit.code, stdout: exit.stdout || '' };
  } finally {
    w.onmessage = null;
    w.onerror = null;
    give(m, ok);
  }
}

function error(message) {
  return JSON.stringify({ error: message });
}

function respond(text) {
  const r = busy;
  if (!r || r.done) return;
  r.done = true;
  busy = null;
  if (r.trace && text.endsWith('}')) {
    text = text.slice(0, -1) + (text === '{}' ? '' : ',') + '"trace":' + JSON.stringify({ solves: r.trace }) + '}';
  }
  const m = { response: text };
  if (r.id !== undefined) m.id = r.id;
  postMessage(m);
  setTimeout(next, 0);
}

// a fault of this worker's own ends the request being answered
function fault(e) {
  if (!busy) return;
  try { rasso.abandon(); } catch (_) { /* nothing more to do */ }
  respond(error(`rasso-worker: the request could not be answered: ${say(e)}`));
}

function next() {
  if (busy || queue.length === 0) return;
  const m = queue.shift();
  busy = { id: m.id, trace: config.trace ? [] : null, done: false };
  try {
    rasso.run(m.request, solve).then(respond, fault);
  } catch (e) {
    fault(e);
  }
}

self.addEventListener('error', e => { if (busy) { e.preventDefault(); fault(e.message || e.error); } });
self.addEventListener('unhandledrejection', e => { if (busy) { e.preventDefault(); fault(e.reason); } });

self.onmessage = e => {
  const m = e.data;
  if (m && typeof m === 'object' && 'start' in m) {
    const s = m.start || {};
    config = {
      minizinc: s.minizinc || null,
      trace: !!s.trace,
      load_timeout_ms: typeof s.load_timeout_ms === 'number' ? s.load_timeout_ms : 120000,
    };
    if (ready) ready.then(m => m.worker.terminate(), () => {});
    ready = null;
    files = null;
    postMessage({ started: { ocaml: rasso.ocaml } });
  } else if (m && typeof m === 'object' && 'request' in m) {
    queue.push(m);
    next();
  } else {
    const r = { response: error('rasso-worker: a message is {start: …} or {request: TEXT, id}') };
    if (m && typeof m === 'object' && m.id !== undefined) r.id = m.id;
    postMessage(r);
  }
};
