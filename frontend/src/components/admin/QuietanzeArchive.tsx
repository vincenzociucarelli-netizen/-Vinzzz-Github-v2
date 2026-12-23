/**
 * 🆕 QuietanzeArchive — Archivio di TUTTE le quietanze firmate della società
 * (coach, dirigenti, collaboratori, atleti PRO), organizzate mese per mese.
 * Per ogni mese: elenco quietanze con PDF singolo + "Scarica ZIP del mese"
 * (tutti i PDF pronti per il commercialista). Sola lettura.
 *
 * Backend: GET /api/admin/quietanze/archive?year=
 *          GET /api/admin/quietanze/archive/zip?year=&month=&role=
 *          GET /api/documents/download/{id}  (PDF singolo)
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform, ScrollView, Modal, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import api from '../../services/api';

const MONTH_NAMES = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const fmtEur = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n || 0);
const ROLE_LABEL: Record<string, string> = { coach: '🏐 Coach', dirigente: '🏅 Dirigente', collaboratore: '👤 Collaboratore', athlete: '🏆 Atleta Pro', altro: 'Altro' };
const ROLE_COLOR: Record<string, string> = { coach: '#2196F3', dirigente: '#8E44AD', collaboratore: '#FF9800', athlete: '#C9A227', altro: '#666' };

type Receipt = {
  id: string; document_title?: string; user_name: string; user_role: string; month: number | null; year: number | null;
  amount_gross: number; signed_at?: string | null; exceeded_5000: boolean; exceeded_15000: boolean; dual_role_combined: boolean; pdf_filename?: string | null;
};
type MonthGroup = { year: number; month: number; label: string; count: number; total: number };

const showAlert = (t: string, m: string) => { if (Platform.OS === 'web') window.alert(`${t}\n\n${m}`); else Alert.alert(t, m); };

const fmtSigned = (iso?: string | null) => {
  if (!iso) return '—';
  let s = String(iso);
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s = s + 'Z';
  return new Date(s).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
};

/** Scarica/apre un blob (web: nuova scheda o download; mobile: condividi). */
const saveBlob = async (blob: Blob, filename: string, mime: string) => {
  if (Platform.OS === 'web') {
    const url = window.URL.createObjectURL(new Blob([blob], { type: mime }));
    const opened = mime === 'application/pdf' ? window.open(url, '_blank') : null;
    if (!opened) {
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
  } else {
    const b64 = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    const uri = FileSystem.documentDirectory + filename;
    await FileSystem.writeAsStringAsync(uri, b64, { encoding: 'base64' as any });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: filename });
    else showAlert('Errore', 'Condivisione non disponibile');
  }
};

