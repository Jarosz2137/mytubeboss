// The genre stations and how genres are learned: YouTube Music gives no genre with a song, but its playlists are named
// after them. Whoever appears on a genre's playlists plays that genre, most of all where they appear most.
import { mainArtist } from './listens';

export type Station = { id: string; name: string; about: string; ask: string[]; c: [string, string];
  /** Playlists taken as they are, before anything searched for. */
  lists?: string[];
  /** Only playlists and songs whose title says so: where a search brings too much else. */
  only?: RegExp;
  /** Channels whose every upload belongs here, whatever its title says. */
  by?: RegExp;
  /** Names nobody needs to look up. They settle it when an artist is on the playlists of several genres. */
  who?: string };
export const MINE = 'moje';
export const STATIONS: Station[] = [
  { id: MINE, name: 'Moje radio', about: 'Twoja muzyka i trochę nowości', ask: [], c: ['#ff3b5c', '#5a1030'] },
  { id: 'inicjald', name: 'Inicjał D', about: 'Maluch, zakręt i ręczny', ask: ['inicjał d', 'polski eurobeat inicjał d', 'casual inicjał d', 'vaper126 inicjał d'], by: /^(vaper\s?126|casual([\s_]*01)?)$/i, c: ['#ff7a00', '#7e0719'],
    lists: ['VLPLqQskcPgsYH7tuafo9ShmbZxw4lkD47wB', 'VLPLhJjdW1wVgu3HOYq9fdSbJmKp5SN0ER4Y'], only: /inicja[lł]\s*d(?![\wąćęłńóśźż])|polski\s+eurobeat/i },
  { id: 'phonk', name: 'Phonk', about: 'Drift, funk i cowbell', ask: ['phonk', 'brazilian phonk'], who: 'kordhell,dvrst,playaphonk,interworld,ghostface playa,slowboy,hensonn,lxst cxntury,mxzi,sma$her,pharmacist,dxrk ダーク,scxr soul,crazy mano,prxjek,s3bzs,zodivk,bakground,skxlly,$werve,phonk killer,nueki,tolchonov,irokz,trxvelxr,repsaj,atlxs,ariis,fyex,jmilton,ogryzek,sayfalse,yb wasg\'ood,rxposo,shadxwbxrn,glichery,dj shuriken666,dj smokey,baker ya maker,genjutsu beats,nxvamane,moondeity,freddie dredd,soudiere,kaito shoma,eternxlkz,dj samir,mc orsen', c: ['#8a2be2', '#1a0533'] },
  { id: 'hardbass', name: 'Hardbass', about: 'Dres, przysiad, 150 BPM', ask: ['hardbass', 'russian hardbass', 'hardstyle'], who: 'hard bass school,xs project,uamee,dj blyatman,dj snat,slavic gangster style,хард басс скул,alan aztec,skazka orchestra,russian village boys,little big,cosmo & skoro,mc ropa,rat face,dlb,wildstylez,noisecontrollers,showtek,coone,frontliner,zatox,ran-d,rebelion,sound rush,sefa,dr. peacock,angerfist,miss k8,n-vitral,rooler,vertile,phuture noize,wasted penguinz,audiofreq,technoboy,tuneboy,isaac,headhunterz,brennan heart,da tweekaz,sub zero project,d-block & s-te-fan,warface', c: ['#ff5a00', '#3a0d00'] },
  { id: 'plrap', name: 'Polski rap', about: 'Stara i nowa szkoła', ask: ['polski rap', 'polski trap'], who: 'taco hemingway,quebonafide,mata,bedoes,bedoes 2115,white 2115,sobel,żabson,young igi,guzior,otsochodzi,oki,pezet,sokół,peja,o.s.t.r.,paluch,kękę,szpaku,białas,malik montana,kizo,wac toja,gibbs,jan-rapowanie,tede,kaz bałagane,koza,zippy ogar,avi,kabe,smolasty,reto,borixon,palion,gedz,włodi,hemp gru,molesta ewenement,kaliber 44,paktofonika,łona i webber,opał,vkie,macias,buffalo,lil bercik', c: ['#e8e8ee', '#5b1220'] },
  { id: 'usrap', name: 'Trap i rap', about: 'Z całego świata, bas na wierzchu', ask: ['trap rap', 'rage rap', 'dark trap', 'uk drill', 'hip hop hits'], who: 'derek pope,pouya,city morgue,zillakami,sosmula,night lovell,scarlxrd,bones,xavier wulf,yung lean,bladee,ecco2k,thaiboy digital,2hollis,lazer dim 700,lucki,summrs,autumn!,kankan,sofaygo,baby keem,jid,rod wave,moneybagg yo,lil durk,king von,polo g,nle choppa,youngboy never broke again,nba youngboy,kodak black,lil pump,smokepurpp,tay-k,comethazine,ufo361,capital bra,booba,ninho,pnl,gazo,freeze corleone,kaaris,sfera ebbasta,capo plaza,skepta,stormzy,headie one,digga d,unknown t,slowthai,eladio carrión,duki,ysy a,anuel aa,morgenshtern,pharaoh,big baby tape,keith ape,jpegmafia,joji,rich brian,asap ferg,a$ap ferg,soulja boy,soulja boy tell\'em,flo rida,t.i.,ludacris,nelly,chris brown,travis scott,yeat,playboi carti,future,drake,kendrick lamar,kanye west,ye,a$ap rocky,lil uzi vert,21 savage,metro boomin,don toliver,gunna,young thug,ken carson,destroy lonely,lil baby,lil wayne,eminem,50 cent,dr. dre,snoop dogg,2pac,the notorious b.i.g.,pop smoke,juice wrld,xxxtentacion,lil peep,nas,jay-z,j. cole,tyler, the creator,offset,quavo,migos,lil yachty,central cee,ski mask the slump god,denzel curry,$uicideboy$,ghostemane,trippie redd,lil tecca,che,osamason,nettspend,swizzy b', c: ['#d4a017', '#2b1d00'] },
  { id: 'techno', name: 'Techno', about: 'Ciemna sala, prosta stopa', ask: ['techno', 'hard techno'], who: 'paul kalkbrenner,fritz kalkbrenner,ben klock,marcel dettmann,jeff mills,richie hawtin,len faki,enrico sangiuliano,anna,deborah de luca,reinier zonneveld,kobosil,999999999,dax j,fjaak,shlømo,trym,nico moreno,alignment,indira paganotto,kevin de vries,anyma,tale of us,mind against,maceo plex,umek,joseph capriati,chris liebing,ellen allien,joey beltram,robert hood,dave clarke,green velvet,stephan bodzin,ann clue,monika kruse,pan-pot,sam paganini,victor ruiz,hi-lo,layton giordani,cirez d,eric prydz,oguz,novah,lilly palmer,brutalismus 3000,vtss,blawan,surgeon,oscar mulero,charlotte de witte,amelie lens,adam beyer,carl cox,nina kraviz,i hate models,sara landry,klangkuenstler,boris brejcha', c: ['#6f7b8a', '#0b0e12'] },
  { id: 'house', name: 'House', about: 'Bas i ręce w górze', ask: ['house music', 'tech house'], who: 'purple disco machine,peggy gou,black coffee,kerri chandler,masters at work,frankie knuckles,larry heard,gorgon city,camelphat,solardo,michael bibi,pawsa,jamie jones,hot since 82,claude vonstroke,cloonee,james hype,acraze,sonny fodera,meduza,honey dijon,moodymann,mochakk,biscits,noizu,kaskade,oliver heldens,tchami,matroda,armand van helden,roger sanchez,todd terry,mousse t.,bob sinclar,david penn,eli brown,ferreck dawn,route 94,kölsch,franky wah,ben böhmer,lane 8,fisher,chris lake,dom dolla,john summit,mk,disclosure,duke dumont,mau p,fred again..,vintage culture', c: ['#00b8a9', '#04302d'] },
  { id: 'dnb', name: 'Drum & Bass', about: '174 BPM i połamany bit', ask: ['drum and bass', 'liquid drum and bass'], who: 'goldie,ltj bukem,roni size,dj hype,calibre,logistics,camo & krooked,black sun empire,the prototypes,friction,delta heavy,feint,fred v & grafix,grafix,fox stevenson,keeno,london elektricity,hybrid minds,koven,maduk,1991,k motionz,kanine,bou,macky gee,serum,mefjus,current value,phace,ed rush,optical,spor,the upbeats,culture shock,brookes brothers,danny byrd,s.p.y,etherwood,lenzman,nu:tone,rudimental,krakota,flite,pendulum,sub focus,chase & status,netsky,andy c,noisia,dimension,wilkinson,high contrast,hedex', c: ['#2f6bff', '#07163d'] },
  { id: 'eurodance', name: 'Eurodance', about: 'Lata 90., szyba w dół', ask: ['eurodance', 'eurodance 90s', 'italo dance 90s'], who: 'dj bobo,ice mc,fun factory,mr. president,real mccoy,technotronic,2 brothers on the 4th floor,twenty 4 seven,maxx,cappella,double you,whigfield,alexia,robert miles,robin s,captain jack,magic affair,intermission,general base,playahitty,atc,basshunter,groove coverage,dj sammy,ian van dahl,lasgo,milk inc.,sash!,aqua,mo-do,daze,paradisio,rednex,loft,u96,b.g. the prince of rap,pharao,jam & spoon,darude,alice deejay,ace of base,eiffel 65,2 unlimited,vengaboys,haddaway,corona,snap!,culture beat,la bouche,dr. alban,scooter,e-rotic,cascada,masterboy,captain hollywood project,gigi d\'agostino', c: ['#ff4fd8', '#2a0a5e'] },
  { id: 'slowed', name: 'Slowed', about: 'Nocna jazda, pogłos', ask: ['slowed reverb', 'slowed songs'], c: ['#4b3f8f', '#0a0820'] },
  { id: 'synthwave', name: 'Synthwave', about: 'Neony i pusta autostrada', ask: ['synthwave', 'retrowave'], who: 'lazerhawk,miami nights 1984,robert parker,dance with the dead,dynatron,magic sword,power glove,college,electric youth,nina,trevor something,futurecop!,le matos,lost years,mega drive,scandroid,volkor x,waveshaper,wolfclub,w o l f c l u b,jessie frye,michael oakley,starcadian,vhs dreams,oscillian,droid bishop,morgan willis,arcade high,sunglasses kid,mecha maiko,ollie wride,bunny x,d/a/d,tokyo rose,ogre sound,irving force,gost,daniel deluxe,kavinsky,the midnight,timecop1983,fm-84,gunship,carpenter brut,perturbator,home,com truise,mitch murder', c: ['#ff2e97', '#12063a'] },
  { id: 'wave', name: 'Wave', about: 'Zimna noc, mokry asfalt', ask: ['wave music skeler', 'hardwave', 'wavetrap', 'wave trap night drive'], who: 'skeler,kareful,brothel,deadcrow,øfdream,ofdream,heimanu,skyrazr,juche,klimeks,plasmatic,foxwedding,enjoii,trash lord,liltommyj,lttl kev,remnant.exe,nvrmore,capsctrl,barnacle boi,sorsari,perish,ytho?,vacant,sidewalks and skeletons,yedgar,rapture 4d,næst,laeland,akiaura,eastghost,sublab,azaleh', c: ['#12a5bd', '#02131c'] },
  { id: 'reggae', name: 'Reggae', about: 'Kingston, Bednarek i zero spiny', ask: ['reggae', 'roots reggae', 'dancehall', 'polskie reggae'], who: 'bob marley,bob marley & the wailers,bob marley and the wailers,peter tosh,bunny wailer,jimmy cliff,burning spear,toots & the maytals,toots and the maytals,gregory isaacs,dennis brown,beres hammond,freddie mcgregor,sanchez,garnett silk,marcia griffiths,frankie paul,sugar minott,cutty ranks,tony rebel,pam hall,jack radics,barrington levy,horace andy,john holt,ken boothe,alton ellis,johnny osbourne,yellowman,eek-a-mouse,ini kamoze,cocoa tea,wayne wonder,half pint,michael rose,black uhuru,culture,israel vibration,the congos,the abyssinians,the gladiators,the mighty diamonds,the heptones,max romeo,lee "scratch" perry,lee scratch perry,king tubby,augustus pablo,scientist,steel pulse,aswad,misty in roots,ub40,third world,inner circle,big mountain,maxi priest,shaggy,sean paul,shabba ranks,buju banton,beenie man,bounty killer,capleton,sizzla,anthony b,luciano,morgan heritage,richie spice,tarrus riley,damian marley,damian "jr. gong" marley,ziggy marley,stephen marley,ky-mani marley,skip marley,julian marley,chronixx,protoje,koffee,kabaka pyramid,jesse royal,busy signal,mavado,vybz kartel,alborosie,gentleman,groundation,soja,rebelution,stick figure,collie buddz,matisyahu,alpha blondy,lucky dube,tiken jah fakoly,dub inc,naâman,stand high patrol,panda dub,mad professor,dawn penn,sister nancy,althea & donna,eddy grant,snow,bednarek,kamil bednarek,star guard muffin,east west rockers,jamal,vavamuffin,indios bravos,maleo reggae rockers,mesajah,grubson,habakuk,izrael,junior stress,ras luta,tabu,raggafaya,daab,bakshish,pablopavo,cheeba,paprika korps,etna kontrabande,natural dread killaz', c: ['#f4b400', '#0f4a24'] },
  { id: 'rock', name: 'Rock i metal', about: 'Gitary, bez litości', ask: ['rock classics', 'metal hits'], who: 'in flames,at the gates,dark tranquillity,arch enemy,amon amarth,opeth,meshuggah,sabaton,ghost,bullet for my valentine,trivium,slayer,megadeth,anthrax,judas priest,motörhead,motorhead,ozzy osbourne,disturbed,godsmack,papa roach,three days grace,breaking benjamin,avenged sevenfold,marilyn manson,rob zombie,rage against the machine,red hot chili peppers,foo fighters,pearl jam,soundgarden,alice in chains,stone temple pilots,deep purple,aerosmith,bon jovi,scorpions,van halen,kiss,def leppard,mötley crüe,the rolling stones,the who,pink floyd,the offspring,green day,sum 41,blink-182,nickelback,creed,evanescence,muse,placebo,gojira,mastodon,lamb of god,killswitch engage,children of bodom,nightwish,dream theater,behemoth,vader,kat,tsa,turbo,hunter,coma,dżem,perfect,lady pank,lombard,kult,happysad,five finger death punch,volbeat,hammerfall,powerwolf,cradle of filth,dimmu borgir,sepultura,soulfly,bring me the horizon,parkway drive,architects,sleep token,spiritbox,ac dc,the cranberries,oasis,radiohead,the cure,metallica,ac/dc,rammstein,iron maiden,nirvana,linkin park,system of a down,guns n\' roses,slipknot,black sabbath,korn,limp bizkit,deftones,queen,led zeppelin,pantera,tool', c: ['#b3261e', '#140303'] },
  { id: 'discopolo', name: 'Disco polo', about: 'Wesele o drugiej w nocy', ask: ['disco polo', 'disco polo hity'], who: 'zenek martyniuk,akcent,boys,weekend,bayer full,after party,milano,classic,top one,skolim,piękni i młodzi,topky,mig,playboys,defis', c: ['#ffd000', '#c2185b'] },
];
export const stationOf = (x: string) => STATIONS.find((s) => s.id === x || s.name === x);

