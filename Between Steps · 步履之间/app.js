/* 读代码顺序：数据 → 页面内容 → 按钮动作 → 录音 → 每帧动画。
   页面用 HTML/CSS，动态图形用 terrain.js 的 Canvas。 */
const $ = id => document.getElementById(id);
const A = ASSETS;
const asset = (screen,key) => A[screen][key];
const friends = [
  {id:'cheng',name:'김민준',count:2,color:'purple',avatar:'🌙'},
  {id:'lin',name:'이지우',count:3,color:'',avatar:'🌿'},
  {id:'yun',name:'박서연',count:5,color:'pink',avatar:'🐚'}
];
const demoMemory = (name,position) => ({name,position,duration:2,url:null});
// 每位朋友各有自己的散步列表，新散步不会混进别人의 섬들。
const journals = Object.fromEntries(friends.map(f=>[f.id,[
  {id:f.id+'-1',name:'바람이 지나간 오후',place:'서울 · 서울숲',date:'2026.11.12',duration:1200,distance:1.06,progress:1,memories:[demoMemory('나뭇잎 사이로 부는 바람',.4)],demo:true},
  {id:f.id+'-2',name:'그날 다 하지 못한 말',place:'서울 · 성수동',date:'2026.11.23',duration:1920,distance:1.48,progress:1,memories:[demoMemory('길가의 바람',.26),demoMemory('문득 터진 너의 웃음',.55),demoMemory('해 질 때까지 함께',.84)],demo:true},
  {id:f.id+'-3',name:'해 질 때까지',place:'서울 · 한강',date:'2026.11.18',duration:900,distance:.92,progress:1,memories:[demoMemory('저녁 바람의 메아리',.7)],demo:true}
].slice(0,f.count)]));
// 每座岛固定保存自己的轮廓和装饰种子，缩略图、详情和回放共用。
const seedFrom = id => [...id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,7);
for(const list of Object.values(journals))for(const walk of list){walk.seed=seedFrom(walk.id);walk.demoRoute=Terrain.demoRoute(walk.seed);walk.geometry=Terrain.outline(walk.progress,walk.seed,walk.demoRoute);}
const decorNames=['imgWhiteScallop','imgConchShell','imgLavenderStarfish','imgLavenderRocks','imgSeaGlass','imgGrassTufts','imgRearPalm','imgFrontPalm'];
const decorSprites=decorNames.map(name=>{const image=new Image();image.src=name==='imgGrassTufts'?'assets/grass-tufts.png':'assets/'+name+'.svg';image.onload=()=>{if(state.page==='overview')drawThumbnails();};return image;});
Terrain.setDecorations(decorSprites);
function drawThumbnails(){
  document.querySelectorAll('[data-island-index]').forEach(canvas=>{
    const walk=currentList()[Number(canvas.dataset.islandIndex)];
    Terrain.draw(canvas,walk.progress,0,{thumbnail:true,seed:walk.seed,geometry:walk.geometry,memories:canvas.dataset.stackGhost?[]:walk.memories,routeData:routeFor(walk)});
  });
}
const seaCameras={};
const islandCameras=new Map();
let permissionsBusy=false,voiceOptIn=false,pendingSeaFocus=false,layoutEditing=false,layoutDraft={},placeConsent=false;
try{placeConsent=localStorage.getItem("between-steps-place-consent")==="true";}catch{}
let manualLayouts={};try{manualLayouts=JSON.parse(localStorage.getItem("between-steps-island-layouts-v2")||"{}");}catch{}
const SEA_MIN=.65,SEA_MAX=3;
let state={page:'home',friend:1,selected:1,view:'island',ready:false,paused:false,walk:null,replay:{progress:0,speed:2,playing:false},playingMemory:-1,selectedMemory:-1};
let stepMode='demo';
const motionLabels={idle:'아직 꺼져 있어요',waiting:'센서 응답을 기다리는 중…',ready:'걸음 감지 준비 완료',insecure:'HTTPS로 열어 주세요',unsupported:'지원하지 않는 브라우저예요',denied:'동작 접근 권한이 필요해요', 'no-data':'센서 응답이 없어요. 휴대폰 설정을 확인해 주세요',interrupted:'백그라운드로 전환되어 일시 정지했어요'};
function motionStatus(){return motionLabels[MotionSensor.snapshot().status]||'아직 꺼져 있어요';}
function sensorSheet(){openSheet(`<h2>발걸음으로 만드는 물결</h2><p>두 사람의 발걸음이 섬 위에서 물결이 돼요.</p><p id="motion-status" role="status">${motionStatus()}</p><p>휴대폰에서 HTTPS로 열고 화면을 켜 두세요. 자연스럽게 몇 걸음 걸어 확인해 주세요. 휴대폰을 흔들면 걸음이 잘못 감지될 수 있어요.</p>${primary('걸음 감지 허용','enable-motion')}<button class="secondary" data-action="demo-motion">체험 모드 사용</button>`);}
function pauseWalking(reason='동행자가 산책을 잠시 멈췄어요'){VoiceMemory.stop('산책 일시 정지 · 음성 기록도 멈췄어요');state.paused=true;MotionSensor.pause();GPS.stop();if(paired()&&!pairApplying&&RoomClient.snapshot().room?.status==='walking')RoomClient.send('pause',{reason}).catch(()=>{});}
function resumeWalking(){if(state.walk?.paired){showPairPause();return;}state.paused=false;if(voiceOptIn)VoiceMemory.start();acquireWakeLock();if(state.walk?.motionMode==='real')MotionSensor.resume();if(state.walk?.gpsMode==='real'){state.walk.segmentStart=true;GPS.start();}}
// 存下步频快照，回放使用散步时的节奏，而不是再生成随机脚步。
function waveSteps(walk){
  if(walk.motionMode!=='real')return null;
  if(walk.paired&&state.page==='walk'){const r=RoomClient.snapshot().room;return {phaseA:r.people[0]?.phase||0,phaseB:r.people[1]?.phase||0,cadenceA:!state.paused&&r.people[0]?.online?r.people[0].cadence/60:0,cadenceB:!state.paused&&r.people[1]?.online?r.people[1].cadence/60:0};}
  if(state.page==='walk')return {phaseA:walk.phaseA,phaseB:walk.duration*1.47+.45,cadenceA:state.paused?0:MotionSensor.snapshot().cadence/60,cadenceB:state.paused?0:1.47};
  const time=state.page==='replay'?state.replay.progress*walk.duration:walk.duration;
  const frames=walk.stepFrames||[];let lo=0,hi=frames.length-1;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(frames[mid].time<=time)lo=mid;else hi=mid-1;}
  return frames[lo]||{phaseA:0,phaseB:.45,cadenceA:0,cadenceB:1.47};
}
MotionSensor.onChange(data=>{
  if($('motion-status'))$('motion-status').textContent=motionStatus();
  if($('motion-mode'))$('motion-mode').textContent=stepMode==='real'?motionStatus():'체험 모드 · 변경하기';
  updateSensors();
  if(data.status==='interrupted'&&state.page==='walk'&&!state.paused){
    pauseWalking('백그라운드로 전환되어 걸음 감지가 중단됐어요');
    openSheet(`<h2>걸음 감지가 잠시 멈췄어요</h2><p>다른 앱으로 전환하면 센서 전송이 멈출 수 있어요. 이때의 걸음은 추가하지 않아요. 돌아온 뒤 계속하기를 눌러 주세요.</p>${primary('산책 계속하기','resume')}<button class="secondary" data-action="finish">산책 마치기</button>`,{locked:true});
  }
});
let soundAnalyser=null;
let pendingSoundName=null;
let recorder=null,stream=null,chunks=[],recordStart=0,recordPoint=0,recordTimer=null,openingMic=false,audioContext=null,audioElement=null,resumeReplay=false,toastTimer,lastFrame=0,lastTerrainTick=-1;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const selectedIslandByFriend={};
const currentFriend=()=>friends[state.friend]||friends[0];
function chooseFriend(index){
  if(!Number.isInteger(index)||!friends[index])return;
  selectedIslandByFriend[currentFriend().id]=state.selected;
  state.friend=index;
  const list=journals[currentFriend().id]||[];
  state.selected=Math.max(0,Math.min(selectedIslandByFriend[currentFriend().id]??0,list.length-1));
}
const currentList=()=>journals[currentFriend().id]||[];
const currentWalk=()=>currentList()[state.selected];
const clock=seconds=>`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
const img=(src,cls='',alt='')=>`<img src="${src}" class="${cls}" alt="${alt}" draggable="false">`;
const avatar=(who='friend',cls='',friend=currentFriend())=>{const p=who==='me'?Profile.get():friend;return p?.avatar?`<span class="avatar avatar-symbol ${cls}" role="img" aria-label="${esc(p.name)}의 프로필 이미지">${esc(p.avatar)}</span>`:img(asset('234-1512',who==='me'?'imgProperty1':'imgProperty2'),'avatar '+cls,who==='me'?'내 프로필 이미지':'동행자의 프로필 이미지');};
const primary=(label,action,cls='')=>`<button class="primary ${cls}" data-action="${action}">${label}</button>`;
function shell(content,sea=false,page=state.page){
  return `<section class="page page-${page}${page==='overview'&&layoutEditing?' editing':''}">${sea?`<div class="ocean">${img(asset('234-1512','imgBs1'))}</div><div class="sea-fade"></div>`:''}${content}</section>`;
}
function nav(title,sub,back='back',extra=''){
  return `<header class="nav"><button class="icon-button" data-action="${back}" aria-label="뒤로">${img(asset('234-1512','imgBs'))}</button><div class="nav-title"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${extra}</header>`;
}
function tabs(){return '';}
function island(){return `<span class="island" aria-hidden="true">${['imgIslandShadow','imgShoreFoam','imgLowerTerrace','imgMiddleTerrace','imgUpperTerrace','imgSandSurface'].map(key=>img(asset('234-1540',key))).join('')}</span>`;}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3400);}
// 声音烟花的视觉方案尚未确定，先停用旧粒子动画。
function burst(){}
function openMemory(index){
  if(!currentWalk().memories[index])return;
  if(state.page==='replay'){state.replay.focusMemory=index;state.replay.playing=false;resumeReplay=false;playMemory(index);return;}
  state.selectedMemory=index;render();
}
function go(page){
  if(page!=='overview'){layoutEditing=false;layoutDraft={};}
  clearTimeout(toastTimer);$('toast').classList.remove('show');
  if(['detail','replay'].includes(page)&&!currentWalk()){toast('이 친구와 저장한 섬이 아직 없어요.');page='overview';}
  stopAudio();SoundFireworks.clear();state.selectedMemory=-1;resumeReplay=false;state.replay.playing=false;state.replay.focusMemory=-1;state.page=page;if(page==='overview')pendingSeaFocus=true;state.view='island';lastTerrainTick=-1;
  render();
}
function render(){
  const oldPrepare=document.querySelector('.page-prepare'),oldContent=document.querySelector('.prepare-content');
  const prepareScroll=oldPrepare?.scrollTop||0,contentScroll=oldContent?.scrollTop||0;
  if(['detail','replay'].includes(state.page)&&!currentWalk())state.page='overview';
  const f=currentFriend();let html='';
  if(state.page==='home'){
    html=`<div class="brandbar"><b class="brand">between steps</b><button class="add-friend-button" data-action="add-friend">친구 추가</button><button class="icon-button profile-button" data-action="edit-profile" aria-label="프로필 수정">${avatar('me')}</button></div><div class="hero"><h1>${esc(Profile.get()?.name||'나')},<br>오늘 누구와 걸을까요?</h1><p>함께 걸었던 사람과 둘만의 작은 세계로 돌아가요.</p></div><div class="carousel" id="carousel" tabindex="0" aria-label="좌우로 넘겨 친구 선택">${friends.map((f,i)=>`<button class="friend-card ${f.color}" data-action="select-friend" data-index="${i}" aria-label="선택 ${f.name}"><span class="card-eyebrow">OUR LITTLE WORLD</span>${avatar('friend','',f)}${img(asset('234-2521','img1'),'card-art')}<span class="friend-info"><strong>${f.name}</strong><small>함께 만든 섬 ${IslandIdentity.groups(journals[f.id]).length}개</small></span></button>`).join('')}</div><div class="dots">${friends.map((f,i)=>`<button data-action="scroll-friend" data-index="${i}" aria-label="선택 ${f.name}" class="${i===state.friend?'selected':''}"></button>`).join('')}</div>${primary('우리의 섬 보기','overview','home-cta')}<p class="home-foot">함께 걸은 모든 길을 기억해요</p>`;
  }
  if(state.page==='overview'){
    const list=currentList(),groups=IslandIdentity.groups(list),selected=list[state.selected],activeGroup=groups.find(g=>g.indices.includes(state.selected));
    html=nav(`${withCompanion(f.name)} 나의 섬`,`섬 ${groups.length}개`,'home',`<div class="avatars"><button class="profile-inline" data-action="edit-profile" aria-label="프로필 수정">${avatar('me')}</button>${avatar()}</div>`);
    const locations=IslandView.locations(groups.map(g=>list[g.base])).map((p,i)=>({...p,...(layoutEditing?layoutDraft[groups[i].id]:manualLayouts[currentFriend().id]?.[groups[i].id])}));
    const seaHeight=Math.max(1400,...locations.map(p=>p.y+p.h+180));
    html+=`<div id="sea-viewport" class="sea-viewport" tabindex="0" aria-label="섬이 있는 바다. 드래그, 두 손가락 확대·축소 또는 방향키로 이동할 수 있어요"><div id="sea-world" class="sea-world" style="width:1260px;height:${seaHeight}px;background-image:url('${asset('234-1512','imgBs1')}')">`;
    html+=groups.map((g,i)=>{const w=list[g.base],p=locations[i],selectedIndex=g.indices.includes(state.selected)?state.selected:g.indices.at(-1),title=IslandView.groupLabel(list,g);return `<button class="island-choice ${g.indices.includes(state.selected)?'selected':''}" data-action="select-island" data-index="${selectedIndex}" data-group-id="${esc(g.id)}" aria-label="섬 선택: ${esc(title)}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px">${Array.from({length:Math.min(3,g.indices.length-1)},(_,layer)=>`<canvas class="island-thumbnail stack-ghost" data-island-index="${g.base}" data-stack-ghost="true" style="transform:translate(${(layer+1)*-4}px,${(layer+1)*7}px);z-index:${3-layer}" aria-hidden="true"></canvas>`).reverse().join('')}<canvas class="island-thumbnail stack-front" data-island-index="${g.base}" aria-hidden="true"></canvas><small>${esc(title)}</small></button>`;}).join('');
    html+=`</div></div><div class="sea-controls" aria-label="바다 확대·축소"><button data-action="zoom-in" aria-label="바다 확대">＋</button><span id="sea-scale" aria-live="polite">1×</span><button data-action="zoom-out" aria-label="바다 축소">−</button><button data-action="zoom-reset" aria-label="바다 위치 초기화">↺</button></div><button class="layout-edit" data-action="${layoutEditing?'save-layout':'edit-layout'}">${layoutEditing?'배치 저장':'배치 편집'}</button>${layoutEditing?'<button class="layout-cancel" data-action="cancel-layout">취소</button><button class="layout-reset" data-action="reset-layout">순서대로 정렬</button>':''}`;
    if(!list.length)html+='<div class="empty-sea"><strong>아직 함께 만든 섬이 없어요</strong><p>이 친구와 함께 걸으며<br>첫 번째 섬을 만들어 보세요.</p></div>';
    if(selected)html+=`<article class="selection-card"><span class="eyebrow">OUR WALKING PLACE</span><h2>${esc(IslandView.groupLabel(list,activeGroup))}</h2><p>${selected.gpsMode==='real'&&!(selected.placeKind==='area-ko-v3'&&selected.placeName)&&IslandView.origin(selected)?` <button class="place-retry" data-action="retry-place" ${selected.placeLoading?'disabled':''}>${selected.placeLoading?'확인 중':'지역명 확인'}</button>`:''}${esc(selected.date)}</p><p>${Math.ceil(selected.duration/60)}분 · ${selected.distance.toFixed(2)} km · ${selected.memories.length} 개의 소리</p><button class="view-memory" data-action="detail">추억 보기</button>${activeGroup?.indices.length>1?`<div class="island-layers" aria-label="날짜별 산책">${activeGroup.indices.map(i=>`<button data-action="choose-layer" data-index="${i}" aria-pressed="${i===state.selected}"><strong>${esc(list[i].name||'이름 없는 산책')}</strong><span>${esc(list[i].date)}${list[i].duration?' · '+Math.ceil(list[i].duration/60)+'분':''}</span></button>`).join('')}</div>`:''}</article>`;
    html+=primary('함께 산책하기','prepare','bottom-cta');
  }
  if(state.page==='prepare')html=prepareMarkup();
  if(state.page==='walk'){
    html=nav('함께 걷는 중',state.walk.paired?`${withCompanion(f.name)} 함께 · 함께 걷는 중`:state.walk.motionMode==='real'?'발걸음을 따라':`${withCompanion(f.name)} 함께 · 체험 모드`,'pause')+`<div class="stats"><div><strong id="walk-time">${clock(state.walk.duration)}</strong><small>산책 시간</small></div><div><strong id="walk-distance">${state.walk.distance.toFixed(2)}</strong><small>${state.walk.gpsMode==='real'?'km · GPS 추정':'km · 체험'}</small></div><div><strong id="walk-steps">${state.walk.motionMode==='real'?state.walk.steps:Math.floor(state.walk.progress*3600)}</strong><small>${state.walk.paired?'함께 걸은 수 · 추정':state.walk.motionMode==='real'?'내 걸음 수 · 추정':'함께 걸은 수 · 체험'}</small></div></div><p class="walk-location">${esc(IslandView.label(state.walk))}</p>${islandWorldMarkup(true)}<p class="world-hint" id="step-hint" hidden>${state.walk.motionMode==='real'?'발걸음을 기다려요':'발걸음이 만나 섬이 자라고 있어요'} · ${state.walk.memories.length} 개의 소리</p>${voiceMarkup()}<div id="pair-extra" class="pair-extra"></div><div class="walk-actions"><button data-action="pause">일시 정지</button><button data-action="finish">산책 마치기</button></div>`;
  }
  if(state.page==='detail'||state.page==='replay'){
    const w=currentWalk(),replaying=state.page==='replay';
    html=nav(w.name,`${withCompanion(f.name)} 함께 · ${w.date}`,replaying?'detail':'overview',tabs());
    html+=islandWorldMarkup(false);
    html+=`<p class="world-hint" hidden>${replaying?'섬의 시간은 빠르게, 소리는 원래 속도로 재생해요':(w.memories.length?(state.view==='map'?'지도 위 소리 표시를 눌러 추억을 들어보세요.':'섬의 오브제를 눌러 그때의 소리를 들어보세요.'):'아직 이 섬에 담긴 소리가 없어요.')}</p>`;
    if(!replaying){

      if(w.memories.length)html+=`<button class="sound-library-button" data-action="sound-list">소리 목록</button>`;
      const m=w.memories[state.selectedMemory]||null;
      if(m)html+=memoryPlayer(m,state.selectedMemory);
      html+=primary('이 산책 다시 걷기','replay','bottom-cta');
    }else if(state.replay.focusMemory>=0){html+=memoryPlayer(w.memories[state.replay.focusMemory],state.replay.focusMemory);}
    else{html+=`<div class="player replay-panel"><div class="replay-heading"><strong id="replay-title">${esc(w.memories[state.replay.memoryIndex]?.name||'이 길 다시 걷기')}</strong><span id="replay-status">${state.replay.playing?'재생 중':'일시 정지됨'}</span></div><input id="timeline" type="range" min="0" max="1000" value="${state.replay.progress*1000}" aria-label="재생 진행 상황"><div class="timeline-labels"><span id="replay-time">${clock(state.replay.progress*w.duration)}</span><span>${clock(w.duration)}</span></div><div class="replay-controls"><button class="round-play" data-action="toggle-replay" aria-label="재생 일시 정지 또는 계속하기" id="toggle-replay">${state.replay.playing?'Ⅱ':'▶'}</button><div class="speeds">${[1,2,4].map(n=>`<button data-action="speed" data-speed="${n}" class="${state.replay.speed===n?'active':''}" aria-pressed="${state.replay.speed===n}">${n}×</button>`).join('')}</div></div></div>`;}
  }
  $('screen').innerHTML=shell(html,['walk','detail','replay'].includes(state.page));
  if(state.page==='prepare'){const page=document.querySelector('.page-prepare'),content=document.querySelector('.prepare-content');if(page)page.scrollTop=prepareScroll;if(content)content.scrollTop=contentScroll;}
  if(state.page==='walk')updateVoiceUI();
  if(state.page==='home')setupCarousel();
  if(state.page==='overview'&&currentWalk())ensurePlace(currentWalk());
  if(state.page==='overview'){drawThumbnails();setupSeaViewport();if(pendingSeaFocus){focusSelectedIsland();pendingSeaFocus=false;}}
  // 点选/播放会更新界面，新画布在同一帧补画，避免短暂露出空白海面。
  const canvas=$('terrain');
  if(canvas){
    const walk=state.page==='walk'?state.walk:currentWalk();
    const progress=visibleProgress(walk);
    const time=state.page==='walk'?walk.duration:state.page==='replay'?state.replay.progress*walk.duration:performance.now()/1000;
    setupIslandView(canvas,walk);fitIslandCamera(canvas,walk,progress);
    Terrain.draw(canvas,progress,time,{selectedMemory:state.playingMemory>=0?state.playingMemory:state.selectedMemory,
      map:state.view==='map',walking:state.page==='walk'&&!state.paused,memories:visibleMemories(walk),seed:walk.seed,
      routeData:routeFor(walk),steps:waveSteps(walk),geometry:state.page!=='walk'&&state.page!=='replay'?walk.geometry:null});
  }
}
// 每位朋友分别记住海面的视角；最小0.65倍，最大3倍。

function seaCamera(){return seaCameras[currentFriend().id]??=( {x:0,y:0,scale:1} );}
function applySeaCamera(){
  const view=$('sea-viewport'),world=$('sea-world');if(!view||!world)return;
  const camera=seaCamera();camera.scale=Math.max(SEA_MIN,Math.min(SEA_MAX,camera.scale));
  camera.x=Math.max(Math.min(0,view.clientWidth-world.offsetWidth*camera.scale),Math.min(0,camera.x));
  camera.y=Math.max(Math.min(0,view.clientHeight-world.offsetHeight*camera.scale),Math.min(0,camera.y));
  world.style.transform=`translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
  $('sea-scale').textContent=Number(camera.scale.toFixed(2))+'×';
  document.querySelector('[data-action="zoom-in"]').disabled=camera.scale>=SEA_MAX;
  document.querySelector('[data-action="zoom-out"]').disabled=camera.scale<=SEA_MIN;
}
function zoomSeaAt(scale,x,y){
  const c=seaCamera(),next=Math.max(SEA_MIN,Math.min(SEA_MAX,scale)),ratio=next/c.scale;
  c.x=x-(x-c.x)*ratio;c.y=y-(y-c.y)*ratio;c.scale=next;applySeaCamera();
}
function seaZoom(action){
  if(action==='zoom-reset'){seaCameras[currentFriend().id]={x:0,y:0,scale:1};applySeaCamera();return;}
  const view=$('sea-viewport');zoomSeaAt(seaCamera().scale*(action==='zoom-in'?1.25:.8),view.clientWidth/2,view.clientHeight*.42);
}
function setupSeaViewport(){
  const view=$('sea-viewport'),pointers=new Map();let moved=false,travel=0,dragIsland=null;
  applySeaCamera();
  const local=e=>{const r=view.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
  view.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    if(!pointers.size){moved=false;travel=0;}
    if(layoutEditing&&!pointers.size)dragIsland=e.target.closest('[data-group-id]');
    pointers.set(e.pointerId,local(e));if(pointers.size===2){moved=true;dragIsland=null;}
  });
  view.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    const before=[...pointers.values()],old=pointers.get(e.pointerId),next=local(e);
    pointers.set(e.pointerId,next);const after=[...pointers.values()];
    travel+=Math.hypot(next.x-old.x,next.y-old.y);
    if(travel>6||pointers.size>1)moved=true;
    if(!moved)return;
    e.preventDefault();view.setPointerCapture(e.pointerId);
    const camera=seaCamera();
    if(dragIsland&&layoutEditing&&after.length===1){const id=dragIsland.dataset.groupId,p=layoutDraft[id];p.x=Math.max(0,Math.min(1050,p.x+(next.x-old.x)/camera.scale));p.y=Math.max(110,Math.min(1800,p.y+(next.y-old.y)/camera.scale));dragIsland.style.left=p.x+'px';dragIsland.style.top=p.y+'px';return;}
    if(before.length===2){
      const center=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2});
      const a=center(before),b=center(after),distance=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
      zoomSeaAt(camera.scale*distance(after)/Math.max(1,distance(before)),a.x,a.y);
      camera.x+=b.x-a.x;camera.y+=b.y-a.y;
    }else{camera.x+=next.x-old.x;camera.y+=next.y-old.y;}
    applySeaCamera();
  });
  const release=e=>{pointers.delete(e.pointerId);if(!pointers.size)dragIsland=null;if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);};
  view.addEventListener('pointerup',release);view.addEventListener('pointercancel',release);
  // 拖动结束不误触打开섬；下一次正常点按仍可선택 。
  view.addEventListener('click',e=>{if(moved){e.preventDefault();e.stopPropagation();moved=false;}},true);
  view.addEventListener('wheel',e=>{e.preventDefault();const p=local(e);zoomSeaAt(seaCamera().scale*Math.exp(-e.deltaY*.002),p.x,p.y);},{passive:false});
  view.addEventListener('keydown',e=>{
    if(layoutEditing&&e.target.closest('[data-group-id]')&&e.key.startsWith('Arrow')){e.preventDefault();const b=e.target.closest('[data-group-id]'),p=layoutDraft[b.dataset.groupId];p.x=Math.max(0,Math.min(1050,p.x+(e.key==='ArrowLeft'?-15:e.key==='ArrowRight'?15:0)));p.y=Math.max(110,Math.min(1800,p.y+(e.key==='ArrowUp'?-15:e.key==='ArrowDown'?15:0)));b.style.left=p.x+'px';b.style.top=p.y+'px';return;}
    if(e.target!==view)return;
    const c=seaCamera();if(['+','=','-','Home'].includes(e.key)){e.preventDefault();seaZoom(e.key==='Home'?'zoom-reset':e.key==='-'?'zoom-out':'zoom-in');}
    else if(e.key.startsWith('Arrow')){e.preventDefault();c.x+=e.key==='ArrowLeft'?65:e.key==='ArrowRight'?-65:0;c.y+=e.key==='ArrowUp'?65:e.key==='ArrowDown'?-65:0;applySeaCamera();}
  });
}
function setupCarousel(){
  const box=$('carousel');box.scrollLeft=state.friend*286;let timer;
  box.addEventListener('scroll',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(state.page!=='home'||$('carousel')!==box||!box.isConnected)return;chooseFriend(Math.max(0,Math.min(friends.length-1,Math.round(box.scrollLeft/286))));document.querySelectorAll('.dots button').forEach((b,i)=>b.classList.toggle('selected',i===state.friend));},80);},{passive:true});
  box.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();selectFriend(Math.max(0,Math.min(friends.length-1,state.friend+(e.key==='ArrowRight'?1:-1))));}});
}
function selectFriend(index){chooseFriend(index);state.ready=false;const b=$('carousel');if(b)b.scrollTo({left:index*286,behavior:'smooth'});document.querySelectorAll('.dots button').forEach((b,i)=>b.classList.toggle('selected',i===index));}
function openSheet(content,{locked=false}={}){
  const d=$('sheet');d.innerHTML=`${locked?'':'<button class="sheet-close" data-action="close-sheet" aria-label="닫기">×</button>'}${content}`;
  if(!d.open)d.showModal();
}
function closeSheet(){if($('sheet').open)$('sheet').close();}
function startWalk(){
  if(permissionsBusy){toast('권한 확인을 마친 뒤 출발해 주세요');return;}
  if(stepMode==='real'&&!MotionSensor.snapshot().hasData){sensorSheet();return;}
  state.walk=newWalk();
  state.walk.seed=seedFrom(state.walk.id);
  if(gpsMode==='real'&&!GPS.snapshot().usable){toast('위치를 켜고 준비가 완료되면 출발해 주세요.');state.walk=null;return;}
  state.paused=false;if(stepMode==='real')MotionSensor.start();else MotionSensor.stop();go('walk');if(voiceOptIn)VoiceMemory.start();acquireWakeLock();toast(gpsMode==='real'?'GPS 산책을 시작했어요. 야외에서 걸어 주세요.':stepMode==='real'?'걸음 감지를 시작했어요. 체험 경로는 240걸음으로 완성되며 언제든 마칠 수 있어요.':'산책 미리보기를 시작해요.');
}
function finishWalk(){
  if(RoomClient.snapshot().room?.people.some(p=>p.recording)||uploading||state.walk?.memories.some(m=>m.pendingUpload)){toast('소리 동기화가 끝날 때까지 기다리거나 다시 시도해 주세요.');return;}
  if(state.walk?.paired&&!amHost()){pauseWalking();showPairPause();toast('일시 정지했어요. 방을 만든 사람이 종료하고 저장해 주세요.');return;}
  if(openingMic||recorder?.state==='recording'){toast('먼저 녹음을 멈추고 저장해 주세요.');return;}
  pauseWalking();
  openSheet(`<h2>이 섬의 이름을 지어 주세요</h2><p>함께 걸은 모든 길에는 기억할 순간이 있어요.</p><input id="island-name" class="input" maxlength="24" placeholder="예: 그날 다 하지 못한 말" aria-label="섬 이름">${primary('산책 저장하기','save-walk')}<button class="secondary" data-action="discard-walk">저장하지 않고 나가기</button><button class="secondary" data-action="resume">산책 계속하기</button>`,{locked:true});
}
function saveWalk(){
  if(state.walk?.paired){RoomClient.send('finish',{name:$('island-name').value.trim()||'오늘, 함께 걸은 길'}).catch(e=>toast(e.message));return;}
  GPS.stop();MotionSensor.stop();
  const name=$('island-name').value.trim()||'오늘, 함께 걸은 길';state.walk.name=name;state.walk.savedAt=Date.now();state.walk.geometry=Terrain.outline(state.walk.progress,state.walk.seed,routeFor(state.walk)||Terrain.route);const ownerId=state.walk.friendId||currentFriend().id;const list=journals[ownerId]??=[];list.push(state.walk);chooseFriend(friends.findIndex(f=>f.id===ownerId));state.selected=list.length-1;selectedIslandByFriend[ownerId]=state.selected;state.walk=null;closeSheet();go('overview');toast('현재 페이지에 섬을 저장했어요. 새로고침하면 기록이 지워져요.');
}
function fireworksLayout(walk,index){
  const canvas=$('terrain'),fx=$('sound-fireworks');
  const world=canvas.getBoundingClientRect(),overlay=fx.getBoundingClientRect();
  const convert=p=>{const pixel=Terrain.pixelPoint(canvas,p);return {x:(world.left-overlay.left+pixel.x)*393/overlay.width,
    y:(world.top-overlay.top+pixel.y)*460/overlay.height};};
  const geometry=walk.geometry||Terrain.outline(walk.progress,walk.seed,routeFor(walk)||Terrain.route);
  const object=Terrain.placements(geometry,walk.seed,walk.memories,routeFor(walk)||Terrain.route).find(p=>p.memoryIndex===index);
  const p=object?{x:object.x,y:object.y-object.h*.4}:Terrain.at(walk.memories[index].position);
  const mapPoint=p=>walk.gpsMode==='real'?Terrain.screenPoint(p,geometry):p;
  const points=geometry.map(p=>convert(mapPoint(p)));
  return {origin:convert(mapPoint(p)),bounds:{left:Math.max(35,Math.min(...points.map(p=>p.x))-18),
    right:Math.min(358,Math.max(...points.map(p=>p.x))+18),top:Math.max(65,Math.min(...points.map(p=>p.y))-35),
    bottom:Math.min(410,Math.max(...points.map(p=>p.y))+15)}};
}
// 音频只存在当前页面，不会上传。每次只播放一段，避免声音重叠。
function stopAudio(){
  soundAnalyser=null;SoundFireworks.stop();
  if(audioElement){audioElement.onended=null;audioElement.pause();audioElement=null;}
  if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}
  state.playingMemory=-1;
}
function audioEnded(){const resume=resumeReplay;resumeReplay=false;stopAudio();if(state.page==='replay'&&resume)state.replay.playing=true;if(['detail','replay'].includes(state.page))render();}
function playMemory(index,auto=false){
  if(state.page==='replay'&&!auto){state.replay.focusMemory=index;state.replay.playing=false;resumeReplay=false;render();}
  const w=currentWalk(),m=w.memories[index];if(!m)return;
  if(m.id&&!m.url){if(m.loading)return;m.loading=true;sharedAudio(m).then(()=>{m.loading=false;if(currentWalk()===w&&['detail','replay'].includes(state.page)&&(state.page!=='replay'||auto||state.replay.focusMemory===index))playMemory(index,auto);}).catch(e=>{m.loading=false;toast(e.message);});return;}
  if(state.playingMemory===index&&!auto){audioEnded();return;}
  if(!auto)state.selectedMemory=index;
  if(state.page==='replay')state.replay.memoryIndex=index;
  const wasPlaying=state.page==='replay'&&state.replay.playing;stopAudio();state.playingMemory=index;
  if(state.page==='replay'){resumeReplay=auto&&wasPlaying;state.replay.playing=false;}
  burst();
  const AudioEngine=window.AudioContext||window.webkitAudioContext;
  if(!AudioEngine){toast('이 브라우저는 소리 불꽃을 지원하지 않아요.');audioEnded();return;}
  audioContext=new AudioEngine();const soundContext=audioContext;
  soundAnalyser=soundContext.createAnalyser();soundAnalyser.fftSize=1024;soundAnalyser.smoothingTimeConstant=.65;
  soundAnalyser.connect(soundContext.destination);soundContext.resume().catch(()=>{});
  SoundFireworks.start(soundAnalyser,fireworksLayout(w,index));
  if(m.url){audioElement=new Audio(m.url);
    soundContext.createMediaElementSource(audioElement).connect(soundAnalyser);audioElement.onended=audioEnded;audioElement.onerror=()=>{toast('지금은 이 녹음을 재생할 수 없어요.');audioEnded();};audioElement.play().catch(()=>{toast('재생하지 못했어요. 다시 눌러 주세요.');audioEnded();});}
  else{
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC){toast('이 브라우저에서는 체험 소리를 재생할 수 없어요.');audioEnded();return;}
    const ac=audioContext;
    [440,554,659,880].forEach((frequency,i)=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=frequency;o.type='sine';o.connect(g);g.connect(soundAnalyser);const t=ac.currentTime+i*.15;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09,t+.03);g.gain.exponentialRampToValueAtTime(.001,t+1.1);o.start(t);o.stop(t+1.2);if(i===3)o.onended=()=>{if(audioContext===ac)audioEnded();};});
    // 声音来源在播放器标明，回听时不再弹出技术说明。
  }
  if(['detail','replay'].includes(state.page))render();
}
function nameSound(memory,isNew=false){
  if(!memory)return;
  pendingSoundName={memory,isNew,wasPaused:state.paused};
  if(state.page==='walk'){if(!state.walk?.paired)pauseWalking();}
  else{resumeReplay=false;stopAudio();state.replay.playing=false;}
  openSheet(`<h2>${isNew?'이 소리의 이름을 지어 주세요':'소리 이름 수정'}</h2><p>무슨 소리였는지 적거나 기본 이름으로 남겨도 좋아요.</p><input id="sound-name" class="input" aria-label="녹음 이름" maxlength="32" value="${esc(isNew?'':memory.name)}" placeholder="예: 길가의 바람">${primary('이름 저장','save-sound-name')}<button class="secondary" data-action="skip-sound-name">${isNew?'나중에 하기':'취소'}</button>`,{locked:true});
}
function finishSoundName(save){
  if(!pendingSoundName)return;
  const {memory,wasPaused}=pendingSoundName;
  if(save){const value=$('sound-name').value.trim();if(value)memory.name=value;}
  pendingSoundName=null;closeSheet();if(state.page==='walk'&&!state.walk?.paired){if(wasPaused)pauseWalking();else resumeWalking();}
  if(memory.pendingUpload)uploadMemory(memory);else if(memory.id&&save)renameSharedMemory(memory).catch(e=>toast(e.message));
  render();toast(save?'소리 이름을 저장했어요.':'기본 이름으로 저장했어요. 추억 보기에서 바꿀 수 있어요.');
}
function showSounds(){const w=currentWalk();openSheet(`<h2>길 위의 작은 메아리</h2><p>${w.memories.length} 개의 소리 · 다시 듣기 · 이름 변경 · 삭제</p><div class="sound-list">${w.memories.map((m,i)=>`<div class="sound-row"><button data-action="sheet-play-memory" data-index="${i}">${esc(m.name)} · ${clock(m.duration)}</button><button data-action="rename-sound" data-index="${i}">이름 짓기</button><button data-action="delete-sound" data-index="${i}" aria-label="${esc(m.name)} 삭제">삭제</button></div>`).join('')||'<p>이번 산책에는 아직 녹음이 없어요.</p>'}</div>`);}

