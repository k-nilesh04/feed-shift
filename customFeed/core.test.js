const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('./core');
const choices=['Gaming','Education'];
test('each platform commits independently and expiry only unlocks editing',()=>{
 const first=core.session('YouTube',choices,null,0);
 assert.equal(first.until,300000);
 assert.throws(()=>core.session('YouTube',choices,first,299999));
 assert.deepEqual(core.session('Instagram',choices,null,1).selected,choices);
 const next=core.session('YouTube',['Travel','Fitness'],first,300000);
 assert.deepEqual(first.selected,choices);
 assert.equal(next.until,600000);
});
test('validate topics and selection size',()=>{
 for(const bad of [[],['Gaming'],['Travel','Travel'],['Travel','Unknown'],Object.keys(core.topics)])assert.throws(()=>core.session('X',bad));
});
test('match topic keywords on word boundaries',()=>{
 assert.ok(core.matches('Minecraft tutorial',choices));
 assert.equal(core.matches('A travel itinerary',choices),false);
 assert.equal(core.matches('gymnasium',['Fitness']),false);
 assert.ok(core.matches('#StrengthTraining and #road_trip',['Fitness']));
 assert.ok(core.matches('A long self‑improvement video',['Motivation']));
});
