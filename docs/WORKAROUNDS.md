# Obejścia do posprzątania

Rzeczy zrobione w JS (OTA) zamiast właściwej poprawki, zwykle natywnej. Każda pozycja: co, gdzie, kiedy usunąć.
Szukaj w kodzie po znaczniku `WORKAROUND(<id>)`.

| id | Co | Gdzie | Usunąć, gdy |
|---|---|---|---|
| lock-sync | Co 10 s grania, po starcie utworu i przy wyjściu z apki `setRate(ta sama prędkość)`, żeby moduł przepisał czas i stan na ekranie blokady (zawieszał się na pauzie) | `rn/src/player/player.ts`: `syncLock`, licznik `lockCount`, `setTimeout(syncLock, 400)` w `onState`, nasłuch `AppState` | drip-audio sam aktualizuje `MPNowPlayingInfo` (rate + elapsed) przy każdym starcie odtwarzania i po zdarzeniach silnika (gotowe na gałęzi `ipa-next`, docs/DRIPRING-IPA-NEXT.md) |
| position-guard | JS pamięta ostatnią dobrą pozycję i przewija z powrotem, gdy natywna cofnie się bez przewijania (zmiana trasy audio → start od 0:00) | `rn/src/player/player.ts`: `known`, `markSeek`, `expected`, `note`, `guard`; odczyt pozycji co 2 s w tle | drip-audio trzyma ostatnią dobrą pozycję i używa jej, gdy `lastRenderTime` jest nil (gotowe na gałęzi `ipa-next`, docs/DRIPRING-IPA-NEXT.md) |
| false-end | Zdarzenie `ended` daleko od końca utworu jest ignorowane i utwór wraca na zapamiętaną pozycję (iOS woła callback „odtworzono” przy zatrzymaniu silnika → apka sama przeskakiwała kolejkę) | `rn/src/player/player.ts`: początek gałęzi `e.state === 'ended'`; wyłączane przy dźwięku klipu (`setClipAudio`, `rn/src/ui/VideoPanel.tsx`) | drip-audio emituje `ended` tylko, gdy segment naprawdę dograł do końca (gotowe na gałęzi `ipa-next`, docs/DRIPRING-IPA-NEXT.md) |
| skia-bg-delay | Warstwy Skii playera odmontowywane dopiero po 30 s w tle (każde ponowne zamontowanie zostawiało ~25 MB w cache Skii) | `rn/src/ui/NowPlaying.tsx`: `useForeground` | natywny purge cache GPU Skii przy zamknięciu playera / wyjściu w tło |
| marquee-nomask | Przewijane tytuły bez wygaszania krawędzi | `rn/src/ui/Marquee.tsx` | maska (masked view) w IPA — zrobione na gałęzi `ipa-next` |
