# Obejścia do posprzątania

Rzeczy zrobione w JS (OTA) zamiast właściwej poprawki, zwykle natywnej. Każda pozycja: co, gdzie, kiedy usunąć.
Szukaj w kodzie po znaczniku `WORKAROUND(<id>)`.

| id | Co | Gdzie | Usunąć, gdy |
|---|---|---|---|
| skia-bg-delay | Warstwy Skii playera odmontowywane dopiero po 30 s w tle (każde ponowne zamontowanie zostawiało ~25 MB w cache Skii) | `rn/src/ui/NowPlaying.tsx`: `useForeground` | natywny purge cache GPU Skii przy zamknięciu playera / wyjściu w tło |
| video-session | Teledysk gra tylko jako „żywy” obraz: bez dźwięku przez głośność 0 (nie `muted`), `doNotMix`, przy pauzie/tle/kolejce odtwarzacz wideo jest zwalniany (nie pauzowany) i pokazuje się klatka; po zwolnieniu JS wpisuje z powrotem info na ekran blokady (`setNowPlaying` + `setRate`). Powód: expo-video przy pauzie przestawia sesję audio na „mix with others” (iOS chowa wtedy apkę z ekranu blokady), a przy zwolnieniu czyści `MPNowPlayingInfo` | `rn/src/ui/VideoPanel.tsx`: `Clip` (stan `live`), `Picture`, `restoreLockScreen` | Natywna część jest w IPA z 6.12 (zdejmowanie samego „mix with others” przy `play` i co 5 s, ponowna rejestracja komend ekranu blokady przy `setNowPlaying`, bo expo-video przy zwolnieniu ostatniego odtwarzacza robi `removeTarget(nil)` i kasuje wszystkie komendy w apce). Zostaje JS: na pauzie silnik nie ma jak naprawić sesji, więc klip dalej jest zwalniany zamiast pauzowany. Usunąć, gdy teledysk dostanie własny natywny widok wideo poza expo-video albo drip-audio będzie pilnować sesji też na pauzie |
| lock-paused | Info, czas i stan na ekranie blokady wpisywane z JS po powrocie do apki, po seeku i po rozmowie (natywnie odświeżane tylko podczas grania) | `rn/src/player/player.ts`: `restoreLockScreen` na `AppState`, `aimAt`, `resumeAfterCall` | wgrana IPA z `ipa-next` z 22.12 (robi to natywnie, też w tle) |
| skia-direct | Fala i scena podają każdą klatkę prosto do widoku Skii (`SkiaViewApi.setJsiProperty(id, 'picture')`, wewnętrzne API) zamiast `<Picture picture={sharedValue}/>`; pośrednik Skii na iPhonie nie rysował nic do pierwszego przerysowania playera (24.12, Skia 2.14.0) | `rn/src/ui/directPicture.ts` (`WORKAROUND(skia-direct)`), `Wave.tsx`, `Scene.tsx` | nowsza Skia rysuje falę od pierwszej sekundy po zimnym starcie na iPhonie przez zwykłe `<Picture>`; przy każdej aktualizacji Skii sprawdzić, czy to API jeszcze istnieje |
| long-heads | Silnik gra tylko całe pliki, więc długi mix (ponad 10 min) dostaje kolejne kopie pobranej części, a potem cały plik (26.12) | `rn/src/player/player.ts`: `startHead`, `grow`, `reach`; `rn/src/engine/download.ts`: `takeHead` | natywny player (następna IPA) sam gra z pliku, który jeszcze się pobiera |
| residents-file | Lista residentów (znaczek i własne tło) siedzi w pliku na telefonie, wgrywanym ręcznie w Ustawieniach na kanale testowym. Nazwisk i grafik celowo nie ma w kodzie | `rn/src/store/residents.ts`, `rn/src/ui/screens/Settings.tsx`: `Residents` | lista przychodzi z serwera (przed wersją publiczną) |
| skia-catalyst | Skia nie ma wersji pod Mac Catalyst: przerabiamy jej pliki z iPhone'a, zmieniając w nich numer platformy | `rn/scripts/mac/skia-catalyst.py` | paczka `react-native-skia-apple-ios` ma w `Info.plist` wariant `maccatalyst` |
| mac-package | Build na Maca: poprawka nagłówka Reanimated (AppKit obok UIKit) oraz własne układanie frameworków i podpis ad hoc zamiast Xcode | `rn/scripts/mac/prepare.rb`, `rn/scripts/mac/package.py` | nowsze Reanimated i React Native budują się na Catalyst bez tego |

## Usunięte

- 6.12.2026, IPA z gałęzi `ipa-next`: lock-sync, position-guard, false-end, marquee-nomask.
