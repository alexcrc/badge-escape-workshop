// Behavioral checks; Canvas/DOM are mocked. Real browser and hardware checks are separate.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const sourcePath = require('node:path').join(__dirname, '..', 'game.js');
const reports = [];
function environment(search = '?test=1') {
  const elements = new Map(), docEvents = new Map(), windowEvents = new Map();
  const ctx = new Proxy({}, { get(t, k) { return t[k] ?? (t[k] = () => {}); } });
  const storage = new Map();
  let raf;
  function element(id) {
    const callbacks = new Map();
    return { id, callbacks, textContent: '', hidden: false, disabled: false,
      dataset: {}, style: {}, tabIndex: 0, width: 960, height: 600,
      classList: { add() {}, remove() {} },
      setAttribute() {}, focus() {}, getContext: () => ctx,
      getBoundingClientRect: () => ({ width: 960, height: 600 }),
      addEventListener(n, fn) { callbacks.set(n, fn); },
    };
  }
  const document = {
    hidden: false, documentElement: { dataset: {} },
    getElementById(id) { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); },
    querySelectorAll: () => [],
    addEventListener(n, fn) { docEvents.set(n, fn); },
  };
  const window = { location: { search }, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener(n, fn) { windowEvents.set(n, fn); },
  };
  const context = vm.createContext({ document, window, navigator: {}, URLSearchParams,
    performance: { now: () => 1000 },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) },
    requestAnimationFrame: fn => { raf = fn; },
    console,
  });
  vm.runInContext(fs.readFileSync(sourcePath, 'utf8'), context, { filename: sourcePath });
  return { api: window.BadgeEscape, elements, docEvents, windowEvents, document, storage,
    key(code) { docEvents.get('keydown')({ code, repeat: false, preventDefault() {}, target: null }); },
    click(id) { elements.get(id).callbacks.get('click')(); },
  };
}
function check(name, fn) { try { const detail = fn(); reports.push({ name, pass: true, detail }); }
  catch(error) { reports.push({ name, pass: false, error: error.stack }); } }
