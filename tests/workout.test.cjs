const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('apps/workout/app.js','utf8');
function app(saved=null){const nodes=new Map(),listeners=new Map();let raw=saved,answer=null;const node=()=>({textContent:'',innerHTML:'',value:'',hidden:true,checked:false,focus(){},setAttribute(key,value){this[key]=value;},classList:{toggle(){}},dataset:{}});const c={console,Date,structuredClone,crypto:require('node:crypto').webcrypto,localStorage:{getItem:()=>raw,setItem:(k,v)=>raw=v},document:{querySelector:s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s);},querySelectorAll:s=>listeners.get(s)||[]},navigator:{},clearInterval(){},setInterval(){},setTimeout(){},window:{scrollTo(){}},prompt:()=>answer,confirm:()=>true,alert(){}};vm.createContext(c);vm.runInContext(source,c);return {run:s=>vm.runInContext(s,c),nodes,listeners,answer:v=>answer=v,raw:()=>raw};}
function log(a,r,date,weight=100){a.run(`result=null;start('${r}');db.active.startedAt='${date}';db.active.exercises.bench=[{weight:${weight},reps:10}];db.active.completedAt='${date}';db.workouts.push(db.active);db.active=null;`);}
test('original logs migrate without loss and original backups validate',()=>{const old={schemaVersion:1,workouts:[{id:'old',routine:'push',startedAt:'2026-01-01',completedAt:'2026-01-02',treadmill:{done:true},exercises:{bench:[{weight:50,reps:8}],triceps:[],delts:[],plank:[]}}],active:null};const a=app(JSON.stringify(old));assert.equal(a.run('readError'),false);assert.equal(a.run('db.schemaVersion'),3);assert.equal(a.run('db.workouts[0].exercises.bench[0].weight'),50);assert.equal(a.run('next()'),'legs1');a.run('validate(db)');});
test('custom sessions start blank, support weighted/timed exercises, supersets, persistence, summaries and reuse',()=>{const a=app();a.run("start('custom')");assert.equal(a.run('ids(db.active).length'),0);a.run("addExercise(db.active,'Incline Press','weight','db',false);addExercise(db.active,'Hollow Hold','timed','bw',true)");assert.equal(a.run('db.active.layout.length'),1);assert.equal(a.run('db.active.layout[0].length'),2);a.run("db.active.note='Strong day';db.active.name='My session';for(const id of ids(db.active))db.active.exercises[id]=timed(id)?[{seconds:45}]:[{weight:40,reps:12}];finish()");assert.equal(a.run('db.workouts.length'),1);assert.equal(a.run('stats(db.workouts[0]).volume'),480);assert(a.nodes.get('#view').innerHTML.includes('Strong day'));assert(a.nodes.get('#view').innerHTML.includes('Exercise trends'));assert.equal(a.run('next()'),'push1');a.run('validate(db)');const b=app(a.raw());assert.equal(b.run('readError'),false);assert.equal(b.run('db.workouts[0].name'),'My session');b.run("start('custom',{name:'Reuse',layout:db.workouts[0].layout,configs:db.workouts[0].configs})");assert.equal(b.run('ids(db.active).length'),2);assert.equal(b.run('stats(db.active).sets'),0);assert.equal(b.run('db.active.name'),'Reuse');});
test('preset modifications leave defaults intact and removed sets leave statistics',()=>{const a=app();a.run("start('push1');db.active.exercises.bench=[{weight:100,reps:10}];ensureLayout(db.active);db.active.layout=db.active.layout.map(g=>g.filter(id=>id!=='bench')).filter(g=>g.length)");assert.equal(a.run('stats(db.active).sets'),0);assert.equal(a.run("ROUTINES.push1.flat().includes('bench')"),true);a.run("addExercise(db.active,'New move','weight','c',false);validate(db)");});
test('charts and comparisons separate equipment and calculate weighted/timed metrics',()=>{const a=app();log(a,'push1','2026-01-01',100);log(a,'push2','2026-01-02',110);a.run("db.workouts[0].configs.bench='db';db.workouts[1].configs.bench='m';start('push1');db.active.configs.bench='DB'");assert.equal(a.run("previousExercise('bench',db.active).exercises.bench[0].weight"),110);assert.equal(a.run("exerciseSeries('bench','db').length"),1);assert.equal(a.run("metricValue(db.workouts[0],'bench','volume')"),1000);assert.equal(a.run("metricValue(db.workouts[0],'bench','reps')"),10);a.run("chartExercise='bench';chartConfig='db';renderCharts()");assert(a.nodes.get('#view').innerHTML.includes('See exact numbers'));assert.equal(a.run("chartSvg([], 'Empty').includes('Log this exercise')"),true);});
test('calendar plans are separate from completed history, and completed days link to sessions',()=>{const a=app();a.run("selectedDay=dayKey(new Date());db.plans[selectedDay]={routine:'legs1',label:'Evening gym'};renderCalendar()");assert.equal(a.run('db.workouts.length'),0);assert.equal(a.run('next()'),'push1');assert(a.nodes.get('#view').innerHTML.includes('Evening gym'));a.run("start('legs1');db.active.treadmill.done=true;finish();renderCalendar()");assert(a.nodes.get('#view').innerHTML.includes('data-open-workout'));a.run('validate(db)');});
test('invalid custom backups are rejected and user names/notes are escaped',()=>{const a=app();a.run("start('custom');addExercise(db.active,'<img src=x>','weight','db',false)");assert(a.run('exerciseCard(db.active,ids(db.active)[0])').includes('&lt;img'));assert.throws(()=>a.run("validate({...db,library:{'bad':{name:'bad'}}})"));assert.throws(()=>a.run("validate({...db,restTimer:{seconds:-1}})"));a.run("db.active.note='<script>';db.active.name='<b>'");assert(a.run('noteText(db.active)').includes('&lt;script&gt;'));assert(a.run('workoutTitle(db.active)').includes('&lt;b&gt;'));});
test('named template save action retains exercise setup but never copies logged sets',()=>{const a=app();a.run("start('custom');addExercise(db.active,'Bench alternative','weight','fw',false);db.active.exercises[ids(db.active)[0]]=[{weight:45,reps:10}];show()");a.answer('My gym session');a.nodes.get('#saveTemplate').onclick();assert.equal(a.run('db.templates[0].name'),'My gym session');a.run("db.active=null;start('custom',db.templates[0])");assert.equal(a.run('stats(db.active).sets'),0);assert.equal(a.run('config(db.active,ids(db.active)[0])'),'fw');a.run('validate(db)');});
test('history summaries remain viewable during an active workout without losing the active session',()=>{const a=app();log(a,'push1','2026-01-01');a.run("start('pull1');result=db.workouts[0];renderTrain()");assert(a.nodes.get('#view').innerHTML.includes('complete.'));assert.equal(a.run('db.active.routine'),'pull1');a.nodes.get('#done').onclick();assert(a.nodes.get('#view').innerHTML.includes('IN PROGRESS'));});
test('weekly overview counts completed sessions and excludes plans',()=>{const a=app();a.run("db.plans[dayKey(new Date())]={routine:'pull1',label:''};start('push1');db.active.exercises.bench=[{weight:100,reps:8}];finish()");assert(a.run('weeklyOverview()').includes('1 workout ·'));assert(a.run('weeklyOverview()').includes('800 lb'));});