// 所有按钮集中在这里，方便初学者找到一个按钮会做什么。
document.addEventListener('click',event=>{
  const b=event.target.closest('[data-action]');if(!b||b.disabled)return;const a=b.dataset.action,index=Number(b.dataset.index);
  if(a==='add-friend'){showFriendInvite();return;}
  if(a==='copy-invite'){copyFriendInvite();return;}
  if(a==='accept-friend'){acceptFriendInvite();return;}
  if(a==='dismiss-invite'){dismissFriendInvite();return;}
  if(a==='edit-profile'){editProfile();return;}
  if(a==='choose-avatar'){profileAvatar=b.dataset.avatar;document.querySelectorAll('[data-action="choose-avatar"]').forEach(el=>{const active=el.dataset.avatar===profileAvatar;el.classList.toggle('chosen',active);el.setAttribute('aria-pressed',active);});return;}
  if(a==='save-profile'){saveProfile();return;}
  if(['select-friend','scroll-friend'].includes(a)){selectFriend(index);return;}
  if(a==='zoom-in'||a==='zoom-out'||a==='zoom-reset'){seaZoom(a);return;}
  if(a==='home'){go('home');return;}
  if(a==='overview'){go('overview');return;}
  if(a==='select-island'){if(layoutEditing)return;if(!currentList()[index])return;state.selected=index;selectedIslandByFriend[currentFriend().id]=index;render();return;}
  if(a==='detail'){resumeReplay=false;const w=currentWalk();if(w?.archiveId&&!w.remoteLoaded){b.disabled=true;loadArchivedWalk(w).then(()=>go('detail')).catch(e=>{b.disabled=false;toast(e.message);});}else go('detail');return;}
  if(a==='prepare'){state.ready=false;go('prepare');return;}
  if(['create-room','join-room','leave-room','pair-ready','pair-start','pair-resume'].includes(a)){pairAction(a);return;}
  if(a==='retry-place'){lookupPlace();return;}
  if(a==='place-consent'){placeConsent=true;try{localStorage.setItem('between-steps-place-consent','true');}catch{}closeSheet();lookupPlace();return;}
  if(a==='permissions-all'){permissionsSheet();return;}
  if(a==='enable-all-permissions'){enableAllPermissions();return;}
  if(a==='enable-gps'){gpsOptions();return;}
  if(a==='gps-name-enable'||a==='gps-only-enable'){placeConsent=a==='gps-name-enable';try{localStorage.setItem('between-steps-place-consent',String(placeConsent));}catch{}closeSheet();gpsMode='real';GPS.start();return;}
  if(a==='solo-start'){if(paired())return;gpsMode='real';startWalk();return;}
  if(a==='demo-start'){gpsMode='demo';stepMode='demo';GPS.stop();startWalk();return;}
  if(a==='retry-upload'){state.walk.memories.filter(m=>m.pendingUpload).forEach(uploadMemory);return;}
  if(a==='invite'){openSheet(`<h2>동행 연결 체험</h2><p>다음 버튼으로 동행 체험을 시작할 수 있어요.</p>${primary('친구와 함께하는 산책 체험','ready')}`);return;}
  if(a==='ready'){state.ready=true;closeSheet();render();return;}
  if(a==='motion-options'){sensorSheet();return;}
  if(a==='enable-motion'){b.disabled=true;MotionSensor.enable().then(ok=>{if(ok)stepMode='real';render();if($('sheet').open)sensorSheet();});return;}
  if(a==='demo-motion'){stepMode='demo';MotionSensor.stop();closeSheet();render();return;}
  if(a==='start'){if(state.ready)startWalk();return;}
  if(a==='voice-options'){voiceOptions();return;}
  if(a==='voice-enable'||a==='voice-manual-enable'){voiceOptIn=true;closeSheet();if(state.page==='prepare')VoiceMemory.authorize().then(ok=>{voiceOptIn=ok;updateVoiceUI();if(!ok)toast(VoiceMemory.snapshot().status);});else if(state.page==='walk'&&!state.paused)VoiceMemory.start();return;}
  if(a==='voice-disable'){voiceOptIn=false;VoiceMemory.stop();updateVoiceUI();closeSheet();return;}
  if(a==='capture-past'){if(!VoiceMemory.capture())toast(VoiceMemory.snapshot().status);return;}
  if(a==='delete-sound'){confirmDeleteSound(index);return;}
  if(a==='confirm-delete-sound'){deleteSound(index,b);return;}
  if(a==='pause'){pauseWalking();openSheet(`<h2>잠시 쉬어 가도 괜찮아요</h2><p>경로 기록과 걸음 감지를 멈췄어요. 준비되면 다시 함께 걸어요.</p>${primary('산책 계속하기','resume')}<button class="secondary" data-action="finish">산책 마치기</button>`,{locked:true});return;}
  if(a==='resume'){if(state.walk?.paired){showPairPause();return;}resumeWalking();closeSheet();return;}
  if(a==='finish'){finishWalk();return;}
  if(a==='save-walk'){saveWalk();return;}
  if(a==='discard-walk'){
    if(state.walk?.paired){RoomClient.send('finish',{discard:true}).catch(e=>toast(e.message));return;}
    GPS.stop();MotionSensor.stop();
    for(const m of state.walk.memories)if(m.url)URL.revokeObjectURL(m.url);
    state.walk=null;state.paused=false;closeSheet();go('overview');toast('이번 산책은 저장하지 않았어요.');return;
  }
  if(a==='choose-layer'){stopAudio();state.selected=index;state.selectedMemory=-1;render();return;}
  if(a==='edit-layout'){layoutEditing=true;layoutDraft={};document.querySelectorAll('[data-group-id]').forEach(b=>{layoutDraft[b.dataset.groupId]={x:parseFloat(b.style.left),y:parseFloat(b.style.top)};});render();return;}
  if(a==='cancel-layout'){layoutEditing=false;layoutDraft={};render();return;}
  if(a==='reset-layout'){layoutDraft={};const list=currentList(),groups=IslandIdentity.groups(list),positions=IslandView.locations(groups.map(g=>list[g.base]));groups.forEach((g,i)=>layoutDraft[g.id]={x:positions[i].x,y:positions[i].y});render();return;}
  if(a==='save-layout'){try{const next={...manualLayouts,[currentFriend().id]:layoutDraft};localStorage.setItem('between-steps-island-layouts-v2',JSON.stringify(next));manualLayouts=next;layoutEditing=false;render();}catch{toast('배치를 저장하지 못했어요. 저장 공간을 확인해 주세요');}return;}
  if(a==='close-sound'){if(state.page==='replay'){continueReplay();return;}stopAudio();SoundFireworks.clear();state.selectedMemory=-1;render();return;}

  if(['island-zoom-in','island-zoom-out','island-zoom-reset'].includes(a)){changeIslandZoom(a);return;}
  if(a==='replay'){go('replay');state.replay={progress:0,speed:2,playing:true};currentWalk().memories.forEach(m=>m.replayed=false);render();return;}
  if(a==='toggle-replay'){if(state.playingMemory>=0){resumeReplay=false;stopAudio();}if(state.replay.progress>=1){state.replay.progress=0;currentWalk().memories.forEach(m=>m.replayed=false);}state.replay.playing=!state.replay.playing;render();return;}
  if(a==='speed'){state.replay.speed=Number(b.dataset.speed);render();return;}
  if(a==='play-memory'){playMemory(index);return;}
  if(a==='sheet-play-memory'){closeSheet();playMemory(index);return;}
  if(a==='sound-list'){showSounds();return;}
  if(a==='rename-sound'){nameSound(currentWalk().memories[index]);return;}
  if(a==='save-sound-name'){finishSoundName(true);return;}
  if(a==='skip-sound-name'){finishSoundName(false);return;}

  if(a==='close-sheet'){closeSheet();return;}
  if(a==='friend-help'){openSheet('<h2>함께 걷는 친구</h2><p>카드를 좌우로 넘겨 친구를 선택해 주세요. 친구 추가에서 초대 링크를 보낼 수 있어요.</p>'+primary('알겠어요','close-sheet'));return;}
});
document.addEventListener('input',e=>{
  if(e.target.id==='timeline'){
    stopAudio();resumeReplay=false;state.replay.progress=Number(e.target.value)/1000;
    currentWalk().memories.forEach(m=>m.replayed=m.position<=state.replay.progress*currentWalk().progress);
    lastTerrainTick=-1;
  }
});

