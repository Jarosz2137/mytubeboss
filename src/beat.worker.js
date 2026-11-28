import {computeBeat} from './beatCompute.js';
self.onmessage=async({data})=>{
  const {id,channels,rate}=data,at=performance.now(),stages={};
  try{
    const result=await computeBeat(channels,rate,{stage:(name,ms)=>{stages[name]=Math.round(ms*10)/10;}});
    const transfer=[result.env.buffer,...result.bands.map(b=>b.buffer)];
    if(result.structure?.energy)transfer.push(result.structure.energy.buffer);
    self.postMessage({id,result,workerMs:Math.round(performance.now()-at),stages},transfer);
  }catch(e){self.postMessage({id,error:String(e?.message||e)});}
};