test('half reps save and skipped exercises are omitted without changing presets',()=>{const a=app();a.run("start('push1');db.active.exercises.bench=[{weight:100,reps:8.5},{weight:'',reps:''}];finish();validate(db)");assert.equal(a.run('db.workouts[0].exercises.bench[0].reps'),8.5);assert.equal(a.run('stats(db.workouts[0]).volume'),850);assert.equal(a.run('ids(db.workouts[0]).join()'),'bench');assert.equal(a.run("'triceps' in db.workouts[0].exercises"),false);a.run("start('push1')");assert(a.run("ids(db.active).includes('triceps')"));});
test('partial sets remain unfinished; fully blank rows are skipped',()=>{const a=app();a.run("start('push1');db.active.exercises.bench=[{weight:100,reps:''}];finish()");assert.equal(a.run('db.workouts.length'),0);assert(a.run('!!db.active'));a.run("db.active.exercises.bench=[{weight:'',reps:''}];db.active.treadmill.done=true;finish();validate(db)");assert.equal(a.run('ids(db.workouts[0]).length'),0);});
test('location persists and appears in history and future suggestions, escaped',()=>{const a=app();a.run("start('push1');db.active.location='Gym <North>';db.active.exercises.bench=[{weight:50,reps:4.5}];finish()");assert(a.nodes.get('#view').innerHTML.includes('Gym &lt;North&gt;'));const b=app(a.raw());b.run("start('legs1')");assert(b.nodes.get('#view').innerHTML.includes('value="Gym &lt;North&gt;"'));assert.equal(b.run('db.workouts[0].location'),'Gym <North>');assert.throws(()=>b.run("validate({...db,active:{...db.active,location:123}})"));});
test('plank holds log exactly once across hold/rest transitions and reload',()=>{const a=app();a.run("start('push1');db.active.plankTimer={on:60,off:30,sets:3,elapsed:0,logged:0,startedAt:1000};updatePlank(61000)");assert.equal(a.run('db.active.exercises.plank.length'),1);assert.equal(a.run("plankState(db.active.plankTimer,61000).phase"),'Rest');a.run('updatePlank(61000)');assert.equal(a.run('db.active.exercises.plank.length'),1);const b=app(a.raw());assert.equal(b.run('readError'),false);assert.equal(b.run('db.active.exercises.plank.length'),3);b.run('updatePlank();finish();validate(db)');assert.equal(b.run('db.workouts[0].exercises.plank.length'),3);assert.equal(b.run('db.workouts[0].plankTimer.startedAt'),null);});
test('plank pause resume, zero rest, and configuration validation',()=>{const a=app();a.run("start('push1');db.active.plankTimer={on:45,off:0,sets:2,elapsed:20000,logged:0,startedAt:null}");assert.equal(a.run('plankState(db.active.plankTimer,999999).remaining'),25000);a.run("db.active.plankTimer.startedAt=1000;updatePlank(71000)");assert.equal(a.run('db.active.exercises.plank.length'),2);assert.equal(a.run('db.active.plankTimer.startedAt'),null);assert.throws(()=>a.run('validate({...db,active:{...db.active,plankTimer:{...db.active.plankTimer,on:0}}})'));});
test('general rest timer is gone and exercise builder is collapsed',()=>{const a=app();a.run("start('push1')");assert(!a.nodes.get('#view').innerHTML.includes('Rest timer'));assert(a.nodes.get('#view').innerHTML.includes('<details class="exercise-builder">'));assert(a.nodes.get('#view').innerHTML.includes('plankForm'));});