$('screen').addEventListener('click',e=>{
  if(e.target.id!=='terrain'||!['detail','replay'].includes(state.page)||e.target.suppressIslandClick)return;
  const r=e.target.getBoundingClientRect(),screenPoint=Terrain.canvasPoint(e.target,e.clientX-r.left,e.clientY-r.top),sx=screenPoint.x,sy=screenPoint.y;
  const w=currentWalk(),visible=visibleProgress(w),routeData=routeFor(w)||Terrain.route,shape=w.gpsMode==='real'?Terrain.outline(1,w.seed,routeData):state.page==='replay'?Terrain.outline(visible,w.seed,routeData):w.geometry;
  const {x,y}=w.gpsMode==='real'?Terrain.worldPoint({x:sx,y:sy},shape):{x:sx,y:sy};
  let index=-1;
  if(state.view==='map')index=w.memories.findIndex(m=>{const p=m.worldPosition||Terrain.at(m.position);return m.position<=visible&&Math.hypot(x-p.x,y-p.y)<23;});
  else{
    const decoration=Terrain.placements(shape,w.seed,w.memories,routeData).find(p=>w.memories[p.memoryIndex].position<=visible&&x>=p.x-p.w/2-7&&x<=p.x+p.w/2+7&&y>=p.y-p.h-7&&y<=p.y+7);
    if(decoration)index=decoration.memoryIndex;
  }
  if(index>=0)openMemory(index);else if(state.page==='replay'&&state.replay.focusMemory>=0)continueReplay();
});

