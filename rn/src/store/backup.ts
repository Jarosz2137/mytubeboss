// Backup of what lives only on this phone, as one file: saved wherever the share sheet offers (Files, AirDrop,
// a message to yourself). Cookies and downloaded songs are never in it.
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform, Share } from 'react-native';

import { merge, readBackup } from '../lib/merge';
import './beat';
import './genres';
import './history';
import { documents, jsonFile } from './jsonFile';
import './likes';
import './local';
import './modes';
import './pins';

const DOCS = ['local_playlists.json', 'likes.json', 'history_v2.json', 'pins.json', 'modes.json', 'beat2.json', 'genres.json'];
const mark = jsonFile<{ at: number }>('backup.json', { at: 0 });
export function useBackup() {
  const [v, setV] = useState(mark.get);
  useEffect(() => mark.subscribe(setV), []);
  return v;
}

export async function shareBackup(): Promise<string> {
  const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const name = `Dripring-kopia-${day}.json`;
  const text = JSON.stringify({ app: 'dripring', v: 1, at: now.getTime(), data: Object.fromEntries(DOCS.map((n) => [n, documents.get(n)?.get()])) });
  if (Platform.OS === 'android') {
    let dir: Directory;
    try { dir = await Directory.pickDirectoryAsync(); } catch { return ''; }
    await dir.createFile(name, 'application/json').write(text);
  } else {
    const file = new File(Paths.cache, name);
    await file.write(text);
    const r = await Share.share({ url: file.uri });
    if (r.action !== Share.sharedAction) return '';
  }
  mark.set({ at: now.getTime() }, true);
  return 'Trzymaj ją poza telefonem albo w iCloud Drive. Razem z apką znika tylko to, co jest w apce.';
}

export async function restoreBackup(): Promise<string> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
  if (picked.canceled || !picked.result) return '';
  const b = readBackup(await picked.result.text());
  const added: Record<string, number> = {};
  for (const n of DOCS) {
    const doc = documents.get(n);
    if (!doc || !(n in b.data)) continue;
    const m = merge(n, doc.get(), b.data[n]);
    added[n] = m.added;
    if (m.added) doc.set(m.value, true);
  }
  const parts = [['local_playlists.json', 'playlisty'], ['likes.json', 'serduszka'], ['history_v2.json', 'odsłuchy']].filter(([n]) => added[n]).map(([n, label]) => `${label}: ${added[n]}`);
  return parts.length ? `Doszło z kopii: ${parts.join(', ')}. To, co było w telefonie, zostało.` : 'Wszystko z tej kopii masz już w telefonie.';
}
