const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('apps/mobility/plan.js','utf8').replaceAll('export ', '') +
  fs.readFileSync('apps/mobility/app.js','utf8').replace(/^import .*?;\n/, '');
function launch(store = new Map()) {
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {dataset:{}, setAttribute(){}, addEventListener(k,fn){this[k]=fn;}});
    return nodes.get(id);
  }
  vm.runInNewContext(source, {
    document:{getElementById:node, querySelector:()=>null},window:{addEventListener(){},scrollTo(){}},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}, Date, structuredClone, setInterval(){},confirm:()=>true
  });
  return { node, view:()=>node('view').innerHTML,
    click:dataset=>node('view').click({target:{closest:()=>({dataset})}}),
    check:id=>node('view').change({target:{dataset:{check:id},checked:true}})
  };
}
test('session resumes, saves checked exercises, advances all three days and appears on the calendar',()=>{
  const store=new Map();
  let app=launch(store);
  assert.match(app.view(),/Day 1 · Up next/);
  for (const [day,id] of ['squat','lat','ham'].entries()) {
    app.click({start:String(day)});
    app.click({hold:id});
    app=launch(store);
    assert.match(app.view(),/id="countdown"/);
    app.check(id);
    app=launch(store);
    assert.match(app.view(),/1 of \d complete/);
    app.click({finish:''});
    assert.match(app.view(),new RegExp('Day '+((day+1)%3+1)+' · Up next'));
  }
  app.node('calendar').onclick();
  for(const name of ['Squat Focus','Upper Focus','Flexibility Focus']) assert.ok(app.view().includes('<h3>'+name+'</h3>'));
  assert.match(app.view(),/Lying towel hamstring PNF/);
});
test('legacy video logs are readable and discarded sessions do not advance the split',()=>{
  const now=new Date();
  const localDay=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const raw=JSON.stringify({completions:{[localDay]:[{title:'Morning hip mobility'}]}});
  const store=new Map([['mobility.completions.v1',raw]]);
  const app=launch(store);
  app.click({start:'1'}); app.click({discard:''});
  assert.match(app.view(),/Day 1 · Up next/);
  app.node('calendar').onclick();
  assert.match(app.view(),/Morning hip mobility/);
  assert.equal(store.get('mobility.completions.v1'),raw);
});
