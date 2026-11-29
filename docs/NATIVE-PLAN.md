# MyTube Boss — plan przepisania na natywny iOS

Stan na 29.11.2026. Cel: ta sama apka (wszystkie funkcje zostają), ale bez WebKita w odtwarzaniu
i interfejsie. Powody, potwierdzone logami: rzadkie freeze'y ~1,1 s po zamknięciu playera
(WebKit, nie nasz kod), wyższe zużycie baterii w tle, limit 60 Hz, brak automatycznego PiP i EQ.

## 0. Zasada: rdzeń YouTube zostaje w JS, reszta natywnie

Logika YouTube (youtubei.js, SABR, PO token przez BotGuard) **musi wykonywać JavaScript** —
BotGuard to maszyna wirtualna JS od Google, nie da się jej przepisać na Swift.
Dlatego:

- **Rdzeń danych**: obecne `yt.js` + `po.js` uruchamiane w ukrytym, bezinterfejsowym silniku
  (JavaScriptCore lub jeden ukryty WKWebView bez UI). Wystawia proste API: wyszukiwanie, feed Home,
  playlisty, Discovery, „pobierz utwór do pliku”. Nic nie rysuje, więc nie ma freeze'ów od widoków.
- **Wszystko inne natywnie**: odtwarzanie, analiza, interfejs, animacje, baza.

To pozwala przenieść ~1000 linii sprawdzonej logiki YouTube 1:1 zamiast pisać ją od nowa.

## 1. Audio: AVAudioEngine (nie AVSampleBufferAudioRenderer)

- SABR i tak ściąga cały utwór (2–4 MB) w ~1–2 s jednym strzałem → **zapis do pliku**, granie z pliku.
  Ta sama ścieżka dla utworów offline i cache. Parser ramek strumienia niepotrzebny.
- Łańcuch: `AVAudioPlayerNode → AVAudioUnitEQ (10 pasm) → mikser → wyjście`.
  - **Equalizer**: działa od razu (AVSampleBufferAudioRenderer nie przepuszcza dźwięku przez efekty).
  - **Automix**: dwa `AVAudioPlayerNode` na jednym mikserze, przejście zgrane z siatką rytmu
    (logika już jest w `MTBAutomix.swift` + `beatGrid.js` / `transition.js`).
  - **Smart Transition**: pomijanie ciszy z tych samych danych analizy.
- Ekran blokady i słuchawki: `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter`.
- Sesja audio `.playback`, przerwania (telefon, Siri) i zmiana wyjścia (AirPlay, słuchawki).

## 2. Teledyski: AVPlayer + HLS

- Osobny tor: `AVPlayer` z HLS, `AVPictureInPictureController` z
  `canStartPictureInPictureAutomaticallyFromInline = true` → **automatyczne PiP przy wyjściu z apki**.
- Plan szczegółowy był w `docs/IPA-NEXT.md` (MTBVideo) — przenosi się bez zmian.

## 3. BEAT 2.0: Accelerate / vDSP

- Dekodowanie do mono, downsampling (~8–11 kHz), filtry pasm i FFT przez vDSP,
  w `Task.detached(priority: .utility)`. Ten sam algorytm co `beatCompute.js` / `beatStructure.js`
  (kick + 8 pasm, struktura, dropy, siatka rytmu) — port 1:1, liczby do porównania z wersją JS.
- Wynik (kilka–kilkanaście KB) do bazy, PCM zwalniany od razu.
- Analiza tylko gdy apka jest widoczna; w tle odłożona do powrotu (tak jak teraz).

## 4. Interfejs i animacje

- SwiftUI (listy: `LazyVStack` / `UICollectionView`, w pamięci tylko widoczne kafelki).
- Tło scen (siatka, kółka, tunel, hex, trójkąty, gwiazdki) na **jednym widoku Metal**;
  na klatkę idzie kilka liczb: czas, energia basu/środka/góry, kolory z okładki.
- Pulsowanie okładki: `CADisplayLink` czyta pozycję odtwarzania i gotową obwiednię z analizy,
  zmienia tylko transform warstwy. Pełne 120 Hz na ProMotion.
- Kolory z okładki: raz na miniaturze 32×32, cache po ID utworu.
- Animacje stają w tle i gdy ekran jest zasłonięty.

## 5. Dane, sieć, bateria

- Baza lokalna (SQLite / GRDB): historia, polubione, playlisty lokalne, Music DNA, Wrapped, cache BEAT.
  Migracja z obecnego IndexedDB / Preferences przy pierwszym uruchomieniu.
- Home: po przesłuchanym utworze tylko 1. strona feedu, odstęp ≥ 5 min; pełne 3 strony przy tapnięciu
  zakładki albo po ≥ 10 min nieobecności.
- Discovery: dopiero po otwarciu.
- Pobieranie następnego utworu dopiero po ~20 s grania obecnego.
- Polityka termiczna (z obecnego `energy.js` / `MTBEnergy.swift`): nominal / fair / serious / critical
  oraz Low Power Mode → niższy klatkaż tła, wyłączony prefetch, odłożona analiza.

## 6. Kolejność prac

1. **Szkielet + rdzeń JS**: ukryty silnik z `yt.js`/`po.js`, logowanie Google (jest natywne okienko
   z `GoogleLogin.swift`), wyszukiwanie i „pobierz utwór do pliku”. Test: utwór pobrany z konta.
2. **Player audio**: AVAudioEngine, kolejka, ekran blokady, przerwania. → pierwsza używalna wersja.
3. **UI podstawowe**: Główna, Szukaj, Biblioteka, player (bez efektów).
4. **Dane**: baza, migracja, historia, polubione, playlisty, offline.
5. **BEAT 2.0 natywnie** + tło Metal + pulsowanie.
6. **Equalizer** (ekran z suwakami i presetami: Bass boost, Rap, Vocal, Rock, Car, Flat).
7. **Teledyski + automatyczne PiP**.
8. **Automix, Smart Transition, Discovery, Music DNA, Wrapped, WRUUM (głos)**.
9. Diagnostyka: obecny zestaw logów (`[life]`, `[energy]`, czarna skrzynka) w wersji natywnej.

Po kroku 2 apka już nadaje się do codziennego słuchania; kolejne kroki można wypuszczać po kolei.

## Uwagi

- Szacunki baterii (np. „1–2%/h w tle”) to cele, nie pomiary — weryfikacja logami MTBEnergy.
- Wersja Capacitor zostaje jako działająca, dopóki natywna nie dogoni funkcji.
- Android / Windows / Mac: dalej z wersji webowej; natywny iOS to osobna gałąź.
