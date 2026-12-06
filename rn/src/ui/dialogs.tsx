// Choices and text prompts on both platforms. iOS keeps the system ActionSheet / Alert.prompt;
// Android (no ActionSheet, Alert.prompt is iOS-only, Alert has 3 buttons max) gets the same thing as a
// bottom sheet in the app's own style (the track sheet's colors, radius and rows).
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { C } from './theme';

type Option = { label: string; destructive?: boolean };
type Req =
  | { kind: 'choose'; title?: string; message?: string; options: Option[]; onPick: (i: number) => void }
  | { kind: 'prompt'; title: string; message?: string; value: string; ok: string; onSubmit: (text: string) => void };

const subs = new Set<(r: Req | null) => void>();
const show = (r: Req | null) => subs.forEach((f) => f(r));

/** Pick one of several options (Anuluj is added). onPick gets the option's index. */
export function choose(title: string | undefined, options: Option[], onPick: (i: number) => void, message?: string) {
  if (Platform.OS === 'ios') {
    const d = options.findIndex((o) => o.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: [...options.map((o) => o.label), 'Anuluj'], cancelButtonIndex: options.length, destructiveButtonIndex: d >= 0 ? d : undefined, userInterfaceStyle: 'dark' },
      (i) => { if (i < options.length) onPick(i); },
    );
    return;
  }
  show({ kind: 'choose', title, message, options, onPick });
}

/** Ask for a line of text (a playlist name). onSubmit gets the trimmed text, never an empty one. */
export function promptText(title: string, onSubmit: (text: string) => void, value = '', message?: string, ok = 'Zapisz') {
  if (Platform.OS === 'ios') {
    Alert.prompt(title, message, [{ text: 'Anuluj', style: 'cancel' }, { text: ok, onPress: (t?: string) => { const v = (t || '').trim(); if (v) onSubmit(v); } }], 'plain-text', value);
    return;
  }
  show({ kind: 'prompt', title, message, value, ok, onSubmit });
}

const sheet = { backgroundColor: '#17171c', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,.1)', paddingTop: 10, paddingHorizontal: 20, paddingBottom: 30 } as const;
const handle = <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.25)', marginBottom: 14 }} />;

/** Mounted once in App (Android only renders anything). */
export function DialogHost() {
  const [r, setR] = useState<Req | null>(null);
  const [text, setText] = useState('');
  useEffect(() => { const f = (x: Req | null) => { setR(x); if (x?.kind === 'prompt') setText(x.value); }; subs.add(f); return () => { subs.delete(f); }; }, []);
  if (Platform.OS === 'ios') return null;
  const close = () => setR(null);
  const row = (label: string, onPress: () => void, color = '#fff', key?: string) => (
    <Pressable key={key ?? label} onPress={onPress} style={({ pressed }) => ({ minHeight: 54, justifyContent: 'center', paddingHorizontal: 2, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.08)', backgroundColor: pressed ? 'rgba(255,255,255,.08)' : 'transparent' })}>
      <Text style={{ color, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={!!r} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior="height" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,.5)' }} onPress={close} accessibilityLabel="Zamknij" />
        {r?.kind === 'choose' && (
          <View style={sheet}>
            {handle}
            {!!r.title && <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 4 }}>{r.title}</Text>}
            {!!r.message && <Text style={{ color: C.sub, fontSize: 13, marginBottom: 8 }}>{r.message}</Text>}
            {r.options.map((o, i) => row(o.label, () => { close(); r.onPick(i); }, o.destructive ? '#ff6b81' : '#fff', String(i)))}
            {row('Anuluj', close, C.sub)}
          </View>
        )}
        {r?.kind === 'prompt' && (
          <View style={sheet}>
            {handle}
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 4 }}>{r.title}</Text>
            {!!r.message && <Text style={{ color: C.sub, fontSize: 13, marginBottom: 8 }}>{r.message}</Text>}
            <TextInput value={text} onChangeText={setText} autoFocus selectTextOnFocus placeholderTextColor={C.dim}
              onSubmitEditing={() => { const v = text.trim(); if (v) { close(); r.onSubmit(v); } }} returnKeyType="done"
              style={{ color: '#fff', fontSize: 16, minHeight: 48, borderRadius: 12, paddingHorizontal: 14, marginVertical: 10, backgroundColor: 'rgba(255,255,255,.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,.12)' }} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={close} style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,.07)' }}><Text style={{ color: C.text, fontWeight: '700' }}>Anuluj</Text></Pressable>
              <Pressable onPress={() => { const v = text.trim(); if (v) { close(); r.onSubmit(v); } }} style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent }}><Text style={{ color: '#fff', fontWeight: '700' }}>{r.ok}</Text></Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
