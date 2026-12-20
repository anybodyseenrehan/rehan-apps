'use strict';
const KEY='push-workout-log-v1';
const NAMES={rear:'Rear Delt Pulls',bench:'Flat Bench',triceps:'Tricep Extensions',flies:'Chest Flies',delts:'Side Delt Raises',plank:'Plank',flexor:'Flexor Curls',reverse:'Reverse Wrist Curls',overhead:'Overhead Tricep Ext',lat:'Lat Pulldown',biceps:'Bicep Curl',rows:'Rows',back:'Back Extensions',backHold:'Back Extensions · Static',hammer:'Hammer Curls',abs:'Abs',press:'Leg Press',calf:'Calf Raises',curl:'Leg Curls',glute:'Glute Leans',abduction:'Hip Abductions',adduction:'Hip Adductions',extension:'Leg Extensions',rdl:'Romanian Deadlifts',thrust:'Hip Thrusts',overheadBarbell:'Overhead Barbell Tricep Extensions',tricepsMachine:'Tricep Extensions - m'};
const METRICS={
  goal:'Time goal',minutes:'Actual time',distance:'Distance',speed:'Speed',incline:'Incline',
  resistance:'Resistance',flights:'Flights climbed',zone:'Target heart rate zone',bpm:'Average heart rate',intervals:'Intervals'
};
const METRIC_UNITS={goal:'min',minutes:'min',incline:'%',bpm:'bpm'};
const CARDIO={
  treadmill:{name:'Treadmill',metrics:['goal','minutes','incline','speed','distance','bpm','zone'],extra:[]},
  stepper:{name:'Stair stepper',metrics:['goal','minutes','speed','flights','distance','bpm','zone'],extra:[]}
};
const timeDrafts=new WeakMap();
const ZONES = ['Very light','Light','Moderate','Hard','Maximum'];
const ROUTINES={
cardio:[],
push1:[['bench'],['triceps'],['flies'],['delts'],['plank']],
push2:[['bench'],['triceps'],['flexor','reverse'],['delts'],['tricepsMachine']],
pull1:[['lat'],['biceps'],['rows'],['flexor','reverse'],['back']],
pull2:[['lat'],['biceps'],['rear'],['hammer'],['back']],
legs1:[['press','calf'],['curl'],['glute'],['extension'],['abduction','adduction']],
legs2:[['press','calf'],['rdl'],['abs'],['curl']]
};
const CYCLE=['push1','legs1','pull1','rest1','push2','legs2','pull2','rest2'];
let db={schemaVersion:3,workouts:[],active:null,restAfter:null},tab='train',group=null,timer=null,result=null,readError=false;
let editingWorkout=null, exerciseHistory=null, workoutParked=false;
const treadmillDisclosure = new WeakMap();
const editorWorkout=()=>tab==='edit'?editingWorkout:db.active;
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=id=>id==='cardio'?'Cardio':id==='custom'?'Custom':id==='push'?'Push (original)':id?.startsWith('rest')?'Rest':id?.replace(/^(push|pull|legs)([12])$/,(s,g,n)=>g[0].toUpperCase()+g.slice(1)+' '+n)||'Workout';
function workoutLayout(w){
  if(w.layout)return w.layout;
  if(w.routine==='push')return [['bench'],['triceps'],['delts'],['plank']];
  if(w.routine==='push2'){
    const oldExercise=['overheadBarbell','overhead'].find(id=>Object.hasOwn(w.exercises,id));
    if(oldExercise)return ROUTINES.push2.map(group=>group[0]==='tricepsMachine'?[oldExercise]:group);
  }
  return ROUTINES[w.routine];
}
const ids=w=>workoutLayout(w).flat();
const timed=id=>id==='plank'||id==='backHold'||id.startsWith('timed-');
const exerciseLabel=id=>esc(NAMES[id]||db.library?.[id]?.name||'Exercise');
const workoutName=w=>w.name?esc(w.name):title(w.routine);
const workoutTitle=w=>workoutName(w)+(w.location?' – '+esc(w.location):'');
const startTime=w=>new Date(w.startedAt).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
let calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedDay=null,chartExercise=null,chartConfig=null,chartMetric='weight';
const date=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const duration=ms=>{const s=Math.max(0,Math.floor(ms/1000));return `${Math.floor(s/3600)?Math.floor(s/3600)+':':''}${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
function validate(d){if(!d||![1,2,3].includes(d.schemaVersion)||!Array.isArray(d.workouts)||!('active'in d))throw Error('Invalid workout backup.');validateExtras(d);for(const w of [...d.workouts,...(d.active?[d.active]:[])]){if(!w||typeof w.id!=='string'||(!ROUTINES[w.routine]&&!['push','custom'].includes(w.routine))||!Number.isFinite(Date.parse(w.startedAt))||!w.exercises||!w.treadmill||typeof w.treadmill.done!=='boolean'||(d.workouts.includes(w)&&!Number.isFinite(Date.parse(w.completedAt))))throw Error('Invalid workout record.');if(w.location!==undefined&&(typeof w.location!=='string'||w.location.length>100))throw Error('Invalid location.');validatePlank(w);validateExerciseNotes(w);validateTreadmill(w.treadmill);if(w.routine==='cardio'||w.cardio!==undefined)validateCardio(w.cardio);if(w.note!==undefined&&(typeof w.note!=='string'||w.note.length>4000))throw Error('Invalid workout note.');if(w.configs!==undefined&&(!w.configs||typeof w.configs!=='object'||Array.isArray(w.configs)||Object.values(w.configs).some(v=>typeof v!=='string'||v.length>120)))throw Error('Invalid exercise configuration.');if(w.durationMs!==undefined&&(!Number.isFinite(w.durationMs)||w.durationMs<0))throw Error('Invalid workout duration.');if(w.name!==undefined&&(typeof w.name!=='string'||w.name.length>100))throw Error('Invalid name.');if(w.layout!==undefined&&(!Array.isArray(w.layout)||w.layout.length>100||w.layout.some(g=>!Array.isArray(g)||!g.length||g.some(id=>typeof id!=='string'||(!Object.hasOwn(NAMES,id)&&!d.library?.[id])))||new Set(w.layout.flat()).size!==w.layout.flat().length))throw Error('Invalid exercise list.');for(const id of ids(w)){if(!Array.isArray(w.exercises[id]))throw Error('Missing exercise data.');for(const s of w.exercises[id]){if(!s||Object.entries(s).some(([k,v])=>!['weight','reps','seconds'].includes(k)||(v!==''&&(!Number.isFinite(v)||v<0))))throw Error('Invalid set.');}}}}
try{const raw=localStorage.getItem(KEY);if(raw){const d=JSON.parse(raw);validate(d);db={...d,schemaVersion:3,restAfter:d.restAfter||null};}}catch(e){readError=true;$('#status').textContent='Saved data could not be read. Export your original data before restoring a valid backup.';}
function persist(){if(readError)return false;try{localStorage.setItem(KEY,JSON.stringify(db));$('#status').textContent='';return true;}catch(e){$('#status').textContent='Could not save. Keep this page open and export a backup.';return false;}}
function ordered(){return [...db.workouts].reverse().sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt));}
function splitIndex(w){
  return CYCLE.indexOf(w.routine==='push'?'push1':w.routine);
}

function latestSplitWorkout(){
  return ordered().filter(w=>splitIndex(w)>=0)
    .sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt))[0];
}

function skipRestDay(){
  const last=latestSplitWorkout();
  if(!last||!next().startsWith('rest'))return false;
  const old=db.restAfter;
  db.restAfter=last.id;
  if(!persist()){db.restAfter=old;return false;}
  show();
  return true;
}

function next(){
  const last=latestSplitWorkout();
  if(!last)return CYCLE[0];
  const index=splitIndex(last);
  const following=CYCLE[(index+1)%CYCLE.length];
  if(!following.startsWith('rest'))return following;
  if(db.restAfter===last.id||hadRestSince(last))return CYCLE[(index+2)%CYCLE.length];
  return following;
}

function hadRestSince(workout){
  const nextDay=new Date(workout.completedAt);
  nextDay.setDate(nextDay.getDate()+1);
  const today=dayKey(new Date());
  const trainedDays=new Set(db.workouts.map(w=>dayKey(new Date(w.startedAt))));
  while(dayKey(nextDay)<today){
    if(!trainedDays.has(dayKey(nextDay)))return true;
    nextDay.setDate(nextDay.getDate()+1);
  }
  return false;
}
function previousExercise(id,w){return ordered().find(p=>p.id!==w.id&&Date.parse(p.startedAt)<Date.parse(w.startedAt)&&ids(p).includes(id)&&p.exercises[id]?.length);}
function lastConfig(id){const prev=ordered().find(w=>ids(w).includes(id)&&w.exercises[id]?.length);return prev?config(prev,id):id==='overhead'?'db':'';}
function config(w,id){return w.configs?.[id]??(id==='overhead'?'db':'');}
function exerciseName(w,id){const value=config(w,id);return `${exerciseLabel(id)}${value?' ('+esc(value)+')':''}`;}
function noteText(w){return w.note?`<p class="workout-note">${esc(w.note)}</p>`:'';}
function noteButton(w){return `<button class="note-pencil" data-note="${esc(w.id)}" aria-label="${w.note?'Edit':'Add'} workout note" title="Workout note">✎</button>`;}
function bindNotes(){document.querySelectorAll('[data-note]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const w=editorWorkout()?.id===b.dataset.note?editorWorkout():db.workouts.find(w=>w.id===b.dataset.note);if(!w)return;const value=prompt('Workout note (leave blank to clear):',w.note||'');if(value===null)return;if(value.length>4000){alert('Please keep your note under 4,000 characters.');return;}const old=w.note;w.note=value.trim();if(!persist())w.note=old;show();});}
function bindConfigs(w){document.querySelectorAll('[data-config]').forEach(b=>b.onclick=()=>{const id=b.dataset.config;const value=prompt('Exercise setup: db = dumbbells, c = cables, m = machine, fw = free weight, bw = bodyweight. Add any extra details you like.',config(w,id));if(value===null)return;if(value.length>120){alert('Please keep the setup under 120 characters.');return;}w.configs??={};const old=w.configs[id];w.configs[id]=value.trim();if(!persist()){if(old===undefined)delete w.configs[id];else w.configs[id]=old;}show();});}
function summary(id,sets=[]){return sets.map(s=>timed(id)?holdLabel(id,s.seconds):`${s.weight} lb × ${s.reps}`).join(' · ')||'No sets logged';}
function stats(w){let sets=0,reps=0,volume=0;for(const id of ids(w))for(const s of w.exercises[id]){sets++;reps+=Number(s.reps)||0;volume+=(Number(s.weight)||0)*(Number(s.reps)||0);}return {sets,reps,volume};}
const motionTiming={duration:235,easing:'cubic-bezier(.22,.76,.25,1)'};
function motionEnabled(){
  return typeof window.matchMedia==='function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function fold(element,expand){
  if(!motionEnabled()||!element.animate){
    element.hidden=!expand;
    return;
  }
  const height=element.getBoundingClientRect().height;
  element.foldAnimation?.cancel();
  element.hidden=false;
  const target=expand?element.getBoundingClientRect().height:0;
  const animation=element.animate([
    {height:height+'px',opacity:height?1:0,overflow:'hidden'},
    {height:target+'px',opacity:expand?1:0,overflow:'hidden'}
  ],motionTiming);
  element.foldAnimation=animation;
  animation.onfinish=()=>{
    if(element.foldAnimation!==animation)return;
    element.hidden=!expand;
    delete element.foldAnimation;
  };
}

function motionItems(){
  const items=new Map();
  for(const el of document.querySelectorAll('[data-lift],[data-cardio-index],#finish,.exercise-builder,.cardio-choices,.choices,.session-tools')){
    const key=el.dataset.lift || (el.dataset.cardioIndex!=null?'cardio-'+el.dataset.cardioIndex:el.id||el.className+el.textContent.slice(0,15));
    items.set(key,{el,rect:el.getBoundingClientRect()});
  }
  return items;
}

function enterScreen(screen){
  const view=$('#view');
  const distance=screen==='session'||screen==='summary'?16:8;
  const timing={duration:290,easing:'cubic-bezier(.2,.72,.25,1)'};
  view.animate([{opacity:0,translate:`0 ${distance}px`},{opacity:1,translate:'0 0'}],timing);
  if(screen==='summary'||screen==='session'||screen==='home'){
    const sections=view.querySelectorAll(':scope > .weekly,:scope > .treadmill-card,:scope > .metrics,:scope > .choices,:scope > .cardio-choices');
    sections.forEach((section,index)=>{
      section.animate([{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 0'}],
        {...timing,delay:Math.min(index+1,3)*30,fill:'backwards'});
    });
  }
}

function buttonFeedback(event){
  const button=event.target.closest('button,summary');
  if(!button||button.disabled||!motionEnabled())return;
  button.animate([{scale:'.97',filter:'brightness(.9)'},{scale:'1',filter:'brightness(1)'}],
    {duration:170,easing:'ease-out'});
}

document.addEventListener?.('click',buttonFeedback,true);
let previousScreen;
let previousGroup;
function show(){
  const screen=tab==='train'?(result?'summary':db.active&&!workoutParked?'session':'home'):tab;
  const moving=motionEnabled();
  const sameScreen=screen===previousScreen;
  const before=moving&&sameScreen?motionItems():null;
  const groupChanged=screen==='home'&&previousGroup!==group;
  const openingWorkout=screen==='session'&&previousScreen==='home';
  previousGroup=group;
  previousScreen=screen;
  renderView();
  if(openingWorkout||(!sameScreen&&screen==='home'))window.scrollTo(0,0);
  if(!moving)return;
  if(!sameScreen){
    enterScreen(screen);
    return;
  }
  if(groupChanged){
    $('#view .choices .dark')?.animate([{scale:'.94'},{scale:'1'}],motionTiming);
  }
  if(screen==='calendar'||screen==='charts'){
    $('#view').animate([{opacity:.65},{opacity:1}],motionTiming);
  }
  for(const [key,{el,rect}] of motionItems()){
    const old=before.get(key)?.rect;
    const offset=old?old.top-rect.top:8;
    if(offset||!old)el.animate([{transform:`translateY(${offset}px)`,opacity:old?1:0},{transform:'none',opacity:1}],motionTiming);
    if(old&&old.height!==rect.height&&el.matches('[data-lift],[data-cardio-index]')){
      el.animate([{height:old.height+'px',overflow:'hidden'},{height:rect.height+'px',overflow:'hidden'}],motionTiming);
    }
  }
}

function renderView(){clearInterval(timer);timer=null;$('#count').textContent=db.workouts.length||'';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('selected',b.id===({train:'trainTab',history:'historyTab',charts:'chartsTab',calendar:'calendarTab'}[tab])));if(tab==='exerciseHistory')renderExerciseHistory();else if(tab==='edit')renderActive();else if(tab==='train')renderTrain();else if(tab==='history')renderHistory();else if(tab==='charts')renderCharts();else if(tab==='calendar')renderCalendar();if(db.active&&!timer)timer=setInterval(updateClock,1000);}
function renderTrain(){if(result)return renderResult(result);if(db.active)return workoutParked?renderResumeWorkout():renderActive();const suggestion=next();$('#view').innerHTML=`<section class="hero"><span class="chip">Up next</span><h1>${title(suggestion)}</h1><p>${suggestion.startsWith('rest')?'Recovery day':'Next in your rotation'}</p>${suggestion.startsWith('rest')?'<button class="primary" id="rest">Skip rest day</button>':`<button class="primary" data-start="${suggestion}">Start workout</button>`}</section>${weeklyOverview()}<h2>Routines</h2><div class="choices">${['push','pull','legs','custom'].map(g=>`<button class="${group===g?'dark':''}" data-group="${g}">${g==='custom'?'Custom':title(g+'1').slice(0,-2)}</button>`).join('')}<button class="cardio-start" data-start="cardio">Cardio</button></div>${group==='custom'?customChoices():group?`<div class="card"><h2>${group[0].toUpperCase()+group.slice(1)}</h2>${[1,2].map(n=>`<button class="variation" data-start="${group+n}"><strong>${title(group+n)}</strong><span class="muted">Treadmill · ${ROUTINES[group+n].map(g=>g.map(id=>NAMES[id]).join(' + ')).join(' · ')}</span></button>`).join('')}</div>`:''}`;document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{group=b.dataset.group;show();});document.querySelectorAll('[data-start]').forEach(b=>b.onclick=()=>start(b.dataset.start));bindTemplateStarts();if($('#rest'))$('#rest').onclick=skipRestDay;}
function start(routine,template=null){if(readError)return;if(db.active){resumeWorkout();return;}workoutParked=false;const layout=structuredClone(template?.layout||ROUTINES[routine]||[]);db.active={id:crypto.randomUUID(),routine,name:template?.name||(routine==='custom'?'Custom workout':undefined),layout,startedAt:new Date().toISOString(),treadmill:{done:false,targetSeconds:600,distance:'',distanceUnit:db.cardioUnit||'km',speed:'',incline:'',speedUnit:'km/h'},note:'',configs:Object.fromEntries(layout.flat().map(id=>[id,template?.configs?.[id]??lastConfig(id)])),exercises:Object.fromEntries(layout.flat().map(id=>[id,[]]))};if(routine==='cardio')db.active.cardio=[];if(!persist()){db.active=null;}result=null;tab='train';show();}
function renderActive(){const w=editorWorkout(), editing=tab==='edit';if(w.treadmill.targetSeconds===undefined)w.treadmill.targetSeconds=600;if(!w.configs){w.configs=Object.fromEntries(ids(w).map(id=>[id,lastConfig(id)]));persist();}$('#view').innerHTML=`<div class="session"><div><span class="tag">${editing?'EDIT WORKOUT':'IN PROGRESS'}</span><h2>${workoutTitle(w)} ${w.routine==='custom'?'<button type="button" class="note-pencil" id="renameWorkout" aria-label="Rename workout" title="Rename workout">✎</button>':noteButton(w)}</h2></div><span class="timer" id="sessionClock">${editing?duration(w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt)): ''}</span></div>${noteText(w)}${locationField(w)}${w.routine==='custom'?'<div class="actions session-tools"><button id="blankWorkout">Clear exercise list</button><button id="saveTemplate">Save as template</button></div>':''}${editing?workoutTimes(w):''}${w.routine==='cardio'?'':strengthEditor(w)}${cardioEditor(w)}<p id="finishError" class="error" hidden></p><button class="end" id="finish">${editing?'Save changes':'Finish workout'}</button><div class="actions"><button class="quiet" id="leaveWorkout">${editing?'Cancel edit':'Leave and resume later'}</button>${editing?'':'<button class="quiet" id="discard">Discard workout</button>'}</div>`;document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{w.exercises[b.dataset.add].push(timed(b.dataset.add)?{seconds:''}:{weight:'',reps:''});persist();show();});document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{w.exercises[b.dataset.remove].splice(+b.dataset.index,1);persist();show();});document.querySelectorAll('[data-field]').forEach(i=>i.oninput=()=>{w.exercises[i.dataset.ex][+i.dataset.index][i.dataset.field]=i.value===''?'':Number(i.value)*Number(i.dataset.scale||1);persist();});bindExerciseNotes(w);bindBackModes(w);$('#finish').onclick=finish;$('#leaveWorkout').onclick=leaveWorkout;if(!editing)$('#discard').onclick=()=>{if(confirm('Discard this workout and its sets?')){const old=db.active;db.active=null;if(!persist())db.active=old;show();}};bindNotes();
  bindLocation(w);
  if(editing){
    const draft=timeDrafts.get(w)||{start:localTimeInput(w.startedAt),end:localTimeInput(w.completedAt)};
    timeDrafts.set(w,draft);
    for(const [key,id] of [['start','#editStart'],['end','#editEnd']]){
      const input=$(id);
      input.value=draft[key];
      input.oninput=event=>draft[key]=event.target.value;
    }
  }
  bindCardio(w);
  if(w.routine!=='cardio'){
    bindTreadmill(w);
    bindConfigs(w);
    bindSessionTools(w);
    bindLiftOrder(w);
    bindExerciseHistory();
    if(!editing)bindPlank(w);
  }
  updateClock();
}

function strengthEditor(w){
  const groups=visibleLiftGroups(w);
  return `${treadmillPanel(w)}<div id="liftList">${groups.map(group=>`
    <div class="lift-group${group.length>1?' superset':''}">
      ${group.length>1?'<span class="tag">Superset</span>':''}
      ${group.map(id=>exerciseCard(w,id)).join('')}
    </div>`).join('')}</div>${exerciseBuilder(w)}`;
}

function cardioConfig(entry){
  return entry.config || CARDIO[entry.type];
}

function validateActivity(config){
  if(!config || typeof config.name!=='string' || !config.name.trim() || config.name.length>80 ||
     !Array.isArray(config.metrics) || new Set(config.metrics).size!==config.metrics.length ||
     config.metrics.some(key=>!Object.hasOwn(METRICS,key)) || !Array.isArray(config.extra)){
    throw Error('Invalid cardio activity.');
  }
  for(const field of config.extra){
    if(!field || !/^metric-[a-z0-9-]+$/.test(field.id) || typeof field.name!=='string' ||
       !field.name.trim() || typeof field.unit!=='string')throw Error('Invalid custom metric.');
  }
}

function validateCardio(entries){
  if(!Array.isArray(entries))throw Error('Invalid cardio session.');
  for(const entry of entries){
    if(!entry || typeof entry.type!=='string')throw Error('Invalid activity.');
    if(/^activity-[a-z0-9-]+$/.test(entry.type))validateActivity(entry.config);
    else if(!Object.hasOwn(CARDIO,entry.type)||entry.config!==undefined)throw Error('Unknown cardio activity.');
    const config=cardioConfig(entry);
    const allowed=new Set([...config.metrics,...config.extra.map(f=>f.id)]);
    if(allowed.has('intervals'))for(const key of ['work','rest','rounds'])allowed.add(key);
    for(const [key,value] of Object.entries(entry)){
      if(['type','config'].includes(key))continue;
      if(key==='hiddenFields' && Array.isArray(value) && value.every(id=>allowed.has(id)))continue;
      if(key==='unit' && ['km','mi'].includes(value))continue;
      if(key==='complete' && typeof value==='boolean')continue;
      if(key==='clock' && value && ['goal','intervals'].includes(value.mode) &&
         Number.isFinite(value.elapsed) && value.elapsed>=0 &&
         (value.start===null||Number.isFinite(value.start)))continue;
      if(!allowed.has(key)||!Number.isFinite(value)||value<0 ||
         (key==='zone'&&(!Number.isInteger(value)||value<1||value>5)) ||
         (key==='rounds'&&(!Number.isSafeInteger(value)||value<1)))throw Error('Invalid cardio measurement.');
    }
  }
}

function zoneName(zone){
  const max=db.maxHeartRate;
  const bpm=percent=>Math.round(max*percent/100);
  const low=40+zone*10;
  return `Zone ${zone} · ${ZONES[zone-1]}${max?' · '+bpm(low)+'–'+bpm(low+10)+' bpm':''}`;
}

function cardioFields(entry){
  const config=cardioConfig(entry);
  const fields=config.metrics.filter(key=>key!=='intervals').map(key=>({
    id:key,name:METRICS[key],unit:key==='distance'?entry.unit||'km':METRIC_UNITS[key]||''
  }));
  if(config.metrics.includes('intervals')){
    fields.push({id:'work',name:'Work',unit:'min'},{id:'rest',name:'Rest',unit:'sec'},{id:'rounds',name:'Rounds',unit:''});
  }
  return fields.concat(config.extra);
}

function cardioValues(entry){
  const values=[];
  for(const {id,name,unit} of cardioFields(entry)){
    const value=entry[id];
    if(value==null)continue;
    switch(id){
      case 'zone': values.push('Target zone '+value+' · '+ZONES[value-1]); break;
      case 'incline': values.push(value+'% incline'); break;
      case 'distance': values.push(value+' '+unit); break;
      case 'flights': values.push(value+' flights'); break;
      default: values.push(esc(name)+' '+value+(unit?' '+esc(unit):''));
    }
  }
  if(entry.goal>0 && entry.minutes!=null)values.push(entry.minutes>=entry.goal?'✓ Goal met':'Below goal');
  return values.join(' · ');
}

function cardioSummary(w){
  return (w.cardio||[]).map((entry,index)=>`<section class="card"><div class="row"><h3>${esc(cardioConfig(entry).name)}</h3>
    <button class="quiet exercise-history-button" data-cardio-history="${index}" data-saved-session="${esc(w.id)}">History</button></div>
    <p class="muted">${cardioValues(entry)}</p></section>`).join('');
}

function workoutDetails(w){
  if(w.routine!=='cardio')return stats(w).sets+' sets';
  return w.cardio.map(entry=>esc(cardioConfig(entry).name)).join(' · ')||'Timed session';
}

function loggedCardio(w){
  const entries=[...(w.cardio||[])];
  const t=w.treadmill;
  if(t.done)entries.unshift({type:'treadmill',minutes:t.targetSeconds?t.targetSeconds/60:undefined,
    distance:t.distance===''?undefined:t.distance,unit:t.distanceUnit||'km',
    speed:t.speed===''?undefined:t.speed,incline:t.incline===''?undefined:t.incline});
  return entries;
}

function weeklyCardio(workouts){
  let count=0,minutes=0,km=0;
  for(const w of workouts){
    const entries=loggedCardio(w);
    if(!entries.length&&w.routine!=='cardio')continue;
    count++;
    const timedEntries=entries.filter(e=>e.minutes!=null);
    if(timedEntries.length)minutes+=timedEntries.reduce((sum,e)=>sum+e.minutes,0);
    else if(w.routine==='cardio')minutes+=(w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt))/60000;
    for(const e of entries)km+=(e.distance||0)*(e.unit==='mi'?1.609344:1);
  }
  const miles=db.cardioUnit==='mi';
  return `<section class="card weekly"><span class="tag">CARDIO · THIS WEEK</span>
    <h2>${count} session${count===1?'':'s'} · ${Number(minutes.toFixed(2))} min · ${Number((miles?km/1.609344:km).toFixed(2))} ${miles?'mi':'km'}</h2></section>`;
}

function cardioSessions(type,before){
  return db.workouts.filter(w=>!before||(w.id!==before.id&&Date.parse(w.startedAt)<=Date.parse(before.startedAt)))
    .sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt))
    .flatMap(w=>loggedCardio(w).reverse().filter(e=>e.type===type).map(entry=>({entry,when:w.startedAt})));
}

function renderCardioHistory(){
  const {entry,from,scroll,savedId}=exerciseHistory;
  const sessions=cardioSessions(entry.type);
  const unit=entry.unit||'km';
  const metrics=new Map();
  for(const row of sessions){
    for(const field of cardioFields(row.entry)){
      if(row.entry[field.id]!=null&&!metrics.has(field.id))metrics.set(field.id,field);
    }
  }
  const options=[...metrics.values()].map(({id,name,unit:label})=>{
    const suffix=id==='distance'?unit:label;
    return `<option value="${id}">${esc(name)}${suffix?' ('+esc(suffix)+')':''}</option>`;
  }).join('');
  $('#view').innerHTML=`<button class="quiet" id="cardioBack">← Back</button>
    <h1>${esc(cardioConfig(entry).name)}</h1><section class="card"><h2>Last 5 entries</h2>
    ${sessions.slice(0,5).map(row=>`<div class="exercise-history-row"><strong>${date(row.when)}</strong>
    <p class="muted">${cardioValues(row.entry)}</p></div>`).join('')||'No previous entries'}</section>
    ${options?`<section class="card"><label class="field">Progress<select id="cardioMetric">${options}</select></label><div id="cardioChart"></div></section>`:''}`;
  $('#cardioBack').onclick=()=>{
    tab=from;
    exerciseHistory=null;
    show();
    if(from==='history'){
      const row=Array.from(document.querySelectorAll('[data-workout-entry]')).find(el=>el.dataset.workoutEntry===savedId);
      if(row)row.open=true;
    }
    window.scrollTo(0,scroll);
  };
  if(!options)return;
  const select=$('#cardioMetric');
  select.onchange=()=>{
    const key=select.value;
    const points=sessions.filter(row=>row.entry[key]!=null).reverse().map(row=>{
      let value=row.entry[key];
      if(key==='distance'&&(row.entry.unit||'km')!==unit)value*=unit==='mi'?1/1.609344:1.609344;
      return {value:Number(value.toFixed(5)),label:date(row.when)};
    });
    $('#cardioChart').innerHTML=chartSvg(points,select.selectedOptions[0].textContent);
  };
  select.onchange();
}

function cardioClockState(entry,now=Date.now()){
  const clock=entry.clock;
  const elapsed=clock.elapsed+(clock.start===null?0:Math.max(0,now-clock.start));
  const intervals=clock.mode==='intervals';
  const work=Math.round((intervals?entry.work:entry.goal)*60000);
  const rest=intervals?Math.round((entry.rest||0)*1000):0;
  const rounds=intervals?entry.rounds:1;
  const total=(work+rest)*rounds-rest;
  if(elapsed>=total)return {done:true,elapsed:total,label:intervals?'Intervals complete':'Goal time reached'};
  const round=Math.floor(elapsed/(work+rest));
  const phase=elapsed%(work+rest);
  const remaining=(phase<work?work:work+rest)-phase;
  const prefix=intervals?`${phase<work?'Work':'Rest'} ${round+1}/${rounds} · `:'';
  return {done:false,elapsed,label:prefix+duration(Math.ceil(remaining/1000)*1000)};
}

function countdownButtons(entry){
  if(entry.clock){
    const state=cardioClockState(entry);
    const toggle=entry.clock.start===null?'Resume':'Pause';
    return `<span class="timer" role="timer">${state.label}</span>
      ${state.done?'':`<button data-clock="${toggle}">${toggle}</button>`}
      <button class="quiet" data-clock="Reset">Reset</button>`;
  }
  const metrics=cardioConfig(entry).metrics;
  const hidden=entry.hiddenFields||[];
  return (metrics.includes('goal')&&!hidden.includes('goal')?'<button data-clock="goal">Start countdown</button>':'')+
    (metrics.includes('intervals')&&!hidden.includes('work')&&!hidden.includes('rounds')?'<button data-clock="intervals">Start intervals</button>':'');
}

function tickCardio(){
  for(const [i,entry] of (db.active?.cardio||[]).entries()){
    if(entry.clock?.start==null)continue;
    const state=cardioClockState(entry);
    const panel=tab==='train'&&!result?$('#cardioClock'+i):null;
    if(state.done){
      entry.clock.elapsed=state.elapsed;
      entry.clock.start=null;
      persist();
      if(panel)panel.innerHTML=countdownButtons(entry);
      $('#status').textContent=cardioConfig(entry).name+' · '+state.label;
      navigator.vibrate?.([250,120,250]);
    }else if(panel){
      const label=panel.querySelector?.('[role="timer"]');
      if(label)label.textContent=state.label;
    }
  }
}

function controlClock(entry,action){
  if(action==='Reset')delete entry.clock;
  else if(action==='Pause'){
    entry.clock.elapsed=cardioClockState(entry).elapsed;
    entry.clock.start=null;
  }else if(action==='Resume')entry.clock.start=Date.now();
  else{
    if(action==='goal'&&!(Math.round(entry.goal*60000)>0))return alert('Enter a time goal in minutes.');
    if(action==='intervals'&&(!(Math.round(entry.work*60000)>0)||!entry.rounds))return alert('Enter work minutes and rounds. Blank rest means zero seconds.');
    entry.clock={mode:action,start:Date.now(),elapsed:0};
  }
  persist();
  show();
}

function cardioInput(entry,field){
  const {id,name,unit}=field;
  if(id==='zone')return `<label class="field cardio-wide">Target heart rate zone
    <select data-cardio-field="zone"><option value="">Optional</option>
    ${ZONES.map((_,i)=>`<option value="${i+1}" ${entry.zone===i+1?'selected':''}>${zoneName(i+1)}</option>`).join('')}</select></label>`;
  const locked=entry.clock && (entry.clock.mode==='goal'?id==='goal':['work','rest','rounds'].includes(id));
  return `<label class="field">${esc(name)}${unit?' ('+esc(unit)+')':''}
    <input type="number" min="${id==='rounds'?1:0}" step="${id==='rounds'?1:'any'}" inputmode="${id==='rounds'?'numeric':'decimal'}"
    placeholder="—" data-cardio-field="${id}" value="${entry[id]??''}" ${locked?'disabled':''}></label>`;
}

function cardioFieldList(entry){
  const fields=cardioFields(entry);
  const hidden=entry.hiddenFields||[];
  const removed=fields.filter(field=>hidden.includes(field.id));
  const visible=fields.filter(field=>!hidden.includes(field.id));
  return `<div class="cardio-fields">${visible.map(field=>`
    <div class="swipe-field${field.id==='zone'?' cardio-wide':''}">
      ${cardioInput(entry,field)}
      <button type="button" data-hide-metric="${field.id}" aria-label="Remove ${esc(field.name)} field">×</button>
    </div>`).join('')}</div>
    ${removed.length?`<select class="restore-field" aria-label="Restore field" data-restore-metric>
      <option value="">＋ Add field</option>
      ${removed.map(field=>`<option value="${field.id}">${esc(field.name)}</option>`).join('')}
    </select>`:''}`;
}

function changeCardioField(entry,key,remove){
  const previous=structuredClone(entry);
  const hidden=new Set(entry.hiddenFields);
  if(remove){
    const resetsClock=entry.clock && (entry.clock.mode==='goal'?key==='goal':['work','rest','rounds'].includes(key));
    if(resetsClock){
      if(!confirm('Remove this field and reset its timer?'))return;
      delete entry.clock;
    }else if(entry[key]!=null&&!confirm('Remove this field and its value?'))return;
    delete entry[key];
    hidden.add(key);
  }else{
    hidden.delete(key);
  }
  if(hidden.size)entry.hiddenFields=[...hidden];
  else delete entry.hiddenFields;
  if(!persist()){
    delete entry.hiddenFields;
    Object.assign(entry,previous);
    return;
  }
  show();
}

function cardioCard(w,entry,index){
  const name=esc(cardioConfig(entry).name);
  const previous=cardioSessions(entry.type,w)[0];
  return `<details class="card cardio-entry" data-cardio-index="${index}" ${entry.complete?'':'open'}>
    <summary>${entry.complete?'✓ ':''}${name}${entry.complete?`<small>${cardioValues(entry)}</small>`:''}</summary>
    <div class="row"><button class="quiet exercise-history-button" data-cardio-history="${index}">History</button>
    <select aria-label="Distance unit for ${name}" data-distance-unit="${index}">
      <option value="km">km</option><option value="mi" ${entry.unit==='mi'?'selected':''}>Miles</option></select></div>
    ${previous?`<div class="previous">Last time · ${date(previous.when)}<br>${cardioValues(previous.entry)}</div>`:''}
    ${cardioFieldList(entry)}
    ${tab==='edit'?'':`<div class="actions cardio-clock" id="cardioClock${index}" data-clock-index="${index}">${countdownButtons(entry)}</div>`}
    <div class="row"><button class="add" data-complete-cardio="${index}">${entry.complete?'Undo completion':'Mark complete'}</button>
    <button class="quiet" data-remove-cardio="${index}" aria-label="Remove ${name}">Remove</button></div></details>`;
}

function cardioEditor(w){
  const cards=(w.cardio||[]).map((entry,index)=>cardioCard(w,entry,index)).join('');
  const library=Object.entries(db.cardioLibrary||{});
  const controls=`<div class="cardio-choices">${Object.entries(CARDIO).map(([type,activity])=>
    `<button data-add-cardio="${type}">＋ ${activity.name}</button>`).join('')}</div>
    ${library.length?`<label class="field">Saved cardio<select id="savedCardio"><option value="">Choose activity</option>
      ${library.map(([key,item])=>`<option value="${key}">${esc(item.name)}</option>`).join('')}</select></label>
      <div class="actions" id="libraryActions" hidden><button id="addSaved">Add activity</button>
      <button class="quiet" id="editSaved">Edit</button><button class="quiet" id="deleteSaved">Delete</button></div>`:''}
    <div class="row"><button class="add" id="newCardio">＋ Custom cardio</button>
      <button class="quiet" id="heartRate">Max HR${db.maxHeartRate?' · '+db.maxHeartRate:''}</button></div>
    <div id="cardioBuilder"></div>`;
  return cards+(w.routine==='cardio'?controls:`<details class="exercise-builder"><summary>＋ Add cardio</summary>${controls}</details>`);
}

function buildActivity(id){
  const config=db.cardioLibrary?.[id]||{name:'',metrics:['goal','minutes','distance','resistance','speed'],extra:[]};
  const builder=$('#cardioBuilder');
  builder.innerHTML=`<form class="card"><label class="field">Activity name<input required maxlength="80" value="${esc(config.name)}"></label>
    <div class="cardio-fields">${Object.entries(METRICS).map(([key,label])=>
    `<label class="check"><input type="checkbox" value="${key}" ${config.metrics.includes(key)?'checked':''}>${label}</label>`).join('')}</div>
    <div class="extra-fields"></div><button class="add" type="button">＋ Custom metric</button>
    <div class="actions"><button type="submit">${id?'Save changes':'Save and add'}</button><button class="quiet" type="reset">Cancel</button></div></form>`;
  const form=builder.querySelector('form');
  function addMetric(field){
    const row=document.createElement('div');
    row.className='cardio-fields';
    row.dataset.metric=field?.id||'metric-'+crypto.randomUUID();
    row.innerHTML=`<label class="field">Metric name<input required maxlength="50" value="${esc(field?.name||'')}"></label>
      <label class="field">Unit<input maxlength="20" placeholder="RPM" value="${esc(field?.unit||'')}"></label>
      <button type="button" class="quiet">Remove metric</button>`;
    row.querySelector('button').onclick=()=>row.remove();
    form.querySelector('.extra-fields').append(row);
  }
  config.extra.forEach(addMetric);
  form.querySelector('.add').onclick=()=>addMetric();
  form.onreset=()=>builder.replaceChildren();
  form.onsubmit=event=>{
    event.preventDefault();
    const name=form.querySelector('input').value.trim();
    const metrics=Array.from(form.querySelectorAll(':checked'),input=>input.value);
    const extra=Array.from(form.querySelectorAll('[data-metric]'),row=>{
      const [label,unit]=row.querySelectorAll('input');
      return {id:row.dataset.metric,name:label.value.trim(),unit:unit.value.trim()};
    });
    if(!name||extra.some(f=>!f.name))return alert('Enter an activity and metric names.');
    const library=db.cardioLibrary||{};
    if(Object.entries({...CARDIO,...library}).some(([key,item])=>key!==id&&item.name.toLowerCase()===name.toLowerCase()))return alert('Choose a different activity name.');
    const type=id||'activity-'+crypto.randomUUID();
    db.cardioLibrary={...library,[type]:{name,metrics,extra}};
    if(!persist()){db.cardioLibrary=library;return;}
    if(id)show();
    else addCardio(editorWorkout(),type);
  };
  form.querySelector('input').focus();
}
function addCardio(w,type){
  const entry={type,unit:db.cardioUnits?.[type]||'km'};
  if(db.cardioLibrary?.[type])entry.config=structuredClone(db.cardioLibrary[type]);
  w.cardio??=[];
  w.cardio.push(entry);
  if(!persist())w.cardio.pop();
  show();
  document.querySelector('[data-cardio-index="'+(w.cardio.length-1)+'"]')?.scrollIntoView?.({block:'nearest'});
}

function validCardioInputs(){
  for(const input of document.querySelectorAll('[data-cardio-field]')){
    if(!input.validity.valid){
      input.closest('details').open=true;
      input.reportValidity();
      return false;
    }
  }
  return true;
}

function bindCardioHistory(){
  document.querySelectorAll('[data-cardio-history]').forEach(button=>{
    button.onclick=()=>{
      const savedId=button.dataset.savedSession;
      const session=savedId?db.workouts.find(item=>item.id===savedId):editorWorkout();
      exerciseHistory={entry:session.cardio[button.dataset.cardioHistory],savedId,from:tab,scroll:window.scrollY||0};
      tab='exerciseHistory';
      show();
      window.scrollTo(0,0);
    };
  });
}

function bindCardio(w){
  document.querySelectorAll('[data-cardio-index]').forEach(card=>{
    const entry=w.cardio[card.dataset.cardioIndex];
    card.querySelectorAll('[data-hide-metric]').forEach(button=>{
      button.onclick=()=>changeCardioField(entry,button.dataset.hideMetric,true);
    });
    const restore=card.querySelector('[data-restore-metric]');
    if(restore)restore.onchange=()=>{
      if(restore.value)changeCardioField(entry,restore.value,false);
    };
  });
  $('#newCardio').onclick=()=>buildActivity();
  $('#heartRate').onclick=()=>{
    const raw=prompt('Maximum heart rate in bpm (clear to remove)',db.maxHeartRate||'');
    if(raw==null)return;
    const value=Number(raw);
    if(raw.trim()&&(!Number.isSafeInteger(value)||value<=0))return alert('Enter a positive whole number.');
    db.maxHeartRate=value||undefined;
    persist();
    show();
  };
  const saved=$('#savedCardio');
  if(saved){
    saved.onchange=()=>$('#libraryActions').hidden=!saved.value;
    $('#addSaved').onclick=()=>addCardio(w,saved.value);
    $('#editSaved').onclick=()=>buildActivity(saved.value);
    $('#deleteSaved').onclick=()=>{
      if(!confirm('Delete this saved activity? Past workouts will stay in history.'))return;
      const previous=db.cardioLibrary[saved.value];
      delete db.cardioLibrary[saved.value];
      if(!persist())db.cardioLibrary[saved.value]=previous;
      show();
    };
  }
  document.querySelectorAll('[data-add-cardio]').forEach(button=>{
    button.onclick=()=>addCardio(w,button.dataset.addCardio);
  });
  document.querySelectorAll('[data-distance-unit]').forEach(select=>{
    select.onchange=()=>{
      const entry=w.cardio[select.dataset.distanceUnit];
      entry.unit=select.value;
      db.cardioUnits??={};
      db.cardioUnits[entry.type]=entry.unit;
      db.cardioUnit=entry.unit;
      persist();
      show();
    };
  });
  document.querySelectorAll('[data-clock-index]').forEach(panel=>{
    panel.onclick=event=>{
      const action=event.target.dataset.clock;
      if(action&&validCardioInputs())controlClock(w.cardio[panel.dataset.clockIndex],action);
    };
  });
  bindCardioHistory();
  document.querySelectorAll('[data-complete-cardio]').forEach(button=>{
    button.onclick=()=>{
      if(!validCardioInputs())return;
      const entry=w.cardio[button.dataset.completeCardio];
      entry.complete=!entry.complete;
      delete entry.clock;
      persist();
      show();
    };
  });
  document.querySelectorAll('[data-remove-cardio]').forEach(button=>{
    button.onclick=()=>{
      const index=Number(button.dataset.removeCardio);
      if(!confirm('Remove this activity and its entries?'))return;
      const [removed]=w.cardio.splice(index,1);
      if(!persist())w.cardio.splice(index,0,removed);
      show();
    };
  });
  document.querySelectorAll('[data-cardio-field]').forEach(input=>{
    const entry=w.cardio[input.closest('[data-cardio-index]').dataset.cardioIndex];
    const key=input.dataset.cardioField;
    input.oninput=()=>{
      if(!input.validity.valid)return;
      if(input.value==='')delete entry[key];
      else entry[key]=Number(input.value);
      persist();
    };
  });
}

function localTimeInput(value){
  const time=new Date(value);
  return new Date(time.getTime()-time.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

function workoutTimes(w){
  return `<div class="cardio-fields">
    <label class="field">Start<input id="editStart" type="datetime-local" value="${localTimeInput(w.startedAt)}"></label>
    <label class="field">Finish<input id="editEnd" type="datetime-local" value="${localTimeInput(w.completedAt)}"></label>
  </div>`;
}

function correctTimes(w){
  const start=$('#editStart').value,end=$('#editEnd').value;
  if(start===localTimeInput(w.startedAt)&&end===localTimeInput(w.completedAt))return true;
  const elapsed=Date.parse(end)-Date.parse(start);
  if(!Number.isFinite(elapsed)||elapsed<=0){
    $('#finishError').hidden=false;
    $('#finishError').textContent='Choose a finish time after the start time.';
    return false;
  }
  w.startedAt=new Date(start).toISOString();
  w.completedAt=new Date(end).toISOString();
  w.durationMs=elapsed;
  return true;
}

function lastTime(id,prev){if(!prev)return '<div class="previous previous-empty">No previous sets</div>';const sets=prev.exercises[id];return `<aside class="previous" aria-label="Previous ${exerciseLabel(id)} performance"><div class="previous-heading"><strong>LAST TIME${config(prev,id)?` (${esc(config(prev,id))})`:""} · ${sets.length} ${sets.length===1?'SET':'SETS'}</strong><span>${date(prev.startedAt)}</span></div><div class="previous-sets">${sets.map((s,i)=>`<span><small>${i+1}</small> ${timed(id)?holdLabel(id,s.seconds):`<b>${s.weight} lb</b> × ${s.reps} reps`}</span>`).join('')}</div>${exerciseNoteText(prev,id)}</aside>`;}
function exerciseHeading(w,id){
  const name=exerciseLabel(id);
  return `<div class="exercise-heading">
    <h2>${name}</h2>
    <button class="exercise-config" data-config="${id}" aria-label="Edit ${name} equipment">(${esc(config(w,id))})</button>
    <button type="button" class="lift-grip" data-grip="${id}" aria-label="Reorder ${name}" aria-keyshortcuts="ArrowUp ArrowDown">
      <span aria-hidden="true"></span>
    </button>
  </div>`;
}

function removeLift(w,id){
  const removed=id==='back'?['back','backHold']:[id];
  const hasData=removed.some(key=>w.exercises[key]?.length||w.exerciseNotes?.[key]);
  if(hasData&&!confirm('Remove this exercise and its sets and notes from this session?'))return;
  const previous=structuredClone(w);
  ensureLayout(w);
  w.layout=w.layout.map(group=>group.filter(key=>!removed.includes(key))).filter(group=>group.length);
  for(const key of removed){
    delete w.exercises[key];
    delete w.configs?.[key];
    delete w.exerciseNotes?.[key];
  }
  if(id==='plank')delete w.plankTimer;
  if(id==='back')delete w.backMode;
  if(!persist()){
    Object.assign(w,previous);
    return;
  }
  show();
}

function visibleLiftGroups(w){
  const combined=ids(w).includes('back');
  return workoutLayout(w).map(group=>group.filter(id=>!combined||id!=='backHold')).filter(group=>group.length);
}

function moveLiftGroup(w,from,to){
  const groups=visibleLiftGroups(w);
  if(!groups[from]||!groups[to]||from===to)return false;
  const previous=w.layout;
  const [group]=groups.splice(from,1);
  groups.splice(to,0,group);
  // Static and weighted back extensions share one card but store their sets separately.
  if(ids(w).includes('backHold')&&ids(w).includes('back')){
    groups.splice(groups.findIndex(group=>group.includes('back'))+1,0,['backHold']);
  }
  w.layout=groups;
  if(tab==='edit'||persist())return true;
  w.layout=previous;
  return false;
}

function bindLiftOrder(w){
  const list=$('#liftList');
  const view=$('#view');
  view.onclick=event=>{
    for(const row of view.querySelectorAll('.exercise-swipe')){
      if(row.scrollLeft&&!event.target.closest('.delete-lift'))row.scrollTo({left:0,behavior:motionEnabled()?'smooth':'instant'});
    }
  };
  let drag=null;
  function shiftRows(change){
    const before=new Map();
    if(motionEnabled()){
      for(const row of list.children)before.set(row,row.getBoundingClientRect().top);
    }
    change();
    for(const [row,top] of before){
      if(!row.isConnected||row===drag?.row||row===drag?.slot)continue;
      row.shift?.cancel();
      const offset=top-row.getBoundingClientRect().top;
      if(offset)row.shift=row.animate([{transform:`translateY(${offset}px)`},{transform:'none'}],motionTiming);
    }
  }

  function positionRow(){
    const {row,slot,y,grab}=drag;
    const bounds=list.getBoundingClientRect();
    const top=Math.max(0,Math.min(bounds.height-row.offsetHeight,y-grab-bounds.top));
    row.style.transform=`translateY(${top}px)`;
    const neighbors=Array.from(list.children).filter(item=>item!==row&&item!==slot);
    // Compare against unanimated positions so a moving neighbor cannot reverse a swap.
    let target=drag.to;
    while(target>0){
      const prev=neighbors[target-1];
      if(top>=prev.offsetTop+prev.offsetHeight/2)break;
      target--;
    }
    while(target>=drag.to&&target<neighbors.length){
      const next=neighbors[target];
      if(top+row.offsetHeight<=next.offsetTop+next.offsetHeight/2)break;
      target++;
    }
    if(target!==drag.to){
      drag.to=target;
      shiftRows(()=>list.insertBefore(slot,neighbors[target]||null));
    }
  }

  function scrollAtEdge(){
    if(!drag)return;
    if(!list.isConnected)return finishDrag(false);
    const upper=$('.session').getBoundingClientRect().bottom+52;
    const lower=$('nav').getBoundingClientRect().top-52;
    const delta=drag.y-drag.originY;
    const bounds=list.getBoundingClientRect();
    const speed=delta < -4 && bounds.top<upper ? Math.min(0,drag.y-upper)
      : delta>4 && bounds.bottom>lower ? Math.max(0,drag.y-lower) : 0;
    if(speed){
      window.scrollBy(0,Math.max(-14,Math.min(14,speed/4)));
      positionRow();
    }
    drag.frame=requestAnimationFrame(scrollAtEdge);
  }

  function finishDrag(commit){
    if(!drag)return;
    const {row,slot,from,to,handle,frame,pointer}=drag;
    cancelAnimationFrame(frame);
    const oldTop=row.getBoundingClientRect().top;
    const moved=commit&&moveLiftGroup(w,from,to);
    drag=null;
    if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
    if(moved)slot.before(row);
    slot.remove();
    row.classList.remove('dragging');
    row.style.removeProperty('transform');
    list.classList.remove('sorting');
    if(motionEnabled()&&row.isConnected){
      const offset=oldTop-row.getBoundingClientRect().top;
      row.animate([{transform:`translateY(${offset}px)`},{transform:'none'}],motionTiming);
    }
  }

  list.onpointerdown=event=>{
    const handle=event.target.closest('[data-grip]');
    if(!handle||drag||event.button!==0||!event.isPrimary||list.children.length<2)return;
    event.preventDefault();
    const row=handle.closest('.lift-group');
    const from=Array.from(list.children).indexOf(row);
    const grab=event.clientY-row.getBoundingClientRect().top;
    const slot=document.createElement('div');
    slot.className='lift-slot';
    slot.style.height=row.offsetHeight+'px';
    handle.setPointerCapture(event.pointerId);
    drag={row,slot,handle,from,to:from,originY:event.clientY,y:event.clientY,grab,pointer:event.pointerId};
    row.before(slot);
    list.classList.add('sorting');
    row.classList.add('dragging');
    positionRow();
    drag.frame=requestAnimationFrame(scrollAtEdge);
  };
  list.onpointermove=event=>{
    if(event.pointerId!==drag?.pointer)return;
    drag.y=event.clientY;
    positionRow();
  };
  list.onpointerup=event=>{
    if(event.pointerId!==drag?.pointer)return;
    drag.y=event.clientY;
    positionRow();
    finishDrag(true);
  };
  list.onlostpointercapture=list.onpointercancel=event=>{
    if(event.pointerId===drag?.pointer)finishDrag(false);
  };
  list.onkeydown=event=>{
    if(event.key==='Escape')return finishDrag(false);
    const handle=event.target.closest('[data-grip]');
    if(!handle||drag||!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const row=handle.closest('.lift-group');
    const from=Array.from(list.children).indexOf(row);
    const to=from+(event.key==='ArrowUp'?-1:1);
    if(!moveLiftGroup(w,from,to))return;
    shiftRows(()=>list.insertBefore(row,list.children[to+(to>from?1:0)]||null));
    handle.focus({preventScroll:true});
    handle.scrollIntoView({block:'nearest'});
  };
}

function genericExerciseCard(w,id){
  const prev=previousExercise(id,w);
  return `<section class="card">${exerciseHeading(w,id)}${id==='backHold'?backExtensionPreview(w):lastTime(id,prev)}${id==='plank'&&tab!=='edit'?plankPanel(w):''}${exerciseSetFields(w,id)}${exerciseActions(w,id)}</section>`;
}
function updateClock(){tickCardio();updatePlank();if(!db.active)return;if(tab==='train'&&$('#sessionClock'))$('#sessionClock').textContent=duration(Date.now()-Date.parse(db.active.startedAt));}
function finish(){
  if(!validCardioInputs())return;
  if(tab!=='edit')updatePlank();
  const active=editorWorkout(),w=structuredClone(active);
  if(tab==='edit'&&!correctTimes(w))return;
  for(const entry of w.cardio||[])delete entry.clock;
  for(const id of ids(w))w.exercises[id]=w.exercises[id].filter(set=>Object.values(set).some(v=>v!==''));for(const id of ids(w))for(const s of w.exercises[id]){const required=timed(id)?['seconds']:['weight','reps'];if(required.some(k=>s[k]===''||!Number.isFinite(s[k])||s[k]<0)||(timed(id)?s.seconds<=0:s.reps<=0)){$('#finishError').hidden=false;$('#finishError').textContent='Complete or remove every added set. Reps and time must be positive.';return;}}if(w.treadmill.done&&!(w.treadmill.targetSeconds>0)){ $('#finishError').hidden=false;$('#finishError').textContent='Enter the treadmill duration or unmark it as complete.';return;}if(w.routine!=='cardio'&&!w.cardio?.length&&!stats(w).sets&&!w.treadmill.done){$('#finishError').hidden=false;$('#finishError').textContent=w.treadmill.skipped?'Log at least one set to finish.':'Log at least one set or mark your treadmill complete.';return;}ensureLayout(w);w.layout=w.layout.map(g=>g.filter(id=>w.exercises[id].length)).filter(g=>g.length);for(const id of Object.keys(w.exercises))if(!ids(w).includes(id)){delete w.exercises[id];if(w.configs)delete w.configs[id];}if(w.plankTimer){if(!ids(w).includes('plank'))delete w.plankTimer;else{w.plankTimer.elapsed=plankState(w.plankTimer).elapsed;w.plankTimer.startedAt=null;}}if(tab==='edit'){saveWorkoutEdit(w);return;}w.completedAt=new Date().toISOString();w.durationMs=Math.max(0,Date.parse(w.completedAt)-Date.parse(w.startedAt));db.workouts.push(w);db.active=null;if(!persist()){db.workouts.pop();db.active=active;return;}result=w;show();window.scrollTo(0,0);}
function progress(w){return ids(w).filter(id=>w.exercises[id].length).map(id=>{const p=previousExercise(id,w),sets=w.exercises[id];if(!p)return `<p><strong>${exerciseName(w,id)}</strong><br><span class="muted">Baseline recorded</span></p>`;const before=p.exercises[id],metric=timed(id)?'seconds':'weight',best=Math.max(...sets.map(s=>s[metric])),old=Math.max(...before.map(s=>s[metric])),delta=best-old;const repsAtBest=timed(id)?null:Math.max(...sets.filter(s=>s.weight===best).map(s=>s.reps));const oldReps=timed(id)?null:Math.max(...before.filter(s=>s.weight===best).map(s=>s.reps));const historical= db.workouts.filter(x=>x.id!==w.id&&Date.parse(x.startedAt)<Date.parse(w.startedAt)&&ids(x).includes(id)&&equipmentKey(config(x,id))===equipmentKey(config(w,id))).flatMap(x=>x.exercises[id]||[]);const pr=historical.length&&best>Math.max(...historical.map(s=>s[metric]));return `<p><strong>${exerciseName(w,id)} ${pr?'<span class="badge">New best ★</span>':''}</strong><br><span class="muted">Best ${timed(id)?'hold':'weight'}: ${best} ${timed(id)?'sec':'lb'} · ${delta>0?'+':''}${delta} vs previous${!timed(id)&&best===old&&Number.isFinite(oldReps)?` · ${repsAtBest-oldReps>=0?'+':''}${repsAtBest-oldReps} reps at this weight`:''}</span></p>`;}).join('');}
function strengthSummary(w){
  const s=stats(w),p=ordered().find(x=>x.id!==w.id&&x.routine===w.routine&&Date.parse(x.startedAt)<Date.parse(w.startedAt)&&sameSetup(x,w)),old=p&&stats(p),change=old&&old.volume>0?Math.round((s.volume-old.volume)/old.volume*100):null;
  return `${treadmillSummary(w)}<div class="metrics"><div><strong>${s.sets}</strong><span>Sets</span></div><div><strong>${s.reps}</strong><span>Reps</span></div><div><strong>${s.volume.toLocaleString()}</strong><span>lb volume</span></div></div><p class="note">${change===null?'Complete this variation again to compare total volume.':`${change>=0?'+':''}${change}% volume vs your previous ${workoutTitle(w)}.`} Volume = logged weight × reps; it includes only recorded sets and is not a direct measure of strength.</p><section class="card"><h2>Your progress</h2>${progress(w)||'<p class="muted">Treadmill session recorded.</p>'}<p class="note">Comparisons use matching equipment setups. A higher weight may come with fewer reps.</p></section>${sessionCharts(w)}`;
}
function renderResult(w){
  $('#view').innerHTML=`<section class="hero"><span class="chip">WORKOUT SAVED</span><h1>${workoutTitle(w)} complete. ${noteButton(w)}</h1><p>Took ${duration(w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt))}</p></section>${noteText(w)}${w.routine==='cardio'||!ids(w).length&&!w.treadmill.done?'':strengthSummary(w)}${cardioSummary(w)}${weeklyOverview()}<button class="primary dark" id="done">Done · next: ${title(next())}</button>`;bindChartLinks();bindCardioHistory();bindNotes();$('#done').onclick=()=>{result=null;show();};}
let historyFilter='all';
function historyRow(w){
  const names=w.routine==='cardio'?[]:loggedCardio(w).map(entry=>esc(cardioConfig(entry).name));
  const activities=names.length?' · '+names.join(' · '):'';
  return `<details class="card" data-workout-entry="${esc(w.id)}"><summary>${workoutName(w)} · ${date(w.startedAt)} ${noteButton(w)}<br><span class="muted">${duration(w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt))} · ${workoutDetails(w)}${w.location?' · '+esc(w.location):''} · ${startTime(w)}${activities}</span>${noteText(w)}</summary>${treadmillSummary(w)}${historyExercises(w)}${cardioSummary(w)}<button data-result="${esc(w.id)}">View progress summary</button><button class="quiet" data-edit-workout="${esc(w.id)}">Edit workout</button><button class="quiet delete-workout" data-delete-workout="${esc(w.id)}">Delete workout</button></details>`;
}

function renderHistory(){
  const workouts=ordered().filter(w=>{
    if(historyFilter==='cardio')return w.routine==='cardio'||loggedCardio(w).length>0;
    if(historyFilter==='strength')return w.routine!=='cardio';
    return true;
  });
  $('#view').innerHTML=`<h1>History</h1>
    <div class="history-filters" role="group" aria-label="Workout type">
      ${['all','strength','cardio'].map(key=>`<button data-history-filter="${key}" aria-pressed="${historyFilter===key}">${key[0].toUpperCase()+key.slice(1)}</button>`).join('')}
    </div>
    <p>${workouts.length} completed workout${workouts.length===1?'':'s'}</p>
    ${workouts.map(historyRow).join('')||'<div class="card">No completed workouts here yet.</div>'}`;
  document.querySelectorAll('[data-history-filter]').forEach(button=>button.onclick=()=>{
    historyFilter=button.dataset.historyFilter;
    renderHistory();
  });
  bindWorkoutDeletes();bindCardioHistory();bindNotes();bindExerciseHistory();document.querySelectorAll('[data-edit-workout]').forEach(b=>b.onclick=()=>editWorkout(b.dataset.editWorkout));document.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>{result=db.workouts.find(w=>w.id===b.dataset.result);tab='train';show();});}
function initializeExtras(){if(readError)return;db.schemaVersion=3;db.library??={};db.templates??=[];db.plans??={};persist();}
function equipmentKey(value){return value.trim().toLowerCase().replace(/\s+/g,' ');}
function sameSetup(a,b){return JSON.stringify(ids(a))===JSON.stringify(ids(b))&&ids(a).every(id=>equipmentKey(config(a,id))===equipmentKey(config(b,id)));}
function dayKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function dayDate(key){return new Date(key+'T12:00:00');}
function weekStart(value=new Date()){const d=new Date(value);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d;}
function weeklyOverview(){const start=weekStart(),end=new Date(start);end.setDate(end.getDate()+7);const workouts=db.workouts.filter(w=>new Date(w.startedAt)>=start&&new Date(w.startedAt)<end);const total=workouts.reduce((a,w)=>{const s=stats(w);a.sets+=s.sets;a.volume+=s.volume;a.ms+=w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt);return a;},{sets:0,volume:0,ms:0});return `<section class="card weekly"><span class="tag">THIS WEEK · MON–SUN</span><h2>${workouts.length} workout${workouts.length===1?'':'s'} · ${Math.round(total.ms/60000)} min</h2>${total.sets?`<p class="muted">${total.sets} sets · ${total.volume.toLocaleString()} lb logged volume</p>`:''}<p class="note">Week of ${date(start)}. Completed workouts only.</p></section>${weeklyCardio(workouts)}`;}
function customChoices(){return `<section class="card"><h2>Make it yours</h2><button class="primary" data-start="custom">Start blank workout</button>${(db.templates||[]).map(t=>`<div class="row template-row"><button data-template="${esc(t.id)}">${esc(t.name)} <span class="muted">${t.layout.flat().length} exercises</span></button><button class="quiet" data-template-delete="${esc(t.id)}" aria-label="Delete ${esc(t.name)} template">×</button></div>`).join('')}</section>`;}
function bindTemplateStarts(){document.querySelectorAll('[data-template]').forEach(b=>b.onclick=()=>start('custom',db.templates.find(t=>t.id===b.dataset.template)));document.querySelectorAll('[data-template-delete]').forEach(b=>b.onclick=()=>{if(confirm('Delete this template? Completed workouts stay saved.')){db.templates=db.templates.filter(t=>t.id!==b.dataset.templateDelete);persist();show();}});}
function exerciseBuilder(w){return `<details class="exercise-builder"><summary>＋ Add exercise</summary><section class="card"><form id="exerciseForm"><label class="field">Exercise name<input id="exerciseName" list="exerciseSuggestions" maxlength="100" required placeholder="e.g. Incline Bench"></label><datalist id="exerciseSuggestions">${[...Object.values(NAMES),...Object.values(db.library||{}).map(d=>d.name)].map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist><label class="field">Log type<select id="exerciseType"><option value="weight">Weight & reps</option><option value="timed">Duration (seconds)</option></select></label><label class="field">Equipment / setup<input id="exerciseEquipment" maxlength="120" placeholder="db, c, m, fw, bw or your own details"></label>${ids(w).length?'<label class="check"><input type="checkbox" id="supersetPrevious"> Superset with the last exercise</label>':''}<button class="primary" type="submit">Add exercise</button></form></section></details>`;}
function ensureLayout(w){w.layout??=structuredClone(workoutLayout(w));}
function addExercise(w,name,type,equipment,join){name=name.trim();if(!name||name.length>100)return false;if(ids(w).length>=100){alert('This session already has 100 exercises.');return false;}db.library??={};const wantedTimed=type==='timed';let id=Object.keys(NAMES).find(id=>NAMES[id].toLowerCase()===name.toLowerCase()&&timed(id)===wantedTimed)||Object.keys(db.library).find(id=>db.library[id].name.toLowerCase()===name.toLowerCase()&&timed(id)===wantedTimed);if(!id){id=(wantedTimed?'timed-':'exercise-')+crypto.randomUUID();db.library[id]={name};}ensureLayout(w);if(ids(w).includes(id)){alert('That exercise is already in this workout. Add another set, or use a different name for a distinct variation.');return false;}if(join&&w.layout.length)w.layout[w.layout.length-1].push(id);else w.layout.push([id]);w.exercises[id]=[];w.configs??={};w.configs[id]=equipment.trim()||lastConfig(id);persist();return true;}
function bindSessionTools(w){$('#exerciseForm').onsubmit=e=>{e.preventDefault();if(addExercise(w,$('#exerciseName').value,$('#exerciseType').value,$('#exerciseEquipment').value,!!$('#supersetPrevious')?.checked))show();};if(w.routine==='custom'){$('#renameWorkout').onclick=()=>{const name=prompt('Workout name:',w.name||'Custom workout')?.trim();if(name===undefined)return;if(!name||name.length>100){alert('Enter a name between 1 and 100 characters.');return;}const previousName=w.name;w.name=name;if(!persist()){w.name=previousName;return;}show();};$('#blankWorkout').onclick=()=>{if(confirm('Clear this session’s exercises and logged sets? Your preset and past workouts stay saved.')){w.layout=[];w.exercises={};w.configs={};delete w.plankTimer;persist();show();}};$('#saveTemplate').onclick=()=>{if(!ids(w).length){alert('Add an exercise first.');return;}const name=prompt('Save this exercise list as a named template:',w.name||title(w.routine));if(!name?.trim())return;if(name.length>100){alert('Use fewer than 100 characters.');return;}db.templates??=[];db.templates.push({id:crypto.randomUUID(),name:name.trim(),layout:structuredClone(w.layout||ROUTINES[w.routine]),configs:{...w.configs}});persist();$('#status').textContent='Template saved · find it under Custom';};}document.querySelectorAll('[data-ex-remove]').forEach(button=>{
    button.onclick=()=>removeLift(w,button.dataset.exRemove);
  });
}
function exerciseSeries(id,setup){return [...db.workouts].filter(w=>ids(w).includes(id)&&w.exercises[id]?.length&&equipmentKey(config(w,id))===equipmentKey(setup)).sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt));}
function metricValue(w,id,metric){const sets=w.exercises[id]||[];if(metric==='seconds')return Math.max(0,...sets.map(s=>s.seconds||0));if(metric==='weight')return Math.max(0,...sets.map(s=>s.weight||0));if(metric==='reps')return sets.reduce((n,s)=>n+(s.reps||0),0);return sets.reduce((n,s)=>n+(s.weight||0)*(s.reps||0),0);}
function metricLabel(metric){return {weight:'Best weight · lb',reps:'Total reps',volume:'Logged volume · lb',seconds:'Longest hold · sec'}[metric];}
function chartSvg(points,label){if(!points.length)return '<p class="muted">Log this exercise to start its chart.</p>';const max=Math.max(1,...points.map(p=>p.value)),width=560,height=180,x=i=>points.length===1?280:42+i*476/(points.length-1),y=v=>145-v/max*120;return `<svg class="progress-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${[0,.5,1].map(n=>`<line x1="42" y1="${y(n*max)}" x2="530" y2="${y(n*max)}" stroke="#dce3d5"/><text x="35" y="${y(n*max)+4}" text-anchor="end" font-size="10" fill="#617168">${Number((n*max).toFixed(2))}</text>`).join('')}<polyline points="${points.map((p,i)=>`${x(i)},${y(p.value)}`).join(' ')}" fill="none" stroke="#638635" stroke-width="3"/>${points.map((p,i)=>`<circle cx="${x(i)}" cy="${y(p.value)}" r="4" fill="#17342c"><title>${esc(p.label)}: ${p.value}</title></circle>`).join('')}<text x="42" y="172" font-size="11" fill="#617168">${esc(points[0].label)}</text><text x="530" y="172" text-anchor="end" font-size="11" fill="#617168">${esc(points.at(-1).label)}</text></svg>`;}
function renderCharts(){const available=[...new Set(db.workouts.flatMap(w=>ids(w).filter(id=>w.exercises[id]?.length)))];if(!available.length){$('#view').innerHTML='<h1>Progress charts</h1><div class="card">Complete a workout with logged sets to start your progress charts.</div>';return;}if(!available.includes(chartExercise))chartExercise=available[0];const setups=[...new Set(db.workouts.filter(w=>ids(w).includes(chartExercise)&&w.exercises[chartExercise]?.length).map(w=>equipmentKey(config(w,chartExercise))))];if(!setups.includes(chartConfig))chartConfig=setups[0];const metrics=timed(chartExercise)?['seconds']:['weight','reps','volume'];if(!metrics.includes(chartMetric))chartMetric=metrics[0];const series=exerciseSeries(chartExercise,chartConfig);const points=series.map(w=>({value:metricValue(w,chartExercise,chartMetric),label:date(w.startedAt)}));const delta=points.at(-1).value-points[0].value;$('#view').innerHTML=`<h1>Progress charts</h1><section class="card"><label class="field">Exercise<select id="chartExercise">${available.map(id=>`<option value="${id}" ${id===chartExercise?'selected':''}>${exerciseLabel(id)}</option>`).join('')}</select></label><label class="field">Equipment setup<select id="chartConfig">${setups.map(v=>`<option value="${esc(v)}" ${v===chartConfig?'selected':''}>${esc(v)||'Unspecified'}</option>`).join('')}</select></label><label class="field">Measure<select id="chartMetric">${metrics.map(m=>`<option value="${m}" ${m===chartMetric?'selected':''}>${metricLabel(m)}</option>`).join('')}</select></label><p class="muted">${series.length} sessions · ${delta>=0?'+':''}${delta.toLocaleString()} since first recorded session</p>${chartSvg(points,metricLabel(chartMetric))}<p class="note">Only matching equipment setups are compared. Volume depends on set count and your weight-entry convention.</p><details><summary>See exact numbers</summary><table><thead><tr><th>Date</th><th>${metricLabel(chartMetric)}</th></tr></thead><tbody>${series.map(w=>`<tr><td><button class="quiet" data-open-workout="${w.id}">${date(w.startedAt)}</button></td><td>${metricValue(w,chartExercise,chartMetric).toLocaleString()}</td></tr>`).join('')}</tbody></table></details></section>`;$('#chartExercise').onchange=e=>{chartExercise=e.target.value;chartConfig=null;show();};$('#chartConfig').onchange=e=>{chartConfig=e.target.value;show();};$('#chartMetric').onchange=e=>{chartMetric=e.target.value;show();};bindWorkoutLinks();}
function sessionCharts(w){const exerciseIds=ids(w).filter(id=>w.exercises[id]?.length);if(!exerciseIds.length)return '';return `<section class="card"><h2>Exercise trends</h2>${exerciseIds.map(id=>{const metric=timed(id)?'seconds':'weight',series=exerciseSeries(id,config(w,id)).filter(p=>Date.parse(p.startedAt)<=Date.parse(w.startedAt)).slice(-12);return `<h3>${exerciseName(w,id)}</h3><p class="muted">${metricLabel(metric)} · last ${series.length} sessions</p>${chartSvg(series.map(p=>({value:metricValue(p,id,metric),label:date(p.startedAt)})),exerciseLabel(id))}<button class="quiet" data-chart="${id}" data-setup="${esc(config(w,id))}">Explore progress →</button>`;}).join('')}</section>`;}
function bindChartLinks(){document.querySelectorAll('[data-chart]').forEach(b=>b.onclick=()=>{chartExercise=b.dataset.chart;chartConfig=equipmentKey(b.dataset.setup);tab='charts';show();});}
function bindWorkoutLinks(){document.querySelectorAll('[data-open-workout]').forEach(b=>b.onclick=()=>{result=db.workouts.find(w=>w.id===b.dataset.openWorkout);tab='train';show();window.scrollTo(0,0);});}
function renderCalendar(){
const first=new Date(calendarMonth),year=first.getFullYear(),month=first.getMonth(),days=new Date(year,month+1,0).getDate(),offset=(first.getDay()+6)%7,today=dayKey(new Date());
$('#view').innerHTML=`<h1>Calendar</h1><div class="row"><button id="monthPrev" aria-label="Previous month">←</button><h2>${first.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</h2><button id="monthNext" aria-label="Next month">→</button></div><div class="calendar-grid">${['M','T','W','T','F','S','S'].map(n=>`<span class="weekday">${n}</span>`).join('')}${Array(offset).fill('<span></span>').join('')}${Array.from({length:days},(_,i)=>{const key=dayKey(new Date(year,month,i+1)),workouts=db.workouts.filter(w=>dayKey(new Date(w.startedAt))===key),plan=db.plans?.[key],rest=isRestDay(key);return `<button class="calendar-day ${key===today?'today':''} ${selectedDay===key?'chosen':''}" data-day="${key}" aria-label="${date(dayDate(key))}, ${rest?'rest':workouts.length+' completed workouts'}${plan?', planned '+title(plan.routine):''}" ${selectedDay===key?'aria-pressed="true"':''}><strong>${i+1}</strong>${workouts.map(w=>`<span class="completed-day ${calendarClass(w.routine)}" title="${workoutName(w)}">${workoutName(w)}</span>`).join('')}${rest?'<span class="completed-day calendar-rest">Rest</span>':''}${plan?`<span class="planned-day ${plan.routine==='custom'?'calendar-custom':''}">${plan.routine==='custom'?'Custom':esc(plan.label)||title(plan.routine)}</span>`:''}</button>`;}).join('')}</div><div id="dayDetail">${selectedDay?calendarDetail(selectedDay):'<p class="muted">Tap a day to view it.</p>'}</div>${weeklyOverview()}`;
$('#monthPrev').onclick=()=>{calendarMonth=new Date(year,month-1,1);selectedDay=null;show();};
$('#monthNext').onclick=()=>{calendarMonth=new Date(year,month+1,1);selectedDay=null;show();};
document.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{selectedDay=b.dataset.day;show();});
bindWorkoutLinks();if(selectedDay)bindCalendarDay();
}
function calendarDetail(key){const workouts=db.workouts.filter(w=>dayKey(new Date(w.startedAt))===key),plan=db.plans?.[key];return `<section class="card"><h2>${date(dayDate(key))}</h2>${workouts.map(w=>`<button class="variation" data-open-workout="${w.id}">${workoutName(w)} · ${workoutDetails(w)} · ${Math.round((w.durationMs??Date.parse(w.completedAt)-Date.parse(w.startedAt))/60000)} min</button>`).join('')||'<p class="muted">No completed workouts.</p>'}${isRestDay(key)?'<p class="muted">Rest day.</p>':''}<form id="planForm"><label class="field">Plan this day<select id="planRoutine"><option value="">No plan</option>${[...Object.keys(ROUTINES),'custom','rest'].map(r=>`<option value="${r}" ${plan?.routine===r?'selected':''}>${r==='rest'?'Rest':title(r)}</option>`).join('')}</select></label><label class="field">Plan label (optional)<input id="planLabel" maxlength="100" value="${esc(plan?.label||'')}" placeholder="e.g. Evening gym"></label><button class="primary" type="submit">Save plan</button></form>${key===dayKey(new Date())&&plan&&plan.routine!=='rest'?`<button class="variation" id="startPlanned">${db.active?'Resume current workout':'Start '+title(plan.routine)}</button>`:''}<p class="note">Plans don’t count as completed or change your workout cycle.</p></section>`;}
function bindCalendarDay(){$('#planForm').onsubmit=e=>{e.preventDefault();db.plans??={};const routine=$('#planRoutine').value;if(routine)db.plans[selectedDay]={routine,label:$('#planLabel').value.trim()};else delete db.plans[selectedDay];persist();show();};if($('#startPlanned'))$('#startPlanned').onclick=()=>{if(db.active){tab='train';show();}else start(db.plans[selectedDay].routine);};}
function validateExtras(d){
  for(const [key,item] of Object.entries(d.cardioLibrary||{})){
    if(!/^activity-[a-z0-9-]+$/.test(key))throw Error('Invalid cardio identifier.');
    validateActivity(item);
  }
  if(d.maxHeartRate!=null&&(!Number.isSafeInteger(d.maxHeartRate)||d.maxHeartRate<=0))throw Error('Invalid maximum heart rate.');
  if(Object.values(d.cardioUnits||{}).some(unit=>!['km','mi'].includes(unit)))throw Error('Invalid distance units.');
  if(d.library!==undefined&&(!d.library||typeof d.library!=='object'||Array.isArray(d.library)||Object.entries(d.library).some(([id,v])=>!(/^(exercise|timed)-[a-zA-Z0-9-]+$/.test(id))||!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>100)))throw Error('Invalid exercise library.');if(d.templates!==undefined&&(!Array.isArray(d.templates)||d.templates.some(t=>!t||typeof t.id!=='string'||typeof t.name!=='string'||t.name.length>100||!Array.isArray(t.layout)||t.layout.some(g=>!Array.isArray(g)||!g.length||g.some(id=>!Object.hasOwn(NAMES,id)&&!d.library?.[id]))||new Set(t.layout.flat()).size!==t.layout.flat().length||!t.configs||Object.values(t.configs).some(v=>typeof v!=='string'||v.length>120))))throw Error('Invalid templates.');if(d.plans!==undefined&&(!d.plans||typeof d.plans!=='object'||Array.isArray(d.plans)||Object.entries(d.plans).some(([k,v])=>!/^\d{4}-\d{2}-\d{2}$/.test(k)||!v||(!Object.hasOwn(ROUTINES,v.routine)&&!['custom','rest'].includes(v.routine))||typeof v.label!=='string'||v.label.length>100)))throw Error('Invalid calendar plans.');for(const key of ['backupStartedAt','lastBackupAt'])if(d[key]!==undefined&&!Number.isFinite(Date.parse(d[key])))throw Error('Invalid backup date.');if(d.restDays!==undefined&&(!Array.isArray(d.restDays)||d.restDays.some(k=>typeof k!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(k))))throw Error('Invalid rest days.');if(d.restTimer!==undefined&&(!d.restTimer||!Number.isInteger(d.restTimer.seconds)||d.restTimer.seconds<1||d.restTimer.seconds>3600||['endsAt','pausedMs'].some(k=>d.restTimer[k]!=null&&(!Number.isFinite(d.restTimer[k])||d.restTimer[k]<0))))throw Error('Invalid rest timer.');}


