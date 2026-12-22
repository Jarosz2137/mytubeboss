# Egzey MyTube Boss — TODO

Kolejność dowolna, zapisane po sesji 26.11.2026.

## 1. Offline — ZROBIONE (Pobierz na telefon, widok Pobrane; pobieranie bez logowania do sprawdzenia)
- Przycisk „Pobierz” przy utworze, albumie i playliście.
- Zapis do pamięci telefonu: SABR i tak ściąga cały plik (`sabrAudioChunks`), wystarczy go zapisać (Capacitor Filesystem / IndexedDB).
- Zakładka „Pobrane” w Bibliotece; przy odtwarzaniu najpierw sprawdzać lokalny plik.

## 2. Więcej designu w samej apce (nie w playerze)
- Główna, Szukaj, Biblioteka i strony albumu/wykonawcy dostają ten sam klimat co player: synthwave, kolory z okładek, więcej animacji.
- Lepsze kafelki, nagłówki sekcji, puste stany, ekrany ładowania (szkielety zamiast kropek).

## 3. Teksty piosenek
- `yt.music.getLyrics(videoId)` już jest w bibliotece.
- Przycisk w playerze, panel z tekstem; jeśli YouTube da wersję zsynchronizowaną — podświetlanie linijek w rytm.

## 4. Łatwe dodawanie moich piosenek — ZROBIONE lokalnie (playlisty w telefonie, przytrzymaj utwór, import ze Spotify/Apple Music z linku). Dodawanie do playlist na koncie YouTube: później
- „Dodaj do playlisty” (wybór z moich playlist) z każdego utworu: przytrzymanie / menu „…”.
- Tworzenie nowej playlisty z poziomu apki.
- Szybkie „♥” na liście utworów (polubienie już działa w playerze).

## 5. Normalniejsze logowanie — ZROBIONE na iOS (okienko Google w apce); Android/desktop przy portach
- Zamiast wklejania cookies: okienko z logowaniem Google w apce (WebView), które samo przechwytuje cookies i je odświeża.

## 6. Aktualizacje „w locie” zamiast przebudowywania — ZROBIONE (wymaga jednorazowej konfiguracji, README)
- Apka sama pobiera nową wersję interfejsu i logiki (paczka web) i podmienia ją po restarcie — bez GitHub Actions → iloader → Importuj IPA.
- Opcje: `@capgo/capacitor-updater` w trybie ręcznym (paczki zip z GitHub Releases, za darmo, bez serwera) albo własny mini-updater.
- GitHub Actions przy każdym pushu buduje `dist.zip` + plik z numerem wersji; apka przy starcie sprawdza i ściąga.
- Nadal wymaga przebudowy tylko zmiana natywna (nowa wtyczka, uprawnienia, ikona). Odświeżanie podpisu co 7 dni zostaje.

## 7. Puls okładki do beatu
- Jest wersja beta (przycisk BEAT w playerze, analiza basu przez Web Audio). Sprawdzić na telefonie, czy nie psuje grania w tle.

## 8. Porty — Android: APK budowany w GitHub Actions (logowanie Google na Androidzie do zrobienia)
- Android (Capacitor, APK do wysłania znajomym), potem Windows i Mac (Electron/Tauri). Logowanie Google na każdej platformie przez jej web view.

## 9. Odtwarzanie bez logowania
- Strumień urywał się po ~1 min (token niezgodny z ciasteczkiem visitora iOS). Poprawka: wiązanie z VISITOR_INFO1_LIVE z ciasteczek + przejście na HLS przy urwaniu. Do potwierdzenia na telefonie.

## 10. Następny IPA (ok. 4.12)
- Natywny odtwarzacz teledysków z automatycznym okienkiem przy wyjściu z apki — plan: docs/IPA-NEXT.md

## Znane / odłożone
- Przeciąganie odtwarzacza w górę z mini-paska nie działa na telefonie (w emulatorze działa). Stuknięcie otwiera — na razie zostaje.
- Podpis darmowym Apple ID: co 7 dni Mac → iloader → Importuj IPA. SideStore nie loguje się (błąd 401) — do sprawdzenia nowszej wersji.

## Do poprawy (zgłoszone 29.11) — wdrożone 29.11 (do sprawdzenia na telefonie)
- [x] Music Discovery: mam wrażenie, że niezależnie od utworu pokazuje te same propozycje — sprawdzić, czy zapytanie/cache jest per utwór (seed = aktualny track), czy nie wisi stary wynik.
- [x] Discovery: przycisk „Odtwórz miks” zasłania jeden utwór na liście (brak dolnego paddingu pod przyklejony przycisk).
- [x] Wrapped / Top utwory: kolejność nie zgadza się z licznikiem (1. Dom 2×, 2. Arianna 3×) — ranking po minutach a etykieta po odtworzeniach, albo zepsute sortowanie.
- [x] Mini player na Głównej: szpara między mini playerem a dolną nawigacją, prześwituje przewijana treść.

