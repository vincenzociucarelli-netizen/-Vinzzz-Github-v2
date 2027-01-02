/**
 * 🆕 30/12/2026 — Quietanze mensili su carta direttamente dalla scheda del
 * lavoratore senza app.
 * 🆕 02/01/2027 — Si preparano TUTTE le quietanze arretrate insieme (un solo PDF,
 * pregresso coerente mese per mese); la registrazione delle firmate resta in ordine.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '../Icon';
import api from '../../services/api';
import { openPdfBase64, readPickedFileBase64 } from '../../utils/pdfBase64';
import { isoToIt, itToIso, todayIt } from '../../utils/itDate';

const MONTHS = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const notify = (t: string, m: string) => (Platform.OS === 'web' ? window.alert(m) : Alert.alert(t, m));
const errMsg = (e: any, fb: string) => e?.response?.data?.detail?.message || e?.response?.data?.detail || fb;
const num = (v: string) => parseFloat((v || '0').replace(',', '.')) || 0;
const keyOf = (y: number, m: number) => `${y}-${m}`;

type Rec = { month: number; year: number; receipt_signed?: boolean; amount_gross?: number; receipt_signed_date?: string };
type Row = { amount: string; external: string; on: boolean; paid: string };

export default function OfflineReceiptsSection({ user }: { user: any }) {
  const [recs, setRecs] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [date, setDate] = useState(todayIt());
  const [scan, setScan] = useState<{ name: string; b64: string } | null>(null);
  const [busy, setBusy] = useState('');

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

  const pending = months.filter((m) => !m.rec?.receipt_signed);
  const signed = months.filter((m) => m.rec?.receipt_signed);
  const next = pending[0];

  // Importi predefiniti per i mesi da firmare (compenso mensile o importo già previsto)
  useEffect(() => {
    setRows((prev) => {
      const out: Record<string, Row> = {};
      pending.forEach((m) => {
        const k = keyOf(m.year, m.month);
        out[k] = prev[k] || { amount: String(m.rec?.amount_gross || user.monthly_compensation || ''), external: '', on: true, paid: '' };
      });
      return out;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.map((m) => keyOf(m.year, m.month)).join('|'), user.monthly_compensation]);

  const setRow = (k: string, patch: Partial<Row>) => setRows((p) => ({ ...p, [k]: { ...p[k], ...patch } }));
  const selected = pending.filter((m) => rows[keyOf(m.year, m.month)]?.on);

  const printBatch = async (list: typeof pending, tag: string) => {
    if (!list.length) return notify('Nessun mese', 'Seleziona almeno un mese da preparare');
    const bad = list.find((m) => num(rows[keyOf(m.year, m.month)]?.amount) <= 0);
    if (bad) return notify('Importo mancante', `Inserisci il compenso lordo di ${MONTHS[bad.month]} ${bad.year}`);
    const badDate = list.find((m) => { const p = rows[keyOf(m.year, m.month)]?.paid?.trim(); return !!p && !itToIso(p); });
    if (badDate) return notify('Data non valida', `Data bonifico di ${MONTHS[badDate.month]}: usa il formato gg/mm/aaaa`);
    setBusy(tag);
    try {
      const r = await api.post(`/admin/offline-workers/${user.id}/receipts-batch-pdf`, {
        months: list.map((m) => {
          const row = rows[keyOf(m.year, m.month)];
          return { month: m.month, year: m.year, amount: num(row.amount), external: num(row.external), payment_date: row.paid.trim() ? itToIso(row.paid) : null };
        }),
      });
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename || 'quietanze_da_firmare.pdf');
    } catch (e: any) { notify('Errore', errMsg(e, 'Impossibile preparare le quietanze')); } finally { setBusy(''); }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    setScan({ name: res.assets[0].name, b64: await readPickedFileBase64(res.assets[0]) });
  };

  const save = async () => {
    if (!next) return;
    const row = rows[keyOf(next.year, next.month)];
    const iso = itToIso(date);
    if (!iso) return notify('Data non valida', 'Usa il formato gg/mm/aaaa');
    if (!scan) return notify('Scansione mancante', 'Allega la scansione o la foto della quietanza firmata');
    if (!row || num(row.amount) <= 0) return notify('Importo mancante', 'Inserisci il compenso lordo del mese');
    const paidIso = row.paid.trim() ? itToIso(row.paid) : null;
    if (row.paid.trim() && !paidIso) return notify('Data non valida', 'Data bonifico: usa il formato gg/mm/aaaa');
    setBusy('save');
    try {
      const ext = num(row.external);
      await api.post(`/${user.role}/${user.id}/compensation/receipt`, {
        month: next.month, year: next.year, amount_gross: num(row.amount), signature_base64: '',
        external_compensation_amount: ext, external_compensation_none: ext <= 0,
        paper_mode: 'register', paper_signed_date: iso, paper_scan_base64: scan.b64, paper_payment_date: paidIso,
      });
      setScan(null);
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
          {pending.length > 0 ? (
            <>
              <Text style={styles.next} testID="offline-receipt-next">
                {pending.length === 1 ? '1 quietanza da firmare' : `${pending.length} quietanze da firmare`}
              </Text>
              <Text style={styles.hint}>Controlla gli importi, poi prepara in un solo PDF tutte le quietanze selezionate: ognuna riporta il pregresso dei mesi precedenti al 1° del mese. Se indichi la data del bonifico, il pregresso è al giorno prima e conta l&apos;anno del bonifico (es. dicembre pagato a dicembre).</Text>
              {pending.map((m) => {
                const k = keyOf(m.year, m.month);
                const row = rows[k];
                if (!row) return null;
                return (
                  <View key={k} style={styles.monthRow} testID={`offline-receipt-row-${k}`}>
                    <TouchableOpacity onPress={() => setRow(k, { on: !row.on })} style={styles.check} testID={`offline-receipt-check-${k}`}>
                      <Ionicons name={row.on ? 'checkbox' : 'square-outline'} size={22} color="#1E3A8A" />
                      <Text style={styles.monthName}>{MONTHS[m.month]} {m.year}</Text>
                    </TouchableOpacity>
                    <View style={styles.inputs}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.small}>Compenso €</Text>
                        <TextInput value={row.amount} onChangeText={(t) => setRow(k, { amount: t })} keyboardType="decimal-pad" style={styles.inputSm} testID={`offline-receipt-amount-${k}`} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.small}>Altre assoc. €</Text>
                        <TextInput value={row.external} onChangeText={(t) => setRow(k, { external: t })} keyboardType="decimal-pad" placeholder="0" style={styles.inputSm} />
                      </View>
                    </View>
                    <Text style={[styles.small, { marginTop: 6 }]}>Bonifico fatto il (facoltativo, gg/mm/aaaa)</Text>
                    <TextInput value={row.paid} onChangeText={(t) => setRow(k, { paid: t })} placeholder="es. 30/12/2026" style={styles.inputSm} testID={`offline-receipt-paid-${k}`} />
                  </View>
                );
              })}
              <TouchableOpacity onPress={() => printBatch(selected, 'batch')} disabled={!!busy} style={[styles.btn, !!busy && styles.dim]} testID="offline-receipt-print-all">
                {busy === 'batch' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>📄 PDF di {selected.length === 1 ? '1 quietanza' : `${selected.length} quietanze`} da firmare</Text>}
              </TouchableOpacity>

              {next && (
                <View style={styles.registerBox}>
                  <Text style={styles.regTitle} testID="offline-receipt-register-month">Registra firmata: {MONTHS[next.month]} {next.year}</Text>
                  <Text style={styles.hint}>Le firmate si registrano una alla volta, dalla più vecchia: dopo la registrazione compare il mese successivo.</Text>
                  <Text style={styles.label}>Data della firma (gg/mm/aaaa)</Text>
                  <TextInput value={date} onChangeText={setDate} placeholder="gg/mm/aaaa" style={styles.input} testID="offline-receipt-date" />
                  <TouchableOpacity onPress={pick} style={styles.btnOutline} testID="offline-receipt-pick">
                    <Text style={styles.btnOutlineText} numberOfLines={1}>{scan ? `📎 ${scan.name}` : `📎 Allega scansione firmata di ${MONTHS[next.month]} (PDF o foto)`}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={save} disabled={!!busy} style={[styles.btn, styles.btnGreen, !!busy && styles.dim]} testID="offline-receipt-save">
                    {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Registra quietanza di {MONTHS[next.month]} firmata</Text>}
                  </TouchableOpacity>
                </View>
              )}
            </>
          ) : (
            <Text style={styles.ok}>✅ Tutte le quietanze fino al mese corrente sono firmate</Text>
          )}
          {signed.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.label}>Già firmate</Text>
              {signed.map((m) => (
                <Text key={keyOf(m.year, m.month)} style={styles.signedRow}>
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
  monthRow: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#E3E7F3', padding: 10, marginBottom: 8 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  monthName: { fontSize: 15, fontWeight: '700', color: '#333' },
  inputs: { flexDirection: 'row', gap: 10, marginTop: 4 },
  small: { fontSize: 11, color: '#777', marginBottom: 2 },
  inputSm: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 8, backgroundColor: '#fff', paddingHorizontal: 10, minHeight: 44, fontSize: 15, color: '#333' },
  registerBox: { marginTop: 14, padding: 12, borderRadius: 10, backgroundColor: '#F1F8E9', borderWidth: 1, borderColor: '#C5E1A5' },
  regTitle: { fontSize: 14, fontWeight: '700', color: '#2E7D32', marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '600', color: '#555', marginBottom: 3 },
  input: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333', marginBottom: 8 },
  btn: { backgroundColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4, paddingHorizontal: 12 },
  btnGreen: { backgroundColor: '#2E7D32', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15, textAlign: 'center' },
  btnOutline: { borderWidth: 1, borderColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#fff' },
  btnOutlineText: { color: '#1E3A8A', fontWeight: '600', fontSize: 14 },
  dim: { opacity: 0.6 },
  signedRow: { fontSize: 13, color: '#333', paddingVertical: 4 },
});