function locationField(w){const locations=[...new Set(ordered().map(x=>x.location).filter(Boolean))];return `<label class="field location-field">Location<input id="workoutLocation" list="workoutLocations" maxlength="100" placeholder="Add location" value="${esc(w.location||'')}" autocomplete="off"></label><datalist id="workoutLocations">${locations.map(v=>`<option value="${esc(v)}"></option>`).join('')}</datalist>`;}
function bindLocation(w){$('#workoutLocation').oninput=e=>{w.location=e.target.value.slice(0,100);persist();};$('#workoutLocation').onchange=e=>{w.location=e.target.value.trim().slice(0,100);persist();const heading=$('.session h2');if(heading.firstChild)heading.firstChild.textContent=(w.name||title(w.routine))+(w.location?' – '+w.location:'')+' ';};}
function validatePlank(w){const r=w.plankTimer;if(r===undefined)return;if(!r||!Number.isInteger(r.on)||r.on<1||r.on>3600||!Number.isInteger(r.off)||r.off<0||r.off>3600||!Number.isInteger(r.sets)||r.sets<1||r.sets>100||!Number.isInteger(r.logged)||r.logged<0||r.logged>r.sets||!Number.isFinite(r.elapsed)||r.elapsed<0||(r.startedAt!==null&&(!Number.isFinite(r.startedAt)||r.startedAt<0)))throw Error('Invalid plank timer.');}
function plankPanel(w){const r=w.plankTimer||{on:60,off:30,sets:3};return `<div class="plank-panel"><form id="plankForm"><div class="plank-fields"><label class="field">Hold · min<input id="plankMinutes" type="number" min="0" max="60" step="1" inputmode="numeric" value="${Math.floor(r.on/60)}" required></label><label class="field">Hold · sec<input id="plankSeconds" type="number" min="0" max="59" step="1" inputmode="numeric" value="${r.on%60}" required></label><label class="field">Rest · sec<input id="plankRest" type="number" min="0" max="3600" step="1" inputmode="numeric" value="${r.off}" required></label><label class="field">Sets<input id="plankSets" type="number" min="1" max="100" step="1" inputmode="numeric" value="${r.sets}" required></label></div><div class="row"><div><strong class="timer" id="plankClock" role="timer">${duration(r.on*1000)}</strong><div class="muted" id="plankPhase" role="status" aria-live="polite">Ready</div></div><div class="actions"><button type="submit" class="dark" id="plankStart">${r.startedAt?'Restart':r.elapsed?'Resume':'Start'}</button><button type="button" id="plankPause">${r.startedAt?'Pause':'Reset'}</button></div></div><p class="note">Completed holds are added to your sets.</p><p id="plankError" class="error" hidden></p></form></div>`;}
function plankState(r,now=Date.now()){const total=(r.on*r.sets+r.off*(r.sets-1))*1000,elapsed=Math.min(total,r.elapsed+(r.startedAt===null?0:Math.max(0,now-r.startedAt))),cycle=(r.on+r.off)*1000;const completed=Math.min(r.sets,Math.floor(elapsed/cycle)+(elapsed%cycle>=r.on*1000?1:0));if(elapsed>=total)return {elapsed,total,completed:r.sets,phase:'Complete',remaining:0,set:r.sets};const index=Math.floor(elapsed/cycle),within=elapsed%cycle,rest=within>=r.on*1000;return {elapsed,total,completed,phase:rest?'Rest':'Hold',remaining:Math.ceil(((rest?cycle:r.on*1000)-within)/1000)*1000,set:index+1};}
function updatePlank(now=Date.now()){const w=db.active,r=w?.plankTimer;if(!r||!ids(w).includes('plank'))return;const state=plankState(r,now);let changed=false;while(r.logged<state.completed){w.exercises.plank.push({seconds:r.on});r.logged++;changed=true;}if(state.phase==='Complete'&&r.startedAt!==null){r.startedAt=null;r.elapsed=state.total;changed=true;}if(changed)persist();if($('#plankClock'))$('#plankClock').textContent=duration(state.remaining);if($('#plankPhase'))$('#plankPhase').textContent=`${r.startedAt===null&&state.phase!=='Complete'?(r.elapsed?'Paused':'Ready'):state.phase} · ${state.set} of ${r.sets}`;if($('#plankStart'))$('#plankStart').textContent=state.phase==='Complete'?'Start again':r.startedAt?'Restart':r.elapsed?'Resume':'Start';if($('#plankPause'))$('#plankPause').textContent=r.startedAt?'Pause':'Reset';}
function bindPlank(w){if(!ids(w).includes('plank'))return;$('#plankForm').onsubmit=e=>{e.preventDefault();const mins=Number($('#plankMinutes').value),sec=Number($('#plankSeconds').value),on=mins*60+sec,off=Number($('#plankRest').value),sets=Number($('#plankSets').value);if(!Number.isInteger(mins)||mins<0||!Number.isInteger(sec)||sec<0||sec>59||!Number.isInteger(on)||on<1||on>3600||!Number.isInteger(off)||off<0||off>3600||!Number.isInteger(sets)||sets<1||sets>100){$('#plankError').hidden=false;$('#plankError').textContent='Use a hold of 1–3600 seconds, rest of 0–3600 seconds, and 1–100 sets.';return;}updatePlank();const old=w.plankTimer,resume=old&&old.startedAt===null&&old.elapsed>0&&old.elapsed<plankState(old).total&&old.on===on&&old.off===off&&old.sets===sets;w.plankTimer={on,off,sets,elapsed:resume?old.elapsed:0,logged:resume?old.logged:0,startedAt:Date.now()};persist();show();};$('#plankPause').onclick=()=>{updatePlank();const r=w.plankTimer;if(!r)return;if(r.startedAt!==null){r.elapsed=plankState(r).elapsed;r.startedAt=null;}else{r.elapsed=0;r.logged=0;}persist();show();};}