## Na przepisanie natywne (iOS) — oszczędność baterii
- [ ] Home po przesłuchanym utworze: pobierać tylko 1. stronę feedu (Szybki wybór, Posłuchaj ponownie), pełne 3 strony tylko przy tapnięciu zakładki / po dłuższej nieobecności.
- [ ] Minimalny odstęp między odświeżeniami Home po słuchaniu: 1 min → ~5 min.
- [ ] Discovery: pobierać dopiero po otwarciu (nie przy każdym utworze) — przy okazji sprawdzić bug z tymi samymi propozycjami.
- [ ] Prefetch następnego utworu dopiero po ~20 s grania obecnego (nie ściągać na zapas przy przeklikiwaniu).
- [ ] Rzadki freeze całej apki przy zmianie utworu (WebKit: GC dużych buforów / dekodowanie audio w głównym wątku) — natywnie odtwarzanie i analiza poza UI, problem powinien zniknąć. Na teraz: kliknięcia z czasu freeze'u są odrzucane. Trop z logów 29.11: wszystkie 3 zawieszki ~1,1 s były 3–4 s po zamknięciu playera (view.close.*), bez żadnego aktywnego zadania (lag-trace: none) → nie audio. W kodzie apki nie ma żadnego timera 2–4 s po zamknięciu playera (sprawdzone), więc najpewniej WebKit sprząta warstwy/tekstury/bufory zamkniętego playera albo przerysowuje stronę pod nim. Natywnie (UIKit/SwiftUI) znika.

- Szybkie budowanie IPA: własny Mac jako runner GitHub Actions z ciepłym DerivedData/Pods (cel: 2–4 min zamiast ~17) albo ccache + cache Pods w Actions.
- [x] 6.12 Teledyski w Dripringu (RN): HLS z sesji konta z tokenem PO, potem anonim, potem MP4; utwory grają swój teledysk (counterpart). Do sprawdzenia na telefonie.
- [x] ZROBIONE 1.12: Przewijanie długich tytułów i wykonawców jak w Bossie (marquee zamiast „…”), wszędzie. Tytuł i wykonawca startują razem: krótszy napis czeka, aż dłuższy skończy przejazd.
- [x] 6.12 (player klipu bez Now Playing, przywracanie info utworu po zamknięciu) Ekran blokady: po otwarciu zakładki Teledysk expo-video przejmuje Now Playing i play/pauzę (pokazuje pauzę i 0:00, choć gra muzyka). Bez teledysku działa. Naprawić razem z teledyskami: player klipu tworzyć dopiero z adresem i zwalniać po wyjściu, bez przejmowania ekranu blokady.

## Pobieranie seriami + skoki CPU w tle (log 2.12)
- [x] 6.12: to były fałszywe końce utworów (iOS woła callback przy zatrzymaniu silnika) → apka sama przeskakiwała kolejkę; obejście `false-end` w JS, poprawka natywna na `ipa-next` — Przy normalnym słuchaniu (bez skipów) po wejściu do apki leci seria 4–11 pobrań w ~30 s (15:28, 15:37, 15:39 lokalnie). Ustalić, kto je zleca: extendRadio / prefetch kolejki / Dripcovery / sąsiednie okładki w playerze. Pobierać tylko bieżący + następny.
- [x] 6.12: skutek serii (analiza BEAT każdego przeskoczonego utworu), znika razem z nią — Po takiej serii, w tle przy `mq: 0`, CPU 100–164% przez >1 min (15:20–15:21, 15:38–15:39). Podejrzenie: analiza BEAT / przepakowanie dla całej serii albo anulowane pobranie, które dalej pracuje.
- [x] 6.12: to licznik `media` systemu (ledger media footprint), rośnie na pierwszym planie także bez grania i spada w tle — nie trzymane pliki; prefetch następnego dopiero po 20 s grania — Pamięć audio 200–240 MB (zrzut 15:45: 723 MB = JS 64, grafika 207, audio 241); w tle spada do 0–10. Prawdopodobnie `prepare` trzyma otwarte pliki dla całej serii pobrań — trzymać przygotowany tylko następny utwór, resztę zwalniać.
- [x] 6.12: job kończy się teraz też przy anulowaniu/błędzie (wcześniej licznik po prostu nie był zamykany) — Profiler: job `download` aktywny 12 min od anulowania (_mMJ64MQK_A 15:29) — anulowanie nie kończy joba, sprawdzić, czy strumień SABR faktycznie się zamyka.