$('sheet').addEventListener('cancel',e=>{if(!Profile.get()||state.paused||pendingSoundName||recorder?.state==='recording')e.preventDefault();});
function frame(now){
  if(['detail','replay'].includes(state.page)&&!currentWalk())go('overview');
  const dt=Math.min((now-lastFrame)/1000,.1)||0;lastFrame=now;
  if(state.page==='walk'&&!state.paused){
    const w=state.walk;if(!w.paired)w.duration+=dt;
    if(w.paired){
      const r=RoomClient.snapshot().room,other=r.people.find(p=>p.id!==myPerson()?.id);
      if($('step-hint'))$('step-hint').textContent=RoomClient.snapshot().lost?'연결이 불안정해요 · 다시 연결 중':!GPS.snapshot().usable?'정확한 위치를 기다려요 · 경로 기록 대기':MotionSensor.snapshot().stale?'동작 데이터를 기다려요 · 물결 대기':`나 ${Math.round(MotionSensor.snapshot().cadence)} · 동행자 ${Math.round(other?.cadence||0)} 걸음/분`;
    }else if(w.motionMode==='real'){
      const sensor=MotionSensor.snapshot();w.steps=sensor.count;if(w.gpsMode!=='real')w.progress=Math.min(1,w.steps/240);
      w.phaseA+=sensor.cadence/60*dt;
      if(!w.stepFrames.length||w.duration-w.stepFrames.at(-1).time>=.5)w.stepFrames.push({time:w.duration,phaseA:w.phaseA,phaseB:w.duration*1.47+.45,cadenceA:sensor.cadence/60,cadenceB:1.47});
      if($('step-hint'))$('step-hint').textContent=sensor.stale?'센서 응답이 없어요 · 페이지를 열어 두세요':`${Math.round(sensor.cadence)} 걸음/분 · ${w.memories.length} 개의 소리`;
    }else if(w.gpsMode!=='real')w.progress=Math.min(1,w.progress+dt/90);
    if(w.gpsMode!=='real')w.distance=w.progress*1.48;
    $('walk-time').textContent=clock(w.duration);$('walk-distance').textContent=w.distance.toFixed(2);$('walk-steps').textContent=(w.motionMode==='real'?w.steps:Math.floor(w.progress*3600)).toLocaleString();
    if(w.gpsMode!=='real'&&w.motionMode!=='real'&&w.progress>=1&&!openingMic&&recorder?.state!=='recording'&&!pendingSoundName)finishWalk();
  }
  if(state.page==='replay'){
    const w=currentWalk(),r=state.replay;
    if(r.playing){r.progress=Math.min(1,r.progress+dt*r.speed/32);for(let i=0;i<w.memories.length;i++){const m=w.memories[i];if(!m.replayed&&(w.gpsMode==='real'?(m.elapsed||0)<=r.progress*w.duration:m.position<=r.progress*w.progress)){m.replayed=true;playMemory(i,true);break;}}if(r.progress>=1)r.playing=false;}
    if($('timeline')){$('timeline').value=Math.round(r.progress*1000);$('replay-time').textContent=clock(r.progress*w.duration);$('replay-status').textContent=state.playingMemory>=0?'그때의 소리를 듣는 중':r.progress>=1?'재생 완료':r.playing?'재생 중':'일시 정지됨';$('toggle-replay').textContent=r.playing?'Ⅱ':'▶';}
  }
  const c=$('terrain');if(c){
    const walk=state.page==='walk'?state.walk:currentWalk(),p=visibleProgress(walk);
    // 静态画面只在进度变化时重画；散步时保留波浪动画。
    const tick=Math.floor(now/(state.page==='walk'?50:100));
    if(tick!==lastTerrainTick){fitIslandCamera(c,walk,p);Terrain.draw(c,p,state.page==='walk'?walk.duration:state.page==='replay'?state.replay.progress*walk.duration:now/1000,{selectedMemory:state.playingMemory>=0?state.playingMemory:state.selectedMemory,map:state.view==='map',walking:state.page==='walk'&&!state.paused,memories:visibleMemories(walk),seed:walk.seed,routeData:routeFor(walk),steps:waveSteps(walk),geometry:state.page!=='walk'&&state.page!=='replay'?walk.geometry:null});lastTerrainTick=tick;}
  }
  if(state.page==='walk'&&document.querySelector('.walk-location'))document.querySelector('.walk-location').textContent=IslandView.label(state.walk);
  if(state.page==='walk'&&$('pair-extra'))$('pair-extra').innerHTML=state.walk.memories.some(m=>m.pendingUpload)&&!uploading?'<button data-action="retry-upload">소리 동기화 재시도</button>':'';
  if(audioElement&&$('sound-progress'))$('sound-progress').style.width=`${audioElement.currentTime/(audioElement.duration||1)*100}%`;
  SoundFireworks.draw(now);
  requestAnimationFrame(frame);
}
window.addEventListener('pagehide',()=>{GPS.stop();if(stream)stream.getTracks().forEach(t=>t.stop());clearInterval(recordTimer);stopAudio();});
// ---------- GPS 与两人同行 ----------
let gpsMode='demo',pairApplying=false,pairBusy=false,pairSentAt=0,pairSending=false,uploading=0,lastPairStatus='',lastPairError=0,reconnectNeedsPause=false,connectionFailureSince=0;
const gpsLabels={idle:'아직 꺼져 있어요',waiting:'위치를 확인하는 중…',ready:'위치 확인 완료',weak:'정확도가 낮아요. 야외로 이동해 주세요',insecure:'HTTPS가 필요해요',unsupported:'지원하지 않는 브라우저예요',denied:'위치 권한이 필요해요',timeout:'위치 확인 시간이 초과됐어요. 다시 시도해 주세요',unavailable:'지금은 위치를 확인할 수 없어요',background:'백그라운드 전환으로 위치 기록 중지'};
const paired=()=>!!RoomClient.snapshot().session;
const myPerson=()=>RoomClient.snapshot().room?.people.find(p=>p.id===RoomClient.snapshot().session?.personId);
const amHost=()=>RoomClient.snapshot().room?.hostId===RoomClient.snapshot().session?.personId;
function gpsText(){const s=GPS.snapshot();return (gpsLabels[s.status]||'아직 꺼져 있어요')+(s.fix?` · ±${Math.round(s.fix.accuracy)}m`:'');}
function routeFor(w){if(w.demoRoute)return w.demoRoute;if(w.gpsMode!=='real')return null;const time=state.page==='replay'?state.replay.progress*w.duration:Infinity;return Geo.route((w.track||[]).filter(p=>p.elapsed<=time));}
function visibleProgress(w){return w.gpsMode==='real'?1:state.page==='replay'?state.replay.progress*w.progress:w.progress;}
function visibleMemories(w){return w.memories.map(m=>w.gpsMode==='real'&&state.page==='replay'&&(m.elapsed||0)>state.replay.progress*w.duration?{...m,position:2}:m);}
function rememberGPS(m,w,index=null){if(w.gpsMode!=='real')return;const i=index??Math.max(0,w.track.length-1);m.trackIndex=i;m.location=w.track[i]||null;m.elapsed??=w.duration;m.position=0;const route=Geo.route(w.track.slice(0,i+1));m.worldPosition=route.at(-1);m.birthGeometry=Terrain.outline(1,w.seed,route);}
function prepareMarkup(){
  const {room,lost}=RoomClient.snapshot(),me=myPerson(),other=room?.people.find(p=>p.id!==me?.id),companion=other?.name||currentFriend().name;
  return nav(`${withCompanion(companion)} 함께 출발해요`,room?'서로를 기다리며 함께 출발해요':'방을 만들거나 친구의 방 코드를 입력해 주세요','overview')+`<div class="prepare-content"><div class="pair-card"><span class="eyebrow">WALK TOGETHER</span><h2>${esc(withCompanion(companion))} 함께</h2>${room?`<p class="room-code-label">방 코드: ${room.code}</p>`:''}${room?`<div class="pair-profile-avatars">${room.people.map(p=>`<span class="avatar avatar-symbol" role="img" aria-label="${esc(p.name)}의 프로필 이미지">${esc(p.avatar||'🌿')}</span>`).join('')}</div><p>${room.people.map(p=>`${p.id===me?.id?'나 ('+esc(p.name)+'）':esc(p.name)} · ${p.online?'연결됨':'연결 끊김'} · ${p.ready?'준비 완료':'준비 전'}`).join('<br>')}</p><p>${lost?'다시 연결하는 중…':other?'두 사람이 연결됐어요. 각자 권한을 허용하고 준비해 주세요.':'옆의 친구에게 방 코드를 알려 주세요.'}</p><button class="secondary" data-action="leave-room">방 나가기</button>`:`<p>${esc(withCompanion(companion))} 연결하고 함께 출발해요.</p>${primary('함께 걸을 방 만들기','create-room')}<div class="join-row"><input class="input" id="room-code" maxlength="6" autocomplete="off" placeholder="6자리 방 코드" aria-label="방 코드"><button class="motion-mode" data-action="join-room">참여하기</button></div><p>위치와 걸음, 소리는 동행자와만 공유해요.</p>`}</div><div class="permissions"><button class="permissions-all" data-action="permissions-all" ${permissionsBusy?'disabled':''}>${permissionsBusy?'권한 확인 중…':'위치·걸음·마이크 한 번에 켜기'}</button><div class="permission-row"><strong>현재 위치</strong><button class="motion-mode" id="gps-mode" data-action="enable-gps">${gpsMode==='real'?gpsText():'GPS 켜기'}</button></div><div class="permission-row"><strong>걸음 감지</strong><button class="motion-mode" id="motion-mode" data-action="motion-options">${stepMode==='real'?motionStatus():'걸음 감지 켜기'}</button></div><div class="permission-row"><strong>기억 저장</strong><button class="motion-mode" id="prepare-voice" data-action="voice-options">${voiceOptIn?'마이크 준비 완료':'마이크 켜기'}</button></div></div></div><div class="prepare-footer">${room?`${primary(me?.ready?'준비 완료 · 친구를 기다려요':'준비됐어요','pair-ready')}${amHost()?primary('함께 출발하기','pair-start'): '<p class="prepare-note">둘 다 준비되면 방을 만든 사람이 시작해 주세요.</p>'}`:`${primary('혼자 산책하기','solo-start')}<button class="secondary" data-action="demo-start">산책 미리보기</button>`}</div>`;
}
function updateSensors(){
  if($('gps-mode'))$('gps-mode').textContent=gpsText();
  const sensor=MotionSensor.snapshot();
  if($('motion-mode'))$('motion-mode').textContent=stepMode==='real'?motionStatus():'걸음 감지 켜기';
  const me=myPerson();
  if(paired()&&me?.ready&&(!GPS.snapshot().usable||sensor.stale))RoomClient.send('ready',{ready:false}).catch(()=>{});
}
GPS.onChange(data=>{
  updateSensors();
  if(state.page==='walk'&&!state.paused&&state.walk?.gpsMode==='real'){
    if(data.status==='denied'||data.status==='background'){pauseWalking(data.status==='denied'?'위치 권한이 꺼져 일시 정지했어요':'백그라운드로 전환되어 일시 정지했어요');if(paired())showPairPause();else openSheet(`<h2>위치 기록이 일시 정지됐어요</h2><p>페이지로 돌아와 위치를 허용한 뒤 계속해 주세요.</p>${primary('산책 계속하기','resume')}`,{locked:true});}
    if(!paired()&&data.usable){const w=state.walk,last=w.track.at(-1);if(w.track.length<5000&&Geo.accept(last,data.fix)){if(last&&!w.segmentStart)w.distance+=Geo.distance(last,data.fix)/1000;w.track.push({...data.fix,elapsed:w.duration});w.segmentStart=false;ensurePlace(w);}}
  }
});
function showPairPause(){if(pendingSoundName||uploading||openingMic||recorder?.state==='recording')return;const r=RoomClient.snapshot().room;if(!r||r.status!=='paused')return;openSheet(`<h2>함께하는 산책이 잠시 멈췄어요</h2><p>${esc(r.reason||'잠시 쉬고 준비되면 계속해요.')}</p><p>각자 준비를 누른 뒤 방을 만든 사람이 계속해 주세요.</p><button class="secondary" data-action="enable-gps">위치 다시 켜기</button><button class="secondary" data-action="motion-options">걸음 감지 확인</button>${primary(myPerson()?.ready?'준비됐어요':'계속할 준비 완료','pair-ready')}${amHost()?primary('함께 계속 걷기','pair-resume'):''}<button class="secondary" data-action="finish">산책 마치기</button>`,{locked:true});}
function newWalk(pairRoom=null){return {friendId:currentFriend().id,id:pairRoom?'room-'+pairRoom.code+'-'+pairRoom.startedAt:'walk-'+Date.now(),name:pairRoom?.name||'아직 이름 없는 섬',place:gpsMode==='real'?'함께 걸은 길':'서울 · 서울숲',date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date()).replaceAll('-','.'),duration:0,distance:0,progress:gpsMode==='real'?1:0,memories:[],demo:false,motionMode:stepMode,gpsMode,steps:0,phaseA:0,stepFrames:[],track:[],paired:!!pairRoom};}
RoomClient.onChange(room=>{
  connectionFailureSince=0;
  if(reconnectNeedsPause&&room?.status==='walking'){reconnectNeedsPause=false;RoomClient.send('pause').catch(()=>{});return;}
  if(!room){lastPairStatus='';if(state.walk?.paired){MotionSensor.stop();GPS.stop();state.walk=null;state.paused=false;closeSheet();go('overview');toast('방이 종료되었거나 서비스가 업데이트됐어요. 새 방을 만들어 주세요.');}else if(state.page==='prepare')render();return;}
  const roomFriendIndex=syncRoomFriend(room);
  if(room.status==='lobby'){if(state.page==='prepare')refreshLobby(room);return;}
  if(room.status==='discarded'){
    VoiceMemory.stop();MotionSensor.stop();GPS.stop();state.walk=null;closeSheet();RoomClient.leave().catch(()=>{});go('overview');toast('방을 만든 사람이 저장하지 않고 산책을 마쳤어요.');return;
  }
  if(!state.walk||!state.walk.paired){
    if(Number.isInteger(roomFriendIndex))chooseFriend(roomFriendIndex);
    gpsMode='real';stepMode='real';state.walk=newWalk(room);state.walk.seed=seedFrom(state.walk.id);state.page='walk';state.paused=true;MotionSensor.start();
    // 刷新恢复的设备必须重新获得传感器数据，不能假装仍在正常同行。
    if(!MotionSensor.snapshot().hasData||['idle','denied','insecure','unsupported','background'].includes(GPS.snapshot().status))RoomClient.send('pause',{reason:'산책에 다시 들어왔어요. 위치와 동작 권한을 확인한 뒤 계속해 주세요'}).catch(()=>{});
    render();
  }
  const w=state.walk;w.roomCredentials={...RoomClient.snapshot().session};w.duration=room.duration;w.distance=room.distance/1000;w.track=room.track;ensurePlace(w);w.stepFrames=room.frames;w.steps=room.people.reduce((sum,p)=>sum+p.steps,0);
  const old=new Map(w.memories.filter(m=>m.id).map(m=>[m.id,m]));
  w.memories=room.memories.map(m=>{let item=old.get(m.id);if(item){item.name=m.name;return item;}item={...m,url:null,position:0};rememberGPS(item,w,m.trackIndex);return item;}).concat(w.memories.filter(m=>m.pendingUpload));
  if(room.status!=='walking')VoiceMemory.stop('산책이 멈춰 음성 기록을 종료했어요');
  const changed=lastPairStatus!==room.status;lastPairStatus=room.status;
  pairApplying=true;
  if(room.status==='walking'){
    if(state.paused){state.paused=false;if(voiceOptIn)VoiceMemory.start();acquireWakeLock();MotionSensor.resume();GPS.ensure();if(!pendingSoundName&&!openingMic&&recorder?.state!=='recording')closeSheet();}
  }else if(room.status==='paused'){state.paused=true;MotionSensor.pause();if(changed)GPS.stop();if(changed)showPairPause();}
  else if(room.status==='finished'){
    MotionSensor.stop();GPS.stop();w.name=room.name;w.savedAt=Date.now();if(room.archiveId){w.archiveId=room.archiveId;w.id='archive-'+room.archiveId;w.remoteLoaded=true;}w.geometry=Terrain.outline(1,w.seed,Geo.route(w.track));
    const ownerId=w.friendId||currentFriend().id,list=journals[ownerId]??=[];if(!list.some(x=>x.id===w.id))list.push(w);chooseFriend(friends.findIndex(f=>f.id===ownerId));state.selected=list.findIndex(x=>x.id===w.id);selectedIslandByFriend[ownerId]=state.selected;state.walk=null;closeSheet();
    RoomClient.leave().catch(()=>{});go('overview');toast(w.archiveId?'서버에 저장했어요. 테스트 서버 초기화 시 사라질 수 있어요.':'현재 페이지에 저장했어요.');
  }
  pairApplying=false;
});
RoomClient.onError(error=>{
  if(state.page==='walk'&&state.walk?.paired){connectionFailureSince||=Date.now();if(Date.now()-lastPairError>10000){lastPairError=Date.now();toast('연결이 불안정해 다시 연결하고 있어요. 연결이 없는 동안 경로는 추가하지 않아요.');}}
  else if(state.page==='prepare'&&Date.now()-lastPairError>10000){lastPairError=Date.now();toast(error.message);}
});
async function pairAction(action){
  if(permissionsBusy&&['pair-ready','pair-start','pair-resume'].includes(action)){toast('권한 확인을 마친 뒤 출발해 주세요');return;}
  if(!Profile.get()&&['create-room','join-room'].includes(action)){editProfile();return;}
  if(pairBusy)return;pairBusy=true;
  try{
    if(action==='create-room'||action==='join-room'){
      await Social.sync();const name=Profile.get()?.name||'동행자',code=$('room-code')?.value.trim().toUpperCase();
      if(action==='join-room'&&!/^[A-F0-9]{6}$/.test(code||''))throw new Error('6자리 방 코드를 입력해 주세요');
      await RoomClient.connect(action==='create-room'?'create':'join',name,code,state.friend);
    }else if(action==='leave-room'){await RoomClient.leave();render();}
    else if(action==='pair-ready'){
      if(state.page==='walk')MotionSensor.monitor();const sensor=MotionSensor.snapshot();if(!GPS.snapshot().usable){gpsMode='real';GPS.start();throw new Error('위치를 확인 중이에요. 위치가 준비되면 준비 버튼을 눌러 주세요.');}
      if(stepMode!=='real'||sensor.stale){sensorSheet();throw new Error('걸음 감지를 켜고 센서가 준비될 때까지 기다려 주세요.');}
      await RoomClient.send('ready',{ready:true,gpsReady:true,motionReady:true});if(state.page==='walk')showPairPause();
    }else if(action==='pair-start'||action==='pair-resume')await RoomClient.send(action==='pair-start'?'start':'resume');
  }catch(e){toast(e.message);}finally{pairBusy=false;}
}
async function uploadMemory(m){
  if(!m.blob||!paired())return;uploading++;
  try{
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(m.blob);});
    const blob=m.blob;await RoomClient.send('memory',{name:m.name,duration:m.duration,trackIndex:m.trackIndex,elapsed:m.elapsed,type:blob.type,data});
    m.pendingUpload=false;m.blob=null;if(m.url)URL.revokeObjectURL(m.url);
    if(state.walk){state.walk.memories=state.walk.memories.filter(x=>x!==m);render();}
  }catch(e){m.pendingUpload=true;toast('소리가 동기화되지 않아 이 기기에 남아 있어요. 소리 동기화 재시도를 눌러 주세요.');}
  finally{uploading--;if(state.paused&&state.page==='walk')showPairPause();}
}
async function renameSharedMemory(m){
  const w=currentWalk();if(w.archiveId){await ArchiveClient.rename(w.archiveId,m.id,m.name);return;}
  const credentials=currentWalk().roomCredentials;
  const response=await fetch(`/api/rooms/${credentials.code}/rename-memory`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credentials.token},body:JSON.stringify({id:m.id,name:m.name})});
  if(!response.ok)throw new Error('이름을 동기화하지 못했어요. 방이 만료됐을 수 있어요');
}
async function sharedAudio(m){
  if(m.url||!m.id)return;
  const w=currentWalk();if(w.archiveId){m.url=URL.createObjectURL(await ArchiveClient.audio(w.archiveId,m.id));return;}
  const {session}=RoomClient.snapshot();const credentials=state.walk?.roomCredentials||currentWalk()?.roomCredentials||session;
  if(!credentials)throw new Error('방 접근 정보가 없어요. 원래 페이지에서 들어 주세요');
  const response=await fetch(`/api/rooms/${credentials.code}/audio/${m.id}`,{headers:{Authorization:'Bearer '+credentials.token}});if(!response.ok)throw new Error('녹음이 만료됐거나 지금 불러올 수 없어요');m.url=URL.createObjectURL(await response.blob());
}
let pairTelemetryTimer=setInterval(async()=>{
  if(!paired()||!state.walk?.paired||document.hidden||pairSending)return;
  const sensor=MotionSensor.snapshot(),gps=GPS.snapshot();
  // 缺少新定位不等于用户일시 정지；只发送可用定位，过期步频按 0 处理。
  if(!state.paused&&$('step-hint')&&(sensor.stale||!gps.usable))$('step-hint').textContent=!gps.usable?'정확한 위치를 기다려요 · 경로 기록 대기':'동작 데이터를 기다려요 · 물결 대기';
  pairSending=true;
  try{await RoomClient.send('telemetry',{steps:sensor.count,cadence:sensor.cadence,gps:gps.usable?gps.fix:null,recording:openingMic||recorder?.state==='recording'||!!pendingSoundName||uploading>0});}catch(e){connectionFailureSince||=Date.now();if(Date.now()-lastPairError>10000){lastPairError=Date.now();toast('데이터를 보내지 못했어요. 다시 연결 중이에요.');}}finally{pairSending=false;}
},1000);
RoomClient.start();

