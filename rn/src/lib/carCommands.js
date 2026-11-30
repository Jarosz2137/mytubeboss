// Exact, deliberately small Polish voice grammar. Unknown phrases never trigger playback.
export function carCommand(text){
  const s=String(text||'').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:bogus|hej bogus) /,'');
  const phrases={
    next:['nastepna','nastepny','nastepny utwor','nastepna piosenka','dalej','pomin'],
    prev:['poprzednia','poprzedni','poprzedni utwor','wstecz'],
    pause:['pauza','zatrzymaj','zatrzymaj muzyke','stop'],
    play:['graj','wznow','wznow muzyke','odtwarzaj','wlacz muzyke'],
    like:['polub','dodaj do ulubionych','polub utwor'],
    familiar:['znane','moje hity','zagraj moje hity','wlacz moje hity','zagraj cos znajomego'],
    discovery:['odkrywaj','cos nowego','zagraj cos nowego','zagraj cos podobnego','podobne'],
    mixOn:['wlacz automix','uruchom automix'],
    mixOff:['wylacz automix'],
  };
  return Object.keys(phrases).find(k=>phrases[k].includes(s))||null;
}
export function carRecommendations(items,history,currentId,limit=12){
  const known=new Set(history.map(t=>t.id)),seen=new Set([currentId]);
  const distinct=(items||[]).filter(t=>t?.id&&!seen.has(t.id)&&seen.add(t.id));
  return [...distinct.filter(t=>!known.has(t.id)),...distinct.filter(t=>known.has(t.id))].slice(0,limit);
}
