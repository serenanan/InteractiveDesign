/* Recognition and bounded recording have independent lifecycles. No background capture. */
const VoiceMemory=(()=>{
 let preparedContext,authorized=false,ctx,stream,source,node,recognition,ring=new VoiceBuffer.Ring(),enabled=false,starting=false,generation=0,recognitionBlocked=false,restarts=0,restartTimer,lastCapture=-Infinity,lastData=0,speechStart=0,speechSample=0,sessionStart=0;
 let heard='',status='음성 기록 꺼짐',speech='음성 기록을 켜면 최근 60초를 담을 수 있어요',handler=()=>{},notify=()=>{};
 const active=()=>enabled&&ctx?.state==='running'&&performance.now()-lastData<2500&&ring.total>0;
 function emit(){notify({enabled,starting,status,speech,heard,available:active()});}
 function stop(message='음성 기록 꺼짐'){
  generation++;heard='';enabled=false;starting=false;clearTimeout(restartTimer);if(recognition){recognition.onend=null;try{recognition.abort();}catch{}recognition=null;}
  if(stream)stream.getTracks().forEach(t=>{t.onended=null;t.onmute=null;t.stop();});node?.disconnect();source?.disconnect();if(ctx){ctx.onstatechange=null;ctx.close().catch(()=>{});}ctx=stream=source=node=null;if(preparedContext){preparedContext.close().catch(()=>{});preparedContext=null;}ring.clear();status=message;speech='다시 켜면 새로 임시 기록해요';emit();
 }
 function recognize(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR||recognitionBlocked){speech='음성 명령을 사용할 수 없어요 · 기억 압수! 버튼은 사용할 수 있어요';emit();return;}
  let r;try{r=recognition=new SR();}catch{recognitionBlocked=true;speech='음성 명령 사용 불가 · 수동 저장 가능';emit();return;}r.lang='ko-KR';r.continuous=true;r.interimResults=true;let fired=new Set();
  r.onstart=()=>{speech='“기억 저장” 또는 “기억 압수” · 듣는 중';emit();};
  r.onspeechstart=()=>{speechStart=performance.now();speechSample=ring.total;};
  r.onresult=e=>{if(!enabled||recognition!==r)return;for(let i=e.resultIndex;i<e.results.length;i++){
   heard=String(e.results[i][0]?.transcript||'').slice(-120);
   if(!fired.has(i)&&VoiceBuffer.command(e.results[i][0].transcript)){fired.add(i);const now=performance.now();const end=speechStart&&now-speechStart<8000?speechSample:Math.max(0,ring.total-VoiceBuffer.RATE*2.5);capture('voice',end);}
  }emit();};
  r.onerror=e=>{if(recognition!==r)return;if(['not-allowed','service-not-allowed','audio-capture','language-not-supported','network'].includes(e.error)){recognitionBlocked=true;clearTimeout(restartTimer);speech='음성 명령 연결 안 됨 · 기억 압수! 버튼으로 저장해 주세요';try{r.abort();}catch{}}else speech='음성 명령 재연결 중 · 수동 저장 가능';emit();};
  r.onend=()=>{if(!enabled||recognition!==r||recognitionBlocked)return;if(++restarts>12){recognitionBlocked=true;speech='음성 명령이 중단됐어요 · 수동 저장 가능';emit();return;}speech='음성 명령 재연결 중 · 수동 저장 가능';emit();restartTimer=setTimeout(()=>{if(enabled)recognize();},1200);};
  try{r.start();}catch{recognitionBlocked=true;speech='음성 명령 사용 불가 · 수동 저장 가능';emit();}
 }
 async function authorize(){
  const ticket=++generation;
  try{const AC=window.AudioContext||window.webkitAudioContext;if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!AC)throw new Error('이 브라우저에서는 마이크를 사용할 수 없어요');
   if(preparedContext)await preparedContext.close();preparedContext=new AC();await preparedContext.resume();const media=await navigator.mediaDevices.getUserMedia({audio:true});media.getTracks().forEach(t=>t.stop());if(ticket!==generation)return false;if(document.hidden){stop();return false;}authorized=true;status='마이크 준비 완료';emit();return true;
  }catch(e){stop(e.name==='NotAllowedError'?'마이크 권한이 필요해요':e.message);return false;}
 }
 async function start(useRecognition=true){
  if(enabled||starting)return;starting=true;const ticket=++generation;status='마이크 연결 중…';emit();
  try{
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('HTTPS에서 마이크를 사용할 수 있어요');
   const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw new Error('이 브라우저는 최근 소리 저장을 지원하지 않아요');
   ctx=preparedContext||new AC();preparedContext=null;await ctx.resume();const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true}});
   if(ticket!==generation){media.getTracks().forEach(t=>t.stop());return;}stream=media;
   if(!ctx.audioWorklet)throw new Error('이 브라우저는 최근 소리 저장을 지원하지 않아요. 다른 브라우저에서 시도해 주세요');
   await ctx.audioWorklet.addModule('voice-worklet.js');if(ticket!==generation)return;
   ring.clear();source=ctx.createMediaStreamSource(stream);node=new AudioWorkletNode(ctx,'shore-capture');
   node.port.onmessage=e=>{if(!enabled||ticket!==generation)return;ring.push(e.data);lastData=performance.now();status='최근 60초 임시 기록 중';};source.connect(node);node.connect(ctx.destination);
   enabled=true;starting=false;sessionStart=performance.now();lastData=performance.now();lastCapture=-Infinity;recognitionBlocked=false;restarts=0;
   stream.getAudioTracks().forEach(t=>{t.onended=()=>stop('마이크가 중단됐어요 · 다시 켜 주세요');t.onmute=()=>stop('마이크가 중단됐어요 · 다시 켜 주세요');});
   ctx.onstatechange=()=>{if(enabled&&ctx.state!=='running')stop('음성 기록이 중단됐어요 · 다시 켜 주세요');};
   status='소리를 기다리는 중…';if(useRecognition)recognize();else speech='음성 명령 꺼짐 · 기억 압수! 버튼으로 저장해 주세요';emit();
  }catch(e){if(ticket!==generation)return;stop(e.name==='NotAllowedError'?'마이크 권한이 필요해요 · 브라우저 설정을 확인해 주세요':e.message);}
 }
 function capture(kind='manual',end=ring.total){
  const now=performance.now();if(!active()){status='녹음된 소리가 없어요 · 마이크 상태를 확인해 주세요';emit();return false;}
  if(now-lastCapture<4000)return false;
  const samples=ring.clip(end,60);if(samples.length<VoiceBuffer.RATE*.25){status='아직 담을 소리가 부족해요 · 잠시 후 다시 눌러 주세요';emit();return false;}
  const blob=new Blob([VoiceBuffer.wav(samples)],{type:'audio/wav'});lastCapture=now;
  const lag=(ring.total-Math.min(end,ring.total))/VoiceBuffer.RATE;
  handler({blob,duration:samples.length/VoiceBuffer.RATE,lag,kind,capturedAt:now,sessionStart});return true;
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('화면을 떠나 음성 기록을 멈췄어요 · 다시 켜 주세요');});
 window.addEventListener('pagehide',()=>stop());
 return {start,stop,capture,authorize,authorized:()=>authorized,onCapture:fn=>handler=fn,onChange:fn=>notify=fn,snapshot:()=>({enabled,starting,status,speech,heard,available:active()}),tick:()=>{if(enabled&&performance.now()-lastData>5000)stop('음성 입력이 중단됐어요 · 다시 켜 주세요');else emit();}};
})();