render();if(!Profile.get())editProfile();else startSocial();requestAnimationFrame(frame);

// ---------- 本机个人资料 ----------
var profileAvatar;
function editProfile(){
  const p=Profile.get();profileAvatar=p?.avatar||Profile.avatars[0];
  openSheet(`<h2>${p?'내 프로필':'먼저 당신을 알려 주세요'}</h2><p>한 번 설정하면 이 휴대폰이 기억해요. 산책을 함께할 친구에게 닉네임과 프로필 이미지가 보여요.</p><label for="profile-name">닉네임</label><input id="profile-name" class="input" maxlength="20" autocomplete="nickname" placeholder="내 닉네임" value="${esc(p?.name||'')}"><p>프로필 이미지 선택</p><div class="avatar-options">${Profile.avatars.map(a=>`<button class="avatar-option ${a===profileAvatar?'chosen':''}" data-action="choose-avatar" data-avatar="${a}" aria-label="프로필 이미지 선택 ${a}" aria-pressed="${a===profileAvatar}">${a}</button>`).join('')}</div>${primary(p?'프로필 저장':'저장하고 시작하기','save-profile')}${p?'<button class="secondary" data-action="close-sheet">취소</button>':''}`,{locked:!p});
}
async function saveProfile(){
  try{const p=Profile.save($('profile-name').value,profileAvatar);closeSheet();render();startSocial();if(paired())try{await RoomClient.send('profile',{name:p.name,avatar:p.avatar});}catch{toast('프로필을 이 기기에 저장했어요. 연결이 복구되면 다시 저장해 동기화해 주세요.');}}catch(e){toast(e.message);}
}
function syncRoomFriend(room){
  const me=RoomClient.snapshot().session?.personId,peer=room.people.find(p=>p.id!==me);if(!peer)return;
  const id='person-'+(peer.profileId||peer.id);let index=friends.findIndex(f=>f.id===id);
  if(index<0){index=friends.length;friends.push({id,name:peer.name,avatar:peer.avatar||'🌿',color:'',real:true});journals[id]=[];}
  else{friends[index].name=peer.name;friends[index].avatar=peer.avatar||'🌿';}
  RoomClient.setFriend(index);return index;
}