test('treadmill duration speed incline and units save and survive reload without a countdown',()=>{const a=app();a.run("start('legs1')");assert(!a.nodes.get('#view').innerHTML.includes('id="timerBtn"'));assert(!a.nodes.get('#view').innerHTML.includes('id="clock"'));a.nodes.get('#treadmillMinutes').oninput({target:{value:'12.5'}});a.nodes.get('#treadmillSpeed').oninput({target:{value:'3.5'}});a.nodes.get('#treadmillIncline').oninput({target:{value:'8.5'}});a.run("db.active.treadmill.speedUnit='mph'");a.run('db.active.treadmill.done=true;finish();validate(db)');assert.equal(a.run('db.workouts[0].treadmill.targetSeconds'),750);assert(a.nodes.get('#view').innerHTML.includes('12.5 min · 3.5 mph · 8.5% incline'));const b=app(a.raw());assert.equal(b.run('readError'),false);assert.equal(b.run('db.workouts[0].treadmill.incline'),8.5);b.run("tab='history';show()");assert(b.nodes.get('#view').innerHTML.includes('3.5 mph'));});
test('blank optional treadmill values and legacy records remain valid; invalid new fields rejected',()=>{const a=app();a.run("start('push1');db.active.treadmill={done:false,timerStartedAt:'2026-01-01'};validate(db);renderActive()");assert.equal(a.run('db.active.treadmill.targetSeconds'),600);a.nodes.get('#treadmillSpeed').oninput({target:{value:''}});assert.equal(a.run('db.active.treadmill.speed'),'');assert.throws(()=>a.run("validate({...db,active:{...db.active,treadmill:{done:true,speed:-1}}})"));a.nodes.get('#treadmillMinutes').oninput({target:{value:''}});a.run('db.active.treadmill.done=true;finish()');assert.equal(a.run('db.workouts.length'),0);assert.equal(a.run('treadmillSummary({treadmill:{done:true}})'),'<p class="muted">Treadmill · Complete</p>');});

test('history separates location and start time; calendar omits location; preset tools hidden',()=>{const a=app();a.run("start('legs1');db.active.location='North Gym';db.active.treadmill.done=true;finish();tab='history';show()");const html=a.nodes.get('#view').innerHTML;assert(html.includes('0 sets · North Gym · '));assert(!html.includes('Legs 1 – North Gym'));a.run("calendarMonth=new Date();selectedDay=dayKey(new Date());renderCalendar()");assert(!a.nodes.get('#view').innerHTML.includes('North Gym'));a.run("result=null;start('push1')");assert(!a.nodes.get('#view').innerHTML.includes('id="renameWorkout"'));assert(!a.nodes.get('#view').innerHTML.includes('treadmillUnit'));a.run("db.active=null;start('custom')");assert(a.nodes.get('#view').innerHTML.includes('id="renameWorkout"'));});
test('deletion confirms, persists, updates stats, preserves active and plans, and rolls back on failure',()=>{const a=app();a.run("start('push1');db.active.treadmill.done=true;finish();db.restAfter=db.workouts[0].id;start('pull1');db.plans.keep={routine:'legs1',label:''}");a.run('confirm=()=>false');assert.equal(a.run('deleteWorkout(db.workouts[0].id)'),false);assert.equal(a.run('db.workouts.length'),1);a.run('confirm=()=>true;localStorage.setItem=()=>{throw Error("full")}');assert.equal(a.run('deleteWorkout(db.workouts[0].id)'),false);assert.equal(a.run('db.workouts.length'),1);assert(a.run('db.restAfter!==null'));a.run('localStorage.setItem=()=>{}');assert.equal(a.run('deleteWorkout(db.workouts[0].id)'),true);assert.equal(a.run('db.workouts.length'),0);assert.equal(a.run('db.restAfter'),null);assert.equal(a.run('db.active.routine'),'pull1');assert.equal(a.run('db.plans.keep.routine'),'legs1');});

