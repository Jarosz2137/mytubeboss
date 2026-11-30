# Dripring — plan przepisania na React Native

Stan na 29.11.2026. Decyzja: Boss przechodzi na **React Native + Skia** pod marką **Dripring**.
Jeden kod na iOS i Androida, bez WebKita w interfejsie i odtwarzaniu. Desktop (Windows/Mac)
zostaje na wersji webowej.

Powody, potwierdzone logami: rzadkie freeze'y ~1,1 s po zamknięciu playera (WebKit, nie nasz kod),
grzanie i wyższe zużycie baterii, limit 60 Hz, brak automatycznego PiP i EQ.
Dlaczego nie czysty Swift: tylko iOS, a publiczne Dripring bez Androida traci większość polskiego
rynku; dwie natywne apki to podwójna robota przy każdej funkcji.

## 0. Zasady

- **Na start źródłem jest YouTube**, apka prywatna, na telefon Michała. Wszystkie funkcje Bossa zostają.
- **Źródło muzyki za jednym interfejsem** (`MusicSource`), żeby później dopiąć Audiusa i własny
  katalog bez ruszania playera, wizuala i UI:
  ```ts
  interface MusicSource {
    search(q): Promise<Section[]>
    home(page?): Promise<Section[]>
    playlist(id): Promise<Track[]>
    related(trackId): Promise<Track[]>
    resolveAudio(trackId): Promise<{ file: string } | { url: string }>
    resolveVideo?(trackId): Promise<{ hls: string }>
  }
  ```
  Teraz: `YouTubeSource`. Później: `AudiusSource`, `CatalogSource`.
- **Nic, co liczy się co klatkę, nie chodzi w zwykłym JS.** Wizual na GPU (Skia), animacje na wątku
  UI (Reanimated), dźwięk i analiza w kodzie natywnym. JS tylko steruje.
- **Publiczne Dripring nie zawiera kodu YouTube'a** (osobny wariant builda bez `YouTubeSource`),
  bo App Store i warunki YouTube'a.

## 1. Szkielet

- **Expo (dev client, prebuild)** + własne moduły natywne przez Expo Modules API (Swift / Kotlin).
- Build IPA w GitHub Actions na runnerze macOS, instalacja jak teraz (SideStore). Android: APK z tego
  samego workflow.
- **OTA**: `expo-updates` — kod JS i grafiki bez przechodzenia przez build; zmiany w modułach
  natywnych wymagają nowego IPA. Serwer aktualizacji do ustalenia (własny, zamiast capgo).
- Nowa apka ma nowy identyfikator, więc dane z Bossa przechodzą przez **eksport/import** (plik JSON:
  historia, polubione, playlisty, Music DNA, cache BEAT).

## 2. Źródło YouTube (`YouTubeSource`)

- BotGuard (token PO) to maszyna wirtualna JS od Google i potrzebuje środowiska przeglądarki.
  Obecne `yt.js` + `po.js` działają w **jednym ukrytym WebView bez interfejsu** jako silnik danych;
  komunikacja przez wiadomości. Nic nie rysuje, więc nie ma freeze'ów od widoków.
- Do sprawdzenia w kroku 2: czy samo youtubei.js chodzi w Hermesie (wtedy w WebView zostaje tylko
  token PO, a reszta jest szybsza i lżejsza).
- „Pobierz utwór do pliku”: SABR ściąga cały utwór (2–4 MB) w ~1–2 s → zapis do pliku, granie z pliku.
  Ta sama ścieżka dla offline i cache.
- Logowanie Google: obecne natywne okienko z `GoogleLogin.swift` jako moduł.

## 3. Audio: moduł natywny `VolAudio`

Wspólne API dla JS (play, pause, seek, queue, crossfade, eq, events), dwie implementacje:

- **iOS: AVAudioEngine** — `AVAudioPlayerNode → AVAudioUnitEQ (10 pasm) → mikser → wyjście`.
  Automix: dwa playery na jednym mikserze (logika z `MTBAutomix.swift`, `beatGrid.js`,
  `transition.js`). Ekran blokady i słuchawki: `MPNowPlayingInfoCenter`, `MPRemoteCommandCenter`.
  Sesja `.playback`, przerwania (telefon, Siri), zmiana wyjścia (AirPlay, słuchawki).
- **Android: Media3 (ExoPlayer) + MediaSessionService** — granie w tle, powiadomienie z kontrolkami,
  EQ przez własny `AudioProcessor`, Automix na dwóch playerach.
- Pozycja odtwarzania wystawiona do wątku UI bez mostka co klatkę (zegar audio + znacznik czasu,
  wizual sam dolicza bieżącą pozycję).

