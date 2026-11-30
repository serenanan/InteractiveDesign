/* Shared Korean area labels for server and same-provider browser recovery. */
(function(root){
function landmarkName(features,lat,lon){
 const props=f=>f.properties||{},near=f=>{const c=f.geometry?.coordinates;return c&&Math.hypot((c[1]-lat)*111000,(c[0]-lon)*111000*Math.cos(lat*Math.PI/180))<=100;},contains=f=>{const e=props(f).extent;return Array.isArray(e)&&e.length===4&&lon>=e[0]&&lon<=e[2]&&lat<=e[1]&&lat>=e[3];};
 // Prefer a park/attraction only when its extent contains the point or it is very close.
 const landmark=features.find(f=>{const p=props(f);return p.name&&((p.osm_key==='leisure'&&['park','garden','nature_reserve'].includes(p.osm_value))||(p.osm_key==='tourism'&&['theme_park','zoo','attraction'].includes(p.osm_value)))&&(contains(f)||near(f));});
 return landmark?String(props(landmark).name).slice(0,100):'';
}
function areaLabel(features,lat,lon){
 const landmark=landmarkName(features,lat,lon);if(landmark)return landmark;const props=f=>f.properties||{};
 const p=features.map(props).find(p=>(p.locality&&!/^\d+(통|반)$/.test(p.locality)?p.locality:'')||p.district)||{};
 const place=features.map(props).find(p=>p.osm_key==='place'&&['neighbourhood','quarter','suburb','village','town','city'].includes(p.osm_value)&&p.name);
 return String((p.locality&&!/^\d+(통|반)$/.test(p.locality)?p.locality:'')||p.district||place?.name||features.map(props).find(p=>p.city||p.county)?.city||features.map(props).find(p=>p.county)?.county||'').slice(0,100);
}
const api={landmarkName,areaLabel};if(typeof module!=='undefined')module.exports=api;else root.PlaceLabels=api;
})(globalThis);