test('back extension static minutes and reps can coexist, persist, and retain separate trends',()=>{const a=app();a.run("start('pull1');setBackMode(db.active,'static')");let html=a.nodes.get('#view').innerHTML;assert(html.includes('＋ Reps'));assert(html.includes('>Static Minutes<input'));assert(!html.includes('data-add="back"'));a.run("db.active.exercises.backHold[0].seconds=90;setBackMode(db.active,'both');db.active.exercises.back=[{weight:25,reps:10.5}];finish();validate(db)");assert.equal(a.run('db.workouts[0].exercises.backHold[0].seconds'),90);assert.equal(a.run('stats(db.workouts[0]).volume'),262.5);assert(a.nodes.get('#view').innerHTML.includes('Back Extensions · Static'));a.run("tab='history';show()");assert(a.nodes.get('#view').innerHTML.includes('1.5 min static'));const b=app(a.raw());assert.equal(b.run('readError'),false);assert.equal(b.run("metricValue(db.workouts[0],'backHold','seconds')"),90);assert.equal(b.run("metricValue(db.workouts[0],'back','weight')"),25);});
test('static only saves a hold; switching to reps preserves entered holds and old rep history',()=>{const a=app();a.run("start('pull1');db.active.exercises.back=[{weight:20,reps:8}];finish();result=null;start('pull1');setBackMode(db.active,'static');db.active.exercises.backHold[0].seconds=120;setBackMode(db.active,'reps')");assert(a.nodes.get('#view').innerHTML.includes('value="2"'));a.run('finish();validate(db)');assert.equal(a.run("ids(db.workouts[1]).includes('back')"),false);assert.equal(a.run('db.workouts[0].exercises.back[0].reps'),8);assert.equal(a.run('db.workouts[1].exercises.backHold[0].seconds'),120);a.run("start('pull1');setBackMode(db.active,'static');setBackMode(db.active,'reps')");assert(!a.nodes.get('#view').innerHTML.includes('>Static Minutes<input'));assert(a.nodes.get('#view').innerHTML.includes('data-add="back"'));});

test('back extension mode toggle appears once with or without previous sets',()=>{const a=app();a.run("start('pull1')");assert.equal((a.nodes.get('#view').innerHTML.match(/aria-label="Back extension mode"/g)||[]).length,1);a.run("db.active.exercises.back=[{weight:20,reps:10}];finish();result=null;start('pull1')");assert.equal((a.nodes.get('#view').innerHTML.match(/aria-label="Back extension mode"/g)||[]).length,1);a.run("setBackMode(db.active,'static')");assert.equal((a.nodes.get('#view').innerHTML.match(/aria-label="Back extension mode"/g)||[]).length,1);});
test('static back extension editor has a single heading and + Reps opens a weighted set',()=>{const a=app();a.run("start('pull1');setBackMode(db.active,'reps');setBackMode(db.active,'static')");const html=a.run("exerciseCard(db.active,'back')");assert.equal((html.match(/<h2>/g)||[]).length,1);assert.equal((html.match(/class="lift-grip"/g)||[]).length,1);assert(html.includes('Static Minutes'));assert(html.includes('＋ Reps'));assert(!html.includes('data-ex="back" data-index'));assert(html.indexOf('data-add="backHold"')<html.indexOf('data-back-mode="both"'));a.run("db.active.exercises.backHold[0].seconds=90;setBackMode(db.active,'both')");const both=a.run("exerciseCard(db.active,'back')");assert(both.includes('data-ex="back" data-index="0" data-field="weight"'));assert(both.includes('data-ex="back" data-index="0" data-field="reps"'));assert(both.includes('data-add="back"'));assert.equal(a.run('db.active.exercises.backHold[0].seconds'),90);assert.equal((both.match(/<h2>/g)||[]).length,1);});

test('added exercises recall sets and notes across splits regardless of brackets',()=>{
const a=app();
a.run("start('legs1');db.active.startedAt='2020-01-01T12:00:00Z';db.active.exercises.extension=[{weight:50,reps:10}];db.active.configs.extension='machine A';db.active.exerciseNotes={extension:'Seat 3 <test>'};finish();result=null;start('legs2');addExercise(db.active,'Leg Extensions','weight','machine B',false)");
assert.equal(a.run("previousExercise('extension',db.active).exercises.extension[0].weight"),50);
assert.equal(a.run("lastConfig('extension')"),'machine A');
const preview=a.run("lastTime('extension',previousExercise('extension',db.active))");
assert(preview.includes('machine A'));assert(preview.includes('Seat 3 &lt;test&gt;'));
a.run("validate(db)");
assert(a.run("exerciseActions(db.active,'extension')").includes('＋ Note'));
});
test('rest days are derived retroactively and split colors are distinct',()=>{
const a=app();
a.run("start('push1');db.active.startedAt='2020-01-02T12:00:00Z';db.active.treadmill.done=true;finish()");
assert.equal(a.run("isRestDay('2020-01-01')"),false);
assert.equal(a.run("isRestDay('2020-01-02')"),false);
assert.equal(a.run("isRestDay('2020-01-03')"),true);
assert.equal(a.run("isRestDay(dayKey(new Date()))"),false);
assert.equal(a.run("new Set(['push1','push2','pull1','pull2','legs1','legs2'].map(calendarClass)).size"),6);
});

