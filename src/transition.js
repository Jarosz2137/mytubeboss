// Conservative silence-aware transitions. No second decoder/player or audio routing changes.
const profiles = new Map();
export function measureEdges(buffer) {
  const rate=buffer.sampleRate, duration=buffer.length/rate;
  if(!Number.isFinite(duration)||duration<15||!buffer.numberOfChannels)return null;
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const windowSize=Math.max(1,Math.floor(rate*.02));
  const maxWindows=Math.min(200,Math.floor(buffer.length/windowSize/2));
  // Absolute peak threshold, not normalised BEAT bands. Leave a safety margin.
  const quiet=(start,end)=>{
    for(const ch of channels)for(let i=start;i<end;i++)if(!(Math.abs(ch[i])<=.001))return false;
    return true;
  };
  let head=0,tail=0;
  while(head<maxWindows&&quiet(head*windowSize,(head+1)*windowSize))head++;
  while(tail<maxWindows&&quiet(buffer.length-(tail+1)*windowSize,buffer.length-tail*windowSize))tail++;
  const trim=n=>n*windowSize/rate>=.5?Math.max(0,n*windowSize/rate-.18):0;
  return {duration,intro:trim(head),outro:trim(tail)};
}
export function rememberEdges(id,profile) {
  if(!id||!profile||!Number.isFinite(profile.duration)||profile.duration<15)return;
  if(![profile.intro,profile.outro].every(n=>Number.isFinite(n)&&n>=0&&n<=4))return;
  profiles.delete(id);profiles.set(id,profile);
  while(profiles.size>48)profiles.delete(profiles.keys().next().value);
}
export function edgesFor(id,duration) {
  const p=profiles.get(id);
  return p&&Number.isFinite(duration)&&Math.abs(p.duration-duration)<=.25?p:null;
}
export function clearEdges(){profiles.clear();}
