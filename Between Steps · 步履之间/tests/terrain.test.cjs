const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const context=vm.createContext({window:{devicePixelRatio:1}});
vm.runInContext(fs.readFileSync(require.resolve('../terrain.js'),'utf8')+';globalThis.T=Terrain;',context);
const T=context.T;
test('GPS 경로에 따른 섬과 고정 오브제',()=>{
 const route=[{x:190,y:150},{x:210,y:140},{x:240,y:140},{x:260,y:180}];
 const before=T.outline(1,12,route),extended=[...route,{x:400,y:250}];
 const after=T.outline(1,12,extended);assert.notDeepEqual(before,after);
 const memory={position:0,worldPosition:route[1],birthGeometry:before};
 const first=T.placements(before,12,[memory],route)[0];assert(first);
 const second=T.placements(after,12,[memory],extended)[0];assert.deepEqual(first,second);
 const point={x:210,y:140},roundTrip=T.worldPoint(T.screenPoint(point,after),after);
 assert(Math.abs(roundTrip.x-point.x)<1e-9&&Math.abs(roundTrip.y-point.y)<1e-9);
 const c=new Proxy({},{get:()=>()=>{}}),canvas={clientWidth:393,clientHeight:300,getContext:()=>c};
 T.draw(canvas,1,1,{routeData:extended,seed:12,memories:[memory],steps:{phaseA:1,phaseB:2,cadenceA:1.5,cadenceB:1.7}});
 T.draw(canvas,1,1,{routeData:extended,map:true});
});
test('섬 확대 제한과 등비 렌더링',()=>{
 const small=T.outline(1,1,[{x:196,y:150}]);assert.equal(T.camera(small).scale,1);
 const large=T.outline(1,1,[{x:-500,y:150},{x:900,y:150}]);assert(T.camera(large).scale<1);
 for(const [w,h]of [[393,600],[393,180],[430,350]]){
  const transforms=[],c=new Proxy({setTransform:(...v)=>transforms.push(v)},{get:(o,k)=>k in o?o[k]:()=>{}});
  const canvas={clientWidth:w,clientHeight:h,getContext:()=>c};T.draw(canvas,1,0,{routeData:[{x:196,y:150}]});
  const last=transforms.at(-1);assert.equal(last[0],last[3]);
  const p={x:125,y:180},pixel=T.pixelPoint(canvas,p),back=T.canvasPoint(canvas,pixel.x,pixel.y);assert(Math.abs(back.x-p.x)<1e-9&&Math.abs(back.y-p.y)<1e-9);
 }
});
