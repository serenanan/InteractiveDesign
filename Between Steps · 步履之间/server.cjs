/* npm start：同时运行网页和双人同步接口。仅使用 Node 自带模块。
   房间保存在内存中，关闭服务后清空。测试数据两小时后自动删除。 */
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const Geo=require('./geo.js');
const {createSocialStore}=require('./social-store.cjs');
const storageRoot=process.env.BETWEEN_STEPS_STORAGE||path.dirname(process.env.BETWEEN_STEPS_DATA||path.join(__dirname,'.data','friends.json'));
const social=createSocialStore(process.env.BETWEEN_STEPS_DATA||path.join(storageRoot,'friends.json'));
const {createArchiveStore}=require('./archive-store.cjs');
const archives=createArchiveStore(path.join(storageRoot,'walks'));
const placeLookup=require('./place-lookup.cjs').createPlaceLookup(path.join(storageRoot,'places.json'));const placeLimits=new Map();

const ROOT=__dirname,rooms=new Map(),TTL=2*60*60*1000,MAX_BODY=8*1024*1024;
const token=()=>crypto.randomBytes(24).toString('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const clean=(s,n=32)=>typeof s==='string'?s.trim().slice(0,n):'';
function person(name,profile={}){return {profileId:clean(profile.id,64),avatar:['🌿','🐚','🌙','🌼','🍊','🐳'].includes(profile.avatar)?profile.avatar:'🌿',id:token().slice(0,16),token:token(),name:clean(name)||'동행자',ready:false,lastSeen:Date.now(),sensorAt:0,steps:0,cadence:0,phase:0,gps:null};}
function duration(r){return (r.activeMs+(r.status==='walking'?Date.now()-r.activeSince:0))/1000;}
function pause(r){if(r.status==='walking'){r.activeMs+=Date.now()-r.activeSince;r.status='paused';}for(const p of r.people)p.cadence=0;}
function maintain(r){if(r.status==='walking'&&r.people.some(p=>Date.now()-p.lastSeen>30000)){pause(r);r.reason='30초 이상 연결되지 않은 동행자가 있어 일시 정지했어요. 돌아온 뒤 함께 준비해 주세요';for(const p of r.people)p.ready=false;}}
function snapshot(r){maintain(r);r.revision=(r.revision||0)+1;return {revision:r.revision,code:r.code,hostId:r.people[0].id,status:r.status,reason:r.reason||'',name:r.name,archiveId:r.savedArchiveId||null,startedAt:r.startedAt,duration:duration(r),distance:r.distance,track:r.track,frames:r.frames,memories:r.memories,people:r.people.map(({token,...p})=>({...p,online:Date.now()-p.lastSeen<30000,cadence:Date.now()-p.sensorAt<3000?p.cadence:0}))};}
async function body(req){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)fail(413,'녹음 파일이 너무 커요. 더 짧게 녹음해 주세요');chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{fail(400,'요청 형식이 올바르지 않아요');}}
function send(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function authenticate(req,r){const credential=(req.headers.authorization||'').replace(/^Bearer /,'');const p=r.people.find(p=>p.token===credential);if(!p)fail(401,'접근 정보가 만료됐어요. 방에 다시 참여해 주세요');p.lastSeen=Date.now();return p;}
async function participant(req,b){
  const credential=req.headers['x-profile-token'];
  if(credential){const profile=await social.identify(credential);const p=person(profile.name,profile);p.accountId=profile.id;return p;}
  return person(b.profile?.name||b.name,b.profile);
}
async function api(req,res,url){
  if(url.pathname==='/api/place'&&req.method==='POST'){const user=await social.identify((req.headers.authorization||'').replace(/^Bearer /,'')),b=await body(req);if(b.consent!==true)fail(400,'도로명 조회에 동의해 주세요');const last=placeLimits.get(user.id)||0;if(Date.now()-last<5000)fail(429,'잠시 후 다시 확인해 주세요');placeLimits.set(user.id,Date.now());try{send(res,200,await placeLookup(b.lat,b.lon));}catch(e){send(res,e.status||502,{error:e.status?e.message:'지역 조회 처리 중 오류가 발생했어요',code:e.publicCode||'GEO_INTERNAL'});}return;}
  if(url.pathname.startsWith('/api/archives')){
    const user=await social.identify((req.headers.authorization||'').replace(/^Bearer /,''));
    if(url.pathname==='/api/archives'&&req.method==='GET'){send(res,200,{walks:await archives.list(user.id)});return;}
    const m=url.pathname.match(/^\/api\/archives\/([a-f0-9-]{36})(?:\/(audio|rename|delete)\/([a-f0-9]{16}))?$/);if(!m)fail(404,'저장된 산책을 찾을 수 없어요');
    if(m[2]==='audio'&&req.method==='GET'){const a=await archives.audio(m[1],m[3],user.id);res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'});res.end(a.bytes);return;}
    if(m[2]==='delete'&&req.method==='POST'){send(res,200,await archives.remove(m[1],m[3],user.id));return;}
    if(m[2]==='rename'&&req.method==='POST'){const b=await body(req);send(res,200,await archives.rename(m[1],m[3],b.name,user.id));return;}
    if(!m[2]&&req.method==='GET'){send(res,200,await archives.get(m[1],user.id));return;}fail(405,'지원하지 않는 요청이에요');
  }
  if(url.pathname.startsWith('/api/social/')){
    const action=url.pathname.slice('/api/social/'.length),credential=(req.headers.authorization||'').replace(/^Bearer /,'');let result;
    if(action==='register'&&req.method==='POST')result=await social.register(await body(req));
    else if(action==='profile'&&req.method==='POST')result=await social.update(credential,await body(req));
    else if(action==='friends'&&req.method==='GET')result=await social.list(credential);
    else if(action==='invites'&&req.method==='POST')result=await social.invite(credential);
    else{const m=action.match(/^invites\/([a-f0-9]{48})(\/accept)?$/);if(!m)fail(404,'초대를 찾을 수 없어요');if(m[2]&&req.method==='POST')result=await social.accept(credential,m[1]);else if(!m[2]&&req.method==='GET')result=await social.preview(m[1]);else fail(405,'지원하지 않는 요청이에요');}
    send(res,200,result);return;
  }
  if(url.pathname==='/api/health'){send(res,200,{ok:true});return;}
  if(req.method==='POST'&&url.pathname==='/api/rooms'){
    if(rooms.size>=100)fail(503,'방이 가득 찼어요. 잠시 후 다시 시도해 주세요');const b=await body(req);const p=await participant(req,b);let code;do{code=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase();}while(rooms.has(code));
    const r={code,createdAt:Date.now(),people:[p],status:'lobby',activeMs:0,activeSince:0,track:[],distance:0,frames:[],memories:[],audio:new Map(),name:'우리가 함께 걸은 길'};rooms.set(code,r);send(res,201,{token:p.token,personId:p.id,room:snapshot(r)});return;
  }
  const match=url.pathname.match(/^\/api\/rooms\/([A-F0-9]{6})(?:\/(.*))?$/);if(!match)fail(404,'요청한 경로를 찾을 수 없어요');
  const r=rooms.get(match[1]);if(!r||Date.now()-r.createdAt>TTL)fail(404,'방이 없거나 만료됐어요');maintain(r);const action=match[2]||'';
  if(action==='join'&&req.method==='POST'){
    if(r.status!=='lobby')fail(409,'이미 산책이 시작되어 참여할 수 없어요');if(r.people.length>=2)fail(409,'이미 두 사람이 참여했어요');
    const b=await body(req),p=await participant(req,b);if(p.accountId&&r.people.some(x=>x.accountId===p.accountId))fail(409,'같은 프로필로 두 번 참여할 수 없어요');r.people.push(p);send(res,200,{token:p.token,personId:p.id,room:snapshot(r)});return;
  }
  const p=authenticate(req,r);
  if(req.method==='GET'&&!action){send(res,200,snapshot(r));return;}
  if(req.method==='GET'&&action.startsWith('audio/')){const a=r.audio.get(action.slice(6));if(!a)fail(404,'소리가 만료됐어요');res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'no-store'});res.end(a.bytes);return;}
  if(req.method!=='POST')fail(405,'지원하지 않는 요청이에요');const b=await body(req);
  if(action==='profile'){
    p.name=clean(b.name,20)||p.name;if(['🌿','🐚','🌙','🌼','🍊','🐳'].includes(b.avatar))p.avatar=b.avatar;
  }else if(action==='ready'){
    if(!['lobby','paused'].includes(r.status))fail(409,'지금은 준비 상태를 바꿀 수 없어요');
    if(b.ready&&(!b.gpsReady||!b.motionReady))fail(409,'위치와 걸음 감지를 먼저 켜 주세요');p.ready=!!b.ready;if(p.ready)p.recording=false;
  }else if(action==='start'||action==='resume'){
    if(p!==r.people[0])fail(403,'방을 만든 사람이 시작하거나 계속해 주세요');
    if((action==='start'&&r.status!=='lobby')||(action==='resume'&&r.status!=='paused'))fail(409,'방 상태가 변경됐어요');
    if(r.people.length!==2||r.people.some(p=>!p.ready||Date.now()-p.lastSeen>30000))fail(409,'두 사람 모두 준비될 때까지 기다려 주세요');
    if(action==='start'){r.startedAt=Date.now();for(const x of r.people){x.steps=0;x.phase=0;}r.track=[];r.distance=0;}
    r.status='walking';r.activeSince=Date.now();r.reason='';r.segmentStart=true;
  }else if(action==='pause'){
    pause(r);r.reason=clean(b.reason,80)||'동행자가 산책을 잠시 멈췄어요';for(const x of r.people)x.ready=false;
  }else if(action==='telemetry'){
    const now=Date.now();p.recording=!!b.recording;
    if(r.status==='walking'){
      const elapsed=p.sensorAt?Math.min(2,Math.max(0,(now-p.sensorAt)/1000)):0;
      p.cadence=Number.isFinite(b.cadence)?Math.max(0,Math.min(200,b.cadence)):0;
      p.phase+=p.cadence/60*elapsed;p.sensorAt=now;
      if(Number.isInteger(b.steps))p.steps=Math.max(p.steps,Math.min(1000000,b.steps));
      const fix=b.gps;
      if(Geo.valid(fix)&&Math.abs(now-fix.time)<15000){
        p.gps=fix;
        if(p===r.people[0]&&r.track.length<5000){
          const last=r.track.at(-1);
          if(Geo.accept(last,fix)){
            const gap=last&&(r.segmentStart||fix.time-last.time>30000);
            if(last&&!gap)r.distance+=Geo.distance(last,fix);
            r.track.push({...fix,elapsed:duration(r),breakBefore:!!gap});r.segmentStart=false;
          }
        }
      }
      if(!r.frames.length||duration(r)-r.frames.at(-1).time>=.5){if(r.frames.length<14400)r.frames.push({time:duration(r),phaseA:r.people[0].phase,phaseB:r.people[1].phase,cadenceA:now-r.people[0].sensorAt<3000?r.people[0].cadence/60:0,cadenceB:now-r.people[1].sensorAt<3000?r.people[1].cadence/60:0});}
    }
  }else if(action==='recording'){
    if(!['walking','paused'].includes(r.status))fail(409,'산책이 종료됐어요');p.recording=!!b.active;
  }else if(action==='memory'){
    if(!['walking','paused'].includes(r.status))fail(409,'산책이 종료되어 녹음을 추가할 수 없어요');if(r.memories.length>=50)fail(409,'한 번의 산책에 최대 50개의 소리를 담을 수 있어요');
    if(!Number.isFinite(b.duration)||b.duration<=0||b.duration>60.01)fail(400,'녹음 길이가 올바르지 않아요');
    const id=token().slice(0,16),type=clean(b.type,80);
    if(!/^audio\/(webm|mp4|ogg|mpeg|wav)(;.*)?$/.test(type))fail(400,'지원하지 않는 녹음 형식이에요');
    if(typeof b.data!=='string'||!b.data.length||b.data.length>MAX_BODY-1000||!/^[A-Za-z0-9+/]*={0,2}$/.test(b.data))fail(400,'녹음 데이터가 올바르지 않아요');
    const bytes=Buffer.from(b.data,'base64');r.audio.set(id,{bytes,type});
    const index=Math.max(0,Math.min(r.track.length-1,Number.isInteger(b.trackIndex)?b.trackIndex:0));
    p.recording=false;r.memories.push({id,ownerId:p.id,name:clean(b.name)||'지금의 소리',duration:b.duration,trackIndex:index,location:r.track[index]||null,elapsed:Number.isFinite(b.elapsed)?Math.max(0,Math.min(duration(r),b.elapsed)):duration(r)});
  }else if(action==='delete-memory'){
    if(r.saving)fail(409,'산책을 저장하는 중이에요');const m=r.memories.find(m=>m.id===b.id);if(!m)fail(404,'녹음을 찾을 수 없어요');r.memories=r.memories.filter(m=>m.id!==b.id);r.audio.delete(b.id);
  }else if(action==='rename-memory'){
    const m=r.memories.find(m=>m.id===b.id);if(!m)fail(404,'녹음을 찾을 수 없어요');m.name=clean(b.name)||m.name;
  }else if(action==='finish'){
    if(p!==r.people[0])fail(403,'방을 만든 사람이 저장하거나 종료해 주세요');if(!['walking','paused'].includes(r.status))fail(409,'산책이 종료됐어요');if(r.people.some(x=>x.recording))fail(409,'두 사람의 녹음과 이름 입력이 끝날 때까지 기다려 주세요');
    if(r.saving)fail(409,'산책을 저장하는 중이에요');
    pause(r);r.name=clean(b.name,24)||r.name;
    if(!b.discard&&r.people.every(x=>x.accountId)){
      r.saving=true;try{const saved=await archives.save(r,duration(r));r.savedArchiveId=saved.archiveId;}catch(e){r.reason='저장하지 못했어요. 다시 저장해 주세요';throw e;}finally{r.saving=false;}
    }
    r.status=b.discard?'discarded':'finished';
    if(b.discard){r.track=[];r.frames=[];r.memories=[];r.audio.clear();}
  }else if(action==='leave'){
    if(r.status==='lobby'){if(p===r.people[0]){rooms.delete(r.code);send(res,200,{left:true});return;}r.people=r.people.filter(x=>x!==p);}
    else{pause(r);p.ready=false;p.lastSeen=0;r.reason='동행자가 나가 일시 정지했어요';}
  }else fail(404,'요청한 작업을 찾을 수 없어요');
  send(res,200,snapshot(r));
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')){
      // 拒绝其他网页借用浏览器操作房间；真实身份使用不可猜测的参与者凭证。
      if(req.headers.origin){const origin=new URL(req.headers.origin);const forwarded=String(req.headers['x-forwarded-host']||req.headers.host);if(origin.host!==forwarded&&origin.host!==req.headers.host)fail(403,'이 페이지에서 진행해 주세요');}
      await api(req,res,url);return;
    }
    if(!['GET','HEAD'].includes(req.method))fail(405,'지원하지 않는 요청이에요');
    const pathname=decodeURIComponent(url.pathname),relative=pathname==='/'?'index.html':pathname.replace(/^\//,'');
    if(relative.split('/').some(x=>x.startsWith('.'))||!['index.html','app.js','terrain.js','fireworks.js','motion.js','geo.js','gps.js','profile.js','social.js','street-map.js','archive-client.js','island-identity.js','island-view.js','place-label.js','voice-buffer.js','voice-memory.js','voice-worklet.js','room.js','style.css','assets.js'].includes(relative)&&!relative.startsWith('assets/'))fail(404,'파일을 찾을 수 없어요');
    const file=path.resolve(ROOT,relative);if(!file.startsWith(ROOT+path.sep))fail(404,'파일을 찾을 수 없어요');
    const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});res.end(req.method==='HEAD'?undefined:data);
  }catch(error){send(res,error.status||(error.code==='ENOENT'?404:500),{error:error.status?error.message:error.code==='ENOENT'?'파일을 찾을 수 없어요':'지금은 서비스를 이용할 수 없어요'});}
});
const sweep=setInterval(()=>{for(const [code,r]of rooms)if(Date.now()-r.createdAt>TTL)rooms.delete(code);},60000);sweep.unref();
if(require.main===module)server.listen(Number(process.env.PORT)||8878,process.env.HOST||'0.0.0.0',()=>console.log(`Between Steps 실행 중: http://localhost:${server.address().port}(웹 페이지 및 동행 서버)`));
module.exports={server,rooms};
