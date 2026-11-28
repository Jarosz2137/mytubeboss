// Beat-grid estimation for future two-deck playback. Conservative: no grid for weak evidence.
export function estimateBeatGrid(env,hz=50){
  if(!env||env.length<hz*12||!Number.isFinite(hz)||hz<=0)return null;
  const n=env.length, length=Math.min(n,Math.round(hz*32));
  const start=Math.min(Math.floor(n*.12),n-length);
  const x=new Float32Array(length);
  let mean=0;
  for(let i=0;i<length;i++){x[i]=Math.max(0,Number(env[start+i])||0);mean+=x[i];}
  mean/=length;if(mean<.001)return null;
  for(let i=0;i<length;i++)x[i]-=mean;
  const minLag=Math.ceil(hz*60/175),maxLag=Math.floor(hz*60/75);
  const scores=new Map();
  for(let lag=minLag;lag<=maxLag;lag++){
    let sum=0,a=0,b=0;
    for(let i=lag;i<length;i++){const u=x[i],v=x[i-lag];sum+=u*v;a+=u*u;b+=v*v;}
    scores.set(lag,sum/Math.sqrt(a*b||1));
  }
  let bestLag=0,best=-Infinity;
  for(const [lag,v] of scores){const score=v+.015*(1-Math.abs(120-hz*60/lag)/60);if(score>best){best=score;bestLag=lag;}}
  const confidence=scores.get(bestLag)||0;
  if(confidence<.25)return null;
  const left=scores.get(bestLag-1),right=scores.get(bestLag+1),mid=confidence;
  const shift=Number.isFinite(left)&&Number.isFinite(right)&&Math.abs(left-2*mid+right)>1e-6?Math.max(-.5,Math.min(.5,.5*(left-right)/(left-2*mid+right))):0;
  const period=(bestLag+shift)/hz;
  const bins=Math.max(8,Math.round(period*hz));
  const phases=new Float64Array(bins);
  for(let i=0;i<length;i++){
    const v=Math.max(0,x[i]);const pos=((start+i)/hz%period)/period;
    phases[Math.min(bins-1,Math.floor(pos*bins))]+=v;
  }
  let peak=0;for(let i=1;i<bins;i++)if(phases[i]>phases[peak])peak=i;
  const all=phases.reduce((a,b)=>a+b,0);
  if(!all||phases[peak]/all<1.6/bins)return null;
  return {bpm:60/period,period,phase:(peak+.5)*period/bins,confidence};
}

export function planBeatOverlap(outgoing,incoming,duration,seconds=2){
  if(!outgoing||!incoming||!Number.isFinite(duration)||duration<10||!Number.isFinite(seconds)||seconds<=0)return null;
  if([outgoing,incoming].some(g=>!Number.isFinite(g.period)||g.period<=0||!Number.isFinite(g.phase)||!(g.confidence>=.25)))return null;
  const ratio=incoming.period/outgoing.period;
  if(Math.abs(ratio-1)>.06)return null;
  const first=incoming.phase;
  const desired=duration-seconds;
  const count=Math.round((desired-outgoing.phase)/outgoing.period);
  const beat=outgoing.phase+count*outgoing.period;
  const start=beat-first/ratio,overlap=duration-start;
  if(start<0||overlap<1.4||overlap>2.6)return null;
  return {start,overlap,incomingRate:ratio,incomingOffset:0,alignedBeat:beat};
}