// ---------- 초대 링크添加好友 ----------
var pendingFriendInvite,friendInviteURL,socialRefreshing=false,socialStarted=false;
function installFriend(p){
  const id='person-'+p.id;let index=friends.findIndex(f=>f.id===id);
  if(index<0){index=friends.length;friends.push({id,name:p.name,avatar:p.avatar,color:'',real:true});journals[id]=[];}else{friends[index].name=p.name;friends[index].avatar=p.avatar;}
  return index;
}
async function refreshFriends(){
  if(socialRefreshing||!Profile.get())return;socialRefreshing=true;
  try{const before=JSON.stringify(friends);const result=await Social.list();result.friends.forEach(installFriend);if(state.page==='home'&&JSON.stringify(friends)!==before)render();}
  catch(e){if(!socialStarted)toast('친구 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');}
  finally{socialRefreshing=false;}
}
async function startSocial(){
  try{await Social.sync();await refreshFriends();await refreshArchivedWalks();socialStarted=true;
    const code=new URL(location.href).searchParams.get('invite');
    if(code&&pendingFriendInvite!==code){pendingFriendInvite=code;await showIncomingInvite(code);}
  }catch(e){toast(e.name==='AbortError'?'서버가 시작되는 중이거나 응답이 늦어요. 잠시 후 친구 추가를 다시 눌러 주세요.':(e.message||'친구 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'));}
}
async function showFriendInvite(){
  if(!Profile.get()){editProfile();return;}
  openSheet('<h2>친구 추가</h2><p>초대 링크를 만드는 중…</p>');
  try{const invitation=await Social.invite();const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('invite',invitation.code);friendInviteURL=url.toString();
    openSheet(`<h2>함께 걸을 친구 초대하기</h2><p>친구에게 링크를 보내 주세요. 수락하면 서로의 친구 목록에 추가돼요. 링크는 7일 동안 유효하며 한 명만 수락할 수 있어요.</p><label for="friend-invite-url">초대 링크</label><input class="input" id="friend-invite-url" readonly value="${esc(friendInviteURL)}">${primary('초대 링크 복사','copy-invite')}<p id="invite-copy-status" role="status"></p>`);
  }catch(e){openSheet(`<h2>링크를 만들지 못했어요</h2><p>${esc(e.message)}</p>${primary('다시 시도','add-friend')}`);}
}
async function copyFriendInvite(){
  try{await navigator.clipboard.writeText(friendInviteURL);$('invite-copy-status').textContent='복사했어요. 친구에게 보내 주세요.';}
  catch{const input=$('friend-invite-url');input.focus();input.select();$('invite-copy-status').textContent='위의 링크 전체를 길게 눌러 복사해 주세요.';}
}
async function showIncomingInvite(code){
  try{const data=await Social.preview(code);openSheet(`<h2>${esc(data.inviter.name)}님이 친구로 초대했어요</h2><div class="invite-person"><span class="avatar avatar-symbol">${esc(data.inviter.avatar)}</span><strong>${esc(data.inviter.name)}</strong></div><p>수락하면 서로의 친구 목록에 추가돼요. 함께 만든 섬을 보고 산책에 초대할 수 있어요.</p>${primary('초대 수락','accept-friend')}<button class="secondary" data-action="dismiss-invite">나중에 하기</button>`,{locked:true});}
  catch(e){openSheet(`<h2>초대를 열 수 없어요</h2><p>${esc(e.message)}</p>${primary('홈으로 돌아가기','dismiss-invite')}`);}
}
async function acceptFriendInvite(){
  const button=document.querySelector('[data-action="accept-friend"]');if(button)button.disabled=true;
  try{const result=await Social.accept(pendingFriendInvite);const index=installFriend(result.friend);dismissFriendInvite();chooseFriend(index);go('home');toast('친구로 추가했어요: '+result.friend.name+'，이제 함께 산책할 수 있어요.');await refreshFriends();}
  catch(e){toast(e.message);if(button)button.disabled=false;}
}
function dismissFriendInvite(){pendingFriendInvite=null;const url=new URL(location.href);url.searchParams.delete('invite');history.replaceState(null,'',url);closeSheet();}
setInterval(()=>{if(!document.hidden)refreshFriends();},5000);