const e = environment(); const a = e.api;
function fresh(seed=20261201) { return a.debug.start(seed); }
function step(t, input=[]) { return a.debug.step(t, input); }
function approximately(actual, expected, tolerance=0.04) { assert.ok(Math.abs(actual-expected) <= tolerance, `${actual} expected ${expected} ± ${tolerance}`); }
function travel(target, ability=true, maxSeconds=10) {
  let s = a.snapshot();
  let ticks=0;
  while(s.state === 'playing' && Math.hypot(target.x-s.player.x,target.y-s.player.y)>3.2 && ticks++ < maxSeconds*60) {
    const controls=[];
    if(target.x-s.player.x > 1.7) controls.push('right');
    if(target.x-s.player.x < -1.7) controls.push('left');
    if(target.y-s.player.y > 1.7) controls.push('down');
    if(target.y-s.player.y < -1.7) controls.push('up');
    if(ability && s.cooldown===0 && s.reps.some(r => Math.hypot(r.x-s.player.x,r.y-s.player.y)<120)) controls.push('ability');
    s=step(1/60,controls);
  }
  assert.ok(s.state !== 'lose', `Lost travelling to ${JSON.stringify(target)}: ${JSON.stringify(s)}`);
  assert.ok(s.state==='win' || Math.hypot(target.x-s.player.x,target.y-s.player.y)<=4.5, `Failed to reach ${JSON.stringify(target)}; at ${JSON.stringify(s.player)}`);
  return s;
}
check('debug gated off without ?test=1', () => {
  const normal=environment(''); assert.equal(normal.api.debug,undefined); assert.equal(normal.api.snapshot().state,'menu');
});
check('initial and seeded reset', () => {
  const s=fresh(); assert.equal(s.state,'playing'); assert.equal(s.timeLeft,90); assert.equal(s.inbox,0); assert.equal(s.collected,0); assert.equal(s.cooldown,0);
  assert.equal(s.player.x,480); assert.equal(s.player.y,535); assert.equal(s.exit.open,false);
});
check('snapshot is recursively frozen and cannot alter live state', () => {
  const s=fresh(); assert.ok(Object.isFrozen(s)); assert.ok(Object.isFrozen(s.player)); assert.ok(Object.isFrozen(s.reps));
  assert.throws(()=>{s.player.x=999;}); assert.throws(()=>{s.reps[0].stunned=999;}); assert.equal(a.snapshot().player.x,480);
});
check('cardinal speed, diagonal normalization and opposite input cancellation', () => {
  fresh(); const r=step(0.4,['right']); approximately(r.player.x,552.8); approximately(r.player.y,535);
  fresh(); const d=step(0.2,['down','right']); approximately(Math.hypot(d.player.x-480,d.player.y-535),36.4);
  fresh(); const n=step(0.2,['right','left','up','down']); approximately(n.player.x,480); approximately(n.player.y,535);
});
check('walls and booths block movement without tunnelling', () => {
  fresh(); const bottom=step(3,['down']); assert.ok(bottom.player.y<=569 && bottom.player.y>=565);
  fresh(); const booth=step(2,['up']); assert.ok(booth.player.y>=467 && booth.player.y<=471);
  fresh(); const left=step(3,['left']); assert.ok(left.player.x>=31 && left.player.x<35);
  fresh(); const right=step(3,['right']); assert.ok(right.player.x<=929 && right.player.x>925);
  return { bottomY:bottom.player.y, boothY:booth.player.y,leftX:left.player.x,rightX:right.player.x };
});
check('pause/resume button and keyboard freeze all gameplay clocks', () => {
  fresh(); step(0.3,['right']); e.click('pause-button'); const before=a.snapshot(); assert.equal(before.state,'paused');
  const frozen=step(10,['down','ability']); assert.equal(frozen.elapsed,before.elapsed); assert.equal(frozen.player.x,before.player.x); assert.equal(frozen.player.y,before.player.y); assert.equal(frozen.cooldown,before.cooldown); assert.equal(JSON.stringify(frozen.reps),JSON.stringify(before.reps));
  e.key('KeyP'); assert.equal(a.snapshot().state,'playing'); const after=step(0.2,['left']); assert.ok(after.elapsed>before.elapsed); assert.ok(after.player.x<before.player.x);
  e.key('Escape'); assert.equal(a.snapshot().state,'paused'); e.click('screen-action'); assert.equal(a.snapshot().state,'playing');
});
check('automatic blur / hidden-tab pause', () => {
  fresh(); e.windowEvents.get('blur')(); assert.equal(a.snapshot().state,'paused'); e.click('screen-action');
  e.document.hidden=true; e.docEvents.get('visibilitychange')(); assert.equal(a.snapshot().state,'paused'); e.document.hidden=false;
});
check('restart via actual paused-menu callback resets round', () => {
  fresh(); step(1.2,['right','ability']); e.click('pause-button'); e.click('screen-secondary');
  const s=a.snapshot(); assert.equal(s.state,'playing'); assert.equal(s.inbox,0); assert.equal(s.collected,0); assert.equal(s.timeLeft,90); assert.equal(s.cooldown,0); assert.equal(s.player.x,480); assert.equal(s.player.y,535);
});
check('ability stuns only nearby reps, holds their positions and respects cooldown', () => {
  fresh(); step(0.4,['right']); const before=a.snapshot(); const near=before.reps.filter(r=>Math.hypot(r.x-before.player.x,r.y-before.player.y)<=164);
  assert.ok(near.length>0); const fired=step(0,['ability']); assert.equal(fired.cooldown,7); near.forEach(r=>assert.equal(fired.reps.find(q=>q.id===r.id).stunned,2));
  before.reps.filter(r=>!near.some(n=>n.id===r.id)).forEach(r=>assert.equal(fired.reps.find(q=>q.id===r.id).stunned,0));
  const held=step(0.5); near.forEach(r=>{const now=held.reps.find(q=>q.id===r.id);approximately(now.x,r.x);approximately(now.y,r.y);});
  const second=step(0,['ability']); approximately(second.cooldown,6.5); near.forEach(r=>approximately(second.reps.find(q=>q.id===r.id).stunned,1.5));
  const expired=step(1.55); near.forEach(r=>assert.equal(expired.reps.find(q=>q.id===r.id).stunned,0));
  fresh();step(0,['ability']);const ready=step(7.05);assert.equal(ready.cooldown,0);const recharged=step(0,['ability']);assert.equal(recharged.cooldown,7);
  return {near:near.map(r=>r.id),cooldownAfterRetry:second.cooldown,recharged:recharged.cooldown};
});
check('scan damage is +25 and invulnerability suppresses repeat contact', () => {
  fresh(); step(0.8,['right']); let s=a.snapshot(), t=0;
  while(s.inbox===0 && t<20){s=step(1/60);t+=1/60;}
  assert.equal(s.inbox,25,`No scan observed, got ${JSON.stringify(s)}`); assert.ok(s.player.invincible>=1.48);
  const initial=s; s=step(1.2);assert.equal(s.inbox,25);assert.ok(s.player.invincible>0);
  while(s.state==='playing' && s.inbox<50 && t<30){s=step(1/60);t+=1/60;}
  assert.ok(s.inbox>=50);return {firstScanAt:initial.elapsed,invincibleInitially:initial.player.invincible,nextScanAt:s.elapsed};
});
check('inbox 100 ends round and blocks further updates', () => {
  fresh(); step(0.8,['right']);const lost=step(40);assert.equal(lost.state,'lose');assert.equal(lost.inbox,100);const later=step(4,['right','ability']);assert.equal(later.elapsed,lost.elapsed);assert.equal(later.player.x,lost.player.x);
  return {lostAt:lost.elapsed};
});
check('a complete victory is reachable using movement and ability only', () => {
  fresh(); const points=[{x:47,y:535},{x:47,y:248},{x:47,y:53},{x:480,y:53},{x:907,y:53},{x:907,y:298},{x:907,y:539}];
  const milestones=[];
  for(const point of points) {const s=travel(point);milestones.push({target:point,state:s.state,collected:s.collected,inbox:s.inbox,elapsed:s.elapsed});if(s.state==='win')break;}
  const s=a.snapshot();assert.equal(s.state,'win');assert.equal(s.collected,3);assert.equal(s.exit.open,true);assert.ok(s.score>0);assert.equal(Number(e.storage.get('badge-escape-best-v1')),s.best);
  return {score:s.score,inbox:s.inbox,timeLeft:s.timeLeft,milestones};
});
check('timeout is reachable without collision loss', () => {
  fresh();const s=step(90.1);assert.equal(s.state,'lose');assert.equal(s.timeLeft,0);assert.ok(s.inbox<100);return {elapsed:s.elapsed,inbox:s.inbox,collected:s.collected};
});
console.log(JSON.stringify({sourcePath,sourceBytes:fs.statSync(sourcePath).size,reports,passed:reports.filter(r=>r.pass).length,total:reports.length},null,2));
if(reports.some(r=>!r.pass)) process.exitCode=1;
