/* 岛屿与路线：只使用浏览器自带的 Canvas，不需要安装 p5.js。
   演示路线与真实 GPS 路线共用同一套绘制；GPS 使用固定世界坐标。 */
const Terrain = (() => {
  const anchors = [[61,207],[78,159],[111,142],[144,158],[174,137],[186,94],[225,82],[260,107],[273,155],[305,174],[285,211],[245,223],[210,201],[164,224],[118,216]];
  const route = [];
  for(let i=1;i<anchors.length;i++){
    const a=anchors[i-1],b=anchors[i];
    for(let j=0;j<8;j++)route.push({x:a[0]+(b[0]-a[0])*j/8,y:a[1]+(b[1]-a[1])*j/8});
  }
  route.push({x:118,y:216});
  // Stable random routes give each example its own silhouette and matching shoreline.
  function demoRoute(seed){let value=seed>>>0;const random=()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};const rx=65+random()*60,ry=32+random()*55,angle=random()*Math.PI,phase=random()*Math.PI*2,vertices=[];
    for(let i=0;i<12;i++){const a=i*Math.PI*2/12,bulge=.72+random()*.35+.16*Math.cos(a-phase),x=Math.cos(a)*rx*bulge,y=Math.sin(a)*ry*bulge;vertices.push({x:196.5+x*Math.cos(angle)-y*Math.sin(angle),y:140+(x*Math.sin(angle)+y*Math.cos(angle))*.72});}
    const result=[];for(let i=0;i<vertices.length;i++){const a=vertices[i],b=vertices[(i+1)%vertices.length];for(let j=0;j<8;j++)result.push({x:a.x+(b.x-a.x)*j/8,y:a.y+(b.y-a.y)*j/8});}result.push({...vertices[0]});result.demo=true;return result;
  }
  const at = (progress,routeData=route) => routeData[Math.min(routeData.length-1,Math.floor(Math.max(0,Math.min(1,progress))*(routeData.length-1)))];
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  // 把路线周围的地形种子包成岛屿。边界是艺术表达，不是实际探索范围。
  function hull(points){
    const a=[...points].sort((p,q)=>p.x-q.x||p.y-q.y);const low=[],high=[];
    for(const p of a){while(low.length>=2&&cross(low.at(-2),low.at(-1),p)<=0)low.pop();low.push(p);}
    for(const p of a.reverse()){while(high.length>=2&&cross(high.at(-2),high.at(-1),p)<=0)high.pop();high.push(p);}
    return low.slice(0,-1).concat(high.slice(0,-1));
  }
  function outline(progress,seed=1,routeData=route){
    const route=routeData;
    const n=Math.floor(progress*(route.length-1)),points=[];
    for(let i=0;i<=n;i+=(i===n?4:Math.min(4,n-i))){const p=route[i];for(let j=0;j<9;j++){
      const angle=j*Math.PI*2/9;const radius=25+6*Math.sin(i*.16+j*1.7+seed*.91);
      points.push({x:p.x+Math.cos(angle)*radius,y:p.y+Math.sin(angle)*radius*.78});
    }}return hull(points);
  }
  function polygon(c,points,color,dy=0){c.beginPath();points.forEach((p,i)=>{i?c.lineTo(p.x,p.y+dy):c.moveTo(p.x,p.y+dy)});c.closePath();c.fillStyle=color;c.fill();}
  function path(c,progress,color,offset=0,routeData=route){
    const route=routeData;
    const n=Math.floor(progress*(route.length-1));c.beginPath();route.slice(0,n+1).forEach((p,i)=>i&&!p.breakBefore?c.lineTo(p.x+offset,p.y+offset):c.moveTo(p.x+offset,p.y+offset));c.strokeStyle=color;c.lineWidth=1.8;c.setLineDash([2,6]);c.lineCap='round';c.stroke();c.setLineDash([]);
  }

  function clipPlane(poly,a,b,limit){
    const result=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],dp=a*p.x+b*p.y-limit,dq=a*q.x+b*q.y-limit;
      if(dp<=0)result.push(p);
      if((dp<=0)!==(dq<=0)){const t=dp/(dp-dq);result.push({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)});}
    }return result;
  }
  function inside(p,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }return hit;}
  function edgeDistance(p,poly){return Math.min(...poly.map((a,i)=>{const b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
  }));}
  const sizes=[[23,21],[28,22],[22,23],[42,22],[22,21],[25,27],[40,45],[44,57]];
  let sprites=[];
  function setDecorations(list){sprites=list;}
  function placements(poly,seed=1,memories=[],routeData=route){
    let value=seed>>>0;const random=()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
    const accepted=[];
    // 一段声音只生成一个装饰；没有声音时，岛面保持空白。
    memories.forEach((memory,memoryIndex)=>{
      // 保存的是岛屿坐标，不是屏幕坐标；生长、回放和缩放均不会重新排放。
      if(memory.decoration){accepted.push({...memory.decoration,memoryIndex});return;}
      const placementPoly=memory.birthGeometry||outline(memory.position,seed,routeData);
      const kind=[1,7,4,0,2,3,6,5][(memoryIndex+seed%8)%8];
      const original=sizes[kind],near=memory.worldPosition||at(memory.position,routeData);
      const minX=Math.min(...placementPoly.map(p=>p.x)),maxX=Math.max(...placementPoly.map(p=>p.x));
      const minY=Math.min(...placementPoly.map(p=>p.y)),maxY=Math.max(...placementPoly.map(p=>p.y));
      for(let attempt=0;attempt<400;attempt++){
        const scale=attempt<170?1:attempt<250?.65:attempt<330?.4:.25,[w,h]=original.map(n=>n*scale);
        const x=attempt<90?near.x+(random()-.5)*100:minX+random()*(maxX-minX);
        const y=attempt<90?near.y+(random()-.5)*90:minY+random()*(maxY-minY);
        const corners=[{x:x-w/2,y:y-h},{x:x+w/2,y:y-h},{x:x-w/2,y},{x:x+w/2,y}];
        if(!corners.every(p=>inside(p,placementPoly)&&edgeDistance(p,placementPoly)>=9))continue;
        if(accepted.some(p=>Math.abs(x-p.x)<(w+p.w)/2+16&&Math.abs((y-h/2)-(p.y-p.h/2))<(h+p.h)/2+14))continue;
        memory.decoration={kind,x,y,w,h};
        accepted.push({...memory.decoration,memoryIndex});break;
      }
    });
    // Tiny GPS islands need less margin and compact spacing; each memory still owns one sprite.
    memories.forEach((memory,memoryIndex)=>{if(memory.decoration)return;const shape=memory.birthGeometry||poly,kind=[1,7,4,0,2,3,6,5][(memoryIndex+seed%8)%8],size=sizes[kind];
      const xs=shape.map(p=>p.x),ys=shape.map(p=>p.y),cx=xs.reduce((a,b)=>a+b,0)/xs.length,cy=ys.reduce((a,b)=>a+b,0)/ys.length;
      for(const scale of [.4,.25,.16,.1]){if(memory.decoration)break;const w=size[0]*scale,h=size[1]*scale;
        for(let y=Math.min(...ys)+h;y<=Math.max(...ys);y+=2){if(memory.decoration)break;for(let x=Math.min(...xs)+w/2;x<=Math.max(...xs)-w/2;x+=2){
          if(![{x:x-w/2,y:y-h},{x:x+w/2,y:y-h},{x:x-w/2,y},{x:x+w/2,y}].every(p=>inside(p,shape)&&edgeDistance(p,shape)>=1))continue;
          if(accepted.some(p=>Math.abs(x-p.x)<(w+p.w)/2+1&&Math.abs(y-h/2-(p.y-p.h/2))<(h+p.h)/2+1))continue;
          memory.decoration={kind,x,y,w,h};break;
        }}
      }
      if(!memory.decoration)memory.decoration={kind,x:cx+Math.sin(memoryIndex*2.4)*5,y:cy+Math.cos(memoryIndex*2.4)*4,w:size[0]*.12,h:size[1]*.12};
      accepted.push({...memory.decoration,memoryIndex});
    });
    return accepted.sort((a,b)=>a.y-b.y);
  }
  function drawDecorations(c,points,seed,memories,progress,selectedMemory=-1,routeData=route){
    for(const p of placements(points,seed,memories,routeData)){
      if(memories[p.memoryIndex].position>progress)continue;
      const image=sprites[p.kind];if(!image?.complete||!image.naturalWidth)continue;
      c.save();
      if(p.memoryIndex===selectedMemory){
        // 光晕沿道具透明轮廓出现，底部微亮，便于看出当前选中了哪段声音。
        c.beginPath();c.ellipse(p.x,p.y-3,p.w*.78,Math.max(7,p.h*.18),0,0,Math.PI*2);
        c.fillStyle='#f5ffe9b3';c.fill();c.strokeStyle='#b9d88eaa';c.lineWidth=1;c.stroke();
        c.shadowColor='#faffc0';c.shadowBlur=18;c.shadowOffsetY=0;
        c.drawImage(image,p.x-p.w/2,p.y-p.h,p.w,p.h);
        c.shadowColor='#e0f6a8';c.shadowBlur=12;
      }else{c.shadowColor='#7f7d6633';c.shadowBlur=3;c.shadowOffsetY=2;}
      c.drawImage(image,p.x-p.w/2,p.y-p.h,p.w,p.h);c.restore();
    }
  }


  function clipPolygon(c,points){
    c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.clip();
  }
  // 两人的模拟脚步节奏共同决定纹理振幅与交叠强弱。
  // 纹理是路线两侧的窄色带，仅裁切在两个顶面中，不画到岛侧面或海面上。
  function drawStepTexture(c,progress,time,dy,steps=null,routeData=route){
    const route=routeData;
    const count=Math.floor(progress*(route.length-1));if(count<2)return;
    if(route.some(p=>p.breakBefore)){
      let start=0;for(let i=1;i<=count+1;i++)if(i===count+1||route[i]?.breakBefore){drawStepTexture(c,1,time,dy,steps,route.slice(start,i).map(p=>({...p,breakBefore:false})));start=i;}return;
    }
    const beatA=steps?.phaseA??time*1.62,beatB=steps?.phaseB??time*1.47+.45;
    const together=(1+Math.cos((beatA-beatB)*Math.PI*2))/2;
    // 沿路线两侧摆动的连续曲线：两个步频共同影响振幅，波峰不等高、不等距。
    for(let person=0;person<2;person++){
      const beat=person?beatB:beatA,line=[],base=[];let distance=0;
      const cadence=steps?(person?steps.cadenceB:steps.cadenceA):(person?1.47:1.62); // 模拟步频越快，沿路线的波峰间距越小。
      for(let i=0;i<=count;i++){
        const p=route[i];if(i)distance+=Math.hypot(p.x-route[i-1].x,p.y-route[i-1].y);
        const prev=route[Math.max(0,i-4)],next=route[Math.min(route.length-1,i+4)];
        const dx=next.x-prev.x,ty=next.y-prev.y,length=Math.hypot(dx,ty)||1;
        const phase=distance*(.145*cadence/1.545)+Math.sin(distance*.021)*.35-beat*.32;
        const amplitude=(7+3*together)*(steps?Math.min(1,cadence/.8):1)*( .88+.12*Math.sin(distance*.037+person));
        const displacement=Math.sin(phase+person*.65)*amplitude+(person?1.5:-1.5);
        line.push({x:p.x-ty/length*displacement,y:p.y+dx/length*displacement+dy});
        const inner=displacement*.22-3;
        base.push({x:p.x-ty/length*inner,y:p.y+dx/length*inner+dy});
      }
      // 沿已确认的波形填充三层色块，不改变原有波峰高度、间距。
      function band(edge,color){
        c.beginPath();c.moveTo(edge[0].x,edge[0].y);
        const boundary=edge.concat([...base].reverse());
        for(let i=1;i<boundary.length-1;i++)c.quadraticCurveTo(boundary[i].x,boundary[i].y,(boundary[i].x+boundary[i+1].x)/2,(boundary[i].y+boundary[i+1].y)/2);
        c.lineTo(boundary.at(-1).x,boundary.at(-1).y);c.closePath();c.fillStyle=color;c.fill();
      }
      const inset=factor=>line.map((p,i)=>({x:base[i].x+(p.x-base[i].x)*factor,y:base[i].y+(p.y-base[i].y)*factor}));
      c.globalAlpha=person?.88:.94;
      band(line,'#fffef5');       // 白色浪尖
      band(inset(.72),'#b5e0d6'); // 浅青色过渡
      band(inset(.40),person?'#8fc5c5':'#8ccbd0'); // 青蓝色波体
    }
    c.globalAlpha=1;
  }

  // 画布尺寸只改变留白，不把 x/y 分别拉伸。
  function canvasView(canvas){const w=canvas.clientWidth||393,h=canvas.clientHeight||300,base=Math.min(w/393,h/300),camera=canvas.islandView||{scale:1,x:0,y:0},scale=base*camera.scale;return {scale,x:(w-393*base)/2+196.5*base*(1-camera.scale)+camera.x,y:(h-300*base)/2+150*base*(1-camera.scale)+camera.y,w,h};}
  function pixelPoint(canvas,p){const v=canvasView(canvas);return {x:v.x+p.x*v.scale,y:v.y+p.y*v.scale};}
  function canvasPoint(canvas,x,y){const v=canvasView(canvas);return {x:(x-v.x)/v.scale,y:(y-v.y)/v.scale};}
  function prepare(canvas){const dpr=Math.min(window.devicePixelRatio||1,2),v=canvasView(canvas);if(canvas.width!==Math.round(v.w*dpr)||canvas.height!==Math.round(v.h*dpr)){canvas.width=Math.round(v.w*dpr);canvas.height=Math.round(v.h*dpr);}const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);c.setTransform(dpr*v.scale,0,0,dpr*v.scale,dpr*v.x,dpr*v.y);return c;}
  function draw(canvas,progress,time,{map=false,walking=false,memories=[],seed=1,geometry=null,thumbnail=false,selectedMemory=-1,steps=null,routeData=null}={}){
    const realRoute=!!routeData&&!routeData.demo;routeData=routeData||route;
    const c=prepare(canvas);const points=geometry||outline(progress,seed,routeData);
    if(thumbnail||realRoute){
      const view=camera(points,thumbnail);
      c.translate(196.5,150);c.scale(view.scale,view.scale);c.translate(-view.cx,-view.cy);
    }
    if(map&&!realRoute){
      c.fillStyle='#e9eee4';c.fillRect(0,0,393,300);c.fillStyle='#d3e3cc';c.fillRect(90,40,215,205);
      c.lineWidth=7;c.strokeStyle='#fff';for(let i=0;i<7;i++){c.beginPath();c.moveTo(i*73-20,0);c.lineTo(i*73+15,300);c.stroke();c.beginPath();c.moveTo(0,i*57);c.lineTo(393,i*57+20);c.stroke();}
      c.fillStyle='#7d947e';c.font='13px sans-serif';c.fillText('서울숲 · 서울숲',130,140);c.fillText('체험 경로 · 실제 지도가 아니에요',100,282);
    }else if(!map){
      const cx=points.reduce((s,p)=>s+p.x,0)/points.length,cy=points.reduce((s,p)=>s+p.y,0)/points.length;
      const expand=points.map(p=>({x:cx+(p.x-cx)*1.08,y:cy+(p.y-cy)*1.08}));
      polygon(c,expand,'#7db4ae55',32);polygon(c,expand,'#d4f3e6',22);polygon(c,points,'#c4b49d',26);polygon(c,points,'#d6c2a0',17);polygon(c,points,'#e7d4af',9);polygon(c,points,'#f7ebce');
      // 岛面是一整块水平平面。用不规则多边形拼色，不再画向中心汇聚的三角扇。
      const sites=[{x:55,y:75},{x:145,y:67},{x:248,y:63},{x:332,y:116},
        {x:67,y:190},{x:154,y:149},{x:249,y:172},{x:154,y:248},{x:320,y:255}];
      const colors=['#f9edcf','#f7eaca','#faefd4','#f6e8c9','#f8edcf','#f9eecf','#f7ebcb','#f8eccd','#f5e8c8'];
      sites.forEach((site,i)=>{
        let cell=points.map(p=>({...p}));
        for(let j=0;j<sites.length;j++)if(i!==j){const other=sites[j];
          cell=clipPlane(cell,other.x-site.x,other.y-site.y,(other.x**2+other.y**2-site.x**2-site.y**2)/2);
        }
        if(cell.length>2)polygon(c,cell,colors[i]);
      });
      c.save();clipPolygon(c,points);drawStepTexture(c,progress,time,0,steps,routeData);c.restore();
      // 最高的一层：偏向一侧的浅色台地。面积约为岛面的三分之一，顶面仍然平坦。
      const west=points.reduce((a,b)=>a.x<b.x?a:b);
      const anchor={x:cx*.72+west.x*.28,y:cy*.72+west.y*.28};
      const terrace=points.map(p=>({x:anchor.x+(p.x-anchor.x)*.57,y:anchor.y+(p.y-anchor.y)*.57}));
      c.save();
      c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.clip();
      polygon(c,terrace,'#fff5db',-5); // 奶油白的最高平面
      const light=clipPlane(terrace.map(p=>({x:p.x,y:p.y-5})),.3,1,anchor.y-11+.3*anchor.x);
      if(light.length>2)polygon(c,light,'#fff8e5');
      c.save();clipPolygon(c,terrace.map(p=>({x:p.x,y:p.y-5})));
      drawStepTexture(c,progress,time,-5,steps,routeData);c.restore();
      c.restore();


    }
    if(thumbnail){if(!map)drawDecorations(c,points,seed,memories,progress,selectedMemory,routeData);return;}
    // 岛屿视图由波涛表达行走路径；地图视图保留双人路线供核对。
    if(map){path(c,progress,'#78967b',0,routeData);if(!realRoute)path(c,progress,'#c79f91',5,routeData);}
    const p=at(progress,routeData);
    if(walking){for(let person=0;person<2;person++){
      const px=p.x+person*20,py=p.y-person*10;
      for(let j=0;j<3;j++){const phase=(time*.6+j/3+person*.15)%1;c.beginPath();c.ellipse(px,py,5+phase*37,3+phase*17,0,0,Math.PI*2);c.strokeStyle=person?`rgba(198,143,132,${1-phase})`:`rgba(95,151,124,${1-phase})`;c.lineWidth=1;c.stroke();}
      c.beginPath();c.arc(px,py,5,0,Math.PI*2);c.fillStyle=person?'#c79f91':'#78967b';c.fill();c.strokeStyle='white';c.stroke();
    }}else{c.beginPath();c.arc(p.x,p.y,4,0,Math.PI*2);c.fillStyle='#6d9479';c.fill();}
    // 临时只显示小而安静的声音标记，新的声音烟花效果待设计确定。
    for(const m of (map?memories:[]).filter(m=>m.position<=progress)){
      const p=m.worldPosition||at(m.position,routeData);c.beginPath();c.arc(p.x,p.y,8,0,Math.PI*2);c.fillStyle='#fffdf4';c.fill();
      c.strokeStyle='#829b83';c.lineWidth=1.5;
      for(let i=0;i<3;i++){const h=[5,10,7][i];c.beginPath();c.moveTo(p.x-3+i*3,p.y-h/2);c.lineTo(p.x-3+i*3,p.y+h/2);c.stroke();}
    }
    // 装饰最后绘制，始终盖在路线、波涛与脚步提示上方。
    if(!map)drawDecorations(c,points,seed,memories,progress,selectedMemory,routeData);
  }
  function camera(points,thumbnail=false){const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)+34;return {cx:(minX+maxX)/2,cy:(minY+maxY)/2,scale:Math.min(thumbnail?Infinity:1,345/Math.max(1,maxX-minX),245/Math.max(1,maxY-minY))};}
  function screenPoint(p,points){const view=camera(points);return {x:196.5+(p.x-view.cx)*view.scale,y:150+(p.y-view.cy)*view.scale};}
  function worldPoint(p,points){const view=camera(points);return {x:(p.x-196.5)/view.scale+view.cx,y:(p.y-150)/view.scale+view.cy};}
  return {camera,canvasPoint,pixelPoint,screenPoint,worldPoint,route,demoRoute,at,hull,outline,draw,inside,edgeDistance,placements,setDecorations,clipPlane};
})();

if(typeof module!=='undefined')module.exports=Terrain;