// 房间心跳每秒发生，但只有可见内容变动时才更新页面，避免手指滑动中被重建。
function refreshLobby(room){
  const content=document.querySelector('.prepare-content');
  const key=JSON.stringify({code:room.code,status:room.status,people:room.people.map(p=>({id:p.id,name:p.name,avatar:p.avatar,ready:p.ready,online:p.online}))});
  if(content?.dataset.roomKey===key)return;
  render();const next=document.querySelector('.prepare-content');if(next)next.dataset.roomKey=key;
}

function mapOptions(walk){return {time:state.page==='replay'?state.replay.progress*walk.duration:Infinity,walking:state.page==='walk'&&!state.paused,selectedMemory:state.playingMemory>=0?state.playingMemory:state.selectedMemory,fix:state.page==='walk'?GPS.snapshot().fix:null,onMemory:index=>{if(['detail','replay'].includes(state.page))openMemory(index);}};}

// ---------- 저장된 두 사람의 산책 ----------
var archivesRefreshing=false;
async function refreshArchivedWalks(){
  if(archivesRefreshing||!Profile.get())return;archivesRefreshing=true;
  try{const result=await ArchiveClient.list();let changed=false;
    for(const record of result.walks){const peer=record.members.find(p=>p.id!==Social.id());if(!peer)continue;const index=installFriend(peer),friendId=friends[index].id,list=journals[friendId];const existing=list.find(w=>w.id===record.id);
      if(!existing){list.push({...record,friendId});changed=true;}
      else if(existing.name!==record.name||JSON.stringify(existing.memories.map(m=>[m.id,m.name]))!==JSON.stringify(record.memories.map(m=>[m.id,m.name]))){existing.name=record.name;for(const m of existing.memories.filter(m=>!record.memories.some(x=>x.id===m.id)))if(m.url)URL.revokeObjectURL(m.url);existing.memories=existing.memories.filter(m=>record.memories.some(x=>x.id===m.id));for(const m of existing.memories){const saved=record.memories.find(x=>x.id===m.id);if(saved)m.name=saved.name;}changed=true;}
    }
    for(const record of result.walks){const found=Object.values(journals).flat().find(w=>w.id===record.id);if(found)Object.assign(found,{islandId:record.islandId||found.islandId,routeSignature:record.routeSignature||found.routeSignature,startLocation:record.startLocation||found.startLocation});}
    if(changed&&['home','overview'].includes(state.page))render();
  }catch(e){if(!socialStarted)toast(e.message);}finally{archivesRefreshing=false;}
}
async function loadArchivedWalk(w){const saved=await ArchiveClient.get(w.archiveId);Object.assign(w,saved,{remoteLoaded:true});return w;}
setInterval(()=>{if(!document.hidden)refreshArchivedWalks();},60000);

// 최근 소리 저장: 대화는 로컬 순환 버퍼, 선택한 WAV만 기존 기록/동기화에 전달합니다.
function voiceMarkup(){return `<section class="voice-panel" aria-label="최근 소리 기록"><button class="primary" data-action="capture-past" id="capture-past">기억 저장</button></section>`;}
function updateVoiceUI(){const prep=$('prepare-voice');if(prep)prep.textContent=voiceOptIn?'마이크 준비 완료':'마이크 켜기';const button=$('capture-past');if(button)button.setAttribute('aria-label',VoiceMemory.snapshot().available?'직전 최대 60초 기억 저장':'기억 저장 · 마이크 준비 상태 확인');}
function voiceOptions(){const v=VoiceMemory.snapshot();openSheet(`<h2>버튼으로 기억을 담아요</h2><p>함께 있는 사람의 동의를 받고 마이크를 켜 주세요. 산책 중 “기억 저장” 버튼을 누르면 직전 최대 60초를 저장해요. 선택하지 않은 소리는 자동으로 덮어써요.</p><p>일시 정지·화면 잠금·백그라운드에서는 기록이 멈춰요. 혼자 걷기의 소리는 현재 페이지에만 남아요.</p>${primary((v.enabled||voiceOptIn)?'음성 기록 끄기':'동의하고 마이크 켜기',(v.enabled||voiceOptIn)?'voice-disable':'voice-enable')}<button class="secondary" data-action="close-sheet">나중에</button>`);}

VoiceMemory.onChange(updateVoiceUI);
VoiceMemory.onCapture(({blob,duration,lag,kind})=>{
 const w=state.walk;if(state.page!=='walk'||state.paused||!w)return;
 if(w.memories.length>=50){toast('한 번의 산책에는 최대 50개의 소리를 담을 수 있어요');return;}
 const elapsed=Math.max(0,w.duration-lag);let index=-1;for(let i=0;i<w.track.length;i++){if(w.track[i].time<=Date.now()-lag*1000)index=i;}
 const m={name:'방금의 추억 '+(w.memories.length+1),position:w.progress,elapsed,duration,url:URL.createObjectURL(blob),blob,pendingUpload:!!w.paired,captureKind:kind};rememberGPS(m,w,index<0?Math.max(0,w.track.length-1):index);w.memories.push(m);Terrain.placements(m.birthGeometry||Terrain.outline(w.progress,w.seed,routeFor(w)||Terrain.route),w.seed,w.memories,routeFor(w)||Terrain.route);render();
 let feedback=document.getElementById('memory-pocket');if(!feedback){feedback=document.createElement('div');feedback.id='memory-pocket';feedback.setAttribute('role','status');document.querySelector('.phone').append(feedback);}feedback.innerHTML='<span class="pocket-spark">✦</span><span class="pocket-container">◡</span><strong>방금 추억, 접수 완료!</strong><small>현재 페이지에 담았어요</small>';feedback.classList.remove('collect');void feedback.offsetWidth;feedback.classList.add('collect');
 if(w.paired)uploadMemory(m);
});
setInterval(()=>{if(VoiceMemory.snapshot().enabled&&(state.page!=='walk'||state.paused))VoiceMemory.stop('산책이 멈춰 음성 기록도 멈췄어요');VoiceMemory.tick();},500);
function confirmDeleteSound(index){const m=currentWalk()?.memories[index];if(!m)return;openSheet(`<h2>이 소리를 삭제할까요?</h2><p>${esc(m.name)} · 삭제하면 되돌릴 수 없어요. 함께 저장한 기록에서도 지워져요.</p><button class="primary" data-action="confirm-delete-sound" data-index="${index}">삭제</button><button class="secondary" data-action="sound-list">취소</button>`);}
async function deleteSound(index,button){const w=currentWalk(),m=w?.memories[index];if(!m)return;button.disabled=true;try{if(w.archiveId)await ArchiveClient.remove(w.archiveId,m.id);else if(m.id&&w.roomCredentials){const c=w.roomCredentials;const r=await fetch(`/api/rooms/${c.code}/delete-memory`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+c.token},body:JSON.stringify({id:m.id})});if(!r.ok)throw new Error('서버에서 삭제하지 못했어요. 다시 시도해 주세요');}stopAudio();if(m.url)URL.revokeObjectURL(m.url);w.memories=w.memories.filter(x=>x!==m);state.selectedMemory=-1;closeSheet();render();showSounds();}catch(e){toast(e.message);button.disabled=false;}}

// Per-walk viewport: zoom changes presentation only, never GPS or memory coordinates.