function validateTreadmill(t){if(t.skipped!==undefined&&(typeof t.skipped!=='boolean'||(t.skipped&&t.done)))throw Error('Invalid treadmill skip state.');for(const key of ['targetSeconds','speed','incline','distance'])if(t[key]!==undefined&&t[key]!==''&&(!Number.isFinite(t[key])||t[key]<0))throw Error('Invalid treadmill '+key);if(t.distanceUnit!==undefined&&!['km','mi'].includes(t.distanceUnit))throw Error('Invalid treadmill distance unit.');if(t.speedUnit!==undefined&&!['km/h','mph'].includes(t.speedUnit))throw Error('Invalid treadmill speed unit.');}
function treadmillPanel(w){
  const t=w.treadmill;
  const expanded=treadmillDisclosure.get(w)??(!t.done&&!t.skipped);
  return `<section class="card treadmill-card">
    <h2><button type="button" id="treadmillDisclosure" aria-expanded="${expanded}" aria-controls="treadmillDetails">Treadmill</button></h2>
    <div id="treadmillDetails" ${expanded?'':'hidden'}>
      ${t.skipped?`<p class="muted">Treadmill skipped</p>
        <button type="button" class="add" id="toggleTreadmill">Add treadmill</button>`:`
        <div class="treadmill-fields">
          <label class="field">Duration · min<input id="treadmillMinutes" type="number" min="0" step="any" inputmode="decimal" value="${t.targetSeconds===undefined?10:t.targetSeconds===''?'':t.targetSeconds/60}"></label>
          <div class="field"><label for="treadmillDistance">Distance</label>
            <div class="walk-distance">
              <input id="treadmillDistance" type="number" min="0" step="any" inputmode="decimal" placeholder="—" value="${t.distance??''}">
              <select id="treadmillDistanceUnit" aria-label="Distance unit"><option value="km">km</option><option value="mi" ${t.distanceUnit==='mi'?'selected':''}>mi</option></select>
            </div>
          </div>
          <label class="field">Speed<input id="treadmillSpeed" type="number" min="0" step="any" inputmode="decimal" placeholder="—" value="${t.speed??''}"></label>
          <label class="field">Incline · %<input id="treadmillIncline" type="number" min="0" step="any" inputmode="decimal" placeholder="—" value="${t.incline??''}"></label>
        </div>
        <button type="button" class="add" id="treadmill" aria-pressed="${t.done}">${t.done?'✓ Complete':'○ Mark complete'}</button>
        <button type="button" class="quiet" id="toggleTreadmill">Skip treadmill</button>`}
    </div>
  </section>`;
}

