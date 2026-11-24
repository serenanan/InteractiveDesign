/* 每秒交换一次状态。服务器掌管开始/일시 정지/结束，手机不互相猜测状态。 */
const RoomClient=(()=>{
  let session=null,room=null,callback=()=>{},errorCallback=()=>{},busy=false,timer=null,lost=false;
  try{session=JSON.parse(sessionStorage.getItem('between-steps-room')||'null');}catch{}
  const save=()=>{try{if(session)sessionStorage.setItem('between-steps-room',JSON.stringify(session));else sessionStorage.removeItem('between-steps-room');}catch{}};
  async function request(path,method='GET',data){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
    try{const response=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json',...(Social.token()?{'X-Profile-Token':Social.token()}:{}),...(session?{Authorization:'Bearer '+session.token}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal,cache:'no-store'});if(!(response.headers.get('content-type')||'').includes('application/json'))throw Object.assign(new Error('이 주소에는 동행 서버가 연결되지 않았어요. 전체 서비스 링크로 열어 주세요.'),{status:response.status||503});const result=await response.json();if(!response.ok)throw Object.assign(new Error(result.error||'연결하지 못했어요'),{status:response.status});return result;}
    catch(e){if(e instanceof SyntaxError)throw new Error('함께 걷기 서버가 실행 중이 아니에요. Node 서버를 실행해 주세요');throw e;}
    finally{clearTimeout(timeout);}
  }
  function receive(value){if(room&&room.code===value.code&&value.revision<room.revision)return;room=value;lost=false;callback(value);}
  async function connect(action,name,code,friendIndex){const value=await request(action==='create'?'rooms':`rooms/${String(code).toUpperCase()}/join`,'POST',{name,profile:{...Profile.get(),id:Social.id()||Profile.get()?.id}});session={code:value.room.code,token:value.token,personId:value.personId,friendIndex};save();receive(value.room);return value.room;}
  async function send(action,data={}){if(!session)throw new Error('먼저 방을 만들거나 참여해 주세요');const expected=session;const value=await request(`rooms/${session.code}/${action}`,'POST',data);if(session===expected)receive(value);return value;}
  async function poll(){if(!session||busy||document.hidden)return;busy=true;const expected=session;try{const value=await request('rooms/'+session.code);if(session===expected)receive(value);}catch(e){lost=true;errorCallback(e);if(e.status===401||e.status===404)disconnect();}finally{busy=false;}}
  function disconnect(){session=null;room=null;lost=false;save();callback(null);}
  async function leave(){try{if(session)await request(`rooms/${session.code}/leave`,'POST',{});}finally{disconnect();}}
  function start(){if(!timer)timer=setInterval(poll,1000);poll();}
  function snapshot(){return {session,room,lost};}
  return {setFriend:index=>{if(session){session.friendIndex=index;save();}},connect,send,poll,leave,start,snapshot,request,onChange:fn=>callback=fn,onError:fn=>errorCallback=fn};
})();
