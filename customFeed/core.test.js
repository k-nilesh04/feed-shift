const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('./core');
const choices=['Gaming','Education'];
test('YouTube expiry only unlocks editing',()=>{
 const first=core.session('YouTube',choices,null,0);
 assert.equal(first.until,60000);
 assert.throws(()=>core.session('YouTube',choices,first,59999));
 assert.throws(()=>core.session('other',choices));
 const next=core.session('YouTube',['Travel','Fitness'],first,60000);
 assert.deepEqual(first.selected,choices);
 assert.equal(next.until,120000);
});
test('validate topics and selection size',()=>{
 for(const bad of [[],['Gaming'],['Travel','Travel'],['Travel','Unknown'],Object.keys(core.topics)])assert.throws(()=>core.session('YouTube',bad));
});
test('match topic keywords on word boundaries',()=>{
 assert.ok(core.matches('Minecraft tutorial',choices));
 assert.equal(core.matches('A travel itinerary',choices),false);
 assert.equal(core.matches('gymnasium',['Fitness']),false);
 assert.ok(core.matches('#StrengthTraining and #road_trip',['Fitness']));
 assert.ok(core.matches('A long self‑improvement video',['Motivation']));
});

test('old five-minute sessions unlock one minute after the original start', () => {
  const old = {selected: choices, until: 300000};
  assert.equal(core.deadline(old), 60000);
  assert.throws(() => core.session('YouTube', choices, old, 59999));
  assert.equal(core.session('YouTube', choices, old, 60000).until, 120000);
});
test('only YouTube origins can run the content script', () => {
 const manifest = require('./manifest.json');
 assert.deepEqual(manifest.content_scripts.flatMap(script=>script.matches),
   ['https://www.youtube.com/*','https://youtube.com/*']);
 assert.deepEqual(core.platforms,['YouTube']);
 assert.deepEqual(manifest.permissions,['storage']);
 assert.equal(manifest.host_permissions,undefined);
});