export default function QuietanzeArchive() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [months, setMonths] = useState<MonthGroup[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [year, setYear] = useState<number | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // 🆕 Invio ZIP al commercialista via email
  const [accountantEmail, setAccountantEmail] = useState('');
  const [sendTarget, setSendTarget] = useState<{ year: number; month?: number } | null>(null);
  const [sendEmail, setSendEmail] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sending, setSending] = useState(false);

  const openSend = (y: number, m?: number) => {
    setSendEmail(accountantEmail || '');
    setSendMessage('');
    setSendTarget({ year: y, month: m });
  };

  const doSend = async () => {
    if (!sendTarget) return;
    const email = sendEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert('Email non valida', 'Inserisci l\'indirizzo email del commercialista.'); return; }
    try {
      setSending(true);
      const body: any = { year: sendTarget.year, to_email: email, message: sendMessage.trim() || null, save_as_default: true };
      if (sendTarget.month) body.month = sendTarget.month;
      if (role) body.role = role;
      const res = await api.post('/admin/quietanze/archive/send-email', body, { timeout: 180000 });
      setAccountantEmail(email);
      setSendTarget(null);
      showAlert('Email inviata', `ZIP con ${res.data?.count} quietanze inviato a ${email}.`);
    } catch (e: any) {
      const d = e?.response?.data?.detail;
      showAlert('Errore', typeof d === 'string' ? d : 'Invio email non riuscito.');
    } finally { setSending(false); }
  };

  const load = useCallback(async (y: number | null) => {
    try {
      setLoading(true);
      const res = await api.get('/admin/quietanze/archive', { params: y ? { year: y } : {} });
      setReceipts(res.data?.receipts || []);
      setMonths(res.data?.months || []);
      setYears(res.data?.years || []);
      if (res.data?.accountant_email) setAccountantEmail(res.data.accountant_email);
      if (!y && res.data?.years?.length) setYear(res.data.years[0]);
      // Apri di default il mese più recente
      const first = (res.data?.months || [])[0];
      if (first) setOpenMonths((prev) => ({ [`${first.year}-${first.month}`]: true, ...prev }));
    } catch (e: any) {
      showAlert('Errore', e?.response?.data?.detail || 'Impossibile caricare l\'archivio quietanze');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(year); }, [year, load]);

  const filtered = role ? receipts.filter((r) => r.user_role === role) : receipts;
  const visibleMonths = months
    .map((m) => ({ ...m, items: filtered.filter((r) => r.year === m.year && r.month === m.month) }))
    .filter((m) => m.items.length > 0);
  const grandTotal = filtered.reduce((s, r) => s + (r.amount_gross || 0), 0);

  const openPdf = async (r: Receipt) => {
    try {
      setBusy(r.id);
      const res = await api.get(`/documents/download/${r.id}`, { responseType: 'blob' });
      const blob: Blob = res.data;
      if (!blob || blob.size === 0) { showAlert('Documento vuoto', 'Il PDF non è disponibile.'); return; }
      await saveBlob(blob, r.pdf_filename || `quietanza_${r.id}.pdf`, 'application/pdf');
    } catch {
      showAlert('Errore', 'Impossibile aprire la quietanza.');
    } finally { setBusy(null); }
  };

  const rebuildMissing = async () => {
    const confirmMsg = 'Ricostruisce e archivia le quietanze firmate che non hanno ancora il PDF in archivio (usando la firma salvata sul compenso). Procedere?';
    const go = Platform.OS === 'web' ? window.confirm(confirmMsg) : await new Promise<boolean>((resolve) => {
      Alert.alert('Allinea archivio', confirmMsg, [
        { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Procedi', onPress: () => resolve(true) },
      ]);
    });
    if (!go) return;
    try {
      setBusy('rebuild');
      const body: any = {};
      if (year) body.year = year;
      const res = await api.post('/admin/quietanze/archive/rebuild-missing', body, { timeout: 180000 });
      const n = res.data?.rebuilt || 0;
      const fixed = res.data?.fixed_type || 0;
      const refreshed = res.data?.refreshed || 0;
      const restored = res.data?.restored || 0;
      const failed = res.data?.failed || 0;
      const fd: any[] = res.data?.failed_details || [];
      let msg = `Ricostruite ${n} quietanze mancanti.`;
      if (restored) msg += `\nRipristinate ${restored} dichiarazioni di superamento soglia.`;
      if (fixed) msg += `\nCorretto il tipo di ${fixed} quietanze già presenti.`;
      if (refreshed) msg += `\nAggiornate ${refreshed} quietanze oltre i €5.000 (lordo/ritenute/netto).`;
      if (failed) {
        const names = fd.map((x) => x.name).filter(Boolean).slice(0, 10).join(', ');
        msg += `\n\n⚠️ ${failed} non ricostruibili${names ? `:\n${names}` : ''}`;
      }
      showAlert('Archivio allineato', msg);
      await load(year);
    } catch (e: any) {
      const d = e?.response?.data?.detail;
      showAlert('Errore', typeof d === 'string' ? d : 'Allineamento non riuscito.');
    } finally { setBusy(null); }
  };

  const downloadZip = async (y: number, m?: number) => {
    const key = m ? `zip-${y}-${m}` : `zip-${y}`;
    try {
      setBusy(key);
      const params: any = { year: y };
      if (m) params.month = m;
      if (role) params.role = role;
      const res = await api.get('/admin/quietanze/archive/zip', { params, responseType: 'blob', timeout: 180000 });
      const name = `quietanze_${y}${m ? `_${String(m).padStart(2, '0')}` : ''}${role ? `_${role}` : ''}.zip`;
      await saveBlob(res.data, name, 'application/zip');
    } catch {
      showAlert('Errore', 'Impossibile generare lo ZIP delle quietanze.');
    } finally { setBusy(null); }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }} testID="quietanze-archive">
      <View style={styles.infoBox}>
        <Ionicons name="archive" size={18} color="#4A148C" />
        <Text style={styles.infoText}>
          Tutte le quietanze <Text style={{ fontWeight: '700' }}>firmate</Text> da chi percepisce un compenso, archiviate mese per mese.
          Apri il singolo PDF oppure scarica lo ZIP del mese (o dell&apos;anno) da consegnare al commercialista.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.rebuildBtn}
        onPress={rebuildMissing}
        disabled={!!busy}
        testID="archive-rebuild-missing"
      >
        {busy === 'rebuild'
          ? <ActivityIndicator color="#fff" size="small" />
          : <Ionicons name="construct" size={16} color="#fff" />}
        <Text style={styles.rebuildBtnText}>Allinea archivio (ricostruisci mancanti)</Text>
      </TouchableOpacity>

      {/* Anno */}
      <View style={styles.rowWrap}>
        {years.map((y) => (
          <TouchableOpacity key={y} style={[styles.chip, year === y && styles.chipActive]} onPress={() => setYear(y)} testID={`archive-year-${y}`}>
            <Text style={[styles.chipText, year === y && styles.chipTextActive]}>{y}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {/* Ruolo */}
      <View style={styles.rowWrap}>
        {[null, 'coach', 'dirigente', 'collaboratore', 'athlete'].map((r) => (
          <TouchableOpacity key={String(r)} style={[styles.chip, role === r && styles.chipActive]} onPress={() => setRole(r)} testID={`archive-role-${r || 'all'}`}>
            <Text style={[styles.chipText, role === r && styles.chipTextActive]}>{r ? ROLE_LABEL[r] : 'Tutti'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#8E44AD" style={{ marginTop: 30 }} />
      ) : (
        <>
          {/* Totale anno + ZIP anno */}
          {year && filtered.length > 0 && (
            <View style={styles.yearBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.yearTitle}>Anno {year} · {filtered.length} quietanze firmate</Text>
                <Text style={styles.yearTotal}>Totale lordo {fmtEur(grandTotal)}</Text>
              </View>
              <TouchableOpacity style={styles.zipBtn} onPress={() => downloadZip(year)} disabled={!!busy} testID="archive-zip-year">
                {busy === `zip-${year}` ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="download" size={16} color="#fff" />}
                <Text style={styles.zipBtnText}>ZIP anno</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.zipBtn, styles.mailBtn]} onPress={() => openSend(year)} disabled={!!busy} testID="archive-mail-year">
                <Ionicons name="mail" size={16} color="#fff" />
                <Text style={styles.zipBtnText}>Invia</Text>
              </TouchableOpacity>
            </View>
          )}

          {visibleMonths.length === 0 && (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={56} color="#ccc" />
              <Text style={styles.emptyText}>Nessuna quietanza firmata per i filtri selezionati</Text>
            </View>
          )}

          {visibleMonths.map((m) => {
            const key = `${m.year}-${m.month}`;
            const isOpen = !!openMonths[key];
            const monthTotal = m.items.reduce((s, r) => s + (r.amount_gross || 0), 0);
            return (
              <View key={key} style={styles.monthCard} testID={`archive-month-${key}`}>
                <TouchableOpacity style={styles.monthHead} onPress={() => setOpenMonths((p) => ({ ...p, [key]: !isOpen }))}>
                  <Ionicons name={isOpen ? 'chevron-down' : 'chevron-forward'} size={18} color="#4A148C" />
                  <View style={{ flex: 1, marginLeft: 6 }}>
                    <Text style={styles.monthTitle}>📅 {MONTH_NAMES[m.month]} {m.year}</Text>
                    <Text style={styles.monthSub}>{m.items.length} quietanze · {fmtEur(monthTotal)}</Text>
                  </View>
                  <TouchableOpacity style={styles.zipBtnSmall} onPress={() => downloadZip(m.year, m.month)} disabled={!!busy} testID={`archive-zip-${key}`}>
                    {busy === `zip-${key}` ? <ActivityIndicator color="#4A148C" size="small" /> : <Ionicons name="archive-outline" size={16} color="#4A148C" />}
                    <Text style={styles.zipBtnSmallText}>ZIP</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.zipBtnSmall, { marginLeft: 6 }]} onPress={() => openSend(m.year, m.month)} disabled={!!busy} testID={`archive-mail-${key}`}>
                    <Ionicons name="mail-outline" size={16} color="#4A148C" />
                    <Text style={styles.zipBtnSmallText}>Invia</Text>
                  </TouchableOpacity>
                </TouchableOpacity>

                {isOpen && m.items.map((r) => (
                  <View key={r.id} style={styles.receiptRow}>
                    <View style={[styles.roleBadge, { backgroundColor: (ROLE_COLOR[r.user_role] || '#666') + '20' }]}>
                      <Text style={[styles.roleBadgeText, { color: ROLE_COLOR[r.user_role] || '#666' }]}>{ROLE_LABEL[r.user_role] || r.user_role}</Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={styles.receiptName}>{r.user_name}</Text>
                      <Text style={styles.receiptMeta}>
                        {fmtEur(r.amount_gross)} · firmata il {fmtSigned(r.signed_at)}
                        {r.dual_role_combined ? ' · doppio ruolo' : ''}
                        {r.exceeded_5000 ? ' · ⚠️ €5k' : ''}{r.exceeded_15000 ? ' · ⚠️ €15k' : ''}
                        {(r as any).is_threshold_declaration ? ' · 📄 dichiarazione soglia' : ''}
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.pdfBtn} onPress={() => openPdf(r)} disabled={!!busy} testID={`archive-pdf-${r.id}`}>
                      {busy === r.id ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="document-text" size={16} color="#fff" />}
                      <Text style={styles.pdfBtnText}>PDF</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            );
          })}
        </>
      )}

      <TouchableOpacity style={styles.reportLink} onPress={() => router.push('/admin/reports')} testID="archive-go-reports">
        <Ionicons name="bar-chart" size={18} color="#8E44AD" />
        <Text style={styles.reportLinkText}>Vai al Report Compensi (riepilogo per persona e soglie)</Text>
      </TouchableOpacity>

      {/* 🆕 Modal invio al commercialista */}
      <Modal visible={!!sendTarget} transparent animationType="fade" onRequestClose={() => !sending && setSendTarget(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal} testID="archive-send-modal">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📧 Invia al commercialista</Text>
              <TouchableOpacity onPress={() => setSendTarget(null)} disabled={sending}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
            </View>
            <View style={{ padding: 16 }}>
              <Text style={styles.modalSub}>
                Periodo: <Text style={{ fontWeight: '700' }}>{sendTarget?.month ? `${MONTH_NAMES[sendTarget.month]} ${sendTarget.year}` : `Anno ${sendTarget?.year}`}</Text>
                {role ? ` · solo ${ROLE_LABEL[role]}` : ''}. Verrà allegato lo ZIP con tutti i PDF firmati e un riepilogo nel corpo dell&apos;email.
              </Text>
              <Text style={styles.label}>Email del commercialista</Text>
              <TextInput
                value={sendEmail}
                onChangeText={setSendEmail}
                placeholder="es. studio@commercialista.it"
                placeholderTextColor="#9CA3AF"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
                editable={!sending}
                testID="archive-send-email"
              />
              <Text style={styles.hint}>L&apos;indirizzo viene memorizzato e riproposto per i prossimi invii.</Text>
              <Text style={styles.label}>Messaggio (facoltativo)</Text>
              <TextInput
                value={sendMessage}
                onChangeText={setSendMessage}
                placeholder="Nota per il commercialista…"
                placeholderTextColor="#9CA3AF"
                style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                multiline
                editable={!sending}
                maxLength={1000}
                testID="archive-send-message"
              />
              <TouchableOpacity style={[styles.zipBtn, styles.mailBtn, { justifyContent: 'center', marginTop: 14 }]} onPress={doSend} disabled={sending} testID="archive-send-confirm">
                {sending ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="send" size={16} color="#fff" />}
                <Text style={styles.zipBtnText}>{sending ? 'Invio in corso…' : 'Invia email con ZIP'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  infoBox: { flexDirection: 'row', gap: 8, margin: 12, marginBottom: 6, padding: 12, backgroundColor: '#F3E5F5', borderRadius: 10, borderLeftWidth: 4, borderLeftColor: '#8E44AD' },
  rebuildBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: 12, marginBottom: 8, paddingVertical: 12, borderRadius: 10, backgroundColor: '#00897B', minHeight: 46 },
  rebuildBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  infoText: { flex: 1, fontSize: 12, color: '#4A148C', lineHeight: 18 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#ddd', minHeight: 40, justifyContent: 'center' },
  chipActive: { backgroundColor: '#8E44AD', borderColor: '#8E44AD' },
  chipText: { fontSize: 13, color: '#666', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  yearBar: { flexDirection: 'row', alignItems: 'center', margin: 12, padding: 12, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E1BEE7' },
  yearTitle: { fontSize: 14, fontWeight: '700', color: '#333' },
  yearTotal: { fontSize: 13, color: '#8E44AD', fontWeight: '600', marginTop: 2 },
  zipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#8E44AD', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, minHeight: 44 },
  zipBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyText: { color: '#999', marginTop: 10, textAlign: 'center' },
  monthCard: { marginHorizontal: 12, marginTop: 10, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#eee', overflow: 'hidden' },
  monthHead: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: '#FAF5FC', minHeight: 56 },
  monthTitle: { fontSize: 15, fontWeight: '700', color: '#333' },
  monthSub: { fontSize: 12, color: '#777', marginTop: 2 },
  zipBtnSmall: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderColor: '#8E44AD', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, minHeight: 40 },
  zipBtnSmallText: { color: '#4A148C', fontWeight: '700', fontSize: 12 },
  receiptRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f0f0f0' },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  roleBadgeText: { fontSize: 11, fontWeight: '600' },
  receiptName: { fontSize: 14, fontWeight: '600', color: '#333' },
  receiptMeta: { fontSize: 12, color: '#666', marginTop: 2 },
  pdfBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#1565C0', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, minHeight: 40 },
  pdfBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  reportLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, margin: 16, padding: 12, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#8E44AD', minHeight: 44 },
  reportLinkText: { color: '#8E44AD', fontWeight: '600', fontSize: 13 },
  mailBtn: { backgroundColor: '#1D6F42', marginLeft: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 12 },
  modal: { width: '100%', maxWidth: 520, backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#8E44AD', padding: 14 },
  modalTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  modalSub: { fontSize: 13, color: '#4B5563', lineHeight: 19, marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 6, marginTop: 6 },
  input: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#1F2937', minHeight: 44 },
  hint: { fontSize: 11, color: '#6B7280', marginTop: 4, fontStyle: 'italic' },
});
