const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),syncFS=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=syncFS.mkdtempSync(path.join(os.tmpdir(),'bs-archive-api-'));process.env.BETWEEN_STEPS_STORAGE=dir;delete process.env.BETWEEN_STEPS_DATA;
const {server,rooms}=require('../server.cjs');const started=new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
after(async()=>{await new Promise(resolve=>server.close(resolve));await fs.rm(dir,{recursive:true,force:true});});
async function api(p,b,token,profileToken){await started;const res=await fetch(`http://127.0.0.1:${server.address().port}/api/${p}`,{method:b===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(profileToken?{'X-Profile-Token':profileToken}:{})},body:b===undefined?undefined:JSON.stringify(b)});return {status:res.status,body:await res.json()};}
test('산책 저장 후 방이 지워져도 두 참여자만 경로와 녹음을 복원한다',async()=>{
 const a=(await api('social/register',{name:'하나',avatar:'🌙'})).body,b=(await api('social/register',{name:'둘',avatar:'🌿'})).body,c=(await api('social/register',{name:'다른 사람',avatar:'🐳'})).body;
 assert.equal((await api('place',{lat:37.544,lon:127.04,consent:true})).status,401);assert.equal((await api('place',{lat:37.544,lon:127.04,consent:false},a.token)).status,400);
 const host=(await api('rooms',{},null,a.token)).body,root='rooms/'+host.room.code;const guest=(await api(root+'/join',{},null,b.token)).body;
 for(const p of [host,guest])await api(root+'/ready',{ready:true,gpsReady:true,motionReady:true},p.token);
 await api(root+'/start',{},host.token);const now=Date.now();
 await api(root+'/telemetry',{steps:3,cadence:100,gps:{lat:37.54,lon:127.04,accuracy:5,time:now-10000}},host.token);
 await api(root+'/telemetry',{steps:6,cadence:100,gps:{lat:37.5401,lon:127.04,accuracy:5,time:now}},host.token);
 await api(root+'/memory',{name:'오래 남길 소리',duration:2,type:'audio/webm',data:Buffer.from('persistent-audio').toString('base64'),trackIndex:1},guest.token);
 const finished=await api(root+'/finish',{name:'저장된 섬'},host.token);assert.equal(finished.status,200);const id=finished.body.archiveId;assert(id);
 const listA=(await api('archives',undefined,a.token)).body,listB=(await api('archives',undefined,b.token)).body;assert.equal(listA.walks[0].id,listB.walks[0].id);assert.equal(listA.walks[0].name,'저장된 섬');assert.equal(listA.walks[0].track,undefined);assert.equal(listA.walks[0].startLocation.lat,37.54);
 assert.equal((await api('archives/'+id,undefined,c.token)).status,403);assert.equal((await api('archives/'+id)).status,401);
 rooms.clear();const saved=(await api('archives/'+id,undefined,b.token)).body;assert.equal(saved.track.length,2);assert.equal(saved.memories.length,1);assert(saved.memories[0].decoration);
 const memory=saved.memories[0];const audio=await fetch(`http://127.0.0.1:${server.address().port}/api/archives/${id}/audio/${memory.id}`,{headers:{Authorization:'Bearer '+a.token}});assert.equal(await audio.text(),'persistent-audio');
 await api(`archives/${id}/rename/${memory.id}`,{name:'수정한 이름'},b.token);
 const {createArchiveStore}=require('../archive-store.cjs'),{createSocialStore}=require('../social-store.cjs');
 const reloaded=createArchiveStore(path.join(dir,'walks')),person=await createSocialStore(path.join(dir,'friends.json')).identify(a.token);
 assert.equal(person.id,a.profile.id);assert.equal((await reloaded.get(id,person.id)).memories[0].name,'수정한 이름');assert.equal((await reloaded.audio(id,memory.id,person.id)).bytes.toString(),'persistent-audio');
 assert.equal((await api(`archives/${id}/delete/${memory.id}`,{},c.token)).status,403);
 assert.equal((await api(`archives/${id}/delete/${memory.id}`,{},b.token)).status,200);
 assert.equal((await reloaded.get(id,person.id)).memories.length,0);
 assert.equal((await api(`archives/${id}/audio/${memory.id}`,undefined,a.token)).status,404);
 assert.equal((await api(root,undefined,host.token)).status,404);
});
