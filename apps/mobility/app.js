import {days, exercise, drawing} from './mobility-plan.js';
const key = 'mobility.sessions.v1';
const legacyKey = 'mobility.completions.v1';
const $ = id => document.getElementById(id);
const fresh = () => ({active:null, history:[]});
const dateKey = date => [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
const clock = ms => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
};
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db = fresh(), legacy = {}, blocked = false, tab = 'sessions';
let selected = new Date(), month = new Date(selected.getFullYear(),selected.getMonth(),1);
function read() {
  try {
    const raw = localStorage.getItem(key);
    db = raw === null ? fresh() : JSON.parse(raw);
    if (!db || !Array.isArray(db.history) || (db.active && !days[db.active.day])) throw Error();
    legacy = JSON.parse(localStorage.getItem(legacyKey) || '{}').completions || {};
    blocked = false;
    $('status').textContent = '';
  } catch {
    blocked = true;
    $('status').textContent = 'Could not read saved sessions. Reload to try again.';
  }
}
function save(change) {
  if (blocked) return;
  const next = structuredClone(db);
  change(next);
  try {
    localStorage.setItem(key, JSON.stringify(next));
    db = next;
    $('status').textContent = '';
  } catch {
    $('status').textContent = 'Could not save this change. Check available storage and try again.';
  }
  render();
}
function dayLabel(i) {return 'Day ' + (i+1);}
function picker() {
  const suggested = db.history.length ? (db.history.at(-1).day+1)%3 : 0;
  const card = (d,i) => `<article class="routine d${i}"><div class="eyebrow">${dayLabel(i)}${i===suggested?' · Up next':''}</div><h2>${d.name}</h2><p>${d.moves.length} exercises</p><button data-start="${i}">Start session</button></article>`;
  return [suggested,...days.map((_,i)=>i).filter(i=>i!==suggested)].map(i=>card(days[i],i)).join('');
}
function session(a) {
  const d = days[a.day];
  return `<div class="d${a.day}"><header class="session-head"><div><small>${dayLabel(a.day)}</small><h2>${d.name}</h2><small>${a.done.length} of ${d.moves.length} complete</small></div><div class="elapsed"><small>Elapsed</small><b id="elapsed"></b></div></header>${d.moves.map(id=>{
    const e = exercise(a.day,id), checked = a.done.includes(id);
    return `<article class="move ${checked?'done':''}">${drawing(e)}<div><h3>${e.name}</h3><strong>${e.target}</strong><p>${e.cue}</p><div class="controls"><label><input type="checkbox" data-check="${id}" ${checked?'checked':''}>Complete</label>${e.seconds&&!checked?`<button data-hold="${id}" aria-label="Hold timer for ${e.name}">${a.hold?.id===id?'<span id="countdown"></span>':'Timer · '+e.seconds+'s'}</button>`:''}</div></div></article>`;
  }).join('')}<footer><button data-discard>Discard</button><button class="primary" data-finish ${a.done.length?'':'disabled'}>Finish session</button></footer></div>`;
}
function entries(k) {return db.history.filter(s=>s.date===k);}
function calendar() {
  const year=month.getFullYear(), m=month.getMonth(), first=(month.getDay()+6)%7, count=new Date(year,m+1,0).getDate(), k=dateKey(selected);
  const cells = Array.from({length:count},(_,i)=>{
    const date=new Date(year,m,i+1), key=dateKey(date);
    const labels = entries(key).map(s => ({name: days[s.day].name, color: 'd' + s.day}));
    for (const record of legacy[key] || []) labels.push({name: record.title, color: ''});
    const badges = labels.map(({name,color}) => `<span class="calendar-badge ${color}">${escape(name)}</span>`).join('');
    return `<button data-date="${i+1}" aria-label="${date.toDateString()} ${escape(labels.map(label => label.name).join(', '))}" aria-pressed="${key===k}" class="${key===dateKey(new Date())?'today':''}"><strong>${i+1}</strong>${badges}</button>`;
  }).join('');
  const sessions=entries(k).map(s=>`<article class="routine d${s.day}"><h3>${days[s.day].name}</h3><p>${new Date(s.start).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})} · ${clock(s.end-s.start)}</p><ul>${s.done.map(id=>`<li>${exercise(s.day,id).name}</li>`).join('')}</ul></article>`);
  for(const old of legacy[k]||[]) sessions.push(`<article class="routine"><h3>${escape(old.title)}</h3>${old.completedAt?`<p>${new Date(old.completedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</p>`:''}</article>`);
  return `<header class="months"><button data-month="-1" aria-label="Previous month">←</button><h2>${month.toLocaleDateString([], {month:'long',year:'numeric'})}</h2><button data-month="1" aria-label="Next month">→</button></header><div class="grid">${['M','T','W','T','F','S','S'].map(d=>'<small>'+d+'</small>').join('')}${'<span></span>'.repeat(first)}${cells}</div><h2>${selected.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'})}</h2>${sessions.join('')||'<p>No completed sessions.</p>'}`;
}
function tick(){
  const a=db.active;
  if (!a || !$('elapsed')) return;
  $('elapsed').textContent=clock(Date.now()-a.start);
  const label=$('countdown');
  if (label && a.hold) label.textContent=Date.now()<a.hold.end ? Math.ceil((a.hold.end-Date.now())/1000)+'s · Stop' : 'Done · Repeat';
}
function render(){
  $('sessions').setAttribute('aria-pressed',String(tab==='sessions'));
  $('calendar').setAttribute('aria-pressed',String(tab==='calendar'));
  $('view').innerHTML=blocked?'':tab==='calendar'?calendar():db.active?session(db.active):picker();
  tick();
}
for(const name of ['sessions','calendar']) $(name).onclick=()=>{tab=name; render();};
$('view').addEventListener('change',event=>{
  const id=event.target.dataset.check;
  if(!id || !db.active) return;
  save(({active})=>{
    active.done=active.done.filter(item=>item!==id);
    if(event.target.checked) active.done.push(id);
    if(active.hold?.id===id) active.hold=null;
  });
  document.querySelector('[data-check="'+id+'"]')?.focus({preventScroll:true});
});
$('view').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button) return;
  const b=button.dataset;
  if(b.start!==undefined && !db.active) save(state=>{state.active={day:Number(b.start),start:Date.now(),done:[],hold:null};});
  if(b.hold && db.active) save(({active})=>{
    const stop=active.hold?.id===b.hold && active.hold.end>Date.now();
    active.hold=stop?null:{id:b.hold,end:Date.now()+exercise(active.day,b.hold).seconds*1000};
  });
  if(b.discard!==undefined && confirm('Discard this unfinished session?')) save(state=>{state.active=null;});
  if(b.finish!==undefined && db.active?.done.length){
    if(db.active.done.length<days[db.active.day].moves.length && !confirm('Finish with only the checked exercises?')) return;
    save(state=>{
      const {day,start,done}=state.active;
      state.history.push({day,start,done,end:Date.now(),date:dateKey(new Date(start))});
      state.active=null;
    });
    window.scrollTo(0,0);
  }
  if(b.month){
    month=new Date(month.getFullYear(),month.getMonth()+Number(b.month),1);
    selected=new Date(month); render();
  }
  if(b.date){selected=new Date(month.getFullYear(),month.getMonth(),Number(b.date));render();}
});
window.addEventListener('storage',event=>{if(!event.key||[key,legacyKey].includes(event.key)){read();render();}});
read();render();setInterval(tick,250);