## 4. BEAT 2.0: C++ wspólny dla obu systemów

- Jedna implementacja w **C++** (FFT: pffft lub KissFFT), wpięta przez JSI jako moduł.
  Ten sam algorytm co `beatCompute.js` / `beatStructure.js`: kick + 8 pasm, struktura, dropy,
  siatka rytmu. Port 1:1, liczby porównywane z wersją JS.
- Dekodowanie do mono i downsampling (~8–11 kHz) natywnie, analiza w wątku w tle.
- Wynik (kilka–kilkanaście KB) do bazy, PCM zwalniany od razu.
- Analiza tylko gdy apka jest widoczna; w tle odłożona do powrotu.
- Ten sam kod C++ może później trafić do Studio (WebAssembly), żeby RingClipy i apka liczyły BEAT
  identycznie.

## 5. Interfejs i wizual

- Ekrany w React Native (listy: FlashList — w pamięci tylko widoczne kafelki).
- Sceny (siatka, kółka, tunel, hex, trójkąty, gwiazdki) na **jednym płótnie Skia**, najlepiej jako
  shadery (SkSL) — cała scena liczona na GPU. Na klatkę idzie kilka liczb: czas, energia
  basu/środka/góry, kolory z okładki.
- Pulsowanie okładki, błysk, trzęsienie i lustrzane odbicie: Reanimated na wątku UI, odczyt gotowej
  obwiedni z analizy po pozycji odtwarzania. **Pełne 120 Hz** na ekranach ProMotion.
- Kolory z okładki: raz na miniaturze 32×32, cache po ID utworu.
- Animacje stają w tle i gdy ekran jest zasłonięty.

### Zasady wyglądu (Dripring)

- **Ciemna rama, światło z muzyki.** Interfejs jest ciemny i spokojny; kolor pochodzi wyłącznie
  z okładki i wizualu (poświata wokół okładki, sceny na dropie). Interfejs nigdy nie krzyczy, krzyczy numer.
- Jeden akcent (mosiądz/złoto) tylko dla aktywnych rzeczy: play, postęp, zaznaczona zakładka, polubienie.
- Zwykłe nazwy w apce: Playlisty, Polubione, Biblioteka, Offline, Odkrywaj, Podsumowanie.
  Marka i hasło (DRIP. RING. BLING. KING.) żyją w logo, marketingu i RingClipach, nie w nazwach funkcji.
- Wyjątki z nazwą własną: podsumowanie słuchania to **Dripped** („Wrapped once a year? Get Dripped whenever.”), animowana okładka ze Studio to **RingClip**.
- Pierścień światła wokół okładki pulsujący do bitu jako znak rozpoznawczy (stąd „ring”).

## 6. Teledyski i PiP

- `react-native-video`: AVPlayer z HLS na iOS, ExoPlayer na Androidzie.
- **Automatyczne PiP** przy wyjściu z apki (iOS: `canStartPictureInPictureAutomaticallyFromInline`;
  Android: tryb PiP aktywności). Plan szczegółowy MTBVideo z `docs/IPA-NEXT.md` przenosi się do modułu.
- Później: PiP z żywym wizualem zamiast teledysku (własny moduł w Swifcie, klatki ze Skia).

## 7. Dane, sieć, bateria

- Baza lokalna: SQLite (op-sqlite lub expo-sqlite) — historia, polubione, playlisty lokalne,
  Music DNA, Wrapped, cache BEAT.
- Home: po przesłuchanym utworze tylko 1. strona feedu, odstęp ≥ 5 min; pełne 3 strony przy tapnięciu
  zakładki albo po ≥ 10 min nieobecności.
- Discovery: dopiero po otwarciu.
- Pobieranie następnego utworu dopiero po ~20 s grania obecnego.
- Polityka termiczna (z `energy.js` / `MTBEnergy.swift`): nominal / fair / serious / critical
  oraz tryb oszczędzania → niższy klatkaż sceny, wyłączony prefetch, odłożona analiza.

## 8. Kolejność prac

1. **Szkielet** (zrobione, build IPA działa na telefonie): Expo + moduł natywny `drip-audio` +
   build IPA i APK w Actions. Test: apka startuje na telefonie i pokazuje silnik audio. OTA dochodzi osobno.
2. **YouTubeSource**: ukryty silnik z `yt.js`/`po.js`, logowanie Google, wyszukiwanie, pobranie
   utworu do pliku. Test: utwór pobrany z konta.
   *Działa na telefonie:* wyszukiwanie i start pobierania (BotGuard + SABR) przez ukryty WebView
   (`rn/engine`, niezmienione `yt.js` + `po.js`, HTTP przez apkę). Bez konta YouTube ucina po ~minucie
   (GUEST_LIMIT, jak w Bossie). Logowanie Google w okienku przeniesione z Bossa (`GoogleLogin.tsx`),
   czeka na test pełnego pobrania z konta.
