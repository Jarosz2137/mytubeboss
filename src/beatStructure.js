// Relative energy structure, not semantic verse/chorus detection. Reuses BEAT envelopes.
export function analyseStructure(bands,env,hz=50){
  if(!bands?.length||!env||!Number.isFinite(hz)||hz<=0)return null;
  const n=Math.min(env.length,...bands.map(x=>x.length));
  if(n<hz*10)return null;
  const step=Math.max(Math.round(hz),Math.ceil(n/1200)), count=Math.ceil(n/step);
  const energy=new Float32Array(count);
  for(let k=0;k<count;k++){
    const start=k*step,end=Math.min(n,start+step);
    let sum=0,samples=0;
    for(let i=start;i<end;i+=2){
      let e=0;for(const b of bands)e+=b[i]||0;
      sum+=e/bands.length;samples++;
    }
    energy[k]=sum/Math.max(1,samples);
  }
  const sm=energy.map((v,i)=>(v*2+(energy[i-1]??v)+(energy[i+1]??v))/4);
  const sorted=Array.from(sm).sort((a,b)=>a-b);
  const lo=sorted[Math.floor((count-1)*.15)],hi=sorted[Math.floor((count-1)*.85)];
  const spread=hi-lo,relative=spread>=.09;
  const level=sm.map(e=>Math.max(0,Math.min(1,relative?(e-lo)/spread:e)));
  const labels=[];
  for(let i=0;i<count;i++){
    const e=level[i], rise=sm[Math.min(count-1,i+2)]-sm[Math.max(0,i-2)];
    let label='steady';
    if(relative){
      if(e<.28)label=i*step/hz<Math.min(12,n/hz*.16)?'intro':(count-i)*step/hz<Math.min(12,n/hz*.16)?'outro':'break';
      else if(rise>Math.max(.06,spread*.24)&&e<.83)label='build';
      else if(e>.75)label='peak';
    }
    labels.push(label);
  }
  for(let i=1;i<count-1;i++)if(labels[i-1]===labels[i+1]&&labels[i]!==labels[i-1])labels[i]=labels[i-1];
  const sections=[];
  for(let i=0;i<count;i++){
    const end=Math.min(n,(i+1)*step)/hz;
    const prev=sections[sections.length-1];
    if(prev?.kind===labels[i])prev.end=end;
    else sections.push({kind:labels[i],start:i*step/hz,end});
  }
  return {version:1,duration:n/hz,step:step/hz,energy:level,sections};
}

export function sectionAt(profile,time){
  if(!profile||!Number.isFinite(time))return null;
  let lo=0,hi=profile.sections.length-1;
  while(lo<=hi){const mid=(lo+hi)>>1,s=profile.sections[mid];if(time<s.start)hi=mid-1;else if(time>=s.end)lo=mid+1;else return s;}
  return null;
}

export function motionAt(profile,time){
  const s=sectionAt(profile,time);
  return s?({intro:.67,outro:.65,break:.55,build:1.13,peak:1.36,steady:1})[s.kind]||1:1;
}
