/**
 * 🆕 29/12/2026 — Accordo di collaborazione su carta per il lavoratore senza app:
 * stampa precompilata, firma a penna, registrazione della scansione firmata.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import api from '../../services/api';
import { openPdfBase64, readPickedFileBase64 } from '../../utils/pdfBase64';

const notify = (title: string, msg: string) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert(title, msg));
const errMsg = (e: any, fb: string) => e?.response?.data?.detail || fb;
const fmtIt = (v?: string) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');

export default function OfflineContractSection({ user, onSaved }: { user: any; onSaved: () => void }) {
  const [task, setTask] = useState('');
  const [hours, setHours] = useState('');
  const [signedDate, setSignedDate] = useState(new Date().toISOString().slice(0, 10));
  const [scan, setScan] = useState<{ name: string; b64: string } | null>(null);
  const [busy, setBusy] = useState<'' | 'print' | 'save' | 'open'>('');
  const signedAt: string | undefined = user?.paper_contract_signed_at;

  const print = async () => {
    setBusy('print');
    try {
      const r = await api.post(`/admin/offline-workers/${user.id}/contract-pdf`, { task, weekly_hours: hours });
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename);
    } catch (e: any) {
      notify('Errore', errMsg(e, 'Impossibile generare l\'accordo'));
    } finally {
      setBusy('');
    }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setScan({ name: a.name, b64: await readPickedFileBase64(a) });
  };

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(signedDate)) return notify('Data non valida', 'Usa il formato AAAA-MM-GG');
    if (!scan) return notify('Scansione mancante', 'Allega la scansione o la foto dell\'accordo firmato');
    setBusy('save');
    try {
      await api.post(`/admin/offline-workers/${user.id}/contract-signed`, { signed_date: signedDate, scan_base64: scan.b64, scan_filename: scan.name });
      setScan(null);
      notify('Registrato', 'Accordo firmato registrato');
      onSaved();
    } catch (e: any) {
      notify('Errore', errMsg(e, 'Registrazione non riuscita'));
    } finally {
      setBusy('');
    }
  };

  const openSigned = async () => {
    setBusy('open');
    try {
      const r = await api.get(`/admin/offline-workers/${user.id}/contract-signed`);
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename || 'accordo_firmato.pdf');
    } catch (e: any) {
      notify('Errore', errMsg(e, 'Documento non disponibile'));
    } finally {
      setBusy('');
    }
  };

  return (
    <View style={styles.box} testID="offline-contract-section">
      <Text style={styles.title}>🖋️ Accordo di collaborazione su carta</Text>
      {signedAt ? (
        <TouchableOpacity testID="offline-contract-open" onPress={openSigned} style={styles.signedBadge}>
          {busy === 'open' ? <ActivityIndicator color="#1B5E20" /> : <Text style={styles.signedText}>✅ Firmato il {fmtIt(signedAt)} · Apri scansione</Text>}
        </TouchableOpacity>
      ) : (
        <Text style={styles.hint}>Non ancora firmato. Stampa l&apos;accordo precompilato con anagrafica, durata, compenso e IBAN della scheda, fallo firmare a penna e registra la scansione.</Text>
      )}
      <Text style={styles.label}>Attività svolta (facoltativa, altrimenti in base al ruolo)</Text>
      <TextInput testID="offline-contract-task" value={task} onChangeText={setTask} placeholder="es. allenatore Under 14" style={styles.input} />
      <Text style={styles.label}>Ore settimanali massime (facoltative, max 24)</Text>
      <TextInput testID="offline-contract-hours" value={hours} onChangeText={setHours} keyboardType="numeric" placeholder="es. 10" style={styles.input} />
      <TouchableOpacity testID="offline-contract-print" onPress={print} disabled={!!busy} style={[styles.btn, !!busy && styles.dim]}>
        {busy === 'print' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>🖨️ Stampa accordo da firmare</Text>}
      </TouchableOpacity>

      <Text style={[styles.label, { marginTop: 12 }]}>Data della firma (AAAA-MM-GG)</Text>
      <TextInput testID="offline-contract-date" value={signedDate} onChangeText={setSignedDate} style={styles.input} />
      <TouchableOpacity testID="offline-contract-pick" onPress={pick} style={styles.btnOutline}>
        <Text style={styles.btnOutlineText} numberOfLines={1}>{scan ? `📎 ${scan.name}` : '📎 Allega scansione firmata (PDF o foto)'}</Text>
      </TouchableOpacity>
      <TouchableOpacity testID="offline-contract-save" onPress={save} disabled={!!busy} style={[styles.btn, styles.btnGreen, !!busy && styles.dim]}>
        {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{signedAt ? 'Sostituisci accordo firmato' : 'Registra accordo firmato'}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#C5CAE9' },
  title: { fontSize: 15, fontWeight: '700', color: '#1E3A8A', marginBottom: 6 },
  hint: { fontSize: 12, color: '#555', marginBottom: 10, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '600', color: '#555', marginBottom: 3 },
  input: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333', marginBottom: 8 },
  btn: { backgroundColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnGreen: { backgroundColor: '#2E7D32', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnOutline: { borderWidth: 1, borderColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnOutlineText: { color: '#1E3A8A', fontWeight: '600', fontSize: 14 },
  dim: { opacity: 0.6 },
  signedBadge: { backgroundColor: '#E8F5E9', borderRadius: 10, padding: 10, marginBottom: 10, minHeight: 44, justifyContent: 'center' },
  signedText: { color: '#1B5E20', fontWeight: '700', fontSize: 13 },
});