/** A station that goes by the title takes nothing else: not from its playlists, not by who sings it. */
export const fits = (id: string, title: string) => { const o = stationOf(id)?.only; return !o || o.test(title || ''); };
/** Told only by the title. Slowed is a treatment; Inicjał D is made of old dance and disco polo songs, so the singer
 *  of one plays something else in all the others (26.12: Lover Dance on the station). */
export const byTitle = (id: string | null | undefined) => id === 'slowed' || id === 'inicjald';

/** Fan uploads carry the artist in the title: "Viper / Kochaj mnie mix (Inicjał D)" by one channel for all. */
export function unpack<T extends { title: string; artist: string }>(t: T): T {
  if (!/\(\s*inicja[lł]\s*d\s*\)/i.test(t.title)) return t;
  const m = t.title.replace(/\s*\(\s*inicja[lł]\s*d\s*\).*$/i, '').match(/^(.+?)\s*(?:\/{1,2}|\s[-–]\s)\s*(.+)$/);
  if (!m) return t;
  const song = m[2].replace(/\s+(speed\s*up|mix)\s*$/i, '').trim();
  return song ? { ...t, artist: m[1].trim(), title: `${song} (Inicjał D)` } : t;
}

/** A song for the air: not an hour-long mix, not a snippet. */
export const airs = (t: { title: string; durationSec?: number }) =>
  !(t.durationSec && (t.durationSec < 60 || t.durationSec > 480)) && !/\b(full album|megamix|(best|top)\b.*\bmix|mix 20\d\d|playlist)\b/i.test(t.title)
  && !(!t.durationSec && /\b\d+\s*(hours?|h|godzin\w*)\b/i.test(t.title)); // "24 Hours" may well be a song: only when the length is unknown