test('skip rest advances the suggestion without starting or recording a session',()=>{
const a=app();
a.run("start('pull1');db.active.treadmill.done=true;finish();result=null;show()");
assert.equal(a.run('next()'),'rest1');
assert.equal(a.run('skipRestDay()'),true);
assert.equal(a.run('next()'),'push2');
assert.equal(a.run('db.active'),null);
assert.equal(a.run('db.workouts.length'),1);
assert.equal(a.run('(db.restDays||[]).length'),0);
const b=app(a.raw());
assert.equal(b.run('next()'),'push2');
});

test('exercise history shows the latest five sessions across splits and charts matching setups',()=>{
  const a=app();
  for(let day=1;day<=6;day++){
    log(a,day%2?'push1':'push2',`2024-01-0${day}T12:00:00Z`,100+day);
    a.run(`db.workouts.at(-1).configs.bench='${day===5?'Different':'Barbell'}'`);
  }
  const button={dataset:{exerciseHistory:'bench'}};
  a.listeners.set('[data-exercise-history]',[button]);
  a.run("tab='history';show()");
  button.onclick();
  const html=a.nodes.get('#view').innerHTML;
  assert.equal((html.match(/class="exercise-history-row"/g)||[]).length,5);
  assert(html.includes('(Different)')&&html.includes('105 lb × 10'));
  assert(!html.includes('101 lb × 10'));
  assert(html.includes('Heaviest set · lb')&&html.includes('Setup: Barbell'));
  a.nodes.get('#exerciseHistoryBack').onclick();
  assert.equal(a.run('tab'),'history');
});

test('leaving a workout preserves its sets and reopens the same session',()=>{
  const a=app();
  a.run("start('push1');db.active.exercises.bench=[{weight:95,reps:8.5}];persist();leaveWorkout()");
  assert(a.nodes.get('#view').innerHTML.includes('Resume workout'));
  a.nodes.get('#resumeWorkout').onclick();
  assert.equal(a.run('db.active.exercises.bench[0].reps'),8.5);
  const reopened=app(a.raw());
  assert.equal(reopened.run('db.active.id'),a.run('db.active.id'));
  assert(reopened.nodes.get('#view').innerHTML.includes('Finish workout'));
});

test('editing saves in place without replacing the active workout and cancels cleanly',()=>{
  const a=app();
  log(a,'push1','2024-01-01T12:00:00Z');
  a.run("start('pull1');editWorkout(db.workouts[0].id)");
  assert(a.nodes.get('#view').innerHTML.includes('Save changes'));
  a.run("editingWorkout.exercises.bench[0].reps=12;persist();tab='train';show()");
  assert.equal(a.run('editorWorkout().routine'),'pull1');
  assert.equal(app(a.raw()).run('db.workouts[0].exercises.bench[0].reps'),10);
  a.run("editWorkout(db.workouts[0].id);leaveWorkout();editWorkout(db.workouts[0].id)");
  assert.equal(a.run('editingWorkout.exercises.bench[0].reps'),10);
  a.run("editingWorkout.exercises.bench[0].reps=8.5;editingWorkout.location='Gym';finish()");
  const reopened=app(a.raw());
  assert.equal(reopened.run('db.workouts.length'),1);
  assert.equal(reopened.run('db.workouts[0].completedAt'),'2024-01-01T12:00:00Z');
  assert.equal(reopened.run('db.workouts[0].exercises.bench[0].reps'),8.5);
  assert.equal(reopened.run('db.workouts[0].location'),'Gym');
  assert.equal(reopened.run('db.active.routine'),'pull1');
});

test('back extension preview and history show holds and reps from the same session',()=>{
  const a=app();
  a.run(`start('pull1');setBackMode(db.active,'both');
    db.active.startedAt='2024-01-01T12:00:00Z';
    db.active.exercises.backHold=[{seconds:90}];
    db.active.exercises.back=[{weight:25,reps:12}];
    finish();result=null;start('pull2')`);
  const preview=a.nodes.get('#view').innerHTML.match(/aria-label="Previous Back Extensions performance"[\s\S]*?<\/aside>/)?.[0];
  assert(preview?.includes('1.5 min static'));
  assert(preview.includes('25 lb × 12'));
  a.run("tab='history';show()");
  assert.equal((a.nodes.get('#view').innerHTML.match(/<h3>Back Extensions<\/h3>/g)||[]).length,1);
  a.run("exerciseHistory={id:'backHold',from:'history',scroll:0};tab='exerciseHistory';show()");
  const history=a.nodes.get('#view').innerHTML;
  assert.equal((history.match(/class="exercise-history-row"/g)||[]).length,1);
  assert(history.includes('1.5 min static')&&history.includes('25 lb × 12'));
});

test('next workout follows the last completed split after jumping around',()=>{
  const a=app();
  a.run("start('push1');db.active.treadmill.done=true;finish();start('legs2');db.active.treadmill.done=true;finish()");
  assert.equal(a.run('next()'),'pull2');
  a.run("start('push2');db.active.treadmill.done=true;finish()");
  assert.equal(a.run('next()'),'legs2');
});

