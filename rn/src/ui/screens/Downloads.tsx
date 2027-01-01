// Pobrane: tracks whose audio is already on the phone (they play without internet).
import { FlatList, Pressable, Text, View } from 'react-native';

import * as player from '../../player/player';
import { removeDownload, useDownloads } from '../../store/downloads';
import { BackBar } from '../BackBar';
import { BigTitle } from '../BigTitle';
import { TrackRow, st } from '../bits';
import { C } from '../theme';
import { HERE } from '../wide';

export function Downloads() {
  const dl = useDownloads();
  const tracks = dl.map((e) => e.t);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BackBar />
      <FlatList data={tracks} keyExtractor={(t) => t.id} contentContainerStyle={{ paddingBottom: 170 }}
        ListHeaderComponent={<>
          <BigTitle>Pobrane</BigTitle>
          <Text style={{ color: C.sub, fontSize: 13, paddingHorizontal: 16, marginBottom: 12 }}>Utwory zapisane {HERE} grają bez internetu. Zapisuje się wszystko, czego słuchasz.</Text>
          {tracks.length > 0 && <Pressable style={[st.btn, { alignSelf: 'flex-start', marginLeft: 16, marginBottom: 8 }]} onPress={() => void player.playQueue(tracks, 0)}><Text style={st.btnT}>Odtwórz wszystko</Text></Pressable>}
        </>}
        ListEmptyComponent={<Text style={{ color: C.sub, textAlign: 'center', padding: 24 }}>Nic jeszcze nie zapisano. Posłuchaj czegoś, a pojawi się tutaj.</Text>}
        renderItem={({ item, index }) => (
          <TrackRow t={item} onPress={() => void player.playQueue(tracks, index)}
            right={<Pressable onPress={() => removeDownload(item.id)} hitSlop={8} accessibilityLabel={`Usuń z telefonu: ${item.title}`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.dim, fontSize: 22 }}>×</Text></Pressable>} />
        )} />
    </View>
  );
}
