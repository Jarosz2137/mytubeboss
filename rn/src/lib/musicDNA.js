// Local listening behaviour only; no genre or personality inference.
import {listens,mainArtist,songKey} from './listens';
export function buildMusicDNA(rows,days=30,now=Date.now()){
  const start=days?now-days*86400000:0;
  const list=listens(rows).filter(x=>x.at>=start&&x.at<=now);
  const tracks=new Map(),artists=new Map(),hours=Array(24).fill(0),activeDays=new Set();
  let total=0,plays=0,repeatSec=0;
  const seen=new Set();
  for(const x of list){
    total+=x.sec;hours[new Date(x.at).getHours()]+=x.sec;
    const song=songKey(x);
    const t=tracks.get(song)||{id:x.id,title:x.title||'Bez tytułu',subtitle:x.subtitle||'',thumb:x.thumb,sec:0,plays:0,last:0,type:'song'};
    t.sec+=x.sec;t.last=x.at;t.plays+=x.qualified?1:0;tracks.set(song,t);
    if(!x.qualified)continue;
    plays++;activeDays.add(new Date(x.at).toDateString());
    if(seen.has(song))repeatSec+=x.sec;
    seen.add(song);
    const name=mainArtist(x.subtitle);
    if(name){const key=name.toLocaleLowerCase();const ar=artists.get(key)||{name,sec:0,plays:0};ar.sec+=x.sec;ar.plays++;artists.set(key,ar);}
  }
  const ranked=[...tracks.values()].filter(t=>t.plays>0).sort((a,b)=>b.plays-a.plays||b.sec-a.sec);
  const ar=[...artists.values()].sort((a,b)=>b.sec-a.sec);
  const qualifiedSec=list.reduce((n,x)=>n+(x.qualified?x.sec:0),0);
  const pct=(n,d)=>d?Math.round(100*n/d):0;
  const repeat=pct(repeatSec,qualifiedSec), variety=pct(seen.size,plays);
  const artistTotal=ar.reduce((n,x)=>n+x.sec,0);
  const peak=hours.indexOf(Math.max(...hours));
  const night=pct(hours.slice(0,6).concat(hours.slice(22)).reduce((n,x)=>n+x,0),total);
  const title=plays<5?'Profil w budowie':repeat>=55?'Powracający':variety>=75?'Odkrywca': 'Zmienny rytm';
  return {total,plays,unique:seen.size,artistCount:ar.length,days:activeDays.size,repeat,variety,night,peak,hours,title,ranked,artists:ar.slice(0,5).map(x=>({...x,share:pct(x.sec,artistTotal)}))};
}