function bindTreadmill(w){
  const disclosure=$('#treadmillDisclosure'), details=$('#treadmillDetails');
  const setExpanded=expanded=>{
    treadmillDisclosure.set(w,expanded);
    disclosure.setAttribute('aria-expanded',String(expanded));
    fold(details,expanded);
  };
  disclosure.onclick=()=>setExpanded(!(treadmillDisclosure.get(w)??!details.hidden));
  const updateTreadmill=(changes,expanded)=>{
    const previous=w.treadmill;
    w.treadmill={...previous,...changes};
    if(!persist()){
      w.treadmill=previous;
      return;
    }
    if(!motionEnabled()){
      treadmillDisclosure.set(w,expanded);
      show();
      return;
    }
    if('skipped' in changes){
      const template=document.createElement('template');
      template.innerHTML=treadmillPanel(w);
      const replaceFields=()=>{
        if(!details.isConnected)return;
        details.replaceChildren(...template.content.querySelector('#treadmillDetails').childNodes);
        bindTreadmill(w);
      };
      if(expanded)replaceFields();
      else{
        setExpanded(false);
        if(details.foldAnimation)details.foldAnimation.finished.then(replaceFields,replaceFields);
        else replaceFields();
      }
    }else{
      const button=$('#treadmill');
      button.textContent=changes.done?'✓ Complete':'○ Mark complete';
      button.setAttribute('aria-pressed',String(changes.done));
    }
    if(expanded||!('skipped' in changes))setExpanded(expanded);
    disclosure.focus({preventScroll:true});
  };
  $('#toggleTreadmill').onclick=()=>{
    const skipped=!w.treadmill.skipped;
    updateTreadmill({skipped,done:false},!skipped);
  };
  if(w.treadmill.skipped)return;
  $('#treadmill').onclick=()=>{
    const done=!w.treadmill.done;
    updateTreadmill({done},!done);
  };
  $('#treadmillDistanceUnit').onchange=event=>{
    const previous=w.treadmill.distanceUnit;
    w.treadmill.distanceUnit=event.target.value;
    if(!persist()){
      w.treadmill.distanceUnit=previous;
      event.target.value=previous||'km';
    }
  };
  for(const [selector,key,multiplier] of [['#treadmillDistance','distance',1],['#treadmillMinutes','targetSeconds',60],['#treadmillSpeed','speed',1],['#treadmillIncline','incline',1]]){
    $(selector).oninput=e=>{
      const raw=e.target.value,value=Number(raw)*multiplier;
      if(raw!==''&&(!Number.isFinite(value)||value<0))return;
      const old=w.treadmill[key];
      w.treadmill[key]=raw===''?'':value;
      if(!persist())w.treadmill[key]=old;
    };
  }
}
function treadmillSummary(w){const t=w.treadmill;if(t.skipped||!t.done)return '';const details=[t.targetSeconds>0?`${Number((t.targetSeconds/60).toFixed(2))} min`:null,t.speed!==undefined&&t.speed!==''?`${t.speed} ${t.speedUnit||'km/h'}`:null,t.incline!==undefined&&t.incline!==''?`${t.incline}% incline`:null,Number.isFinite(t.distance)?`${t.distance} ${t.distanceUnit||'km'}`:null].filter(Boolean);return `<p class="muted">Treadmill · ${details.length?details.join(' · '):'Complete'}</p>`;}

