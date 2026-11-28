// Tiny always-on timeline. No DOM reads, storage writes or console hooks.
const active=new Map(), completed=[];
export function traceBegin(name,kind='async'){
  const t={name,kind,start:performance.now()};
  active.set(t,t);
  return ()=>{
    if(!active.delete(t))return;
    const end=performance.now();
    // Keep every async job and meaningful sync spans; do not retain per-frame noise.
    if(kind==='async'||end-t.start>=2){
      completed.push({...t,end});
      if(completed.length>100)completed.shift();
    }
  };
}
export function tracePoint(name){
  const at=performance.now();
  completed.push({name,kind:'point',start:at,end:at});
  if(completed.length>100)completed.shift();
}
export function lagTrace(from,to){
  const fmt=t=>({name:t.name,kind:t.kind,start:Math.round(t.start-from),end:t.end==null?null:Math.round(t.end-from),ms:Math.round((t.end??to)-t.start)});
  return {
    active:[...active.values()].filter(t=>t.start<=to).slice(-12).map(fmt),
    overlap:completed.filter(t=>t.end>=from&&t.start<=to).slice(-12).map(fmt),
    before:completed.filter(t=>t.end<from&&t.end>=from-5000).slice(-8).map(fmt)
  };
}