## Grafika nie wraca po zamknięciu playera
- [x] 6.12: warstwy Skii zostają przy krótkich wyjściach, odmontowanie dopiero po 30 s w tle (obejście `skia-bg-delay`) — Log 2.12 17:38–17:42 (świeży proces): z otwartym playerem każde wejście do apki +~25 MB grafiki (124→146→173→201), w tle spada tylko do 84→87→121→139. Coś z warstw Skii (tło/scena/fala) tworzy się przy powrocie i nie wszystko jest zwalniane w tle.
- [ ] (Log 2.12 15:45: w świeżej sesji player otwarty 266 → zamknięty 207, czyli player zwalnia swoje ~60 MB; 207 MB było już w pierwszym pomiarze przy starcie JS (js 12) — podłoga z poprzedniego uruchomienia w tym samym procesie natywnym? Sprawdzić po pełnym zabiciu apki.) Po zamknięciu playera grafika zostaje na 200–300 MB (log 2.12: player close 15:40 → 229 MB bez zmian; zrzut 15:46: 207 MB na ekranie Diagnostyki, audio już 0). Sprawdzone: NowPlaying po zamknięciu jest odmontowany (App.tsx → null). Podejrzenie: cache zasobów GPU Skii (GrDirectContext trzyma tekstury do ponownego użycia, budżet rzędu setek MB) albo globalny cache obrazów — szukać sposobu na purge przy zamknięciu playera (JS API Skii, inaczej natywnie w paczce IPA). Doliczyć ~30–50 MB warstw tekstu od 55 przewijanych tytułów.

## Ekran blokady (obejście przez OTA 2.12: odświeżanie co 10 s — sprawdzić, czy wystarcza)
- [x] 2.12 obejście `lock-sync`, 6.12 poprawka natywna na `ipa-next` — Pauza i zamrożony czas na lock screenie, choć muzyka gra (2.12: NDA, lock 0:21 ▶ vs apka 1:14 ⏸). Jeśli Teledysk nie był otwierany w sesji, to nie expo-video: sprawdzić w drip-audio, czy po zmianie utworu / remuxie w tle `MPNowPlayingInfo` dostaje rate=1 i elapsed (przy starcie odtwarzania, nie tylko przy play/pause)

## Pobrane ≠ cache
- [x] ZROBIONE 2.12 (utwory; playlisty jeszcze nie): Kafel „Pobrane” pokazuje każdy odtworzony i z wyprzedzeniem pobrany utwór (store/downloads.ts: noteDownload przy każdym pobraniu) — 2.12: 164 „pobrane”, choć nic nie pobierał. Rozdzielić: Pobrane = tylko to, co użytkownik sam pobrał (akcja „Pobierz” na utworze/playliście, pliki trzymane na stałe); reszta = cache z limitem miejsca (np. 500 MB, usuwanie najstarszych), niewidoczny jako „Pobrane”.

- [x] 6.12: rozmiar podbijany też dla URL-i z zapytaniem / bez sufiksu, 16:9 zamiast 4:3 z pasami; jeśli dalej się zdarza — zrzut + tytuł — Część okładek ucięta / nie w pełnym rozmiarze: sprawdzić URL miniatury (wybór największej z listy, parametry `=wNNN-hNNN` / `sddefault` vs `maxresdefault`, kadr 16:9 → kwadrat dla teledysków) i dopasowanie `resizeMode`

## Nowe animacje (po odnowieniu limitu)
Zasady: tylko transform/opacity, natywny driver albo Skia ≤30 fps, nic nie działa poza ekranem / w tle, każda nowa rzecz dostaje licznik w linii `[energy]` (jak `mq`).
- [x] 6.12 (tło) — Zmiana utworu: przenikanie okładki + płynne przejście kolorów tła (opacity dwóch warstw, ~400 ms)
- [x] 6.12 — Play/pauza: morph ikony zamiast podmiany
- [x] 6.12 — Mini player: puls okładki na BEAT (gotowe wartości `pulse`/`kick` z kick.ts)
- [x] 6.12 — Drop w utworze: krótki błysk sceny przy skoku energii (z obwiedni analizy BEAT, zero dodatkowego liczenia)
- [x] 6.12 (słupki godzin) — Statystyki: słupki/rankingi rosną raz przy wejściu
- [x] 6.12 (dodawanie/tasowanie; usuwania i przesuwania w kolejce jeszcze nie ma) — Kolejka: sprężyna przy przesuwaniu i usuwaniu
- [ ] Marquee tylko w widocznych wierszach (jeśli 54 naraz zacznie boleć)

