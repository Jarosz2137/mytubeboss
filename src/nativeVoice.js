import {Capacitor,registerPlugin} from '@capacitor/core';
const native=registerPlugin('MTBVoice');
export const nativeVoiceAvailable=()=>Capacitor.getPlatform()==='ios'&&Capacitor.isPluginAvailable('MTBVoice');
let serial=0;
export const voiceToken=()=>Date.now().toString(36)+'-'+(++serial).toString(36);
export const nativeListen=token=>native.listen({token});
export const nativeStop=token=>native.stop({token});