// Titles that say it themselves. Slowed is told apart only here, by the title: nobody is "a slowed artist", anyone
// can be slowed, so neither artists, playlists nor neighbours ever speak for it.
const SAYS: [string, RegExp][] = [
  ['inicjald', /inicja[lł]\s*d(?![\wąćęłńóśźż])|polski\s+eurobeat/i],
  ['phonk', /\b(phonk|montagem|automotivo|mtg|funk)\b/i],
  ['hardbass', /\b(hardbass|hardstyle|rawstyle|hard\s+bass(?=\s+school|\s*$)|хард\s?басс?)(?!\w)/i],
  ['techno', /\btechno\b/i],
  ['dnb', /\b(drum\s*(and|&|n)\s*bass|dnb|d&b)\b/i],
  ['reggae', /\b(reggae|dancehall|riddim)\b/i],
  ['wave', /\b(hard\s?wave|wave\s?(trap|phonk)|trap\s?wave)\b/i], // not the bare word: synthwave, new wave and any song about the sea
  ['synthwave', /\b(synthwave|retrowave|outrun)\b/i],
  ['eurodance', /\beuro(dance|beat)\b/i],
];
export const saidIn = (title: string): string | null => SAYS.find(([, r]) => r.test(title || ''))?.[0] || null;
export const slowedIn = (title: string) => /\b(slowed|zwolnion[ey])\b/i.test(title || '');

