/* 완료된 산책과 녹음을 영구 디스크에 저장합니다. 요청은 참여자 인증 후에만 허용합니다. */
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const deny=(status,message)=>{throw Object.assign(new Error(message),{status});};
const Identity=require('./island-identity.js');
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const seedFrom=id=>[...id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,7);
function createArchiveStore(directory){
 let queue=Promise.resolve();
 function serial(fn){const promise=queue.then(fn);queue=promise.catch(()=>{});return promise;}
 const folder=id=>{if(!validId(id))deny(404,'저장된 산책을 찾을 수 없어요');return path.join(directory,id);};
 function summary(record){const {track,stepFrames,...rest}=record;return {...rest,routeSignature:Identity.signature(record),startLocation:track?.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))||null,remote:true,remoteLoaded:false};}
 async function read(id,userId){let record;try{record=JSON.parse(await fs.readFile(path.join(folder(id),'walk.json'),'utf8'));}catch(e){if(e.code==='ENOENT')deny(404,'저장된 산책을 찾을 수 없어요');throw e;}if(!record.members.some(p=>p.id===userId))deny(403,'이 산책의 참여자만 볼 수 있어요');return record;}
 async function atomic(file,data){await fs.writeFile(file+'.tmp',JSON.stringify(data),{mode:0o600});await fs.rename(file+'.tmp',file);}
 return {
  save:(room,seconds)=>serial(async()=>{
    if(room.people.length!==2||room.people.some(p=>!p.accountId))deny(409,'두 사람 모두 프로필을 연결한 뒤 저장해 주세요');
    const archiveId=room.archiveId||crypto.randomUUID();room.archiveId=archiveId;const final=folder(archiveId),temp=final+'.pending';
    try{const existing=JSON.parse(await fs.readFile(path.join(final,'walk.json'),'utf8'));return existing;}catch(e){if(e.code!=='ENOENT')throw e;}
    await fs.mkdir(directory,{recursive:true});await fs.mkdir(temp,{recursive:true});
    const members=room.people.map(p=>({id:p.accountId,name:p.name,avatar:p.avatar}));
    const record={id:'archive-'+archiveId,archiveId,members,name:room.name,place:'함께 걸은 길',date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(room.startedAt)).replaceAll('-','.'),savedAt:Date.now(),duration:seconds,distance:room.distance/1000,progress:1,memories:room.memories.map(m=>({...m,position:0,ownerId:room.people.find(p=>p.id===m.ownerId)?.accountId})),track:room.track,stepFrames:room.frames,gpsMode:'real',motionMode:'real',paired:true,demo:false,seed:seedFrom('room-'+room.code+'-'+room.startedAt),remoteLoaded:true};
    record.routeSignature=Identity.signature(record);record.islandId=archiveId;
    const previous=await fs.readdir(directory,{withFileTypes:true});for(const e of previous){if(!e.isDirectory()||!validId(e.name))continue;const old=JSON.parse(await fs.readFile(path.join(directory,e.name,'walk.json'),'utf8'));if(old.members.length===members.length&&old.members.every(p=>members.some(q=>p.id===q.id))&&Identity.similar(record,old)){record.islandId=old.islandId||old.archiveId;break;}}
    const Geo=require('./geo.js'),Terrain=require('./terrain.js');record.geometry=Terrain.outline(1,record.seed,Geo.route(record.track));
    for(const m of record.memories){const route=Geo.route(record.track.slice(0,(m.trackIndex||0)+1));m.worldPosition=route.at(-1);m.birthGeometry=Terrain.outline(1,record.seed,route);}
    Terrain.placements(record.geometry,record.seed,record.memories,Geo.route(record.track));
    try{
      for(const m of record.memories){const a=room.audio.get(m.id);if(!a)deny(409,'녹음 동기화가 끝난 뒤 다시 저장해 주세요');await fs.writeFile(path.join(temp,m.id+'.audio'),a.bytes,{mode:0o600});m.audioType=a.type;}
      await fs.writeFile(path.join(temp,'walk.json'),JSON.stringify(record),{mode:0o600});await fs.writeFile(path.join(temp,'summary.json'),JSON.stringify(summary(record)),{mode:0o600});await fs.rename(temp,final);return record;
    }catch(e){await fs.rm(temp,{recursive:true,force:true});throw e;}
  }),
  list:async userId=>{
    await queue;let entries;try{entries=await fs.readdir(directory,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return [];throw e;}
    const result=[];for(const entry of entries){if(!entry.isDirectory()||!validId(entry.name))continue;const r=JSON.parse(await fs.readFile(path.join(directory,entry.name,'summary.json'),'utf8'));if(r.members.some(p=>p.id===userId)){if(!Object.hasOwn(r,'startLocation')||!r.routeSignature){const full=await read(entry.name,userId);r.startLocation=full.track?.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))||null;r.routeSignature=Identity.signature(full);}result.push(r);}}
    return result.sort((a,b)=>b.savedAt-a.savedAt).slice(0,100);
  },
  get:async(id,userId)=>{await queue;return read(id,userId);},
  audio:async(id,memoryId,userId)=>{await queue;const r=await read(id,userId),m=r.memories.find(m=>m.id===memoryId);if(!m)deny(404,'녹음을 찾을 수 없어요');return {type:m.audioType,bytes:await fs.readFile(path.join(folder(id),m.id+'.audio'))};},
  remove:(id,memoryId,userId)=>serial(async()=>{const r=await read(id,userId),m=r.memories.find(m=>m.id===memoryId);if(!m)deny(404,'녹음을 찾을 수 없어요');r.memories=r.memories.filter(m=>m.id!==memoryId);await atomic(path.join(folder(id),'walk.json'),r);await atomic(path.join(folder(id),'summary.json'),summary(r));await fs.rm(path.join(folder(id),m.id+'.audio'),{force:true});return r;}),
  rename:(id,memoryId,name,userId)=>serial(async()=>{const r=await read(id,userId),m=r.memories.find(m=>m.id===memoryId);if(!m)deny(404,'녹음을 찾을 수 없어요');const value=typeof name==='string'?name.trim().slice(0,32):'';if(!value)deny(400,'소리 이름을 입력해 주세요');m.name=value;await atomic(path.join(folder(id),'walk.json'),r);await atomic(path.join(folder(id),'summary.json'),summary(r));return r;})
 };
}
module.exports={createArchiveStore};