3. **VolAudio na iOS**: odtwarzanie, kolejka, ekran blokady, przerwania. → **pierwsza używalna wersja**.
   *Kod gotowy (czeka na build):* moduł `drip-audio` gra pliki przez AVAudioEngine; fMP4 z SABR, którego
   AVAudioFile nie czyta, jest raz dekodowany do CAF. Ekran blokady, słuchawki, przerwania i zmiana
   wyjścia działają natywnie (play/pauza bez czekania na JS). Kolejka i pobieranie następnego utworu
   w `src/player/player.ts`. Android: na razie zaślepki, Media3 osobnym krokiem.
4. **UI podstawowe**: Główna, Szukaj, Biblioteka, player (bez efektów).
5. **Dane**: baza, import z Bossa, historia, polubione, playlisty, offline.
6. **BEAT 2.0 w C++** + sceny Skia + pulsowanie, błysk, trzęsienie, odbicie.
7. **Equalizer** (suwaki i presety: Bass boost, Rap, Vocal, Rock, Car, Flat).
8. **Teledyski + automatyczne PiP**.
9. **Automix, Smart Transition, Discovery, Music DNA, Wrapped, WRUUM (głos)**.
10. **VolAudio na Androidzie** i przegląd całej apki na Androidzie.
11. **Diagnostyka**: `[life]`, `[energy]`, czarna skrzynka w nowej wersji.

Po kroku 3 apka nadaje się do codziennego słuchania; kolejne kroki wychodzą po kolei przez OTA,
a te z kodem natywnym przez nowy build.

## 9. Później: publiczne Dripring

- `AudiusSource` (API Audiusa: metadane w bazie, dźwięk prosto z węzłów Audiusa, bez offline,
  z podpisem artysty i linkiem) — dopiero po pisemnej odpowiedzi Audiusa.
- `CatalogSource` — własny katalog twórców (pliki, backend, zgody na publikację).
- Konta użytkowników i twórców, Studio (kreator RingClipów) w apce.
- Wariant builda bez `YouTubeSource`.
- **Model Studio:** dodanie utworu i publikacja przez Studio za darmo, płatne są efekty (motywy
  RingClipów, wersje bez znaku wodnego itd.). Podpowiedź przełamania (kolor dobrany do okładki)
  widoczna dla każdego jako podgląd, płatna jako wybór.
- **Ocena potencjału w Studio (nie dobór):** twórca sam wybiera motyw i kolor, system ocenia, jak ta
  kombinacja siedzi z okładką i numerem, i na tej podstawie ją wycenia. Wybór zawsze należy do twórcy.
  - *Kolor:* kontrast z okładką (żadnego „pogrzebu” na wypranych okładkach), powiązanie z okładką
    (jej drugi kolor, jasne elementy albo celowy kontrast do najbardziej nasyconego fragmentu),
    czytelność tytułu i nicku, nasycenie efektów. Baza: hybrydowy `accentFor` z `src/colors.js`.
  - *Motyw:* charakter okładki (miękka/rozmyta czy ostra, ciemna/stonowana czy krzykliwa, ciepła czy
    zimna) i charakter numeru z BEAT (tempo, bas, dropy) kontra opis motywu (np. iskry: delikatne,
    ciepłe; kreski i heksy: agresywne, geometryczne; tunel: pod dropy). Przykład: rozmyta chłodna
    okładka + slowed → iskry „Idealne”, ostre kreski „Standard”.
  - *Sklep:* dwie zakładki po kolei: **Motyw**, potem **Kolor** (zwykłe nazwy, bez kolejnych nazw własnych).
  - *Cena:* 3 jawne progi o stałych cenach (np. Standard / Mocne / Idealne przełamanie); zmienia się
    tylko próg danej kombinacji. Podgląd na żywo przy każdej opcji, cena zablokowana na czas edycji.
- **Ukryte funkcje premium** (`src/features.js`, w RN odpowiednik): w publicznym wydaniu wyłączone,
  domyślnie działa baza. Pierwsza: `smartAccent` (kolor wizualu z okładki zamiast dopełnienia).
  Właściciel włącza je u siebie (w Bossie: 5 szybkich tapnięć w linię wersji w Bibliotece);
  przy sprzedaży produktu kupujący dostaje gotowe przełączniki.

## Uwagi

- Szacunki baterii to cele, nie pomiary — weryfikacja logami energii w nowej wersji.
- Wersja Capacitor (Boss) zostaje jako działająca, dopóki nowa nie dogoni funkcji.