test('Up Next uses the latest normal split by workout date even when an earlier workout finished later',()=>{
  const a=app();
  a.run(`start('push2');db.active.startedAt='2025-11-03T12:00:00Z';db.active.treadmill.done=true;finish();
    start('pull1');db.active.startedAt='2025-11-01T12:00:00Z';db.active.treadmill.done=true;finish();
    start('custom');db.active.treadmill.done=true;finish()`);
  assert.equal(a.run('next()'),'legs2');
});

test('treadmill starts open, can be collapsed manually, and closes after completion',()=>{
  const a=app();
  a.run("start('legs1')");
  const view=a.nodes.get('#view');
  const toggle=a.nodes.get('#treadmillDisclosure');
  const details=a.nodes.get('#treadmillDetails');
  assert.match(view.innerHTML,/id="treadmillDisclosure" aria-expanded="true"/);
  details.hidden=false;
  toggle.onclick();
  assert(details.hidden);
  assert.equal(toggle['aria-expanded'],'false');
  a.run('renderActive()');
  assert.match(view.innerHTML,/id="treadmillDisclosure" aria-expanded="false"/);
  toggle.onclick();
  assert.equal(details.hidden,false);
  a.nodes.get('#treadmillMinutes').oninput({target:{value:'12.5'}});
  a.nodes.get('#treadmill').onclick();
  assert.match(view.innerHTML,/id="treadmillDisclosure" aria-expanded="false"/);
  const reopened=app(a.raw());
  assert.match(reopened.nodes.get('#view').innerHTML,/id="treadmillDisclosure" aria-expanded="false"/);
  assert.equal(reopened.run('db.active.treadmill.targetSeconds'),750);
  reopened.nodes.get('#treadmill').onclick();
  assert.match(reopened.nodes.get('#view').innerHTML,/id="treadmillDisclosure" aria-expanded="true"/);
  assert.equal(reopened.run('db.active.treadmill.done'),false);
});

test('treadmill can be skipped and restored on both custom and preset workouts',()=>{
  for(const routine of ['custom','push1']){
    const a=app();
    a.run(`start('${routine}')`);
    a.nodes.get('#treadmillSpeed').oninput({target:{value:'3.5'}});
    a.nodes.get('#toggleTreadmill').onclick();
    const b=app(a.raw());
    const view=b.nodes.get('#view');
    assert.match(view.innerHTML,/id="treadmillDisclosure" aria-expanded="false"/);
    assert(view.innerHTML.includes('Treadmill skipped'));
    assert(!view.innerHTML.includes('treadmillMinutes'));
    b.nodes.get('#toggleTreadmill').onclick();
    assert.match(view.innerHTML,/id="treadmillDisclosure" aria-expanded="true"/);
    assert(view.innerHTML.includes('treadmillMinutes'));
    assert.equal(b.run('db.active.treadmill.done'),false);
    assert.equal(b.run('db.active.treadmill.speed'),3.5);
  }
});

test('exercise grip replaces the menu and swipe still removes a lift',()=>{
  const a=app(),remove={dataset:{exRemove:'bench'}};
  a.listeners.set('[data-ex-remove]',[remove]);
  a.run("start('push1')");
  const html=a.run("exerciseCard(db.active,'bench')");
  assert.match(html,/data-grip="bench"/);
  assert.doesNotMatch(html,/Move up|Move down|exercise-tools/);
  assert.match(html,/class="exercise-swipe" data-lift="bench"/);
  assert.match(html,/data-ex-remove="bench" aria-label="Remove Flat Bench exercise">×/);
  a.run('moveLiftGroup(db.active,0,1)');
  assert.equal(a.run('db.active.layout[1][0]'),'bench');
  remove.onclick();
  assert.equal(a.run("ids(db.active).includes('bench')"),false);
  assert.equal(a.run('ROUTINES.push1[0][0]'),'bench');
});

test('the custom workout pencil renames the session and the calendar shows its saved name',()=>{
  const a=app();
  a.run("start('custom')");
  const header=a.nodes.get('#view').innerHTML.match(/<h2>.*?<\/h2>/)[0];
  assert(header.includes('id="renameWorkout"'));
  assert(!header.includes('data-note'));
  a.answer('  Upper & Arms  ');
  a.nodes.get('#renameWorkout').onclick();
  const reopened=app(a.raw());
  assert.equal(reopened.run('db.active.name'),'Upper & Arms');
  reopened.run("db.active.treadmill.done=true;finish();tab='calendar';show()");
  assert.match(reopened.nodes.get('#view').innerHTML, /class="completed-day split-custom"[^>]*>Upper &amp; Arms<\/span>/);
});