function deleteWorkout(id){const w=db.workouts.find(w=>w.id===id);if(!w||!confirm(`Delete ${w.name||title(w.routine)} from ${date(w.startedAt)}? This cannot be undone.`))return false;const oldWorkouts=db.workouts,oldRest=db.restAfter;db.workouts=db.workouts.filter(w=>w.id!==id);if(db.restAfter===id)db.restAfter=null;if(!persist()){db.workouts=oldWorkouts;db.restAfter=oldRest;return false;}if(result?.id===id)result=null;show();return true;}
function bindWorkoutDeletes(){document.querySelectorAll('[data-delete-workout]').forEach(b=>b.onclick=()=>deleteWorkout(b.dataset.deleteWorkout));}

function holdLabel(id,seconds){return id==='backHold'?`${Number((seconds/60).toFixed(3))} min static`:`${seconds} sec`;}
function exerciseSetFields(w,id){return w.exercises[id].map((s,j)=>`<div class="set"><span class="num">${j+1}</span>${(timed(id)?['seconds']:['weight','reps']).map(field=>`<label ${timed(id)?'style="grid-column:span 2"':''}>${field==='weight'?'Weight · lb':field==='reps'?'Reps':id==='backHold'?'Static Minutes':'Seconds'}<input aria-label="${exerciseLabel(id)} set ${j+1} ${field}" data-ex="${id}" data-index="${j}" data-field="${field}" data-scale="${id==='backHold'?60:1}" type="number" min="0" step="any" inputmode="decimal" value="${id==='backHold'&&s[field]!==''?s[field]/60:s[field]}"></label>`).join('')}<button aria-label="Remove ${exerciseLabel(id)} set ${j+1}" data-remove="${id}" data-index="${j}">×</button></div>`).join('');}
function exerciseCard(w,id){
  return `<div class="exercise-swipe" data-lift="${id}">
    ${exerciseBody(w,id)}
    <button class="delete-lift" data-ex-remove="${id}" aria-label="Remove ${exerciseLabel(id)} exercise">×</button>
  </div>`;
}

