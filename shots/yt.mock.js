// Screenshot-only mock of yt.js: real module, with network calls replaced by sample data. Not shipped.
export * from '../src/yt.js';
const pal=[['#ffd23f','#ff6a3d','#4a0f2a'],['#2ee6d6','#7b5cff','#120a2e'],['#ff2e88','#7b5cff','#1a0b2e'],['#c6ff3d','#1f7a4a','#06180f'],['#ff6a3d','#ff2e88','#2a0b3d'],['#9ad0ff','#3a5bff','#0a1030'],['#ffb3dc','#b44dff','#1a0730'],['#ffe08a','#e8ac69','#3a1f0a']];
const cover=(i)=>{const [a,b,c]=pal[i%pal.length];const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><radialGradient id="g" cx="${30+i*13%50}%" cy="${25+i*17%50}%" r="90%"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient></defs><rect width="600" height="600" fill="url(#g)"/></svg>`;return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);};
const SONGS=[['Neon Szosa','Kalibra'],['Złota godzina','Mira Volt'],['Lód w szklance','Ziomek Fala'],['Bez hamulca','Kalibra'],['Nocny tramwaj','Szum Miasta'],['Ciśnienie','Waga Ciężka'],['Chrom','Mira Volt'],['Ostatni bit','Nowa Fala'],['Ring ring','Dzwon'],['Świt na Wisłostradzie','Szum Miasta'],['Kwas','Ziele'],['Żar','Popiół'],['Drift w Tokio','Egzey'],['Miasto śpi','Nowa Fala'],['Pełny bak','Waga Ciężka'],['Echo','Dzwon']];
const id=(i)=>('drip'+String(i).padStart(7,'0')).slice(0,11);
export const song=(i)=>({type:'song',id:id(i),title:SONGS[i%16][0],subtitle:SONGS[i%16][1],artists:[{name:SONGS[i%16][1]}],duration:150+i*7,thumb:cover(i)});
const pl=(i,t,s)=>({type:'playlist',id:'PLdrip'+i,title:t,subtitle:s,thumb:cover(i+3)});
const al=(i,t,s)=>({type:'album',id:'MPREdrip'+i,title:t,subtitle:s,thumb:cover(i+5)});
const range=(a,n)=>Array.from({length:n},(_,k)=>song(a+k));
export async function isSignedIn(){return true;}
export async function home(){return {chips:['Energia','Na trening','Chill','Skupienie','Impreza'],sections:[
 {kind:'quick',title:'Szybki wybór',items:range(0,12)},
 {kind:'again',title:'Posłuchaj jeszcze raz',items:[pl(1,'Nocna jazda','Playlista'),pl(2,'Siłka 140+','Playlista'),al(1,'Chrom','Mira Volt'),pl(3,'Polubione','Automatyczna'),al(2,'Pełny bak','Waga Ciężka')]},
 {kind:'normal',title:'Miksy dla ciebie',items:[pl(4,'Złota godzina','Miks'),pl(5,'Lód w szklance','Miks'),pl(6,'Bez hamulca','Miks'),pl(7,'Nocne miasto','Miks')]},
 {kind:'normal',title:'Nowości',items:range(4,8)},
]};}
export async function search(q){return [{title:'Najlepszy wynik',items:[song(0)]},{title:'Utwory',items:range(1,6)},{title:'Albumy',items:[al(1,'Chrom','Mira Volt'),al(2,'Pełny bak','Waga Ciężka'),al(3,'Echo','Dzwon')]},{title:'Playlisty',items:[pl(1,'Nocna jazda','Playlista'),pl(4,'Złota godzina','Miks')]}];}
export async function searchSong(){return song(0);}
export async function suggestions(q){return ['kalibra neon szosa','kalibra','kalibra koncert'];}
export async function playlist(){return {title:'Nocna jazda',subtitle:'Egzey · Playlista',meta:'16 utworów · 54 min',thumb:cover(4),tracks:range(0,16),more:[]};}
export async function album(){return {title:'Chrom',subtitle:'Mira Volt · Album · 2026',meta:'10 utworów · 33 min',thumb:cover(6),tracks:range(6,10),more:[]};}
export async function artist(){return {title:'Kalibra',description:'',thumb:cover(0),sections:[{title:'Utwory',items:range(0,5)}]};}
export async function library(){return [{title:'Twoje playlisty',items:[pl(3,'Polubione','Automatyczna'),pl(1,'Nocna jazda','16 utworów'),pl(2,'Siłka 140+','28 utworów'),pl(8,'Drift','12 utworów'),pl(9,'Na spokojnie','21 utworów')]}];}
export async function upNext(v){return range(1,12).filter(s=>s.id!==v);}
export async function related(v){return range(5,10).filter(s=>s.id!==v);}
export async function imageObjectUrl(url){return url;}
export async function rate(){return true;}
