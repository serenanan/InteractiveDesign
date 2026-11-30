const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function block(start,end){return source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));}
function fixture(){
 const friends=[{id:'a',name:'아청'},{id:'b',name:'샤오린'},{id:'c',name:'小云'}],journals={a:[{id:'a-0'},{id:'a-1'}],b:[{id:'b-0'}],c:[{id:'c-0'}]};
 const ctx={friends,journals,state:{friend:0,selected:1,page:'detail'},selectedIslandByFriend:{},currentFriend:()=>friends[ctx.state.friend],currentList:()=>journals[friends[ctx.state.friend].id],esc:s=>s,RoomClient:{snapshot:()=>({session:{personId:'me',friendIndex:2}}),setFriend:()=>{}},render:()=>{},paired:()=>false,Profile:{get:()=>({name:'我'})},Social:{list:async()=>({friends:[{id:'new',name:'另一个朋友',avatar:'🌿'}]})},socialRefreshing:false,socialStarted:true,toast:()=>{}};
 vm.createContext(ctx);vm.runInContext(block('function chooseFriend(','const currentList='),ctx);vm.runInContext(block('function syncRoomFriend(','// ---------- 초대 링크'),ctx);vm.runInContext(block('function installFriend(','async function startSocial('),ctx);return ctx;
}
test('백그라운드 갱신 시 친구와 섬 선택 유지',async()=>{
 const c=fixture();vm.runInContext(block('RoomClient.onChange(room=>{','RoomClient.onError(error=>{'),Object.assign(c,{connectionFailureSince:0,reconnectNeedsPause:false,lastPairStatus:'',RoomClient:{...c.RoomClient,onChange:fn=>c.listener=fn}}));
 c.listener({status:'lobby',people:[{id:'me'},{id:'peer',profileId:'x',name:'小云',avatar:'🌙'}]});
 await c.refreshFriends();assert.equal(c.state.friend,0);assert.equal(c.state.selected,1);assert.equal(c.state.page,'detail');assert.equal(c.currentList()[c.state.selected].id,'a-1');
});
test('친구별 섬 선택과 빈 목록 처리',()=>{
 const c=fixture();c.chooseFriend(1);assert.equal(c.state.selected,0);c.chooseFriend(0);assert.equal(c.state.selected,1);
 c.friends.push({id:'empty'});c.journals.empty=[];c.chooseFriend(3);assert.equal(c.currentList().length,0);assert.equal(c.state.selected,0);
});
test('홈을 떠난 뒤 오래된 스크롤 이벤트 무시',()=>{
 const c=fixture();let scroll,callback;const box={scrollLeft:0,isConnected:true,addEventListener:(event,fn)=>{if(event==='scroll')scroll=fn;}};
 Object.assign(c,{$:()=>box,setTimeout:fn=>callback=fn,clearTimeout:()=>{},document:{querySelectorAll:()=>[]},selectFriend:()=>{}});
 vm.runInContext(block('function setupCarousel(){','function selectFriend('),c);c.state.page='home';c.setupCarousel();box.scrollLeft=572;scroll();c.state.page='detail';box.isConnected=false;callback();assert.equal(c.state.friend,0);
});
test('산책 소유 친구에게 섬 저장',()=>{
 const c=fixture();c.state.friend=1;c.state.walk={friendId:'a',id:'new-island',progress:1,seed:1,paired:false};
 Object.assign(c,{MotionSensor:{stop:()=>{}},GPS:{stop:()=>{}},$:()=>({value:'测试岛'}),Terrain:{outline:()=>[],route:[]},routeFor:()=>null,closeSheet:()=>{},go:page=>c.state.page=page});
 vm.runInContext(block('function saveWalk(){','function fireworksLayout('),c);c.saveWalk();assert.equal(c.journals.a.at(-1).id,'new-island');assert.equal(c.journals.b.length,1);assert.equal(c.state.friend,0);assert.equal(c.state.page,'overview');
});
test('방 상태가 바뀔 때만 화면 갱신',()=>{
 let renders=0;const content={dataset:{}};const ctx={document:{querySelector:()=>content},render:()=>renders++};vm.createContext(ctx);vm.runInContext(block('function refreshLobby(room){','function mapOptions('),ctx);
 const room={code:'ABC123',status:'lobby',people:[{id:'a',name:'아청',avatar:'🌙',ready:false,online:true,lastSeen:0}]};
 ctx.refreshLobby(room);assert.equal(renders,1);
 for(let i=0;i<20;i++){room.people[0].lastSeen=i;ctx.refreshLobby(room);}assert.equal(renders,1);
 room.people[0].ready=true;ctx.refreshLobby(room);assert.equal(renders,2);
});
