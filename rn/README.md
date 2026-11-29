# Dripring (React Native)

Nowy silnik apki według `docs/NATIVE-PLAN.md`. Na razie krok 1: szkielet.

- `App.tsx` — ekran startowy, sprawdza, czy natywny moduł audio jest podpięty.
- `modules/drip-audio/` — natywny moduł audio (Swift: AVAudioEngine, Kotlin: Media3). Na razie tylko `info()` i `prepareSession()`.
- `src/sources/` — interfejs `MusicSource` i zaślepka `YouTubeSource` (krok 2).

Buildy (ręcznie, z zakładki Actions):
- „Dripring iOS (unsigned IPA)” → artefakt `Dripring.ipa`, wgrywasz jak Bossa.
- „Dripring Android (APK)” → artefakt `Dripring.apk`.

Lokalnie: `npm ci`, `npm run typecheck`, `npx expo prebuild`.

Część plików powstała z szablonów Expo (`create-expo-app`, `create-expo-module`),
licencja MIT, Copyright (c) 2015-present 650 Industries, Inc. (aka Expo).
