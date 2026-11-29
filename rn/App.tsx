import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DripAudio from './modules/drip-audio/src/DripAudioModule';
import type { DripAudioInfo } from './modules/drip-audio/src/DripAudio.types';

// Step 1 screen: proves the app starts and the native audio module is linked.
export default function App() {
  const [info, setInfo] = useState<DripAudioInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setInfo(DripAudio.info());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.ring} />
      <Text style={styles.logo}>
        drip<Text style={styles.logoAccent}>ring</Text>
      </Text>
      <Text style={styles.line}>Szkielet nowego silnika działa.</Text>
      <Text style={styles.meta}>
        {info
          ? `Silnik audio: ${info.engine} · ${Math.round(info.sampleRate)} Hz`
          : error
            ? `Moduł audio: ${error}`
            : 'Sprawdzam moduł audio…'}
      </Text>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0d0820', alignItems: 'center', justifyContent: 'center', gap: 14 },
  ring: { width: 180, height: 180, borderRadius: 90, borderWidth: 10, borderColor: '#ff2e88', marginBottom: 18 },
  logo: { color: '#fff6e8', fontSize: 42, fontWeight: '900', letterSpacing: -1 },
  logoAccent: { color: '#ff2e88' },
  line: { color: '#fff6e8', fontSize: 16 },
  meta: { color: '#b9abd6', fontSize: 13 },
});
