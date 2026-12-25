# Wspólny słownik gatunków

`genres.json`: wykonawca (małymi literami) -> gatunek z `rn/src/lib/genres.ts` albo `inne`. Każda apka pobiera go raz dziennie
(`rn/src/store/genres.ts`, `syncShared`). Zmiana pliku nie wymaga OTA. Nie wpisujemy `slowed`: to się poznaje tylko po tytule.
Lista nieznanych przychodzi z apki: Music DNA -> „Wyślij listę do rozpoznania”.
