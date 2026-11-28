import { analyseStructure } from './beatStructure.js';
import { estimateBeatGrid } from './beatGrid.js';
import { measureEdges } from './transition.js';
export const BAND_HZ=[55,110,220,440,880,1600,2800,3700];
// The same biquad, RMS and normalisation as the prior BEAT implementation.
// A cooperative yield is supplied only for the main-thread compatibility path.
export async function computeBeat(channels,rate,{obsolete=()=>false,yieldWork=false,stage=()=>{}}={}){
  const length=channels[0]?.length||0,frame=Math.max(1,Math.round(rate*.02));
  if(!length||!Number.isFinite(rate)||rate<=0)throw Error('empty PCM');
  const stop=()=>{if(obsolete())throw new DOMException('Cancelled','AbortError');};
  const timed=async(name,fn)=>{const at=performance.now();try{return await fn();}finally{stage(name,performance.now()-at);}};
  const edges=measureEdges({sampleRate:rate,length,numberOfChannels:channels.length,getChannelData:i=>channels[i]});
  const filterRms=async(type,hz,q=1)=>{
    const omega=2*Math.PI*Math.min(hz,rate*.499)/rate,c=Math.cos(omega),sn=Math.sin(omega);
    const alpha=sn/(2*(type==='bandpass'?q:Math.pow(10,q/20)));
    const a0=1+alpha,a1=-2*c/a0,a2=(1-alpha)/a0;
    const b0=(type==='lowpass'?(1-c)/2:type==='highpass'?(1+c)/2:alpha)/a0;
    const b1=type==='bandpass'?0:(type==='lowpass'?2*b0:-2*b0),b2=type==='bandpass'?-b0:b0;
    const out=new Float32Array(Math.floor(length/frame));
    let z1=0,z2=0,deadline=performance.now()+6;
    for(let i=0;i<out.length;i++){
      let sum=0;
      for(let j=i*frame,end=j+frame;j<end;j++){
        let x=0;for(const ch of channels)x+=ch[j];x/=channels.length;
        const y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;sum+=y*y;
      }
      out[i]=Math.sqrt(sum/frame);
      if(yieldWork&&(i&63)===63&&performance.now()>=deadline){
        await new Promise(resolve=>setTimeout(resolve,0));stop();deadline=performance.now()+6;
      }
    }
    return out;
  };
  const bassEnergy=await timed('bass',()=>filterRms('lowpass',150));stop();
  const bands=[];
  for(const hz of BAND_HZ){
    const e=await timed('band.'+hz,()=>filterRms(hz<100?'lowpass':hz>3500?'highpass':'bandpass',hz,1.1));stop();
    const sorted=e.slice().sort(),p=sorted[Math.floor(sorted.length*.985)]||1e-6;
    for(let i=0;i<e.length;i++)e[i]=Math.min(1,Math.pow(e[i]/p,.8));
    bands.push(e);
  }
  let drop=null;
  const n=bassEnergy.length,W=200,energy=new Float32Array(n);
  for(let i=0;i<n;i++){let e=0;for(const b of bands)e+=b[i];energy[i]=e;}
  const pre=new Float32Array(n+1);
  for(let i=0;i<n;i++)pre[i+1]=pre[i]+energy[i];
  const avgWindow=(a,b)=>(pre[Math.min(n,b)]-pre[Math.max(0,a)])/Math.max(1,Math.min(n,b)-Math.max(0,a));
  let best=-1,bestI=-1;
  for(let i=Math.floor(n*.12);i<n*.85;i+=10){
    const jump=avgWindow(i,i+W)-avgWindow(i-W,i),score=jump+avgWindow(i,i+W)*.25;
    if(score>best){best=score;bestI=i;}
  }
  if(bestI>0)drop=bestI/50;
  const env=new Float32Array(n);let avg=bassEnergy[0]||0;
  for(let i=0;i<n;i++){avg=avg*.96+bassEnergy[i]*.04;env[i]=Math.max(0,bassEnergy[i]-avg*1.08);}
  const sorted=env.slice().sort(),p=sorted[Math.floor(sorted.length*.97)]||1e-6;
  for(let i=0;i<n;i++)env[i]=Math.min(1,env[i]/p);
  const grid=await timed('grid',()=>estimateBeatGrid(env));
  const structure=await timed('structure',()=>analyseStructure(bands,env));stop();
  return {env,bands,drop,edges,grid,structure};
}
