# Dripring — paczka na następną IPA (gałąź `ipa-next`)

Wszystko tutaj jest natywne, więc wymaga nowej IPA. Na `main` nic z tego nie ma: `main` zostaje
JS-only, żeby OTA dalej trafiały do zainstalowanej IPA (runtime `24d0f9d2f3c5`). Apka działa w pełni
bez tej paczki — na `main` są obejścia w JS (docs/WORKAROUNDS.md).

## Co jest w paczce
1. **drip-audio: pozycja po zmianie trasy audio.** Moduł pamięta ostatnią pozycję odczytaną w trakcie
   grania (`lastGoodPos`) i używa jej, gdy iOS zatrzyma silnik (AirPods/głośnik/CarPlay), zamiast
   starego `pausedAt` (start od 0:00).
2. **drip-audio: fałszywe końce utworu.** Callback „odtworzono” przy zatrzymanym silniku albo daleko
   od końca utworu nie emituje już `ended` (apka sama przeskakiwała kolejkę), tylko pauzuje w miejscu.
3. **drip-audio: ekran blokady.** Co 5 s grania moduł sam przepisuje czas i prędkość w Now Playing,
   także po dociągnięciu okładki (zawieszanie się na pauzie).
4. **Maska przewijanych tytułów** jak w Bossie (`.mq.run`: wygaszenie ostatnich 24 px po prawej) —
   nowa zależność `@react-native-masked-view/masked-view@0.3.2`.

Nie skompilowane w tej sesji (brak Maca) — pierwszy build może wymagać drobnej poprawki.

## Jak zbudować (ważne: kolejność)
1. Scal `ipa-next` do `main` (`git merge ipa-next`), wypchnij.
   Od tej chwili OTA z `main` idą na NOWY runtime — stara IPA przestaje dostawać aktualizacje.
2. Actions → „Dripring iOS (unsigned IPA)” → Run workflow (z `main`).
3. Zainstaluj IPA.
4. Posprzątaj obejścia z docs/WORKAROUNDS.md: `lock-sync`, `position-guard`, `false-end`
   (i usuń ich wiersze z tabeli). `marquee-nomask` jest już usunięte w tej paczce.

Nie budować IPA z samej gałęzi `ipa-next` bez scalenia: IPA miałaby inny runtime niż OTA z `main`.

- **Sesja audio i ekran blokady przy teledyskach** (`DripAudioModule.swift`): `activateSession` przywraca `.playback` / `.default` bez opcji, gdy expo-video przestawi sesję na „mix with others” (wywoływane przy każdym `play` i co 5 s grania); `writeNowPlayingTime` odbudowuje pełne info z własnej kopii, gdy ktoś je wyczyścił. Po tej IPA można usunąć obejście `video-session`.

- **Bas w łapie, wersja co do milisekundy** (`DripFx.swift`, `Thumper.plan`): napisane na `ipa-next`, nieskompilowane. JS już z tego korzysta, gdy jest (`thumps`, `rn/src/ui/kick.ts`).
- **Ekran blokady przy radiu** (`DripAudioModule.swift`, `setLive`): „na żywo”, bez przewijania i strzałek. Napisane na `ipa-next`, nieskompilowane. JS już to woła, gdy jest (`rn/src/player/player.ts`).
- **Licznik tempa** (`DripAudioModule.swift`, `grid`): słucha tylko basu z 32 s i często się myli albo oddaje pustkę. Tempo liczy teraz JS z całego numeru (`rn/src/lib/tempo.ts`); przy okazji następnej IPA przenieść to do Swifta albo usunąć `grid`.