function exerciseBody(w,id){if(id!=='back')return genericExerciseCard(w,id);const mode=w.backMode||'reps',hasHold=!!w.exercises.backHold?.some(s=>s.seconds!=='');const showStatic=(mode==='static'||mode==='both'||hasHold)&&ids(w).includes('backHold'),showReps=mode!=='static';return `<section class="card">${exerciseHeading(w,'back')}<div class="actions back-modes" role="group" aria-label="Back extension mode"><button data-back-mode="static" class="${mode!=='reps'?'dark':'quiet'}" aria-pressed="${mode!=='reps'}">Static</button><button data-back-mode="reps" class="${mode==='reps'?'dark':'quiet'}" aria-pressed="${mode==='reps'}">Reps</button>${exerciseHistoryButton('back')}</div>${backExtensionPreview(w)}${showStatic?`<div class="back-static">${exerciseSetFields(w,'backHold')}${exerciseActions(w,'backHold',false)}</div>`:''}${showStatic&&!showReps?'<button class="add" data-back-mode="both">＋ Reps</button>':''}${showReps?`<div class="back-reps">${exerciseSetFields(w,'back')}${exerciseActions(w,'back',false)}</div>`:''}</section>`;}

function setBackMode(w,mode){if(!['static','reps','both'].includes(mode))return;w.backMode=mode;if(mode==='static'||mode==='both'){ensureLayout(w);if(!ids(w).includes('backHold')){const i=w.layout.findIndex(g=>g.includes('back'));w.layout.splice(i+1,0,['backHold']);w.exercises.backHold=[];w.configs??={};w.configs.backHold=config(w,'back');}if(!w.exercises.backHold.length)w.exercises.backHold.push({seconds:''});}if((mode==='reps'||mode==='both')&&!w.exercises.back.length)w.exercises.back.push({weight:'',reps:''});persist();show();}
function bindBackModes(w){document.querySelectorAll('[data-back-mode]').forEach(b=>b.onclick=()=>setBackMode(w,b.dataset.backMode));}

