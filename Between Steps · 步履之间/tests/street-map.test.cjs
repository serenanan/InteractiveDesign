const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(require.resolve('../terrain.js'),'utf8')+';globalThis.T=Terrain;',ctx);vm.runInContext(fs.readFileSync(require.resolve('../street-map.js'),'utf8')+';globalThis.S=StreetMap;',ctx);const S=ctx.S;
test('실제 GPS 지도는 기록한 좌표만 사용하고 재생 시각을 지킨다',()=>{
 const points=[{lat:37.54,lon:127.03,elapsed:0},{lat:37.541,lon:127.031,elapsed:12},{lat:37.542,lon:127.032,elapsed:25,breakBefore:true}];
 const w={gpsMode:'real',track:points};const before=S.data(w,15);assert.equal(before.points.length,2);assert.equal(before.all.length,3);assert.equal(before.points[0].lat,37.54);
 const all=S.segments(S.data(w).points);assert.equal(all.length,2);assert.equal(all[0].length,2);assert.equal(all[1].length,1);
 assert.equal(S.data({gpsMode:'real',track:[]}).points.length,0);
});
test('미리보기 경로는 서울숲의 별도 체험 좌표를 사용한다',()=>{
 const route=S.data({gpsMode:'demo',progress:.5,duration:90});assert.equal(route.real,false);assert(route.points.length>1);assert(route.points.length<route.all.length);assert(route.points.every(p=>p.lat>37.53&&p.lat<37.56&&p.lon>127.02&&p.lon<127.05));
});
