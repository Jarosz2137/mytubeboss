# Obejścia do posprzątania

Rzeczy zrobione w JS (OTA) zamiast właściwej poprawki, zwykle natywnej. Każda pozycja: co, gdzie, kiedy usunąć.
Szukaj w kodzie po znaczniku `WORKAROUND(<id>)`.

| id | Co | Gdzie | Usunąć, gdy |
|---|---|---|---|
| skia-bg-delay | Warstwy Skii playera odmontowywane dopiero po 30 s w tle (każde ponowne zamontowanie zostawiało ~25 MB w cache Skii) | `rn/src/ui/NowPlaying.tsx`: `useForeground` | natywny purge cache GPU Skii przy zamknięciu playera / wyjściu w tło |
| video-session | Teledysk gra tylko jako „żywy” obraz: bez dźwięku przez głośność 0 (nie `muted`), `doNotMix`, przy pauzie/tle/kolejce odtwarzacz wideo jest zwalniany (nie pauzowany) i pokazuje się klatka; po zwolnieniu JS wpisuje z powrotem info na ekran blokady (`setNowPlaying` + `setRate`). Powód: expo-video przy pauzie przestawia sesję audio na „mix with others” (iOS chowa wtedy apkę z ekranu blokady), a przy zwolnieniu czyści `MPNowPlayingInfo` | `rn/src/ui/VideoPanel.tsx`: `Clip` (stan `live`), `Picture`, `restoreLockScreen` | Natywna część jest w IPA z 6.12 (zdejmowanie samego „mix with others” przy `play` i co 5 s, ponowna rejestracja komend ekranu blokady przy `setNowPlaying`, bo expo-video przy zwolnieniu ostatniego odtwarzacza robi `removeTarget(nil)` i kasuje wszystkie komendy w apce). Zostaje JS: na pauzie silnik nie ma jak naprawić sesji, więc klip dalej jest zwalniany zamiast pauzowany. Usunąć, gdy teledysk dostanie własny natywny widok wideo poza expo-video albo drip-audio będzie pilnować sesji też na pauzie |
| android-pulse-js | Na Androidzie okładki (player, mini player) i fala emblematu pulsują ze starej ścieżki JS (30/s, `Animated` na native driverze), a nie z zegara beatu na wątku UI. Reanimated 4 bez flagi `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` przy każdej klatce robi commit do shadow tree: okładka była co klatkę od nowa układana (traciła zaokrąglenia, wyglądało jak zmiana rozmiaru) | `rn/src/ui/kick.ts` (`tick`), `NowPlaying.tsx`, `MiniPlayer.tsx` (`PulseBox`), `Emblem.tsx` | w następnym APK włączyć `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` w `staticFeatureFlags` Reanimated (package.json) i sprawdzić na S20 |

## Usunięte

- 6.12.2026, IPA z gałęzi `ipa-next`: lock-sync, position-guard, false-end, marquee-nomask.