function exerciseNoteText(w,id){const note=w.exerciseNotes?.[id];return note?`<p class="exercise-note">${esc(note)}</p>`:'';}
function exerciseActions(w,id,showHistory=true){const note=w.exerciseNotes?.[id]||'';return `<div class="actions"><button class="add" data-add="${id}">＋ Add set</button><button class="add" data-note-toggle="${id}" aria-controls="exercise-note-${id}" aria-expanded="${!!note}">${note?'Edit note':'＋ Note'}</button>${showHistory?exerciseHistoryButton(id):''}</div><textarea class="exercise-note-input" id="exercise-note-${id}" data-exercise-note="${id}" maxlength="2000" rows="2" placeholder="Exercise note" aria-label="${exerciseLabel(id)} note" ${note?'':'hidden'}>${esc(note)}</textarea>`;}
function bindExerciseNotes(w){
document.querySelectorAll('[data-note-toggle]').forEach(b=>b.onclick=()=>{const field=document.getElementById('exercise-note-'+b.dataset.noteToggle);const expand=b.getAttribute('aria-expanded')!=='true';fold(field,expand);b.setAttribute('aria-expanded',String(expand));if(expand)field.focus({preventScroll:true});});
document.querySelectorAll('[data-exercise-note]').forEach(field=>field.oninput=()=>{const id=field.dataset.exerciseNote;w.exerciseNotes??={};const old=w.exerciseNotes[id];w.exerciseNotes[id]=field.value.slice(0,2000);if(!persist()){if(old===undefined)delete w.exerciseNotes[id];else w.exerciseNotes[id]=old;}});
}
function validateExerciseNotes(w){if(w.exerciseNotes!==undefined&&(!w.exerciseNotes||typeof w.exerciseNotes!=='object'||Array.isArray(w.exerciseNotes)||Object.values(w.exerciseNotes).some(v=>typeof v!=='string'||v.length>2000)))throw Error('Invalid exercise notes.');}
function isRestDay(key){const dates=db.workouts.map(w=>dayKey(new Date(w.startedAt))).sort();return dates.length>0&&key>=dates[0]&&key<dayKey(new Date())&&!dates.includes(key);}
function calendarClass(routine){if(routine==='cardio')return 'split-cardio';const id=routine==='push'?'push1':routine;return ['push1','push2','pull1','pull2','legs1','legs2'].includes(id)?'split-'+id:'split-custom';}

