/* User-approved Photon reverse lookup: cached and globally serialized. */
const fs=require('node:fs/promises'),path=require('node:path');
function createPlaceLookup(file,{fetcher=fetch,endpoint=process.env.BETWEEN_STEPS_GEOCODER_URL||'https://photon.komoot.io/reverse',delay=1100}={}){
 let loading,cache=null,queue=Promise.resolve(),pending=0,last=0;const running=new Map();
 async function load(){if(cache)return;if(!loading)loading=(async()=>{try{cache=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;cache={};}})();return loading;}
 return async function lookup(lat,lon){if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Object.assign(new Error('위치가 올바르지 않아요'),{status:400});await load();lat=Number(lat.toFixed(4));lon=Number(lon.toFixed(4));const key='area-v2:'+lat+','+lon;if(cache[key])return cache[key];if(running.has(key))return running.get(key);if(pending>=12)throw Object.assign(new Error('도로명 확인이 밀려 있어요. 잠시 후 다시 시도해 주세요'),{status:429});pending++;
 const task=queue.then(async()=>{const wait=delay-(Date.now()-last);if(wait>0)await new Promise(r=>setTimeout(r,wait));last=Date.now();const url=new URL(endpoint);url.searchParams.set('lat',lat);url.searchParams.set('lon',lon);url.searchParams.set('limit','20');url.searchParams.set('radius','1');const response=await fetcher(url,{headers:{'User-Agent':'BetweenSteps/0.4 (+https://between-steps.onrender.com)','Accept-Language':'ko,en'},signal:AbortSignal.timeout(9000)});if(!response.ok)throw new Error('도로명을 불러오지 못했어요');const data=await response.json();let label=areaLabel(data.features||[],lat,lon);if(!landmarkName(data.features||[],lat,lon)){try{const pause=delay-(Date.now()-last);if(pause>0)await new Promise(r=>setTimeout(r,pause));last=Date.now();const landmarks=new URL(url);landmarks.searchParams.set('radius','2');landmarks.searchParams.set('limit','10');for(const tag of ['leisure:park','leisure:garden','tourism:theme_park','tourism:zoo','tourism:attraction'])landmarks.searchParams.append('osm_tag',tag);const r=await fetcher(landmarks,{headers:{'User-Agent':'BetweenSteps/0.4 (+https://between-steps.onrender.com)','Accept-Language':'ko,en'},signal:AbortSignal.timeout(9000)});if(r.ok)label=landmarkName((await r.json()).features||[],lat,lon)||label;}catch{}}if(!label)throw Object.assign(new Error('지도에 이곳의 지역 정보가 없어요'),{status:404});const result={label,kind:'area-v2',attribution:'© OpenStreetMap contributors · Photon'};cache[key]=result;if(Object.keys(cache).length>2000)delete cache[Object.keys(cache)[0]];await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file+'.tmp',JSON.stringify(cache),{mode:0o600});await fs.rename(file+'.tmp',file);return result;});
 queue=task.catch(()=>{});running.set(key,task);try{return await task;}finally{pending--;running.delete(key);}
 };
}
function landmarkName(features,lat,lon){
 const props=f=>f.properties||{},near=f=>{const c=f.geometry?.coordinates;return c&&Math.hypot((c[1]-lat)*111000,(c[0]-lon)*111000*Math.cos(lat*Math.PI/180))<=100;},contains=f=>{const e=props(f).extent;return Array.isArray(e)&&e.length===4&&lon>=e[0]&&lon<=e[2]&&lat<=e[1]&&lat>=e[3];};
 // Prefer a park/attraction only when its extent contains the point or it is very close.
 const landmark=features.find(f=>{const p=props(f);return p.name&&((p.osm_key==='leisure'&&['park','garden','nature_reserve'].includes(p.osm_value))||(p.osm_key==='tourism'&&['theme_park','zoo','attraction'].includes(p.osm_value)))&&(contains(f)||near(f));});
 return landmark?String(props(landmark).name).slice(0,100):'';
}
function areaLabel(features,lat,lon){
 const landmark=landmarkName(features,lat,lon);if(landmark)return landmark;const props=f=>f.properties||{};
 const p=features.map(props).find(p=>p.locality||p.district)||{};
 const place=features.map(props).find(p=>p.osm_key==='place'&&['neighbourhood','quarter','suburb','village','town','city'].includes(p.osm_value)&&p.name);
 return String(p.locality||p.district||place?.name||features.map(props).find(p=>p.city||p.county)?.city||features.map(props).find(p=>p.county)?.county||'').slice(0,100);
}
module.exports={createPlaceLookup,areaLabel};
