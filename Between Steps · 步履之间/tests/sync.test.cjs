const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {server,rooms}=require('../server.cjs'),Geo=require('../geo.js');
const ready=new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
after(()=>server.close());
async function api(path,body,token){await ready;const res=await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});const data=await res.json();return {status:res.status,data};}
test('두 사람의 방, 권한, GPS, 소리, 재연결과 저장',async()=>{
 const host=(await api('rooms',{name:'创建者'})).data,code=host.room.code,root='rooms/'+code;
 const guest=(await api(root+'/join',{name:'동행자'})).data;
 assert.equal((await api(root+'/join',{name:'第三人'})).status,409);
 assert.equal((await api(root)).status,401);
 assert.equal((await api(root+'/start',{},host.token)).status,409);
 for(const p of [host,guest])assert.equal((await api(root+'/ready',{ready:true,gpsReady:true,motionReady:true},p.token)).status,200);
 assert.equal((await api(root+'/start',{},guest.token)).status,403);
 assert.equal((await api(root+'/start',{},host.token)).data.status,'walking');
 let now=Date.now();
 const fix={lat:37.544,lon:127.04,accuracy:5,time:now-10000};
 await api(root+'/telemetry',{steps:3,cadence:108,gps:fix},host.token);
 await api(root+'/telemetry',{steps:4,cadence:120,gps:{...fix,lon:127.05}},guest.token);
 await api(root+'/telemetry',{steps:6,cadence:110,gps:{...fix,lat:fix.lat+.0001,time:now}},host.token);
 const a=(await api(root,undefined,host.token)).data,b=(await api(root,undefined,guest.token)).data;
 assert.deepEqual(a.track,b.track);assert.equal(a.track.length,2);assert(a.distance>10&&a.distance<13);assert.deepEqual(a.people.map(x=>x.steps),[6,4]);assert(!JSON.stringify(a).includes(host.token));
 await api(root+'/telemetry',{gps:{...fix,lat:fix.lat+.01,time:now+1}},host.token);
 assert.equal((await api(root,undefined,host.token)).data.track.length,2);
 await api(root+'/recording',{active:true},guest.token);
 assert.equal((await api(root+'/finish',{name:'被阻止'},host.token)).status,409);
 await api(root+'/memory',{name:'两个人的声音',duration:2,type:'audio/webm',data:Buffer.from('test-audio').toString('base64'),trackIndex:1,elapsed:0},guest.token);
 let r=(await api(root,undefined,host.token)).data;assert.equal(r.memories.length,1);assert.equal(r.memories[0].location.lat,fix.lat+.0001);
 const sound=await fetch(`http://127.0.0.1:${server.address().port}/api/${root}/audio/${r.memories[0].id}`,{headers:{Authorization:'Bearer '+host.token}});assert.equal(await sound.text(),'test-audio');
 rooms.get(code).people[1].lastSeen-=10000;
 assert.equal((await api(root,undefined,host.token)).data.status,'walking');
 rooms.get(code).people[1].lastSeen-=25000;
 r=(await api(root,undefined,host.token)).data;assert.equal(r.status,'paused');assert(r.people.every(p=>!p.ready));
 assert.equal((await api(root+'/resume',{},host.token)).status,409);
 for(const p of [host,guest])await api(root+'/ready',{ready:true,gpsReady:true,motionReady:true},p.token);
 assert.equal((await api(root+'/resume',{},host.token)).data.status,'walking');
 assert.equal((await api(root+'/finish',{name:'我们的岛'},host.token)).data.status,'finished');
 r=(await api(root,undefined,guest.token)).data;assert.equal(r.name,'我们的岛');assert.equal(r.status,'finished');
 assert.equal((await api(root+'/memory',{duration:1,type:'audio/webm',data:'YQ=='},guest.token)).status,409);
});
test('GPS 정확도, 흔들림과 고정 좌표',()=>{
 const p={lat:37.5,lon:127,accuracy:5,time:100000};
 assert(Geo.accept(null,p));assert(!Geo.accept(null,{...p,accuracy:100}));assert(!Geo.accept(p,{...p,lat:37.500001,time:101000}));assert(!Geo.accept(p,{...p,lat:38,time:101000}));assert(!Geo.accept(p,{...p,time:90000}));
 const q={...p,lat:p.lat+.0001,time:110000};assert(Geo.accept(p,q));assert.deepEqual(Geo.project(q,p),Geo.project(q,p));
 const short=Geo.route([p,q]),long=Geo.route([p,q,{...q,lon:127.001}]);assert.deepEqual(short[short.length-1],long[short.length-1]);
});
test('서버 파일 비공개',async()=>{
 await ready;const base=`http://127.0.0.1:${server.address().port}`;
 for(const file of ['/server.cjs','/.env','/package.json'])assert.equal((await fetch(base+file)).status,404);
 assert.equal((await fetch(base+'/')).status,200);
});

test('서로의 프로필과 동행 신원 유지',async()=>{
 const host=(await api('rooms',{profile:{id:'phone-a',name:'小月',avatar:'🌙'}})).data;
 const root='rooms/'+host.room.code;
 const guest=(await api(root+'/join',{profile:{id:'phone-b',name:'샤오린',avatar:'🌿'}})).data;
 assert.deepEqual(guest.room.people.map(p=>[p.profileId,p.name,p.avatar]),[['phone-a','小月','🌙'],['phone-b','샤오린','🌿']]);
 await api(root+'/profile',{name:'月月',avatar:'🐚'},host.token);
 const room=(await api(root,undefined,guest.token)).data;
 assert.deepEqual(room.people.map(p=>[p.id,p.name,p.avatar]),[[host.personId,'月月','🐚'],[guest.personId,'샤오린','🌿']]);
 assert.equal(room.hostId,host.personId);
});
test('60초 음성은 기존 방에 동기화되고 삭제하면 다시 받을 수 없음',async()=>{
 const host=(await api('rooms',{name:'하나'})).data,root='rooms/'+host.room.code,guest=(await api(root+'/join',{name:'둘'})).data;
 for(const p of [host,guest])await api(root+'/ready',{ready:true,gpsReady:true,motionReady:true},p.token);await api(root+'/start',{},host.token);
 assert.equal((await api(root+'/memory',{duration:61,type:'audio/wav',data:'YQ=='},host.token)).status,400);
 const {wav}=require('../voice-buffer.js'),bytes=Buffer.from(wav(new Float32Array(960000)));const saved=await api(root+'/memory',{name:'방금 추억',duration:60,type:'audio/wav',data:bytes.toString('base64'),elapsed:0},host.token);assert.equal(saved.status,200);const m=saved.data.memories[0];assert.equal(m.duration,60);
 assert.equal((await api(root+'/delete-memory',{id:m.id},'wrong')).status,401);assert.equal((await api(root+'/delete-memory',{id:m.id},guest.token)).data.memories.length,0);assert.equal((await api(root+'/audio/'+m.id,undefined,host.token)).status,404);
});