/** Indian wedding remixes call themselves "hard bass" too, by the thousand (26.12: they took over the station). */
const DESI = /\b(haryanvi|punjabi|bhojpuri|hindi|bollywood|nagpuri|rajasthani|marathi|dj\s+(remix|song|competition)|dholki|desi)\b/i;
type Row = { title: string; artist: string };
/** Playlists found by a genre's name are not to be believed: anybody names them anything. A playlist speaks for the genre
 *  only when enough of it is by the names known for it or says so in the title. From one full of them everything is taken,
 *  from a weaker one only artists that another such playlist has too. Never a known name of another genre, never slowed. */
export function sift<T extends Row>(id: string, lists: readonly (readonly T[])[], told: (artist: string) => string | null | undefined = () => null): { lists: T[][]; trust: number[] } {
  const key = (a: string) => mainArtist(a).toLocaleLowerCase();
  const all = (a: string) => [key(a), ...a.split(/\s*(?:,|•|·|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i).map((x) => x.trim().toLocaleLowerCase())].filter(Boolean);
  if (id === 'slowed') return { lists: lists.map((l) => l.filter((t) => slowedIn(t.title))), trust: lists.map(() => 1) };
  const sure = (t: T) => !slowedIn(t.title) && (all(t.artist).some((a) => (told(a) || KNOWN[a]) === id) || (saidIn(t.title) === id && !(id === 'phonk' && !/phonk|montagem|automotivo|mtg/i.test(t.title)) && !DESI.test(`${t.title} ${t.artist}`)));
  const never = (t: T) => { const k = told(key(t.artist)) || KNOWN[key(t.artist)]; return slowedIn(t.title) || DESI.test(`${t.title} ${t.artist}`) || (!!k && k !== id && saidIn(t.title) !== id); };
  const trust = lists.map((l) => { const n = l.filter(sure).length; return n < 3 ? 0 : n / l.length; });
  const on = new Map<string, number>();
  lists.forEach((l, i) => { if (trust[i] >= .15) for (const a of new Set(l.map((t) => key(t.artist)))) on.set(a, (on.get(a) || 0) + 1); });
  return { trust, lists: lists.map((l, i) => l.filter((t) => sure(t) || (!never(t) && trust[i] >= .15 && (trust[i] >= .5 || (on.get(key(t.artist)) || 0) >= 2)))) };
}

export const OTHER = 'inne';
/** Stars of every "hits of the 90s" list who play none of the stations' music (26.12: Earth Song on Eurodance). */
const POP = 'michael jackson,madonna,whitney houston,mariah carey,celine dion,britney spears,christina aguilera,backstreet boys,*nsync,spice girls,westlife,take that,george michael,wham!,prince,elton john,phil collins,genesis,sting,the police,queen & david bowie,david bowie,abba,bee gees,cher,tina turner,janet jackson,lionel richie,stevie wonder,diana ross,bryan adams,rod stewart,roxette,a-ha,duran duran,depeche mode,pet shop boys,eurythmics,cyndi lauper,simply red,seal,enya,enigma,robbie williams,jamiroquai,savage garden,no doubt,shania twain,ricky martin,enrique iglesias,jennifer lopez,shakira,beyoncé,beyonce,rihanna,lady gaga,katy perry,taylor swift,justin bieber,justin timberlake,ed sheeran,adele,bruno mars,ariana grande,dua lipa,billie eilish,harry styles,sabrina carpenter,olivia rodrigo,lana del rey,sam smith,coldplay,maroon 5,onerepublic,imagine dragons,the weeknd,miley cyrus,selena gomez,demi lovato,p!nk,pink,kylie minogue,natalie imbruglia,dido,toni braxton,r. kelly,usher,tlc,destiny\'s child,boyz ii men,en vogue,modern talking,chris rea,dire straits,toto,fleetwood mac,eagles,the beatles,elvis presley,frank sinatra,bts,blackpink,sanah,dawid podsiadło,podsiadło,ania dąbrowska,edyta górniak,varius manx,ich troje,feel,kasia kowalska,maryla rodowicz,budka suflera,doda';
/** Known names -> genre. */
export const KNOWN: Record<string, string> = Object.fromEntries(STATIONS.flatMap((s) => (s.who || '').replace('tyler, the creator', 'tyler').split(',').map((a) => [a.trim(), s.id])).filter(([a]) => a).concat(POP.split(',').map((a) => [a, OTHER])));

/** A genre from what stands next to a song: enough votes, and clearly more than for anything else. */
export function vote(near: readonly (string | null)[]): string | null {
  const n = new Map<string, number>();
  for (const g of near) if (g) n.set(g, (n.get(g) || 0) + 1);
  const s = [...n].sort((a, b) => b[1] - a[1]);
  return s.length && s[0][1] >= 3 && s[0][1] >= (s[1]?.[1] || 0) * 1.5 ? s[0][0] : null;
}

/** artist -> genre, from how often each appears in every genre's pool (as a share of the pool: big ones don't win by size). */
export function learn(pools: Record<string, readonly string[]>, sure = true): Record<string, string> {
  const best = new Map<string, { id: string; v: number; next: number }>();
  for (const [id, artists] of Object.entries(pools)) {
    if (byTitle(id)) continue; // everybody gets slowed: it made a draw of the biggest names
    const n = new Map<string, number>();
    for (const a of artists) if (a) n.set(a, (n.get(a) || 0) + 1);
    for (const [a, k] of n) {
      const v = k / artists.length, b = best.get(a);
      if (!b) best.set(a, { id, v, next: 0 });
      else if (v > b.v) best.set(a, { id, v, next: b.v });
      else b.next = Math.max(b.next, v);
    }
  }
  const out: Record<string, string> = {};
  for (const [a, b] of best) if (!sure || b.v > b.next * 1.2) out[a] = b.id; // as much here as there: no telling, unless a guess will do
  return out;
}
