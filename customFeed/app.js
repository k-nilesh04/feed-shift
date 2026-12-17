const $=s=>document.querySelector(s);
const icons={
 sliders:'M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2M12 3v6M7 9v6m8 0v6',
 panel:'M3 4h18v16H3zM9 4v16',timer:'M9 2h6m-3 4a8 8 0 1 0 .01 0M12 9v4l3 1',tune:'M3 7h5m4 0h9M3 17h11m4 0h3M8 4v6m7 4v6',arrow:'M4 12h15m-6-6 6 6-6 6',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
 Technology:'M6 6h12v12H6zM9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z',
 Startups:'M9 15c0-6 6-12 12-12 0 7-5 13-12 13l-3-3zm1-6H6l-3 4h4m8 2v4l-4 3v-5M6 17l-3 4 4-2m9-12h.01',
 Motivation:'m13 2-9 12h7l-1 8 10-13h-8z',Education:'m2 9 10-5 10 5-10 5zM6 12v5q6 5 12 0v-5m4-3v7',
 Gaming:'M7 7h10q4 0 5 10 0 4-4 1l-3-3H9l-3 3q-5 4-4-2 1-9 5-9zm0 3v4m-2-2h4m7-1h.1m2 2h.1',
 Entertainment:'M3 10h18v11H3zM3 10 2 5l18-3 1 5zM7 4l3 4m3-5 3 4',Business:'M3 7h18v14H3zM8 7V4h8v3M3 12q9 5 18 0M10 14h4',
 Fitness:'m3 9 6-6m6 18 6-6M2 6l4-4m12 20 4-4M5 11l6-6m2 14 6-6M8 8l8 8',
 News:'M3 4h15v16H5q-2 0-2-2zM18 8h3v10q0 2-3 2M6 8h8m-8 4h3v4H6zm6 0h2m-2 4h2',
 Travel:'m2 14 8-3 7-8q3-2 4 0l-5 9 3 7-2 2-5-6-5 3-3-1z',
};
function icon(name){
 const start='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none">';
 if(name==='YouTube')return start+'<rect x="1" y="4" width="22" height="16" rx="5" fill="#ff4954"/><path d="m10 8 7 4-7 4z" fill="white"/></svg>';
 return start+'<path d="'+icons[name]+'" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const colors=['#83b7fa','#c09bf5','#f5c46e','#83cddb','#b49af7','#f5a1bc','#91d9ac','#efa383','#9ab4de','#7bd8c0'];
const ext=location.protocol==='chrome-extension:';
if(ext && chrome.extension.getViews({type:'popup'}).includes(window))document.documentElement.classList.add('popup');
let enabled=true,powerBusy=false;
const platform='YouTube';
let states={},drafts={},saving=false;
function remaining(){return Math.max(0,FeedCore.deadline(states[platform])-Date.now())}
function render(){
 $('#power').disabled=powerBusy||saving;
 $('#power').setAttribute('aria-checked',String(enabled));
 $('#power span').textContent=enabled?'Feedshift ON':'Feedshift OFF';
 const state=states[platform],locked=remaining()>0,selected=drafts[platform]||=[];
 $('#tag').innerHTML=icon(platform)+platform;
 $('#hint').textContent='Select 2–3 topics for your '+platform+' feed.';
 $('#open-feed').href=FeedCore.homepages[platform];
 $('#topics').innerHTML=Object.keys(FeedCore.topics).map((t,i)=>'<button class="topic" style="--ink:'+colors[i]+';--tint:'+colors[i]+'18" aria-pressed="'+selected.includes(t)+'" '+(!enabled||locked||saving?'disabled':'')+'><i>'+icon(t)+'</i>'+t+'</button>').join('');
 $('#meter').innerHTML=[0,1,2].map(i=>'<b class="'+(selected.length>i?'on':'')+'"></b>').join('');
 $('#count').textContent=selected.length+' / 3 selected';
 $('#original').hidden=!state;
 $('#original').disabled=!enabled||saving;
 $('#original').textContent=state?.paused?'Resume filter':'Original feed';
 $('#start').innerHTML=(locked?'Session active':state?'Confirm session':'Start session')+icon(locked?'lock':'arrow');
 $('#start').disabled=!enabled||locked||saving||selected.length<2;
 tick();
}
function tick(){
 const ms=remaining(),seconds=Math.ceil(ms/1000),state=states[platform];
 $('#timer').textContent=state?String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):'01:00';
 $('#status').textContent=!enabled?'OFF':state?.paused?'Original feed':ms?'In session':state?'Complete':'Standby';
 $('#session-info').textContent=!enabled?'YouTube unfiltered':ms?'Topics unlock at 00:00':state?'Ready to switch interests':'Original feed';
}
$('#topics').onclick=e=>{
 const b=e.target.closest('button');if(!enabled||!b||remaining()||saving)return;
 const t=b.textContent,list=drafts[platform]||[];$('#message').textContent='';
 if(!list.includes(t)&&list.length===3){$('#message').textContent='Remove a topic before adding another.';return}
 drafts[platform]=list.includes(t)?list.filter(v=>v!==t):[...list,t];render();Array.from($('#topics').children).find(x=>x.textContent===t)?.focus();
};
function loadPlatform(p,state){states[p]=state;drafts[p]=state?.selected.slice()||[]}
$('#original').onclick=()=>save(states[platform].paused?'resume':'pause');
$('#start').onclick=()=>save('commit');
async function save(type){
 const p=platform,selected=drafts[p];saving=true;render();
 try{
  let state;
  if(ext){const result=await chrome.runtime.sendMessage({type,platform:p,selected});if(!result?.state)throw Error(result?.error||'Could not save the session. Try reopening Feedshift.');state=result.state}
  else{const key=FeedCore.storageKey(p);const prior=JSON.parse(localStorage.getItem(key));
   state=type==='commit'?FeedCore.session(p,selected,prior):{...prior,paused:type==='pause'};
   localStorage.setItem(key,JSON.stringify(state))}
  loadPlatform(p,state);$('#message').textContent='';
 }catch(e){$('#message').textContent=e.message}finally{saving=false;render()}
};
$('#power').onclick=async()=>{
 const next=!enabled;
 powerBusy=true;render();
 try{
  if(ext)await chrome.storage.local.set({enabled:next});
  else localStorage.setItem('enabled',JSON.stringify(next));
  enabled=next;
  $('#message').textContent='';
 }catch(e){$('#message').textContent='Could not change Feedshift. Please try again.'}
 finally{powerBusy=false;render()}
};
async function initialize(){
 const data=ext?await chrome.storage.local.get(['enabled', FeedCore.storageKey(platform)]):{};
 enabled=ext?data.enabled!==false:localStorage.getItem('enabled')!=='false';
 for(const p of FeedCore.platforms){const k=FeedCore.storageKey(p);if(!Object.hasOwn(states,p))loadPlatform(p,ext?data[k]:JSON.parse(localStorage.getItem(k)))}
 render();setInterval(()=>{if(enabled&&$('#topics button')?.disabled&&!saving&&!remaining())render();else tick()},250);
}
if(ext)chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.enabled){enabled=changes.enabled.newValue!==false;render()}for(const p of FeedCore.platforms){const change=changes[FeedCore.storageKey(p)];if(change){loadPlatform(p,change.newValue);render()}}});
else window.addEventListener('storage',e=>{if(e.key==='enabled'){enabled=e.newValue!=='false';render()}for(const p of FeedCore.platforms)if(e.key===FeedCore.storageKey(p)){loadPlatform(p,JSON.parse(e.newValue));render()}});
initialize().catch(()=>{$('#message').textContent='Could not read your sessions. Try reopening Feedshift.'});
if(!ext)document.querySelector('.intro').textContent='Preview mode. Load Feedshift in Chrome to filter YouTube Home.';
function drawWave(){
 const canvas=$('#wave'),w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio||1;
 canvas.width=w*d;canvas.height=h*d;
 const ctx=canvas.getContext('2d');ctx.scale(d,d);
 for(let j=0;j<47;j++){
  ctx.beginPath();
  for(let x=0;x<=w+2;x+=2){
   const u=x/w,k=j/46;
   const envelope=Math.exp(-Math.pow((u-.79)/.29,2));
   const y=h*(.69+(k-.5)*.51)+envelope*h*(.31*Math.sin(u*15+k*2.8)+.16*Math.sin(u*24-k*2)-.15*Math.cos(k*3+u*10));
   if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  const grad=ctx.createLinearGradient(w*.27,0,w,0);grad.addColorStop(0,'rgba(104,232,174,0)');grad.addColorStop(.55,'rgba(104,232,174,.48)');grad.addColorStop(1,'rgba(138,250,199,.69)');ctx.strokeStyle=grad;ctx.lineWidth=.88;ctx.stroke();
 }
}
new ResizeObserver(drawWave).observe($('#wave'));

// Check the current tab without requesting browsing history or tab URLs.
async function showTabStatus() {
  const status = $('#tab-status');
  status.hidden = false;
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const info = await chrome.tabs.sendMessage(tab.id, {type:'feedStatus'});
    status.textContent = !info.home ? 'Open YouTube Home to use the filter.'
      : !info.active ? 'Original feed · Filter inactive'
      : !info.total ? 'No Home cards detected. Refresh YouTube Home.'
      : info.matches + ' matches · ' + info.showing + ' of ' + info.total + ' cards shown · ' +
        (info.loader ? 'Next batch marker detected' : 'No next batch marker detected');
  } catch {
    status.textContent = 'No connection. Open YouTube Home and refresh the tab.';
  }
}
if (ext && document.documentElement.classList.contains('popup')) {
  showTabStatus();
  setInterval(showTabStatus, 1500);
}
