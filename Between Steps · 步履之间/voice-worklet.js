class StepCapture extends AudioWorkletProcessor {
 constructor(){super();this.phase=0;this.sum=0;this.count=0;this.batch=[];}
 process(inputs){const channels=inputs[0];if(!channels?.length)return true;for(let i=0;i<channels[0].length;i++){let value=0;for(const ch of channels)value+=ch[i]/channels.length;this.sum+=value;this.count++;this.phase+=16000;if(this.phase>=sampleRate){this.phase-=sampleRate;this.batch.push(this.sum/this.count);this.sum=0;this.count=0;}}if(this.batch.length>=1024){const data=Float32Array.from(this.batch);this.port.postMessage(data,[data.buffer]);this.batch=[];}return true;}
}
registerProcessor('shore-capture',StepCapture);
