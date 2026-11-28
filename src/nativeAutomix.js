import { Capacitor, registerPlugin } from '@capacitor/core';
const native=registerPlugin('MTBAutomix');
export const nativeAutomixAvailable=()=>Capacitor.getPlatform()==='ios'&&Capacitor.isPluginAvailable('MTBAutomix');
function encode(parts,mime){
  return new Promise((resolve,reject)=>{
    const blob=new Blob(parts,{type:(mime||'audio/mp4').split(';')[0]});
    if(!blob.size||blob.size>8*1048576){reject(Error('audio too large'));return;}
    const r=new FileReader();
    r.onerror=()=>reject(r.error||Error('audio read failed'));
    r.onload=()=>resolve(String(r.result).split(',')[1]);
    r.readAsDataURL(blob);
  });
}
export async function nativeStart(session,id,media,position,valid=()=>true){
  const audio=await encode(media.parts,media.mime);
  if(!valid())throw Error('Cancelled');
  return native.start({session,id,audio,position});
}
export async function nativePrepare(session,id,media,valid=()=>true){
  const audio=await encode(media.parts,media.mime);
  if(!valid())throw Error('Cancelled');
  return native.prepare({session,id,audio});
}
export const nativeControl=(session,action,position)=>native.control({session,action,...(Number.isFinite(position)?{position}:{})});
export const onNativeAutomix=fn=>native.addListener('state',fn);