function renderResumeWorkout(){
  $('#view').innerHTML=`<section class="hero"><span class="chip">In progress</span><h1>${workoutTitle(db.active)}</h1><button class="primary" id="resumeWorkout">Resume workout</button></section>`;
  $('#resumeWorkout').onclick=resumeWorkout;
}

function resumeWorkout(){
  workoutParked=false;
  result=null;
  tab='train';
  show();
}

function leaveWorkout(){
  if(tab==='edit'){
    if(!confirm('Cancel this edit and discard your changes?'))return;
    editingWorkout=null;
    tab='history';
  }else{
    workoutParked=true;
    tab='train';
  }
  show();
  window.scrollTo(0,0);
}

function editWorkout(id){
  const original=db.workouts.find(w=>w.id===id);
  if(!original||readError)return;
  if(editingWorkout?.id!==id){
    if(editingWorkout&&!confirm('Discard your open workout edit?'))return;
    editingWorkout=structuredClone(original);
  }
  tab='edit';
  show();
  window.scrollTo(0,0);
}

function saveWorkoutEdit(w){
  const index=db.workouts.findIndex(old=>old.id===w.id);
  if(index===-1){
    $('#status').textContent='This workout has been deleted.';
    return;
  }
  const original=db.workouts[index];
  db.workouts[index]=w;
  if(!persist()){
    db.workouts[index]=original;
    return;
  }
  editingWorkout=null;
  result=null;
  tab='history';
  show();
  const entry=Array.from(document.querySelectorAll('[data-workout-entry]')).find(el=>el.dataset.workoutEntry===w.id);
  if(entry)entry.open=true;
  $('#status').textContent='Workout updated.';
}

const BACK_EXTENSION_MODES=['backHold','back'];

function hasBackExtensions(w){
  return BACK_EXTENSION_MODES.some(id=>w.exercises[id]?.length);
}

function backExtensionSets(w){
  return BACK_EXTENSION_MODES.filter(id=>w.exercises[id]?.length).map(id=>{
    const mode=id==='backHold'?'Static holds':'Reps';
    const setup=config(w,id);
    return `<p class="muted" style="margin:4px 0"><strong>${mode}${setup?' ('+esc(setup)+')':''}</strong> · ${summary(id,w.exercises[id])}</p>${exerciseNoteText(w,id)}`;
  }).join('');
}

function backExtensionPreview(w){
  const previous=ordered().find(p=>p.id!==w.id&&Date.parse(p.startedAt)<Date.parse(w.startedAt)&&hasBackExtensions(p));
  if(!previous)return lastTime('back',null);
  return `<aside class="previous" aria-label="Previous Back Extensions performance">
    <div class="previous-heading"><strong>LAST TIME</strong><span>${date(previous.startedAt)}</span></div>
    ${backExtensionSets(previous)}
  </aside>`;
}

function historyExercises(w){

  const exercises=ids(w);
  const firstBackExtension=exercises.find(id=>BACK_EXTENSION_MODES.includes(id));
  return exercises.map(id=>{
    if(BACK_EXTENSION_MODES.includes(id)){
      if(id!==firstBackExtension)return '';
      return `<h3>Back Extensions</h3>${exerciseHistoryButton('back')}${backExtensionSets(w)||'<p class="muted">No sets logged</p>'}`;
    }
    return `<h3>${exerciseName(w,id)}</h3>${exerciseHistoryButton(id)}<p class="muted">${summary(id,w.exercises[id])}</p>${exerciseNoteText(w,id)}`;
  }).join('');
}

function exerciseHistoryButton(id){
  const historyId=id==='backHold'?'back':id;
  return `<button class="quiet exercise-history-button" data-exercise-history="${esc(historyId)}" aria-label="${exerciseLabel(historyId)} history">History</button>`;
}

function bindExerciseHistory(){
  document.querySelectorAll('[data-exercise-history]').forEach(b=>b.onclick=()=>{
    exerciseHistory={id:b.dataset.exerciseHistory,from:tab,scroll:window.scrollY||0};
    tab='exerciseHistory';
    show();
    window.scrollTo(0,0);
  });
}

function exerciseHistoryChart(sessions,id,heading=''){
  if(!sessions.length)return '';
  const setup=config(sessions[0],id);
  const chartSessions=sessions.filter(w=>equipmentKey(config(w,id))===equipmentKey(setup)).reverse();
  const bodyweight=!timed(id)&&!chartSessions.some(w=>metricValue(w,id,'weight')>0);
  const label=timed(id)?'Longest hold · sec':bodyweight?'Most reps in a set':'Heaviest set · lb';
  const points=chartSessions.map(w=>({
    value:bodyweight?Math.max(...w.exercises[id].map(set=>set.reps)):metricValue(w,id,timed(id)?'seconds':'weight'),
    label:date(w.startedAt)
  }));
  return `<section class="card"><h2>${heading}${label}</h2><p class="muted">${setup?'Setup: '+esc(setup):'No setup recorded'}</p>${chartSvg(points,label)}</section>`;
}

function renderExerciseHistory(){
  if(exerciseHistory.entry)return renderCardioHistory();
  const {id,from,scroll}=exerciseHistory;
  const isBackExtension=BACK_EXTENSION_MODES.includes(id);
  const sessions=db.workouts.filter(w=>isBackExtension?hasBackExtensions(w):ids(w).includes(id)&&w.exercises[id]?.length)
    .sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt));
  const recent=sessions.slice(0,5);
  const charts=isBackExtension
    ? exerciseHistoryChart(sessions.filter(w=>w.exercises.backHold?.length),'backHold','Static holds · ')+
      exerciseHistoryChart(sessions.filter(w=>w.exercises.back?.length),'back','Reps · ')
    : exerciseHistoryChart(sessions,id);
  $('#view').innerHTML=`<button class="quiet" id="exerciseHistoryBack">← Back</button>
    <h1>${exerciseLabel(isBackExtension?'back':id)}</h1>
    <section class="card"><h2>Last 5 sessions</h2>
      ${recent.map(w=>`<div class="exercise-history-row"><strong>${date(w.startedAt)}</strong>
        ${isBackExtension?backExtensionSets(w):`<span class="muted">${config(w,id)?'('+esc(config(w,id))+')':'No setup recorded'}</span>
        <p>${summary(id,w.exercises[id])}</p>${exerciseNoteText(w,id)}`}</div>`).join('')||'<p class="muted">No sets logged yet.</p>'}
    </section>
    ${charts}`;
  $('#exerciseHistoryBack').onclick=()=>{
    tab=from;
    exerciseHistory=null;
    show();
    window.scrollTo(0,scroll);
  };
}

$('#trainTab').onclick=()=>{tab='train';result=null;show();};$('#historyTab').onclick=()=>{historyFilter='all';tab='history';show();};$('#chartsTab').onclick=()=>{tab='charts';show();};$('#calendarTab').onclick=()=>{tab='calendar';show();};initializeExtras();show();if('serviceWorker'in navigator)navigator.serviceWorker.register('/workout/sw.js').catch(()=>{});
