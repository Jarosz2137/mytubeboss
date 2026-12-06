# Dripring na Androida (gałąź `android`)

Ten sam kod React Native co na iOS: ekrany, YouTube w Hermesie, Skia, gesty, animacje i OTA są wspólne.
Na Androida napisana od nowa jest tylko część natywna, którą na iOS robi moduł w Swifcie.

## Co jest zrobione
| Rzecz | iOS | Android |
|---|---|---|
| Odtwarzanie plików z SABR | AVAudioEngine (+ przepakowanie fMP4) | Media3 ExoPlayer (fMP4 gra wprost) |
| Granie w tle, ekran blokady, słuchawki | MPNowPlayingInfo + MPRemoteCommandCenter | MediaSessionService: powiadomienie, ekran blokady, przyciski Bluetooth; następny/poprzedni idą do JS jak na iOS |
| Wyjęcie słuchawek | pauza | pauza (`handleAudioBecomingNoisy`) |
| Prędkość bez zmiany tonacji | AVAudioUnitTimePitch | PlaybackParameters (Sonic) |
| 8 pasm dla wizualizacji | tap miksera + vDSP FFT | TeeAudioProcessor + FFT 1024, te same pasma, dB i wygładzanie; liczy tylko gdy JS czyta |
| BEAT (drop, BPM, sekcje, krzywe) | BeatAnalyser (Swift) | ten sam algorytm w Kotlinie, dekodowanie MediaCodec → 8 kHz |
| Analiza playera YouTube | JavaScriptCore | JavaScriptSandbox (V8 WebView w osobnym procesie); brak → youtubei.js w Hermesie jak dawniej |
| Diagnostyka zasilania | rusage, phys_footprint, thermalState | CPU procesu, PSS (+ grafika), BatteryManager, stan termiczny 0–3 jak iOS, oszczędzanie baterii |
| Komendy głosowe w trybie auta | SFSpeechRecognizer pl-PL | SpeechRecognizer pl-PL (zgoda na mikrofon przy pierwszym użyciu) |
| Wybór wyjścia audio | AVRoutePickerView | systemowy panel „Wyjście multimediów” (fallback: ustawienia Bluetooth) |
| Arkusze wyboru, nazwa playlisty | ActionSheet / Alert.prompt | własny arkusz w stylu apki (`src/ui/dialogs.tsx`, wspólny JS) |
| Cienie | shadow* | boxShadow (`sh()` w `src/ui/theme.ts`) |
| Logowanie Google | WebView z UA Safari | WebView z UA Chrome |
| OTA | AppDelegate (`plugins/withDripOta.js`) | `DripAudioPackage` (host handler Expo) + meta-data w manifeście; kanał `rn-android` |
| Ikona | DR | adaptacyjna DR (tło #0d0821, monochromatyczna dla motywów) |

## Runtime per platforma
`node rn/scripts/runtime.js ios|android` — praca nad Androidem nie zmienia już runtime iOS (i odwrotnie).
To samo przełączenie zmienia jednak wartość iOS względem obecnej IPA, więc **scalenie tej gałęzi do `main`
wymaga nowej IPA** — dlatego idzie razem z `ipa-next` (docs/DRIPRING-IPA-NEXT.md).

## Budowanie APK
Actions → „Dripring Android (APK)” → Run workflow (gałąź `android`, po scaleniu `main`).
Bez sekretów APK jest podpisany kluczem debug szablonu — instaluje się, ale APK z innym kluczem nie
zaktualizuje go w miejscu. Do dystrybucji wśród znajomych: dodać sekrety `ANDROID_KEYSTORE_B64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (opis w workflow).

## Do sprawdzenia na telefonie (S20, Exynos 990)
- najpierw bateria (spuchnięte ogniwo przy rozklejonej obudowie),
- godzina słuchania z BEAT i scenami: temperatura (Diagnostyka), CPU w tle,
- powiadomienie i ekran blokady, przyciski słuchawek, wyjęcie słuchawek,
- logowanie Google w WebView (Google bywa wybredny wobec WebView na Androidzie),
- teledyski (expo-video), PiP.
