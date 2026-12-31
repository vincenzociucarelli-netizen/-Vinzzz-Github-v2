/**
 * 🆕 30/12/2026 — Dichiarazione posizione previdenziale su carta per il lavoratore
 * senza app: l'admin stampa il modulo, il lavoratore barra la casella e firma,
 * l'admin registra la scelta (nuova versione, lo storico resta intatto).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '../Icon';
import api from '../../services/api';
import { openPdfBase64, readPickedFileBase64 } from '../../utils/pdfBase64';
import { isoToIt, itToIso, todayIt } from '../../utils/itDate';

const OPTIONS: [string, string][] = [
  ['A', 'Iscritto/a a un\'altra gestione previdenziale obbligatoria'],
  ['B', 'Titolare di pensione diretta'],
  ['C', 'Nessuna altra previdenza e nessuna pensione'],
  ['D', 'Non sa con certezza: da verificare'],
];
const notify = (t: string, m: string) => (Platform.OS === 'web' ? window.alert(m) : Alert.alert(t, m));
const errMsg = (e: any, fb: string) => e?.response?.data?.detail || fb;

export default function OfflinePensionSection({ user }: { user: any }) {
  const [latest, setLatest] = useState<any>(null);
  const [positions, setPositions] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayIt());
  const [scan, setScan] = useState<{ name: string; b64: string } | null>(null);
  const [busy, setBusy] = useState<'' | 'print' | 'save'>('');

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/admin/users/${user.id}/pension-declarations`);
      setLatest(r.data?.latest || null);
    } catch { setLatest(null); }
  }, [user.id]);
  useEffect(() => { load(); }, [load]);

  const toggle = (c: string) => setPositions((p) => {
    if (p.includes(c)) return p.filter((x) => x !== c);
    if (c === 'C' || c === 'D') return [c];
    return [...p.filter((x) => x === 'A' || x === 'B'), c];
  });

  const print = async () => {
    setBusy('print');
    try {
      const r = await api.post(`/admin/offline-workers/${user.id}/pension-declaration`, { mode: 'preview', positions, detail_note: note });
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename);
    } catch (e: any) { notify('Errore', errMsg(e, 'Impossibile generare il modulo')); } finally { setBusy(''); }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    setScan({ name: res.assets[0].name, b64: await readPickedFileBase64(res.assets[0]) });
  };

  const save = async () => {
    const iso = itToIso(date);
    if (!positions.length) return notify('Posizione mancante', 'Seleziona la casella barrata dal lavoratore sul modulo');
    if (!iso) return notify('Data non valida', 'Usa il formato gg/mm/aaaa');
    setBusy('save');
    try {
      await api.post(`/admin/offline-workers/${user.id}/pension-declaration`, {
        mode: 'register', positions, detail_note: note, signed_date: iso, scan_base64: scan?.b64,
      });
      setScan(null);
      notify('Registrata', 'Posizione previdenziale registrata');
      load();
    } catch (e: any) { notify('Errore', errMsg(e, 'Registrazione non riuscita')); } finally { setBusy(''); }
  };

  return (
    <View style={styles.box} testID="offline-pension-section">
      <Text style={styles.title}>🛡️ Posizione previdenziale (modulo su carta)</Text>
      {latest ? (
        <Text style={styles.ok} testID="offline-pension-current">
          ✅ Registrata: {latest.position}. {latest.position_short} · firmata il {isoToIt(latest.signed_at)}
        </Text>
      ) : (
        <Text style={styles.hint}>Non ancora registrata. Stampa il modulo, fai barrare la casella e firmare al lavoratore, poi registra qui la sua scelta.</Text>
      )}
      {OPTIONS.map(([c, l]) => {
        const on = positions.includes(c);
        return (
          <TouchableOpacity key={c} onPress={() => toggle(c)} style={styles.opt} testID={`offline-pension-opt-${c}`}>
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color="#6D28D9" />
            <Text style={styles.optText}><Text style={{ fontWeight: '700' }}>{c}.</Text> {l}</Text>
          </TouchableOpacity>
        );
      })}
      <Text style={styles.small}>A e B possono essere scelte insieme; C e D da sole. Se non selezioni nulla il modulo si stampa con le caselle vuote.</Text>
      <TextInput value={note} onChangeText={setNote} placeholder="Precisazioni (facoltative)" style={styles.input} testID="offline-pension-note" />
      <TouchableOpacity onPress={print} disabled={!!busy} style={[styles.btn, !!busy && styles.dim]} testID="offline-pension-print">
        {busy === 'print' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>🖨️ Stampa modulo da firmare</Text>}
      </TouchableOpacity>
      <Text style={[styles.label, { marginTop: 12 }]}>Data della firma (gg/mm/aaaa)</Text>
      <TextInput value={date} onChangeText={setDate} placeholder="gg/mm/aaaa" style={styles.input} testID="offline-pension-date" />
      <TouchableOpacity onPress={pick} style={styles.btnOutline} testID="offline-pension-pick">
        <Text style={styles.btnOutlineText} numberOfLines={1}>{scan ? `📎 ${scan.name}` : '📎 Allega scansione firmata (facoltativa)'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={save} disabled={!!busy} style={[styles.btn, styles.btnGreen, !!busy && styles.dim]} testID="offline-pension-save">
        {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{latest ? 'Registra nuova posizione' : 'Registra posizione firmata'}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#C5CAE9' },
  title: { fontSize: 15, fontWeight: '700', color: '#6D28D9', marginBottom: 6 },
  hint: { fontSize: 12, color: '#555', marginBottom: 8, lineHeight: 17 },
  ok: { fontSize: 13, color: '#1B5E20', fontWeight: '600', backgroundColor: '#E8F5E9', borderRadius: 8, padding: 10, marginBottom: 8 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  optText: { flex: 1, fontSize: 13, color: '#333' },
  small: { fontSize: 11, color: '#777', marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', color: '#555', marginBottom: 3 },
  input: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333', marginBottom: 8 },
  btn: { backgroundColor: '#6D28D9', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnGreen: { backgroundColor: '#2E7D32', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnOutline: { borderWidth: 1, borderColor: '#6D28D9', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnOutlineText: { color: '#6D28D9', fontWeight: '600', fontSize: 14 },
  dim: { opacity: 0.6 },
});
