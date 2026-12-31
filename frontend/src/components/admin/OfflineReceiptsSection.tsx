/**
 * 🆕 30/12/2026 — Quietanze mensili su carta direttamente dalla scheda del
 * lavoratore senza app: stampa della prossima quietanza da firmare (ordine
 * cronologico) e registrazione della scansione firmata.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import api from '../../services/api';
import { openPdfBase64, readPickedFileBase64 } from '../../utils/pdfBase64';
import { isoToIt, itToIso, todayIt } from '../../utils/itDate';

const MONTHS = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const notify = (t: string, m: string) => (Platform.OS === 'web' ? window.alert(m) : Alert.alert(t, m));
const errMsg = (e: any, fb: string) => e?.response?.data?.detail?.message || e?.response?.data?.detail || fb;
const num = (v: string) => parseFloat((v || '0').replace(',', '.')) || 0;

type Rec = { month: number; year: number; receipt_signed?: boolean; amount_gross?: number; receipt_signed_date?: string };

export default function OfflineReceiptsSection({ user }: { user: any }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('');
  const [external, setExternal] = useState('');
  const [date, setDate] = useState(todayIt());
  const [scan, setScan] = useState<{ name: string; b64: string } | null>(null);
  const [busy, setBusy] = useState<'' | 'print' | 'save'>('');

  const load = useCallback(async () => {
    try {
      const r = await api.get('/admin/quietanze/all');
      setRecs((r.data?.receipts || []).filter((x: any) => x.user_id === user.id));
    } catch { setRecs([]); } finally { setLoading(false); }
  }, [user.id]);
  useEffect(() => { load(); }, [load]);

  // Mesi del contratto fino al mese corrente, con stato firmata/da firmare
  const months = useMemo(() => {
    const s = String(user.contract_start_date || '').match(/^(\d{4})-(\d{2})/);
    if (!s) return [];
    const e = String(user.contract_end_date || '').match(/^(\d{4})-(\d{2})/);
    const now = new Date();
    let endKey = now.getFullYear() * 12 + now.getMonth();
    if (e) endKey = Math.min(endKey, Number(e[1]) * 12 + Number(e[2]) - 1);
    const out: { year: number; month: number; rec?: Rec }[] = [];
    for (let k = Number(s[1]) * 12 + Number(s[2]) - 1; k <= endKey; k++) {
      const year = Math.floor(k / 12), month = (k % 12) + 1;
      out.push({ year, month, rec: recs.find((r) => r.year === year && r.month === month) });
    }
    return out;
  }, [user.contract_start_date, user.contract_end_date, recs]);

  const next = months.find((m) => !m.rec?.receipt_signed);
  const signed = months.filter((m) => m.rec?.receipt_signed);

  useEffect(() => {
    setAmount(String(next?.rec?.amount_gross || user.monthly_compensation || ''));
  }, [next?.year, next?.month, next?.rec?.amount_gross, user.monthly_compensation]);

  const body = () => {
    const ext = num(external);
    return {
      month: next!.month, year: next!.year, amount_gross: num(amount), signature_base64: '',
      external_compensation_amount: ext, external_compensation_none: ext <= 0,
    };
  };
  const endpoint = `/${user.role}/${user.id}/compensation/receipt`;

  const print = async () => {
    if (!next) return;
    if (num(amount) <= 0) return notify('Importo mancante', 'Inserisci il compenso lordo del mese');
    setBusy('print');
    try {
      const r = await api.post(endpoint, { ...body(), paper_mode: 'preview' });
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename || 'quietanza_da_firmare.pdf');
    } catch (e: any) { notify('Errore', errMsg(e, 'Impossibile generare la quietanza')); } finally { setBusy(''); }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    setScan({ name: res.assets[0].name, b64: await readPickedFileBase64(res.assets[0]) });
  };

  const save = async () => {
    if (!next) return;
    const iso = itToIso(date);
    if (!iso) return notify('Data non valida', 'Usa il formato gg/mm/aaaa');
    if (!scan) return notify('Scansione mancante', 'Allega la scansione o la foto della quietanza firmata');
    setBusy('save');
    try {
      await api.post(endpoint, { ...body(), paper_mode: 'register', paper_signed_date: iso, paper_scan_base64: scan.b64 });
      setScan(null);
      setExternal('');
      notify('Registrata', `Quietanza di ${MONTHS[next.month]} ${next.year} registrata come firmata`);
      load();
    } catch (e: any) { notify('Errore', errMsg(e, 'Registrazione non riuscita')); } finally { setBusy(''); }
  };

  return (
    <View style={styles.box} testID="offline-receipts-section">
      <Text style={styles.title}>🧾 Quietanze mensili su carta</Text>
      {loading ? <ActivityIndicator color="#1E3A8A" /> : !months.length ? (
        <Text style={styles.hint}>Imposta inizio contratto e compenso mensile nella sezione Compensi: qui compariranno le quietanze da stampare.</Text>
      ) : (
        <>
          {next ? (
            <>
              <Text style={styles.next} testID="offline-receipt-next">Da firmare: {MONTHS[next.month]} {next.year}</Text>
              <Text style={styles.hint}>Le quietanze vanno firmate in ordine: dopo la registrazione compare il mese successivo.</Text>
              <Text style={styles.label}>Compenso lordo del mese (€)</Text>
              <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.input} testID="offline-receipt-amount" />
              <Text style={styles.label}>Compensi da altre associazioni nel mese (€, facoltativo)</Text>
              <TextInput value={external} onChangeText={setExternal} keyboardType="decimal-pad" placeholder="0" style={styles.input} testID="offline-receipt-external" />
              <TouchableOpacity onPress={print} disabled={!!busy} style={[styles.btn, !!busy && styles.dim]} testID="offline-receipt-print">
                {busy === 'print' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>🖨️ Stampa quietanza di {MONTHS[next.month]}</Text>}
              </TouchableOpacity>
              <Text style={[styles.label, { marginTop: 12 }]}>Data della firma (gg/mm/aaaa)</Text>
              <TextInput value={date} onChangeText={setDate} placeholder="gg/mm/aaaa" style={styles.input} testID="offline-receipt-date" />
              <TouchableOpacity onPress={pick} style={styles.btnOutline} testID="offline-receipt-pick">
                <Text style={styles.btnOutlineText} numberOfLines={1}>{scan ? `📎 ${scan.name}` : '📎 Allega scansione firmata (PDF o foto)'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={save} disabled={!!busy} style={[styles.btn, styles.btnGreen, !!busy && styles.dim]} testID="offline-receipt-save">
                {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Registra quietanza firmata</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.ok}>✅ Tutte le quietanze fino al mese corrente sono firmate</Text>
          )}
          {signed.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.label}>Già firmate</Text>
              {signed.map((m) => (
                <Text key={`${m.year}-${m.month}`} style={styles.signedRow}>
                  ✅ {MONTHS[m.month]} {m.year} · € {Number(m.rec?.amount_gross || 0).toFixed(2).replace('.', ',')}
                  {m.rec?.receipt_signed_date ? ` · firmata il ${isoToIt(String(m.rec.receipt_signed_date))}` : ''}
                </Text>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#C5CAE9' },
  title: { fontSize: 15, fontWeight: '700', color: '#1E3A8A', marginBottom: 6 },
  hint: { fontSize: 12, color: '#555', marginBottom: 8, lineHeight: 17 },
  next: { fontSize: 15, fontWeight: '700', color: '#E65100', marginBottom: 4 },
  ok: { fontSize: 13, color: '#1B5E20', fontWeight: '600', backgroundColor: '#E8F5E9', borderRadius: 8, padding: 10 },
  label: { fontSize: 12, fontWeight: '600', color: '#555', marginBottom: 3 },
  input: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333', marginBottom: 8 },
  btn: { backgroundColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnGreen: { backgroundColor: '#2E7D32', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnOutline: { borderWidth: 1, borderColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnOutlineText: { color: '#1E3A8A', fontWeight: '600', fontSize: 14 },
  dim: { opacity: 0.6 },
  signedRow: { fontSize: 13, color: '#333', paddingVertical: 4 },
});