test('Cardio supports partial entries, target zones, resume, edits and the regular split rotation',()=>{
  const a=app();
  const treadmill={dataset:{addCardio:'treadmill'}};
  const stepper={dataset:{addCardio:'stepper'}};
  a.listeners.set('[data-add-cardio]',[treadmill,stepper]);
  assert.match(a.nodes.get('#view').innerHTML,/data-start="cardio"/);
  a.run("start('push2');db.active.treadmill.done=true;finish();start('cardio')");
  assert.doesNotMatch(a.nodes.get('#view').innerHTML,/exerciseForm|treadmillDisclosure/);
  a.nodes.get('#workoutLocation').oninput({target:{value:'Gym'}});
  treadmill.onclick();
  stepper.onclick();
  const fields=[['0','speed','6.2'],['0','incline','0'],['0','zone','2'],['1','flights','15.25']].map(
    ([index,key,value])=>({closest:()=>({dataset:{cardioIndex:index}}),dataset:{cardioField:key},value,validity:{valid:true}})
  );
  a.listeners.set('[data-cardio-field]',fields);
  a.run('renderActive()');
  fields.forEach(input=>input.oninput());
  const b=app(a.raw());
  assert.equal(b.run('readError'),false);
  assert.equal(b.run('db.active.location'),'Gym');
  b.run('finish();validate(db)');
  const summary=b.nodes.get('#view').innerHTML;
  assert.match(summary,/Speed 6.2/);
  assert.match(summary,/0% incline/);
  assert.match(summary,/Target zone 2 · Light/);
  assert.match(summary,/15.25 flights/);
  assert.doesNotMatch(summary,/lb volume|Treadmill session recorded/);
  assert.equal(b.run('next()'),'legs2');
  b.run('editWorkout(db.workouts[1].id);editingWorkout.cardio[0].distance=2.32;finish()');
  assert.match(b.nodes.get('#view').innerHTML,/2.32 km/);
  assert.equal(b.run('db.workouts.length'),2);
  b.run('renderCalendar()');
  assert.match(b.nodes.get('#view').innerHTML,/split-cardio/);
  assert.throws(()=>b.run('db.workouts[1].cardio[0].zone=6;validate(db)'));
});

test('Cardio can save just the timer, and lifting accepts arbitrary decimals',()=>{
  const a=app();
  a.run("start('cardio');finish();start('push1');db.active.exercises.bench=[{weight:22.35,reps:6.2}];finish();validate(db)");
  assert.equal(a.run('db.workouts[0].routine'),'cardio');
  assert.equal(a.run('db.workouts[1].exercises.bench[0].reps'),6.2);
});

test('cardio countdown pauses independently, resumes after reload and vibrates once',()=>{
  const a=app();
  a.run("start('cardio');addCardio(db.active,'treadmill');const e=db.active.cardio[0];e.goal=1.2;controlClock(e,'goal');e.clock.start-=15000;controlClock(e,'Pause')");
  assert.equal(a.run('e.clock.start'),null);
  const b=app(a.raw());
  b.run("const e=db.active.cardio[0];let pulses=0;navigator.vibrate=()=>pulses++;controlClock(e,'Resume');e.clock.start-=58000;tickCardio();tickCardio()");
  assert.equal(b.run('pulses'),1);
  assert.equal(b.run('e.minutes'),undefined);
  assert.equal(b.run('e.clock.elapsed'),72000);
  b.run("controlClock(e,'Reset')");
  assert.equal(b.run('e.clock'),undefined);
});

test('custom intervals exclude final rest and preserve setup when the library changes',()=>{
  const a=app();
  a.run(`start('legs2');
    db.cardioLibrary={'activity-bike':{name:'Bike',metrics:['goal','minutes','intervals','distance'],extra:[{name:'Cadence',unit:'RPM',id:'metric-rpm'}]}};
    addCardio(db.active,'activity-bike');
    const e=db.active.cardio[0];
    Object.assign(e,{goal:5,minutes:6.2,work:1,rest:15,rounds:2,distance:1,unit:'mi','metric-rpm':80});
    e.clock={mode:'intervals',start:1000,elapsed:0}`);
  assert.match(a.run('cardioClockState(e,61000).label'),/Rest 1/);
  assert.equal(a.run('cardioClockState(e,136000).done'),true);
  a.run("finish();delete db.cardioLibrary['activity-bike'];validate(db);persist()");
  const b=app(a.raw());
  assert.equal(b.run('readError'),false);
  assert.match(b.run('cardioSummary(db.workouts[0])'),/Cadence 80 RPM · ✓ Goal met/);
  assert.match(b.run('weeklyCardio(db.workouts)'),/1 session · 6.2 min · 1.61 km/);
  assert.equal(b.run("cardioSessions('activity-bike').length"),1);
  assert.equal(b.run("db.maxHeartRate=180;zoneName(2)"),'Zone 2 · Light · 108–126 bpm');
});

test('workout corrections reject reversed dates and preserve edited times across redraws',()=>{
  const a=app();
  a.run("start('cardio');finish();editWorkout(db.workouts[0].id)");
  a.nodes.get('#editStart').oninput({target:{value:'2026-12-01T18:00'}});
  a.nodes.get('#editEnd').oninput({target:{value:'2026-12-01T17:00'}});
  a.run('show();finish()');
  assert.equal(a.run('tab'),'edit');
  a.nodes.get('#editEnd').oninput({target:{value:'2026-12-01T18:27'}});
  a.run('show();finish()');
  assert.equal(a.run('db.workouts[0].durationMs'),27*60000);
});