## Do najbliższej IPA (natywne)
- [ ] 22.12 na gałęzi `ipa-next` (do sprawdzenia na telefonie, potem merge do main RAZEM z wgraniem IPA — merge zmienia runtime, więc starsza IPA przestaje dostawać OTA):
  - Ekran blokady: zapis zawsze z własnej kopii (koniec z dopisywaniem do cudzych danych), pauza zatrzymuje silnik (przycisk pokazuje prawdę), odświeżenie po seeku / pauzie / wyjściu i powrocie, start silnika z odbudową zamiast crasha, reset usług audio iOS, wznowienie po rozmowie.
  - Puls BEAT czeka na opóźnienie Bluetooth (`latency` w getPosition).
  - Po wgraniu usunąć obejście `lock-paused` w `rn/src/player/player.ts` (JS odświeża blokadę po powrocie do apki).
- [x] 6.12 na `ipa-next` — drip-audio: pozycja po zmianie trasy audio (AirPods/głośnik/CarPlay) — engine zatrzymuje się zanim `position` zostanie odczytane, `pauseInternal`/`AVAudioEngineConfigurationChange` biorą stary `pausedAt` (często 0). Trzymać ostatnią dobrą pozycję w module (np. przy każdym `getPosition` / co 0,5 s) i używać jej, gdy `lastRenderTime` jest nil. 6.12: obejście w JS (strażnik pozycji w player.ts).
- [x] 6.12 na `ipa-next` — Maska wygaszania krawędzi dla przewijanych tytułów (masked view).
- [ ] 10.12 — Start odtwarzania przed końcem pobierania (iOS + Android). Dziś `run()` czeka na cały plik (`downloadTrack`), bo `AVAudioFile` / przeróbka fMP4 z SABR czyta tylko gotowy plik. Natywnie: grać od pierwszych ~10 s audio, dopisywać resztę w trakcie. Największy zysk przy pierwszym dotknięciu utworu z listy (przy następnym w kolejce pomaga już prefetch od 5 s).

## Wykonawcy (6.12)
- [x] Wybór wykonawcy, gdy w utworze jest kilku (ActionSheet), szukanie po nazwie, gdy brak id.
- [x] Strona wykonawcy: zakładki Przegląd / Utwory (pełna lista) / Płyty / Single i EP.
- [ ] Android: wybór wykonawcy ma tylko 2 pozycje (Alert) — zrobić własny arkusz.

## 6.12 — zrobione przez OTA (do sprawdzenia na telefonie)
- [x] Wyszukiwarka: tylko muzyka (bez półki Filmy, zwykłych filmów YouTube, podcastów, odcinków, profili).
- [x] Pobieranie całej playlisty/albumu (przycisk Pobierz, postęp n/total, ponowne stuknięcie przerywa).
- [x] Dripcovery: polecany + 5 bez przewijania.
- [x] Listę obejść prowadzi docs/WORKAROUNDS.md; paczka natywna: docs/DRIPRING-IPA-NEXT.md (gałąź `ipa-next`).
- [ ] Marquee tylko w widocznych wierszach — na razie niepotrzebne (procesor w normie).
- [ ] Kolejka: usuwanie i przesuwanie utworów (nie istnieje jeszcze jako funkcja).

## Android: wydajność playera (plan z 6.12)
- [x] 11.12 (OTA, beta): punkt 4 — player i mini player nie renderują się już przy każdym ticku pozycji (2×/s). Pasek postępu na natywnym driverze (`src/ui/progress.ts`), czas raz na sekundę w samym Scrubberze, scena/tekst/timer subskrybują pozycję osobno.
- [x] 11.12 (OTA, beta): Android domyślnie 60 Hz na profilach normal/low (pomiar z S20: 120 Hz → 100 ms klatki, 60 Hz → 18 ms); 120 Hz tylko profil high.
- [ ] Po teście na S20 (log `[perf]` z otwartym playerem, scena „dots” i inna): decyzja o 1–3 i 6 na podstawie liczb, nie na ślepo.
Stan: renderowanie cofnięte do 20:53 (OTA 6.12 22:43), iOS sceny stałe 30 fps.
1. OTA: zdjąć `renderToHardwareTextureAndroid` z widoków, w których coś animuje się w środku (`NowPlaying.tsx` bob/sway wokół okładki z pulsem i odbiciem Skii) — tekstura jest przerysowywana co klatkę (sync/draw).
2. OTA: duże cienie okładki (`sh(..., 30-40)`) na Androidzie jako raz narysowany obrazek zamiast boxShadow.
Sprawdzić 1+2 na S20. Jeśli za mało, jedna paczka:
3. Jedno płótno Skii na tło + scenę + falę + odbicie (zamiast 4 powierzchni).
4. Mniej commitów Reacta (postęp/czas/stan playera rzadziej i lokalnie).
5. APK: Reanimated `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`.
6. APK: analiza BEAT (`BeatAnalyser.kt`) na wątku o niskim priorytecie.
