/* 지도는 사용자가 동의한 뒤에만 OpenStreetMap 타일을 요청합니다.
   Leaflet은 프로젝트 안에 포함되어 있으며, 녹음 파일은 지도 서비스에 전송하지 않습니다. */
const StreetMap=(()=>{
  const views=new Map();let allowed=false,active=null;
  const tileURL='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function demoPoint(p){const lat=37.5445;return {lat:lat-(p.y-150)*2/6371000*180/Math.PI,lon:127.0374+(p.x-196.5)*2/6371000/Math.cos(lat*Math.PI/180)*180/Math.PI};}
  function usable(p){return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85.05&&Math.abs(p.lon)<=180;}
  function data(walk,time=Infinity){
    const real=walk.gpsMode==='real';
    const all=real?(walk.track||[]).filter(usable):Terrain.route.map((p,i)=>({...demoPoint(p),elapsed:i/(Terrain.route.length-1)*(walk.duration||90)}));
    const points=real?all.filter(p=>(p.elapsed||0)<=time):all.slice(0,Math.max(1,Math.floor((time===Infinity?walk.progress:Math.min(walk.progress,time/(walk.duration||1)))*(all.length-1))+1));
    return {real,all,points};
  }
  function segments(points){const result=[];for(const p of points){if(!result.length||p.breakBefore)result.push([]);result.at(-1).push([p.lat,p.lon]);}return result;}
  function unmount(){if(!active)return;if(active.map){views.set(active.id,{center:active.map.getCenter(),zoom:active.map.getZoom(),follow:active.follow});active.map.remove();}active=null;}
  function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;}
  function mount(canvas,walk,options={}){
    if(active?.canvas===canvas){update(walk,options);return;}
    unmount();canvas.style.visibility='hidden';
    const root=element('section','street-map');root.setAttribute('aria-label','거리 지도와 산책 경로');canvas.parentElement.append(root);
    active={id:walk.id,canvas,root,map:null,follow:true,key:'',walk,options};
    if(!allowed){
      const panel=element('div','map-consent');panel.append(element('strong','','실제 거리에서 우리의 길 보기'));
      panel.append(element('p','','OpenStreetMap 지도를 불러오면 현재 보고 있는 지역의 지도 요청과 IP 주소가 해당 서비스에 전달돼요. 녹음 파일은 전달하지 않아요.'));
      const button=element('button','primary','지도 불러오기');button.type='button';button.onclick=()=>{allowed=true;root.replaceChildren();update(walk,options);};panel.append(button);root.append(panel);return;
    }
    update(walk,options);
  }
  function init(center,track){
    const a=active;if(!window.L){a.root.replaceChildren(element('p','map-message','지도 도구를 불러오지 못했어요. 페이지를 새로고침해 주세요.'));return false;}
    a.root.replaceChildren();const host=element('div','street-map-canvas');a.root.append(host);
    a.map=L.map(host,{zoomControl:false,attributionControl:true,minZoom:3,maxZoom:19,scrollWheelZoom:true,preferCanvas:true});
    a.map.attributionControl.setPrefix(false);
    const saved=views.get(a.id);a.follow=saved?.follow??true;
    const tiles=L.tileLayer(tileURL,{minZoom:3,maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',keepBuffer:0,updateWhenIdle:true,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}).addTo(a.map);
    const status=element('div','map-status','지도를 불러오는 중…');status.setAttribute('role','status');a.root.append(status);a.status=status;
    let failures=0;tiles.on('tileerror',()=>{failures++;status.textContent='지도 연결이 원활하지 않아요. 네트워크를 확인해 주세요.';status.hidden=false;});tiles.on('tileload',()=>{failures=0;status.hidden=true;});
    L.control.zoom({position:'topright',zoomInTitle:'확대',zoomOutTitle:'축소'}).addTo(a.map);
    a.map.on('dragstart',()=>{a.follow=false;});a.map.on('zoomstart',()=>{if(!a.programmatic)a.follow=false;});
    a.programmatic=true;
    if(saved)a.map.setView(saved.center,saved.zoom,{animate:false});
    else if(track.length>1)a.map.fitBounds(track.map(p=>[p.lat,p.lon]),{padding:[28,28],maxZoom:17,animate:false});
    else a.map.setView([center.lat,center.lon],17,{animate:false});
    a.programmatic=false;
    a.layers=L.layerGroup().addTo(a.map);
    const reset=element('button','map-follow','전체 경로');reset.type='button';reset.onclick=()=>{a.follow=true;a.fit=true;a.key='';update(a.walk,a.options);};a.root.append(reset);
    return true;
  }
  function update(walk,options={}){
    const a=active;if(!a||a.id!==walk.id)return;a.walk=walk;a.options=options;if(!allowed)return;
    const {time=Infinity,walking=false,selectedMemory=-1,onMemory=()=>{},fix=null}=options;
    const track=data(walk,time),center=track.points.at(-1)||(track.real&&usable(fix)?fix:null)||(!track.real?demoPoint(Terrain.route[0]):null);
    if(!center){if(!a.map)a.root.replaceChildren(element('p','map-message','위치가 확인되면 이곳에 거리 지도가 나타나요.'));return;}
    if(!a.map&&!init(center,track.all))return;
    const memories=(walk.memories||[]).filter(m=>!m.pendingUpload&&(m.elapsed||0)<=time);
    const key=JSON.stringify([track.points.length,track.points.at(-1),selectedMemory,memories.map(m=>[m.id,m.name,m.position]),walking]);if(a.key===key&&!a.fit)return;a.key=key;
    a.layers.clearLayers();
    for(const line of segments(track.points))if(line.length>1){L.polyline(line,{color:'#ffffff',weight:8,opacity:.95}).addTo(a.layers);L.polyline(line,{color:'#568776',weight:4.5,opacity:1}).addTo(a.layers);}
    const first=track.points[0],last=track.points.at(-1);
    if(first)L.circleMarker([first.lat,first.lon],{radius:6,color:'#fff',weight:3,fillColor:'#507f69',fillOpacity:1}).bindTooltip('출발').addTo(a.layers);
    if(last)L.circleMarker([last.lat,last.lon],{radius:7,color:'#fff',weight:3,fillColor:walking?'#507f69':'#c29785',fillOpacity:1}).bindTooltip(walking?'현재 위치':'도착').addTo(a.layers);
    for(const m of memories){const index=walk.memories.indexOf(m),p=track.real?(m.location||walk.track?.[m.trackIndex]):demoPoint(Terrain.at(m.position));if(!usable(p))continue;
      const icon=L.divIcon({className:'map-sound-marker'+(index===selectedMemory?' selected':''),html:'<span aria-hidden="true">♪</span>',iconSize:[32,32],iconAnchor:[16,16]});
      const label=element('span','',m.name);
      L.marker([p.lat,p.lon],{icon,keyboard:true,title:m.name,alt:m.name}).bindTooltip(label).on('click',()=>onMemory(index)).addTo(a.layers);
    }
    a.programmatic=true;
    if(a.fit){a.fit=false;if(track.all.length>1)a.map.fitBounds(track.all.map(p=>[p.lat,p.lon]),{padding:[28,28],maxZoom:17,animate:false});else a.map.setView([center.lat,center.lon],17,{animate:false});}
    else if(walking&&a.follow&&!a.map.getBounds().pad(-.15).contains([center.lat,center.lon]))a.map.panTo([center.lat,center.lon],{animate:false});
    a.programmatic=false;
    if(!track.real&&!a.root.querySelector('.map-demo-label'))a.root.append(element('span','map-demo-label','경로 미리보기'));
  }
  return {mount,update,unmount,data,segments};
})();
if(typeof module!=='undefined')module.exports=StreetMap;
