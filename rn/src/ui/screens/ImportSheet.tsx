// Import a public Spotify / Apple Music playlist: the engine reads the page and finds each track
// on YouTube (Boss importer), the result becomes a playlist on the phone.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { engine } from '../../engine/engine';
import { toTrack } from '../../sources/YouTubeSource';
import { createLocal } from '../../store/local';
import { st } from '../bits';
import { SwipeDown } from '../gestures';
import { C } from '../theme';

export function ImportSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => engine.on('importProgress', (p: any) => setBusy(`Szukam na YouTube: ${p.done}/${p.total} (znaleziono ${p.matched})`)), []);
  const run = async () => {
    setErr(''); setBusy('Czytam playlistę…');
    try {
      const pl = await engine.call<{ title: string; tracks: { title: string; artist: string }[]; source: string }>('importRead', link.trim());
      setBusy(`Szukam na YouTube: 0/${pl.tracks.length}`);
      const found = (await engine.call<any[]>('importMatch', pl.tracks)).filter(Boolean).map(toTrack);
      if (!found.length) throw new Error('Nie znalazłem żadnego utworu na YouTube.');
      const l = createLocal(pl.title, found, pl.source);
      setBusy(''); setLink(''); onDone(l.id);
    } catch (e: any) { setBusy(''); setErr(e?.message || String(e)); }
  };
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      {/* the sheet rides up with the keyboard instead of hiding under it */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <SwipeDown capture slide onClose={onClose} style={{ justifyContent: 'flex-end' }}>
        {/* tapping the dimmed area above the sheet closes it (first tap only drops the keyboard) */}
        <Pressable style={{ flex: 1 }} onPress={() => (Keyboard.isVisible() ? Keyboard.dismiss() : onClose())} accessibilityLabel="Zamknij import" />
        <View style={{ backgroundColor: '#151518', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 40, gap: 14 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.25)' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>Import playlisty</Text>
            <Pressable onPress={() => { Keyboard.dismiss(); onClose(); }} hitSlop={12} accessibilityLabel="Zamknij"
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,.1)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>✕</Text>
            </Pressable>
          </View>
          <Text style={{ color: C.sub, fontSize: 14, lineHeight: 20 }}>Wklej link do publicznej playlisty albo albumu ze Spotify lub Apple Music. Utwory znajdę na YouTube i zapiszę jako playlistę w telefonie.</Text>
          <TextInput value={link} onChangeText={setLink} placeholder="https://open.spotify.com/playlist/…" placeholderTextColor={C.dim}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy} returnKeyType="go" onSubmitEditing={() => { if (link.trim() && !busy) void run(); }}
            style={{ minHeight: 48, borderRadius: 12, backgroundColor: C.card2, color: C.text, paddingHorizontal: 14, fontSize: 15 }} />
          {!!busy && <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><ActivityIndicator color={C.accent} /><Text style={{ color: C.sub }}>{busy}</Text></View>}
          {!!err && <Text style={{ color: '#ff6b81' }}>{err}</Text>}
          <Pressable style={[st.btn, (!link.trim() || !!busy) && { opacity: .45 }]} disabled={!link.trim() || !!busy} onPress={run}><Text style={st.btnT}>Importuj</Text></Pressable>
        </View>
      </SwipeDown>
      </KeyboardAvoidingView>
    </Modal>
  );
}
