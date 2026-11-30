/* Bounded PCM buffer. Each exported WAV is independently playable: no container slicing. */
(function(root){
 const RATE=16000;
 class Ring {
  constructor(rate=RATE,seconds=75){this.rate=rate;this.data=new Float32Array(rate*seconds);this.total=0;}
  push(samples){for(const value of samples)this.data[this.total++%this.data.length]=value;}
  clear(){this.data.fill(0);this.total=0;}
  clip(end=this.total,seconds=60){end=Math.max(0,Math.min(this.total,Math.floor(end)));const start=Math.max(0,this.total-this.data.length,end-Math.round(seconds*this.rate));if(end<=start)return new Float32Array();return Float32Array.from({length:end-start},(_,i)=>this.data[(start+i)%this.data.length]);}
 }
 function wav(samples,rate=RATE){const bytes=new ArrayBuffer(44+samples.length*2),v=new DataView(bytes);const str=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i));};str(0,'RIFF');v.setUint32(4,36+samples.length*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples.length*2,true);samples.forEach((x,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,x))*(x<0?32768:32767),true));return bytes;}
 const command=text=>{const normalized=String(text).normalize('NFC').replace(/[^가-힣a-z0-9]/gi,'');return ['기억저장','기억압수'].some(phrase=>normalized.includes(phrase));};
 const api={Ring,wav,command,RATE};if(typeof module!=='undefined')module.exports=api;else root.VoiceBuffer=api;
})(globalThis);