test('swiped cardio fields stay removed only on that entry and can be restored blank',()=>{
  const a=app();
  a.run("start('cardio');addCardio(db.active,'stepper');const entry=db.active.cardio[0];entry.speed=6.2;entry.flights=15;changeCardioField(entry,'speed',true)");
  const b=app(a.raw());
  b.run('const entry=db.active.cardio[0];validate(db)');
  assert.doesNotMatch(b.run('cardioFieldList(entry)'),/data-cardio-field="speed"/);
  assert.equal(b.run('entry.speed'),undefined);
  assert.equal(b.run('entry.flights'),15);
  b.run("addCardio(db.active,'stepper')");
  assert.match(b.run('cardioFieldList(db.active.cardio[1])'),/data-cardio-field="speed"/);
  b.run("changeCardioField(entry,'speed',false)");
  assert.match(b.run('cardioFieldList(entry)'),/data-cardio-field="speed" value=""/);
  b.run("changeCardioField(entry,'goal',true)");
  assert.doesNotMatch(b.run('countdownButtons(entry)'),/Start countdown/);
});

test('removing Back Extensions confirms and removes both modes only from this session',()=>{
  const a=app();
  a.run("start('pull1');setBackMode(db.active,'both');db.active.exercises.backHold[0].seconds=60;confirm=()=>false;removeLift(db.active,'back')");
  assert.equal(a.run('db.active.exercises.backHold[0].seconds'),60);
  a.run("confirm=()=>true;removeLift(db.active,'back');validate(db)");
  assert.equal(a.run("ids(db.active).some(id=>id==='back'||id==='backHold')"),false);
  assert.equal(a.run("ROUTINES.pull1.flat().includes('back')"),true);
});

test('moving supersets both ways preserves pairs, saved order and original routine',()=>{
  const a=app();
  a.run("start('legs1');moveLiftGroup(db.active,4,0)");
  const b=app(a.raw());
  assert.equal(b.run('ids(db.active).slice(0,4).join()'),'abduction,adduction,press,calf');
  b.run('moveLiftGroup(db.active,0,4)');
  assert.equal(b.run('JSON.stringify(db.active.layout)'),a.run('JSON.stringify(ROUTINES.legs1)'));
});

test('moving back extensions keeps static sets with the reps card',()=>{
  const a=app();
  a.run("start('pull2');db.active.layout.push(['backHold']);moveLiftGroup(db.active,4,0)");
  assert.equal(a.run('ids(db.active).slice(0,3).join()'),'back,backHold,lat');
  assert.equal(a.run('visibleLiftGroups(db.active).length'),5);
});

test('History includes cardio, timed sessions and mixed workouts without duplicates',()=>{
  const a=app(),cardio={dataset:{historyFilter:'cardio'}},strength={dataset:{historyFilter:'strength'}};
  a.listeners.set('[data-history-filter]',[cardio,strength]);
  a.run("start('push1');db.active.exercises.bench=[{weight:50,reps:8}];finish();start('legs1');db.active.treadmill.done=true;finish();start('cardio');addCardio(db.active,'stepper');db.active.cardio[0].minutes=15;finish();start('cardio');finish();tab='history';show()");
  const html=()=>a.nodes.get('#view').innerHTML;
  assert.match(html(),/4 completed workouts/);
  assert.match(html(),/Legs 1[^]*?Treadmill<\/span>/);
  cardio.onclick();
  assert.match(html(),/3 completed workouts/);
  assert.match(html(),/Timed session/);
  assert.match(html(),/Stair Stepper/i);
  assert.doesNotMatch(html(),/Push 1/);
  strength.onclick();
  assert.match(html(),/2 completed workouts/);
  assert.match(html(),/Push 1/);
  assert.doesNotMatch(html(),/Timed session|Stair Stepper/i);
});

test('warm-up distance survives reload, counts toward cardio and can be edited or cleared',()=>{
  const a=app();
  a.run("start('push1')");
  a.nodes.get('#treadmillDistance').oninput({target:{value:'1.25'}});
  a.nodes.get('#treadmillDistanceUnit').onchange({target:{value:'mi'}});
  const b=app(a.raw());
  b.run("db.active.treadmill.done=true;finish();validate(db);tab='history';show()");
  assert.match(b.nodes.get('#view').innerHTML,/1.25 mi/);
  assert.match(b.run('weeklyCardio(db.workouts)'),/2.01 km/);
  b.run('editWorkout(db.workouts[0].id)');
  b.nodes.get('#treadmillDistanceUnit').onchange({target:{value:'km'}});
  b.nodes.get('#treadmillDistance').oninput({target:{value:'0.87'}});
  b.run('finish();validate(db)');
  assert.equal(b.run("cardioSessions('treadmill')[0].entry.distance"),0.87);
  assert.match(b.run('treadmillSummary(db.workouts[0])'),/0.87 km/);
  b.run('editWorkout(db.workouts[0].id)');
  b.nodes.get('#treadmillDistance').oninput({target:{value:''}});
  b.run('finish();validate(db)');
  assert.equal(b.run("cardioSessions('treadmill')[0].entry.distance"),undefined);
  assert.throws(()=>b.run('validateTreadmill({distance:-1})'));
  assert.throws(()=>b.run("validateTreadmill({distanceUnit:'ft'})"));
});