function islandWorldMarkup(walking){return `<div class="world ${walking?'walk-world':''}"><canvas id="terrain" aria-label="섬 · 드래그 이동과 두 손가락 확대 축소"></canvas><div class="island-zoom" aria-label="섬 확대 축소"><button data-action="island-zoom-in" aria-label="섬 확대">＋</button><span id="island-zoom-scale">1×</span><button data-action="island-zoom-out" aria-label="섬 축소">−</button><button data-action="island-zoom-reset" aria-label="섬 보기 초기화">↺</button></div></div>`;}
function changeIslandZoom(action){const canvas=$('terrain');if(!canvas?.islandView)return;const c=canvas.islandView;if(action==='island-zoom-reset')Object.assign(c,{scale:1,x:0,y:0,manual:false});else {c.manual=true;IslandView.zoom(c,c.scale*(action==='island-zoom-in'?1.25:.8),{x:canvas.clientWidth/2,y:canvas.clientHeight/2},{x:canvas.clientWidth/2,y:canvas.clientHeight/2});}lastTerrainTick=-1;updateIslandScale(canvas);}
function updateIslandScale(canvas){if($('island-zoom-scale'))$('island-zoom-scale').textContent=Number(canvas.islandView.scale.toFixed(2))+'×';}
function setupIslandView(canvas,walk){let camera=islandCameras.get(walk.id);if(!camera){camera={scale:1,x:0,y:0};islandCameras.set(walk.id,camera);}canvas.islandView=camera;updateIslandScale(canvas);const pointers=new Map();let moved=false,travel=0;const local=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;if(!pointers.size){moved=false;travel=0;canvas.suppressIslandClick=false;}pointers.set(e.pointerId,local(e));canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const before=[...pointers.values()],old=pointers.get(e.pointerId),next=local(e);pointers.set(e.pointerId,next);const after=[...pointers.values()];travel+=Math.hypot(next.x-old.x,next.y-old.y);if(travel>6||after.length>1)moved=true;if(!moved)return;canvas.suppressIslandClick=true;camera.manual=true;e.preventDefault();if(after.length===2){const center=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2}),distance=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),a=center(before),b=center(after);IslandView.zoom(camera,camera.scale*distance(after)/Math.max(1,distance(before)),a,{x:canvas.clientWidth/2,y:canvas.clientHeight/2});camera.x+=b.x-a.x;camera.y+=b.y-a.y;}else{camera.x+=next.x-old.x;camera.y+=next.y-old.y;}lastTerrainTick=-1;updateIslandScale(canvas);});
 const release=e=>{pointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);};canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('wheel',e=>{e.preventDefault();camera.manual=true;IslandView.zoom(camera,camera.scale*Math.exp(-e.deltaY*.002),local(e),{x:canvas.clientWidth/2,y:canvas.clientHeight/2});lastTerrainTick=-1;updateIslandScale(canvas);},{passive:false});
}

function memoryPlayer(m,index){const w=currentWalk();return `<div class="player"><button class="round-play" data-action="${m?'play-memory':'sound-list'}" data-index="${index}" aria-label="소리 재생">${state.playingMemory>=0?'Ⅱ':'▶'}</button><div class="player-title">${m?esc(m.name):'아직 담긴 소리가 없어요'}</div><div class="player-meta">${m?`${m.url||w.archiveId?'소리의 추억':'소리 조각'} · ${clock(m.duration)}`:'다음 산책에서는 곁의 소리를 담아 보세요'}</div><div class="track"><i id="sound-progress"></i></div><button class="sound-list-link" data-action="close-sound" aria-label="플레이어 접기" style="position:absolute;right:10px;top:10px;min-height:44px;font-size:12px;color:#7d857f">접기</button><button class="sound-name-button" data-action="rename-sound" data-index="${index}">이름 짓기</button></div>`;
}

function continueReplay(){const i=state.replay.focusMemory;resumeReplay=false;stopAudio();state.selectedMemory=-1;state.replay.focusMemory=-1;if(currentWalk()?.memories[i])currentWalk().memories[i].replayed=true;state.replay.playing=true;render();}
function gpsOptions(){if(placeConsent){gpsMode='real';GPS.start();return;}openSheet(`<h2>위치와 지역·장소 이름</h2><p>지역·장소 이름을 표시하려면 산책 시작 지점 좌표를 Photon(photon.komoot.io)에 보내요. 이름·친구·소리·전체 경로는 보내지 않아요. 지명 © OpenStreetMap contributors · Photon.</p>${primary('동의하고 위치와 지역·장소 이름 켜기','gps-name-enable')}<button class="secondary" data-action="gps-only-enable">지역·장소 이름 없이 GPS만 켜기</button>`);}
async function ensurePlace(w,{force=false}={}){
 if(!w||w.demo||w.gpsMode!=='real'||(w.placeKind==='area-ko-v3'&&w.placeName)||w.placeLoading)return;
 if(!IslandView.origin(w)){w.placeStatus='no-gps';return;}
 if(!placeConsent){w.placeStatus='permission';return;}
 if(!force&&w.placeRetryAt>Date.now())return;
 w.placeLoading=true;w.placeStatus='loading';w.placeErrorCode='';const p=IslandView.origin(w);let phase='AUTH';
 try{const key='between-steps-area-ko-v3-'+p.lat.toFixed(4)+','+p.lon.toFixed(4);let cached;try{cached=JSON.parse(localStorage.getItem(key)||'null');}catch{}
 if(cached?.label){w.placeName=cached.label;w.placeKind='area-ko-v3'; }else{await Social.ensure();phase='LOOKUP';const request=()=>fetch('/api/place',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+Social.token()},body:JSON.stringify({lat:p.lat,lon:p.lon,consent:true}),signal:AbortSignal.timeout(60000)});let response=await request();if(response.status===401){phase='AUTH';await Social.sync();phase='LOOKUP';response=await request();}let result;try{result=await response.json();}catch{throw Object.assign(new Error('서버 응답을 확인하지 못했어요'),{status:response.status||502,code:'P-RESPONSE'});}if(!response.ok)throw Object.assign(new Error(result.error),{status:response.status,code:result.code});if(!result.label)throw Object.assign(new Error('지역 정보 없음'),{status:404});w.placeName=result.label;w.placeKind='area-ko-v3';try{localStorage.setItem(key,JSON.stringify(result));}catch{}}
 w.placeStatus='ready';w.placeRetryAt=0;
 }catch(e){let recovered=false;if(!e.status||e.status>=500){try{const result=await browserPlace(p);w.placeName=result.label;w.placeKind='area-ko-v3';w.placeStatus='ready';w.placeRetryAt=0;w.placeErrorCode='';recovered=true;try{localStorage.setItem('between-steps-area-ko-v3-'+p.lat.toFixed(4)+','+p.lon.toFixed(4),JSON.stringify(result));}catch{}}catch{}}if(!recovered){w.placeErrorCode=e.code||((phase==='AUTH'?'A-':'P-')+(e.status||(['TimeoutError','AbortError'].includes(e.name)?'TIMEOUT':'NETWORK')));w.placeStatus=e.status===404?'not-found':e.status===429?'busy':'error';w.placeRetryAt=Date.now()+60000;}}
 finally{w.placeLoading=false;if(state.page==='overview'&&currentWalk()===w||state.page==='walk'&&state.walk===w||['detail','replay'].includes(state.page)&&currentWalk()===w)render();}
}
// Browser recovery uses the already approved Photon endpoint; no profile credentials leave this site.
async function browserPlace(p){const url=new URL('https://photon.komoot.io/reverse');url.searchParams.set('lat',Number(p.lat.toFixed(4)));url.searchParams.set('lon',Number(p.lon.toFixed(4)));url.searchParams.set('limit','20');url.searchParams.set('radius','1');const r=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Accept-Language':'ko'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Error('Photon unavailable');const data=await r.json(),label=PlaceLabels.areaLabel(data.features||[],p.lat,p.lon);if(!label)throw new Error('No area name');return {label,kind:'area-ko-v3',attribution:'© OpenStreetMap contributors · Photon'};}
function lookupPlace(){const w=currentWalk();if(!w)return;if(!IslandView.origin(w)){toast('이 산책에는 GPS 위치 기록이 없어요');return;}if(!placeConsent){openSheet(`<h2>산책 지역 이름 확인</h2><p>이 산책의 시작 지점 좌표만 Photon(photon.komoot.io)에 보내 지역·장소 이름을 확인해요. 친구·이름·녹음·전체 경로는 보내지 않아요.</p>${primary('동의하고 지역 이름 확인','place-consent')}<button class="secondary" data-action="close-sheet">나중에</button>`);return;}ensurePlace(w,{force:true});render();}

let wakeLock=null,wakeRequest=false;
async function acquireWakeLock(){if(!navigator.wakeLock||wakeLock||wakeRequest||document.hidden||state.page!=='walk'||state.paused)return;wakeRequest=true;try{const lock=await navigator.wakeLock.request('screen');if(document.hidden||state.page!=='walk'||state.paused){await lock.release();return;}wakeLock=lock;lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;});}catch{}finally{wakeRequest=false;}}
setInterval(()=>{if(wakeLock&&(document.hidden||state.page!=='walk'||state.paused)){wakeLock.release().catch(()=>{});wakeLock=null;}},500);

function fitIslandCamera(canvas,walk,progress){const camera=canvas.islandView;if(!camera||camera.manual)return;const route=routeFor(walk)||Terrain.route,shape=walk.gpsMode==='real'?Terrain.outline(1,walk.seed,route):state.page==='replay'?Terrain.outline(progress,walk.seed,route):walk.geometry||Terrain.outline(progress,walk.seed,route);const xs=shape.map(p=>p.x),ys=shape.map(p=>p.y),base=Math.min(canvas.clientWidth/393,canvas.clientHeight/300),fit=walk.gpsMode==='real'?Terrain.camera(shape).scale:1;const width=(Math.max(...xs)-Math.min(...xs))*base*fit,height=(Math.max(...ys)-Math.min(...ys)+30)*base*fit;camera.scale=Math.min(4,Math.max(.65,Math.min(canvas.clientWidth*.76/Math.max(1,width),canvas.clientHeight*.7/Math.max(1,height))));if(walk.gpsMode!=='real'){camera.x=(196.5-(Math.min(...xs)+Math.max(...xs))/2)*base*camera.scale;camera.y=(150-(Math.min(...ys)+Math.max(...ys)+30)/2)*base*camera.scale;}else{camera.x=0;camera.y=0;}updateIslandScale(canvas);}

// Center the selected/new island in the clear sea above the bottom card.
function focusSelectedIsland(){const view=$('sea-viewport'),button=document.querySelector('.island-choice.selected'),card=document.querySelector('.selection-card');if(!view||!button)return;const c=seaCamera(),top=110,bottom=card?card.getBoundingClientRect().top-view.getBoundingClientRect().top-12:view.clientHeight-100;if(document.querySelectorAll('.island-choice').length<=4&&!manualLayouts[currentFriend().id]){c.scale=Math.min(.8,view.clientWidth/393);c.x=0;c.y=0;applySeaCamera();return;}c.scale=Math.min(1,view.clientWidth/393);c.x=view.clientWidth/2-(parseFloat(button.style.left)+button.offsetWidth/2)*c.scale;c.y=(top+Math.max(top+80,bottom))/2-(parseFloat(button.style.top)+button.offsetHeight/2)*c.scale;applySeaCamera();}

function withCompanion(name){const code=String(name).charCodeAt(String(name).length-1);return name+(code>=0xac00&&code<=0xd7a3&&(code-0xac00)%28?'과':'와');}

function permissionsSheet(){openSheet(`<h2>산책 준비를 한 번에</h2><p>위치는 섬과 지역 이름에, 움직임은 걸음에 사용해요. 마이크는 최근 소리를 잠시 보관하며 버튼을 누른 구간만 저장해요. 함께 있는 사람의 동의를 받고 켜 주세요.</p><p>지역 이름을 위해 시작 지점 좌표만 Photon(photon.komoot.io)에 보내요. 휴대폰의 위치·동작·마이크 확인창은 따로 나타날 수 있어요.</p>${primary('동의하고 모두 켜기','enable-all-permissions')}<button class="secondary" data-action="close-sheet">나중에</button>`);}
async function enableAllPermissions(){
 if(permissionsBusy)return;permissionsBusy=true;closeSheet();placeConsent=true;try{localStorage.setItem('between-steps-place-consent','true');}catch{}gpsMode='real';
 // Start each permission call in the original click gesture, before awaiting any prompt.
 let movement,microphone;
 try{movement=MotionSensor.enable();}catch{movement=Promise.resolve(false);}
 try{microphone=VoiceMemory.authorize();}catch{microphone=Promise.resolve(false);}
 try{GPS.start();}catch{}
 if(state.page==='prepare')render();
 try{const [m,v]=await Promise.allSettled([movement,microphone]);if(m.status==='fulfilled'&&m.value)stepMode='real';voiceOptIn=v.status==='fulfilled'&&!!v.value;}
 finally{permissionsBusy=false;if(state.page==='prepare'){render();toast('각 권한 상태를 확인해 주세요. 위치와 센서 준비에는 잠시 걸릴 수 있어요');}}
}
