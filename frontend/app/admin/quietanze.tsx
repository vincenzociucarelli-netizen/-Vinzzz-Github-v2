import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Modal, TextInput, Platform, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import api from '../../src/services/api';
import QuietanzeArchive from '../../src/components/admin/QuietanzeArchive';
import DeclarationsArchive from '../../src/components/admin/DeclarationsArchive';
import * as DocumentPicker from 'expo-document-picker';
import { openPdfBase64, readPickedFileBase64 } from '../../src/utils/pdfBase64';

const MONTH_NAMES = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(amount);
};

const getRoleLabel = (role: string) => {
  switch (role) {
    case 'coach': return '🏐 Coach';
    case 'dirigente': return '🏅 Dirigente';
    case 'collaboratore': return '👤 Collaboratore';
    case 'athlete': return '🏆 Atleta Pro';
    default: return role;
  }
};

// 🆕 28/12/2026 — Quietanza su carta: ruoli e endpoint di firma (admin per conto del firmatario)
const PAPER_ROLES = ['collaboratore', 'coach', 'dirigente', 'athlete'];
const paperEndpoint = (r: any) => (r.user_role === 'athlete'
  ? `/athletes/${r.user_id}/compensation/receipt-sign`
  : `/${r.user_role}/${r.user_id}/compensation/receipt`);
const ROLE_PLAIN: Record<string, string> = { coach: 'coach', dirigente: 'dirigente', collaboratore: 'collaboratore', athlete: 'atleta' };

const getRoleColor = (role: string) => {
  switch (role) {
    case 'coach': return '#2196F3';
    case 'dirigente': return '#8E44AD';
    case 'collaboratore': return '#FF9800';
    case 'athlete': return '#C9A227';
    default: return '#666';
  }
};

export default function QuietanzePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'report' | 'gestione' | 'dichiarazioni'>('gestione');
  const [loading, setLoading] = useState(true);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, custom_pending: 0, custom_signed: 0 });
  const [filterRole, setFilterRole] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'signed'>('all');
  const [showMonthly, setShowMonthly] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState<string | null>(null);
  
  // Edit modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<any>(null);
  const [editAmount, setEditAmount] = useState('');
  const [saving, setSaving] = useState(false);

  // Wipe user compensation data
  const [wipeModalVisible, setWipeModalVisible] = useState(false);
  const [wipeEmail, setWipeEmail] = useState('');
  const [wipeYear, setWipeYear] = useState('');  // vuoto = tutti gli anni
  const [wiping, setWiping] = useState(false);

  const handleWipeUser = async () => {
    const email = wipeEmail.trim().toLowerCase();
    if (!email) {
      Alert.alert('Errore', 'Inserisci l\'email dell\'utente');
      return;
    }
    const yearInt = wipeYear.trim() ? parseInt(wipeYear.trim(), 10) : null;
    if (wipeYear.trim() && (isNaN(yearInt as number) || (yearInt as number) < 2020 || (yearInt as number) > 2100)) {
      Alert.alert('Errore', 'Anno non valido (lascia vuoto per cancellare tutti gli anni)');
      return;
    }
    const proceed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        'Conferma cancellazione',
        yearInt
          ? `Sto per cancellare DEFINITIVAMENTE tutte le quietanze, comunicazioni soglia e dichiarazioni di ${email} per l'anno ${yearInt}. Procedere?`
          : `Sto per cancellare DEFINITIVAMENTE tutte le quietanze, comunicazioni soglia e dichiarazioni di ${email} (TUTTI gli anni). Procedere?`,
        [
          { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Sì, cancella', style: 'destructive', onPress: () => resolve(true) },
        ]
      );
    });
    if (!proceed) return;
    try {
      setWiping(true);
      const body: any = { email, confirm: 'YES_DELETE_ALL' };
      if (yearInt) body.year = yearInt;
      const res = await api.post('/admin/wipe-user-compensation-data', body);
      const d = res.data?.deleted || {};
      Alert.alert(
        'Pulizia completata',
        `Utente: ${email}${yearInt ? `\nAnno: ${yearInt}` : '\nTutti gli anni'}\n\n` +
        `Compensations: ${(d.coach_compensations || 0) + (d.collaboratore_compensations || 0) + (d.dirigente_compensations || 0) + (d.atleta_pro_compensations || 0) + (d.compensations || 0)}\n` +
        `Documenti firmati: ${d.signed_documents || 0}\n` +
        `File PDF su disco: ${d.files_removed || 0}\n` +
        `Dichiarazioni soglia: ${d.threshold_declarations || 0}\n` +
        `Compensi esterni: ${d.external_compensations || 0}\n` +
        `yearly_limits reset: ${d.yearly_limits_reset || 0}`
      );
      setWipeModalVisible(false);
      setWipeEmail('');
      setWipeYear('');
      if (activeTab === 'gestione') loadReceipts();
    } catch (e: any) {
      Alert.alert('Errore', e.response?.data?.detail || 'Errore durante la pulizia');
    } finally {
      setWiping(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'gestione') {
      loadReceipts();
    }
  }, [activeTab]);

  const loadReceipts = async () => {
    api.get('/admin/paper-signers').then(r => setPaperSigners(new Set<string>(r.data?.ids || []))).catch(() => {});
    try {
      setLoading(true);
      const response = await api.get('/admin/quietanze/all');
      setReceipts(response.data.receipts || []);
      setStats({
        total: response.data.total || 0,
        pending: response.data.pending || 0,
        custom_pending: response.data.custom_pending || 0,
        custom_signed: response.data.custom_signed || 0
      });
    } catch (error) {
      console.error('Error loading receipts:', error);
      Alert.alert('Errore', 'Impossibile caricare le quietanze');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (receipt: any) => {
    // 🆕 28/06/2026 — route mapping role → endpoint path (athlete usa "athletes" plurale)
    const rolePath = receipt.user_role === 'athlete' ? 'athletes' : receipt.user_role;
    const endpoint = `/admin/${rolePath}/${receipt.user_id}/compensation/${receipt.year}/${receipt.month}`;
    const msg = `Eliminare la quietanza di ${receipt.user_name} per ${MONTH_NAMES[receipt.month]} ${receipt.year}?`;
    
    if (Platform.OS === 'web') {
      if (!window.confirm(msg)) return;
      try {
        await api.delete(endpoint);
        alert('Quietanza eliminata con successo');
        loadReceipts();
      } catch (error: any) {
        alert(error.response?.data?.detail || 'Impossibile eliminare');
      }
    } else {
      Alert.alert('Elimina Quietanza', msg, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(endpoint);
              Alert.alert('Eliminata', 'Quietanza eliminata con successo');
              loadReceipts();
            } catch (error: any) {
              Alert.alert('Errore', error.response?.data?.detail || 'Impossibile eliminare');
            }
          }
        }
      ]);
    }
  };

  const handleEdit = (receipt: any, paperOnly: boolean = false) => {
    setSelectedReceipt(receipt);
    setEditAmount(String(receipt.amount_gross || ''));
    setPaperExternal('');
    setPaperScan(null);
    setPaperOnlyMode(paperOnly);
    const _d = new Date();
    setPaperDate(`${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`);
    setEditModalVisible(true);
  };
  const [paperOnlyMode, setPaperOnlyMode] = useState(false);

  // 🆕 28/12/2026 — Quietanza su carta (collaboratore senza app)
  const [paperSigners, setPaperSigners] = useState<Set<string>>(new Set());
  const setPaperSigner = async (personId: string, on: boolean) => {
    try {
      await api.patch(`/admin/paper-signers/${personId}`, { on });
      setPaperSigners(prev => { const n = new Set(prev); if (on) n.add(personId); else n.delete(personId); return n; });
    } catch (e: any) {
      Alert.alert('Errore', e?.response?.data?.detail || 'Operazione non riuscita');
    }
  };
  const [paperExternal, setPaperExternal] = useState('');
  const [paperDate, setPaperDate] = useState('');
  const [paperScan, setPaperScan] = useState<{ name: string; b64: string } | null>(null);
  const [paperBusy, setPaperBusy] = useState(false);
  const paperBody = () => {
    const ext = parseFloat((paperExternal || '0').replace(',', '.')) || 0;
    return {
      month: selectedReceipt.month,
      year: selectedReceipt.year,
      amount_gross: parseFloat(String(editAmount || selectedReceipt.amount_gross).replace(',', '.')) || 0,
      signature_base64: '',
      external_compensation_amount: ext,
      external_compensation_none: ext <= 0,
    };
  };
  const handlePaperPreview = async () => {
    setPaperBusy(true);
    try {
      const r = await api.post(paperEndpoint(selectedReceipt), { ...paperBody(), paper_mode: 'preview' });
      await openPdfBase64(r.data.pdf_base64, r.data.pdf_filename || 'quietanza_da_firmare.pdf');
    } catch (e: any) {
      Alert.alert('Errore', e?.response?.data?.detail?.message || e?.response?.data?.detail || 'Impossibile generare il documento');
    } finally {
      setPaperBusy(false);
    }
  };
  const handlePickPaperScan = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const a: any = res.assets[0];
      const b64 = await readPickedFileBase64(a);
      if (b64.length > 14_000_000) { Alert.alert('File troppo grande', 'Usa una scansione sotto i 10 MB.'); return; }
      setPaperScan({ name: a.name || 'scansione', b64 });
    } catch {
      Alert.alert('Errore', 'Impossibile leggere il file');
    }
  };
  const handlePaperRegister = async () => {
    if (!paperScan || !paperDate) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paperDate)) { Alert.alert('Data non valida', 'Usa il formato AAAA-MM-GG'); return; }
    setPaperBusy(true);
    try {
      await api.post(paperEndpoint(selectedReceipt), {
        ...paperBody(), paper_mode: 'register', paper_signed_date: paperDate, paper_scan_base64: paperScan.b64,
      });
      Alert.alert('Registrata', 'Quietanza registrata come firmata su carta e salvata in archivio');
      if (!paperSigners.has(selectedReceipt.user_id)) setPaperSigner(selectedReceipt.user_id, true);
      setEditModalVisible(false);
      loadReceipts();
    } catch (e: any) {
      Alert.alert('Errore', e?.response?.data?.detail?.message || e?.response?.data?.detail || 'Registrazione non riuscita');
    } finally {
      setPaperBusy(false);
    }
  };
  
  const handleSaveEdit = async () => {
    if (!selectedReceipt || !editAmount) return;
    
    const amount = parseFloat(editAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Errore', 'Inserisci un importo valido');
      return;
    }
    
    try {
      setSaving(true);
      // 🆕 28/06/2026 — route mapping role → endpoint path (athlete usa "athletes" plurale)
      const rolePath = selectedReceipt.user_role === 'athlete' ? 'athletes' : selectedReceipt.user_role;
      // Use the create-receipt endpoint which updates if exists
      await api.post(`/admin/${rolePath}/${selectedReceipt.user_id}/compensation/create-receipt`, {
        month: selectedReceipt.month,
        year: selectedReceipt.year,
        amount_gross: amount
      });
      Alert.alert('Salvato', 'Quietanza aggiornata con successo');
      setEditModalVisible(false);
      loadReceipts();
    } catch (error: any) {
      Alert.alert('Errore', error.response?.data?.detail || 'Impossibile salvare');
    } finally {
      setSaving(false);
    }
  };

  // 🆕 FASE 1 — Bonifico + sollecito firma WhatsApp
  const normalizePhone = (raw: string): string => {
    let p = (raw || '').replace(/\D/g, '');
    if (!p) return '';
    if (p.startsWith('00')) p = p.substring(2);
    if (p.startsWith('39')) return p;
    p = p.replace(/^0+/, '');
    return `39${p}`;
  };

  const markPayment = async (receipt: any, paid: boolean, tranche?: 'advance' | 'balance') => {
    try {
      await api.post('/admin/quietanze/mark-payment', {
        user_role: receipt.user_role, user_id: receipt.user_id,
        year: receipt.year, month: receipt.month, paid, tranche,
      });
      loadReceipts();
    } catch (e: any) {
      const m = e.response?.data?.detail || 'Operazione non riuscita';
      if (Platform.OS === 'web') window.alert(m); else Alert.alert('Errore', m);
    }
  };

  // 🆕 Split anticipo: anticipo (versato subito) + saldo (netto − anticipo) con spunta pagato per ciascuno
  const renderAdvanceSplit = (receipt: any) => {
    if (!receipt.advance_split_enabled || !(receipt.advance_amount > 0)) return null;
    const net = (typeof receipt.amount_net === 'number' ? receipt.amount_net : receipt.amount_gross) || 0;
    const advance = Math.min(receipt.advance_amount, receipt.amount_gross || 0);
    const saldo = Math.max(0, net - advance);
    const lbl = receipt.advance_label || 'Anticipo';
    const Tranche = ({ label, when, amount, paid, kind }: any) => (
      <View style={styles.splitTrancheRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.splitTrancheLabel}>{label}</Text>
          <Text style={styles.splitTrancheWhen}>{when}</Text>
        </View>
        <Text style={styles.splitTrancheAmount}>{formatCurrency(amount)}</Text>
        <TouchableOpacity
          style={[styles.splitPayBtn, paid ? styles.splitPayBtnDone : styles.splitPayBtnTodo]}
          onPress={() => markPayment(receipt, !paid, kind)}
        >
          <Ionicons name={paid ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={paid ? '#2E7D32' : '#8D6E00'} />
          <Text style={[styles.splitPayText, { color: paid ? '#2E7D32' : '#8D6E00' }]}>{paid ? 'Pagato' : 'Segna'}</Text>
        </TouchableOpacity>
      </View>
    );
    return (
      <View style={styles.splitBox}>
        <Text style={styles.splitTitle}>💶 Pagamento in due tranche</Text>
        <Tranche label={lbl} when="versare subito" amount={advance} paid={!!receipt.advance_paid} kind="advance" />
        <Tranche label="Saldo" when="a seguire" amount={saldo} paid={!!receipt.balance_paid} kind="balance" />
      </View>
    );
  };

  const remindWhatsApp = (receipt: any) => {
    const norm = normalizePhone(receipt.phone);
    if (!norm) {
      const m = 'Numero di telefono non presente nella scheda di questo utente.';
      if (Platform.OS === 'web') window.alert(m); else Alert.alert('Nessun numero', m);
      return;
    }
    const msg = `Ciao ${receipt.user_name}, è stato effettuato il bonifico del compenso di ${MONTH_NAMES[receipt.month]} ${receipt.year}. Ti chiediamo di firmare al più presto la quietanza nell'app RegistraTEAM. Grazie!`;
    const url = `https://wa.me/${norm}?text=${encodeURIComponent(msg)}`;
    if (Platform.OS === 'web') window.open(url, '_blank'); else Linking.openURL(url);
  };

  const [bulkModal, setBulkModal] = useState(false);
  const [remindModal, setRemindModal] = useState(false);
  const [bulkYear, setBulkYear] = useState(String(new Date().getFullYear()));
  const [bulkMonth, setBulkMonth] = useState(String(new Date().getMonth() + 1));
  const [bulkBusy, setBulkBusy] = useState(false);

  // 🆕 Genera quietanze del mese (bozze non firmate per tutti i compensati)
  const [genModal, setGenModal] = useState(false);
  const [genYear, setGenYear] = useState(String(new Date().getFullYear()));
  const [genMonth, setGenMonth] = useState(String(new Date().getMonth() + 1));
  const [genBusy, setGenBusy] = useState(false);

  const runGenerate = async () => {
    const y = parseInt(genYear, 10); const m = parseInt(genMonth, 10);
    if (!y || !m || m < 1 || m > 12) {
      const msg = 'Inserisci un mese valido (1-12) e un anno.';
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Dati non validi', msg);
      return;
    }
    try {
      setGenBusy(true);
      const res = await api.post('/admin/quietanze/generate-month', { year: y, month: m });
      const created = res.data?.created ?? 0;
      const skipped = res.data?.skipped ?? 0;
      const msg = `Quietanze create: ${created} per ${MONTH_NAMES[m]} ${y}.${skipped > 0 ? ` (${skipped} già presenti, saltate)` : ''}\n\nOra puoi segnare i bonifici e sollecitare le firme.`;
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
      setGenModal(false);
      loadReceipts();
    } catch (e: any) {
      const m2 = e.response?.data?.detail || 'Operazione non riuscita';
      if (Platform.OS === 'web') window.alert(m2); else Alert.alert('Errore', m2);
    } finally { setGenBusy(false); }
  };

  const runBulkPayment = async () => {
    const y = parseInt(bulkYear, 10); const m = parseInt(bulkMonth, 10);
    if (!y || !m || m < 1 || m > 12) { Alert.alert('Errore', 'Mese/anno non validi'); return; }
    try {
      setBulkBusy(true);
      const res = await api.post('/admin/quietanze/mark-payment-bulk', { year: y, month: m, user_role: filterRole || undefined, only_unsigned: false });
      const n = res.data?.updated ?? 0;
      const msg = `Bonifici segnati come pagati: ${n} quietanze di ${MONTH_NAMES[m]} ${y}${filterRole ? ` (${getRoleLabel(filterRole)})` : ''} (incluse le firmate).`;
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
      setBulkModal(false);
      loadReceipts();
    } catch (e: any) {
      Alert.alert('Errore', e.response?.data?.detail || 'Operazione non riuscita');
    } finally { setBulkBusy(false); }
  };

  const renderReceiptActions = (receipt: any) => {
    const isSplit = receipt.advance_split_enabled && receipt.advance_amount > 0;
    const showPay = !isSplit; // le quietanze con split pagano tramite le due tranche
    const showRemind = !receipt.receipt_signed;
    if (!showPay && !showRemind) return null;
    return (
      <View style={styles.actionsRow}>
        {showPay && (
          <TouchableOpacity
            style={[styles.actBtn, receipt.payment_made ? styles.actBtnDone : styles.actBtnPay]}
            onPress={() => markPayment(receipt, !receipt.payment_made)}
          >
            <Ionicons name={receipt.payment_made ? 'checkmark-circle' : 'cash-outline'} size={15} color={receipt.payment_made ? '#2E7D32' : '#fff'} />
            <Text style={[styles.actBtnText, { color: receipt.payment_made ? '#2E7D32' : '#fff' }]}>
              {receipt.payment_made ? 'Bonifico fatto' : 'Segna bonifico'}
            </Text>
          </TouchableOpacity>
        )}
        {showRemind && (
          <TouchableOpacity style={[styles.actBtn, styles.actBtnWa]} onPress={() => remindWhatsApp(receipt)}>
            <Ionicons name="logo-whatsapp" size={15} color="#fff" />
            <Text style={[styles.actBtnText, { color: '#fff' }]}>Sollecita firma</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const filteredReceipts = receipts.filter(r => {
    if (filterRole && r.user_role !== filterRole) return false;
    if (filterStatus === 'pending' && r.receipt_signed) return false;
    if (filterStatus === 'signed' && !r.receipt_signed) return false;
    if (filterPeriod && `${r.year}-${r.month}` !== filterPeriod) return false;
    return true;
  });

  // 🆕 Periodi disponibili (mese/anno) per il selettore: quietanze reali + mesi corrente/futuri dell'anno in corso (proiezione)
  const _pNow = new Date();
  const _periodSet = new Set<string>(receipts.map(r => `${r.year}-${r.month}`));
  for (let _pm = _pNow.getMonth() + 1; _pm <= 12; _pm++) _periodSet.add(`${_pNow.getFullYear()}-${_pm}`);
  const availablePeriods = Array.from(_periodSet)
    .sort((a, b) => {
      const [ay, am] = a.split('-').map(Number);
      const [by, bm] = b.split('-').map(Number);
      return (by * 100 + bm) - (ay * 100 + am);
    });

  // Separate custom from standard
  const customReceipts = filteredReceipts.filter(r => r.is_custom);
  const pendingCustom = customReceipts.filter(r => !r.receipt_signed);
  const signedCustom = customReceipts.filter(r => r.receipt_signed);
  // 🆕 Quietanze standard (importo = compenso mensile): prima non venivano mostrate
  // nel riepilogo (es. collaboratore con Set 2026 firmata), ora elencate in sezioni dedicate.
  const standardReceipts = filteredReceipts.filter(r => !r.is_custom);
  const pendingStandard = standardReceipts.filter(r => !r.receipt_signed)
    .sort((a: any, b: any) => (a.year - b.year) || (a.month - b.month)); // dalla più vecchia (ordine di firma)
  const signedStandard = standardReceipts.filter(r => r.receipt_signed);
  const signedTotal = filteredReceipts.filter(r => r.receipt_signed).length;
  // 🆕 28/12/2026 — Promemoria: quietanze in attesa dei firmatari "su carta"
  const paperPending = receipts.filter((r: any) => !r.receipt_signed && paperSigners.has(r.user_id))
    .sort((a: any, b: any) => (a.year - b.year) || (a.month - b.month));
  const pendingTotal = filteredReceipts.length - signedTotal;
  // 🆕 #3 Riepilogo pagamenti: netto da erogare
  const _netOf = (r: any) => (typeof r.amount_net === 'number' ? r.amount_net : (r.amount_gross || 0));

  // 🆕 Quanto è già stato erogato per una quietanza (gestisce anche lo split anticipo/saldo)
  const _paidOf = (r: any) => {
    const net = _netOf(r);
    if (r.payment_made) return net;
    if (r.advance_split_enabled && r.advance_amount > 0) {
      const adv = Math.min(r.advance_amount, r.amount_gross || 0);
      const saldo = Math.max(0, net - adv);
      return (r.advance_paid ? adv : 0) + (r.balance_paid ? saldo : 0);
    }
    return 0;
  };

  // 🆕 Riepiloghi mensili CON PROIEZIONE compensi previsti (mese corrente + futuri)
  const _nowD = new Date();
  const _curY = _nowD.getFullYear();
  const _curM = _nowD.getMonth() + 1;
  const _curKey = _curY * 100 + _curM;

  // Roster membri compensati: filtrato SOLO per ruolo (non per periodo), così la proiezione vede tutti
  const roleReceipts = receipts.filter(r => !filterRole || r.user_role === filterRole);
  type Member = { standard: number; minRatio: number; years: Set<number>; firstByYear: Record<number, number> };
  const roster: Record<string, Member> = {};
  // Aggregati reali per mese (somma TUTTE le quietanze, anche più di una per persona)
  type MonthAgg = { total: number; paid: number; count: number; userIds: Set<string> };
  const actualsByMonth: Record<string, MonthAgg> = {};
  roleReceipts.forEach(r => {
    const id = String(r.user_id);
    if (!roster[id]) roster[id] = { standard: 0, minRatio: 1, years: new Set(), firstByYear: {} };
    const mem = roster[id];
    if (r.standard_amount && r.standard_amount > mem.standard) mem.standard = r.standard_amount;
    if (r.receipt_signed && r.amount_gross > 0) {
      mem.minRatio = Math.min(mem.minRatio, _netOf(r) / r.amount_gross);
    }
    mem.years.add(r.year);
    const fy = mem.firstByYear[r.year];
    if (fy === undefined || r.month < fy) mem.firstByYear[r.year] = r.month;

    const k = `${r.year}-${r.month}`;
    if (!actualsByMonth[k]) actualsByMonth[k] = { total: 0, paid: 0, count: 0, userIds: new Set() };
    const am = actualsByMonth[k];
    am.total += _netOf(r);
    am.paid += _paidOf(r);
    am.count += 1;
    am.userIds.add(id);
  });

  // Chiavi mese da mostrare: tutti i mesi con quietanze reali + mese corrente/futuri dell'anno corrente (proiezione)
  const _monthKeys = new Set<string>(Object.keys(actualsByMonth));
  for (let mm = _curM; mm <= 12; mm++) _monthKeys.add(`${_curY}-${mm}`);
  const _displayKeys = filterPeriod ? [filterPeriod] : Array.from(_monthKeys);

  const monthlyList = _displayKeys.map(k => {
    const [Y, M] = k.split('-').map(Number);
    const key = Y * 100 + M;
    const am = actualsByMonth[k] || { total: 0, paid: 0, count: 0, userIds: new Set<string>() };
    let total = am.total, paid = am.paid, count = am.count, projectedCount = 0;
    // Si proietta nei mesi correnti/futuri E nei mesi passati che hanno già quietanze (es. mese appena chiuso ancora da registrare)
    const canProject = key >= _curKey || am.count > 0;
    if (canProject) {
      Object.entries(roster).forEach(([id, mem]) => {
        if (am.userIds.has(id)) return; // ha già una quietanza reale questo mese
        if (mem.standard > 0 && mem.years.has(Y) && M >= (mem.firstByYear[Y] ?? 13)) {
          // Proiezione: compenso previsto × aliquota netta effettiva del membro
          total += mem.standard * mem.minRatio;
          count += 1;
          projectedCount += 1;
        }
      });
    }
    return { year: Y, month: M, total, paid, count, projectedCount };
  }).filter(m => m.count > 0)
    .sort((a, b) => (b.year * 100 + b.month) - (a.year * 100 + a.month));

  const aggErogato = monthlyList.reduce((s, m) => s + m.paid, 0);
  const aggResiduo = monthlyList.filter(m => (m.year * 100 + m.month) <= _curKey).reduce((s, m) => s + Math.max(0, m.total - m.paid), 0);
  const aggFuturo = monthlyList.filter(m => (m.year * 100 + m.month) > _curKey).reduce((s, m) => s + Math.max(0, m.total - m.paid), 0);

  // Banner coerente col riepilogo (include le proiezioni)
  const netToPayTotal = monthlyList.reduce((s, m) => s + m.total, 0);
  const netRemaining = monthlyList.reduce((s, m) => s + Math.max(0, m.total - m.paid), 0);


  const renderStandardCard = (receipt: any, index: number, signed: boolean) => (
    <View
      key={`std-${signed ? 's' : 'p'}-${index}`}
      style={[styles.receiptCard, styles.standardCard, signed ? styles.receiptSigned : styles.receiptPending]}
      testID={`standard-receipt-${receipt.user_role}-${receipt.year}-${receipt.month}`}
    >
      <View style={styles.receiptHeader}>
        <View style={[styles.roleBadge, { backgroundColor: getRoleColor(receipt.user_role) + '20' }]}>
          <Text style={[styles.roleBadgeText, { color: getRoleColor(receipt.user_role) }]}>
            {getRoleLabel(receipt.user_role)}
          </Text>
        </View>
        <Text style={styles.receiptDate}>{MONTH_NAMES[receipt.month]} {receipt.year}</Text>
      </View>
      <View style={styles.standardRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.receiptName}>{receipt.user_name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Ionicons name={signed ? 'checkmark-circle' : 'time-outline'} size={13} color={signed ? '#4CAF50' : '#FF9800'} />
            <Text style={{ fontSize: 12, color: signed ? '#4CAF50' : '#FF9800', fontWeight: '600' }}>
              {signed ? 'Firmata' : 'In attesa di firma'}
            </Text>
          </View>
        </View>
        <Text style={[styles.amountValue, { color: signed ? '#2E7D32' : '#333' }]}>{formatCurrency(receipt.amount_gross)}</Text>
        {!signed && PAPER_ROLES.includes(receipt.user_role) && (
          <TouchableOpacity
            style={[styles.iconDeleteBtn, { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }]}
            onPress={() => handleEdit(receipt, true)}
            testID="standard-receipt-paper"
            accessibilityLabel="Quietanza su carta"
          >
            <Ionicons name="print-outline" size={18} color="#1E3A8A" />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.iconDeleteBtn} onPress={() => handleDelete(receipt)} testID="standard-receipt-delete">
          <Ionicons name="trash-outline" size={18} color="#D32F2F" />
        </TouchableOpacity>
      </View>
      {renderAdvanceSplit(receipt)}
      {renderReceiptActions(receipt)}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.replace('/admin')} data-testid="header-home-btn" style={{ marginLeft: 8 }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📋 Quietanze</Text>
        <TouchableOpacity
          onPress={() => router.push('/admin/commercialista')}
          data-testid="header-commercialista-btn"
          style={{ padding: 8 }}
        >
          <Ionicons name="briefcase-outline" size={22} color="#5856D6" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setWipeModalVisible(true)}
          data-testid="header-wipe-user-btn"
          style={{ padding: 8 }}
        >
          <Ionicons name="trash-bin" size={22} color="#D32F2F" />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'gestione' && styles.tabActive]}
          onPress={() => setActiveTab('gestione')}
        >
          <Text style={[styles.tabText, activeTab === 'gestione' && styles.tabTextActive]}>
            Gestione Quietanze
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'report' && styles.tabActive]}
          onPress={() => setActiveTab('report')}
        >
          <Text style={[styles.tabText, activeTab === 'report' && styles.tabTextActive]}>
            Archivio Firmate
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'dichiarazioni' && styles.tabActive]}
          onPress={() => setActiveTab('dichiarazioni')}
          testID="tab-dichiarazioni"
        >
          <Text style={[styles.tabText, activeTab === 'dichiarazioni' && styles.tabTextActive]}>
            Dichiarazioni
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'gestione' ? (
        <ScrollView style={styles.content}>
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#8E44AD" />
              <Text style={styles.loadingText}>Caricamento quietanze...</Text>
            </View>
          ) : (
            <>
              {/* Stats Cards */}
              <View style={styles.statsRow}>
                <View style={[styles.statCard, { backgroundColor: '#FFF3E0' }]}>
                  <Text style={[styles.statNumber, { color: '#E65100' }]}>{pendingTotal}</Text>
                  <Text style={styles.statLabel}>In attesa{stats.custom_pending ? ` (${stats.custom_pending} custom)` : ''}</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: '#E8F5E9' }]}>
                  <Text style={[styles.statNumber, { color: '#2E7D32' }]}>{signedTotal}</Text>
                  <Text style={styles.statLabel}>Firmate{stats.custom_signed ? ` (${stats.custom_signed} custom)` : ''}</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: '#E3F2FD' }]}>
                  <Text style={[styles.statNumber, { color: '#1565C0' }]}>{filteredReceipts.length}</Text>
                  <Text style={styles.statLabel}>Totale</Text>
                </View>
              </View>

              {/* 🆕 Selettore periodo (mese/anno): filtra l'intera pagina */}
              {availablePeriods.length > 0 && (
                <View style={{ marginTop: 10 }}>
                  <Text style={{ fontSize: 11, color: '#666', fontWeight: '700', marginBottom: 6, marginLeft: 2 }}>📆 PERIODO {filterPeriod ? '(filtro attivo)' : ''}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <TouchableOpacity
                      style={[styles.filterChip, !filterPeriod && styles.filterChipActive]}
                      onPress={() => setFilterPeriod(null)}
                      data-testid="period-chip-all"
                    >
                      <Text style={[styles.filterChipText, !filterPeriod && styles.filterChipTextActive]}>Tutti i mesi</Text>
                    </TouchableOpacity>
                    {availablePeriods.map(p => {
                      const [py, pm] = p.split('-').map(Number);
                      const active = filterPeriod === p;
                      return (
                        <TouchableOpacity
                          key={`period-${p}`}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterPeriod(active ? null : p)}
                          data-testid={`period-chip-${p}`}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{MONTH_NAMES[pm]} {py}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* 🆕 #3 Riepilogo pagamenti: quanto erogare (netto) col filtro attuale */}
              {filteredReceipts.length > 0 && (
                <View style={{ flexDirection: 'row', backgroundColor: '#E8F5E9', borderRadius: 10, padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#C8E6C9' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: '#1B5E20', fontWeight: '700' }}>💸 NETTO DA EROGARE (ancora da pagare)</Text>
                    <Text style={{ fontSize: 22, color: '#2E7D32', fontWeight: 'bold', marginTop: 2 }}>{formatCurrency(netRemaining)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 10, color: '#66795f' }}>Totale periodo</Text>
                    <Text style={{ fontSize: 13, color: '#2E7D32', fontWeight: '600' }}>{formatCurrency(netToPayTotal)}</Text>
                  </View>
                </View>
              )}

              {/* 🆕 Riepiloghi mensili: Totale / Erogato / Residuo per ogni mese */}
              {monthlyList.length > 0 && (
                <View style={{ marginTop: 10, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ECECEC', overflow: 'hidden' }}>
                  <TouchableOpacity
                    onPress={() => setShowMonthly(v => !v)}
                    style={{ flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: '#F7F4FB' }}
                    data-testid="monthly-recap-toggle"
                  >
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: '#4A235A' }}>📅 Riepiloghi mensili</Text>
                    <Ionicons name={showMonthly ? 'chevron-up' : 'chevron-down'} size={20} color="#8E44AD" />
                  </TouchableOpacity>

                  {showMonthly && (
                    <View style={{ padding: 12 }}>
                      {/* Aggregati: erogato finora / da erogare / budget futuro */}
                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                        <View style={{ flex: 1, backgroundColor: '#E8F5E9', borderRadius: 10, padding: 10, alignItems: 'center' }}>
                          <Text style={{ fontSize: 10, color: '#1B5E20', fontWeight: '700', textAlign: 'center' }}>✅ Erogato finora</Text>
                          <Text style={{ fontSize: 15, color: '#2E7D32', fontWeight: 'bold', marginTop: 3 }}>{formatCurrency(aggErogato)}</Text>
                        </View>
                        <View style={{ flex: 1, backgroundColor: '#FFEBEE', borderRadius: 10, padding: 10, alignItems: 'center' }}>
                          <Text style={{ fontSize: 10, color: '#B71C1C', fontWeight: '700', textAlign: 'center' }}>⏳ Da erogare</Text>
                          <Text style={{ fontSize: 15, color: '#C62828', fontWeight: 'bold', marginTop: 3 }}>{formatCurrency(aggResiduo)}</Text>
                        </View>
                        <View style={{ flex: 1, backgroundColor: '#FFF8E1', borderRadius: 10, padding: 10, alignItems: 'center' }}>
                          <Text style={{ fontSize: 10, color: '#8D6E00', fontWeight: '700', textAlign: 'center' }}>📈 Budget futuro</Text>
                          <Text style={{ fontSize: 15, color: '#B8860B', fontWeight: 'bold', marginTop: 3 }}>{formatCurrency(aggFuturo)}</Text>
                        </View>
                      </View>

                      {/* Dettaglio per mese */}
                      {monthlyList.map(m => {
                        const key = m.year * 100 + m.month;
                        const residuo = Math.max(0, m.total - m.paid);
                        const isCurrent = key === _curKey;
                        const isFuture = key > _curKey;
                        const tag = isCurrent ? 'Mese corrente' : isFuture ? 'Budget futuro' : 'Passato';
                        const tagColor = isCurrent ? '#1565C0' : isFuture ? '#8D6E00' : '#2E7D32';
                        const tagBg = isCurrent ? '#E3F2FD' : isFuture ? '#FFF8E1' : '#E8F5E9';
                        const done = residuo <= 0.01;
                        return (
                          <View
                            key={`month-${m.year}-${m.month}`}
                            style={{ borderWidth: 1, borderColor: '#EEE', borderRadius: 10, padding: 10, marginBottom: 8, backgroundColor: isCurrent ? '#F5FAFF' : '#FFF' }}
                            data-testid={`monthly-recap-${m.year}-${m.month}`}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                              <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: '#333' }}>{MONTH_NAMES[m.month]} {m.year}</Text>
                              <View style={{ backgroundColor: tagBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginRight: 6 }}>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: tagColor }}>{tag}</Text>
                              </View>
                              <Text style={{ fontSize: 10, color: '#999' }}>{m.count} compensi{m.projectedCount > 0 ? ` · ${m.projectedCount} stimati` : ''}</Text>
                            </View>
                            <View style={{ flexDirection: 'row' }}>
                              <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 10, color: '#888' }}>{isFuture ? 'Totale previsto' : 'Totale compensi'}</Text>
                                <Text style={{ fontSize: 15, fontWeight: 'bold', color: isFuture ? '#B0B0B0' : '#333' }}>{formatCurrency(m.total)}</Text>
                              </View>
                              <View style={{ flex: 1, alignItems: 'center' }}>
                                <Text style={{ fontSize: 10, color: '#888' }}>Erogato</Text>
                                <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#2E7D32' }}>{formatCurrency(m.paid)}</Text>
                              </View>
                              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                                <Text style={{ fontSize: 10, color: '#888' }}>Residuo</Text>
                                <Text style={{ fontSize: 15, fontWeight: 'bold', color: done ? '#2E7D32' : '#C62828' }}>
                                  {done ? 'Saldato' : formatCurrency(residuo)}
                                </Text>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                      {monthlyList.some(m => m.projectedCount > 0) && (
                        <Text style={{ fontSize: 10, color: '#999', fontStyle: 'italic', marginTop: 4 }}>
                          I compensi contrassegnati come stimati sono previsioni del mese (compenso netto del membro) per quietanze non ancora registrate. Diventano effettivi quando crei o firmi la quietanza.
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* Filters */}
              <View style={styles.filtersRow}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <TouchableOpacity
                    style={[styles.filterChip, !filterRole && styles.filterChipActive]}
                    onPress={() => setFilterRole(null)}
                  >
                    <Text style={[styles.filterChipText, !filterRole && styles.filterChipTextActive]}>Tutti</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterChip, filterRole === 'coach' && styles.filterChipActive]}
                    onPress={() => setFilterRole(filterRole === 'coach' ? null : 'coach')}
                  >
                    <Text style={[styles.filterChipText, filterRole === 'coach' && styles.filterChipTextActive]}>🏐 Coach</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterChip, filterRole === 'dirigente' && styles.filterChipActive]}
                    onPress={() => setFilterRole(filterRole === 'dirigente' ? null : 'dirigente')}
                  >
                    <Text style={[styles.filterChipText, filterRole === 'dirigente' && styles.filterChipTextActive]}>🏅 Dirigenti</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.filterChip, filterRole === 'collaboratore' && styles.filterChipActive]}
                    onPress={() => setFilterRole(filterRole === 'collaboratore' ? null : 'collaboratore')}
                  >
                    <Text style={[styles.filterChipText, filterRole === 'collaboratore' && styles.filterChipTextActive]}>👤 Collaboratori</Text>
                  </TouchableOpacity>
                  {/* 🆕 28/06/2026 — Filtro Atleta Pro (compensated) */}
                  <TouchableOpacity
                    style={[styles.filterChip, filterRole === 'athlete' && styles.filterChipActive]}
                    onPress={() => setFilterRole(filterRole === 'athlete' ? null : 'athlete')}
                    data-testid="filter-chip-athlete"
                  >
                    <Text style={[styles.filterChipText, filterRole === 'athlete' && styles.filterChipTextActive]}>🏆 Atleti Pro</Text>
                  </TouchableOpacity>
                </ScrollView>
              </View>

              {/* 🆕 Genera quietanze del mese (bozze per tutti i compensati) */}
              <TouchableOpacity style={styles.genBtn} onPress={() => setGenModal(true)} data-testid="generate-month-btn">
                <Ionicons name="documents-outline" size={18} color="#fff" />
                <Text style={styles.bulkBtnText}>Genera quietanze del mese</Text>
              </TouchableOpacity>

              {/* 🆕 Bonifici in blocco per mese */}
              <TouchableOpacity style={styles.bulkBtn} onPress={() => setBulkModal(true)} data-testid="bulk-payment-btn">
                <Ionicons name="cash-outline" size={18} color="#fff" />
                <Text style={styles.bulkBtnText}>Segna bonifici del mese</Text>
              </TouchableOpacity>

              {/* 🆕 Sollecito firma in blocco (WhatsApp a tutti i non firmatari) */}
              {filteredReceipts.filter(r => !r.receipt_signed).length > 0 && (
                <TouchableOpacity style={styles.remindAllBtn} onPress={() => setRemindModal(true)} data-testid="remind-all-btn">
                  <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                  <Text style={styles.bulkBtnText}>
                    Sollecita firma ({filteredReceipts.filter(r => !r.receipt_signed).length})
                  </Text>
                </TouchableOpacity>
              )}

              {/* 🆕 28/12/2026 — Promemoria firmatari su carta (in alto, per trovarlo subito) */}
              {paperPending.length > 0 && (
                <View style={[styles.section, styles.paperBox]} testID="paper-reminder-section">
                  <Text style={styles.paperTitle}>🖨️ Su carta — da stampare e far firmare ({paperPending.length})</Text>
                  <Text style={styles.paperHint}>Quietanze in attesa di chi firma a penna, dalla più vecchia. Tocca la stampante per stampare e poi registrare.</Text>
                  {paperPending.map((r: any, i: number) => (
                    <View key={`pp-${i}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: '#E3E7F5' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '600', color: '#333' }}>{r.user_name}</Text>
                        <Text style={{ fontSize: 12, color: '#666' }}>{getRoleLabel(r.user_role)} · {MONTH_NAMES[r.month]} {r.year} · {formatCurrency(r.amount_gross)}</Text>
                      </View>
                      <TouchableOpacity testID={`paper-reminder-print-${i}`} onPress={() => handleEdit(r, true)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="print-outline" size={22} color="#1E3A8A" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {/* Pending Custom Receipts */}
              {pendingCustom.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>⏳ Quietanze Personalizzate in Attesa ({pendingCustom.length})</Text>
                  {pendingCustom.map((receipt, index) => (
                    <View key={`pending-${index}`} style={[styles.receiptCard, styles.receiptPending]}>
                      <View style={styles.receiptHeader}>
                        <View style={[styles.roleBadge, { backgroundColor: getRoleColor(receipt.user_role) + '20' }]}>
                          <Text style={[styles.roleBadgeText, { color: getRoleColor(receipt.user_role) }]}>
                            {getRoleLabel(receipt.user_role)}
                          </Text>
                        </View>
                        <Text style={styles.receiptDate}>{MONTH_NAMES[receipt.month]} {receipt.year}</Text>
                      </View>
                      <Text style={styles.receiptName}>{receipt.user_name}</Text>
                      {receipt.created_by_name && (
                        <Text style={styles.createdByText}>Creata da: {receipt.created_by_name}</Text>
                      )}
                      <View style={styles.receiptAmounts}>
                        <View>
                          <Text style={styles.amountLabel}>Importo custom</Text>
                          <Text style={styles.amountValue}>{formatCurrency(receipt.amount_gross)}</Text>
                        </View>
                        <View>
                          <Text style={styles.amountLabel}>Standard</Text>
                          <Text style={styles.amountStandard}>{formatCurrency(receipt.standard_amount)}</Text>
                        </View>
                        <View>
                          <Text style={styles.amountLabel}>Differenza</Text>
                          <Text style={[styles.amountDiff, { color: receipt.amount_gross > receipt.standard_amount ? '#4CAF50' : '#F44336' }]}>
                            {receipt.amount_gross > receipt.standard_amount ? '+' : ''}{formatCurrency(receipt.amount_gross - receipt.standard_amount)}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.receiptActions}>
                        <TouchableOpacity style={styles.editBtn} onPress={() => handleEdit(receipt)}>
                          <Ionicons name="pencil" size={16} color="#fff" />
                          <Text style={styles.actionBtnText}>Modifica</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(receipt)}>
                          <Ionicons name="trash" size={16} color="#fff" />
                          <Text style={styles.actionBtnText}>Elimina</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, justifyContent: 'center' }}>
                        <Ionicons name="time-outline" size={14} color="#FF9800" />
                        <Text style={{ fontSize: 12, color: '#FF9800', fontWeight: '600' }}>{receipt.payment_made ? 'Bonifico fatto — in attesa di firma' : 'In attesa di firma'}</Text>
                      </View>
                      {renderAdvanceSplit(receipt)}
                      {renderReceiptActions(receipt)}
                    </View>
                  ))}
                </View>
              )}

              {/* Signed Custom Receipts */}
              {signedCustom.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>✅ Quietanze Personalizzate Firmate ({signedCustom.length})</Text>
                  {signedCustom.map((receipt, index) => (
                    <View key={`signed-${index}`} style={[styles.receiptCard, styles.receiptSigned]}>
                      <View style={styles.receiptHeader}>
                        <View style={[styles.roleBadge, { backgroundColor: getRoleColor(receipt.user_role) + '20' }]}>
                          <Text style={[styles.roleBadgeText, { color: getRoleColor(receipt.user_role) }]}>
                            {getRoleLabel(receipt.user_role)}
                          </Text>
                        </View>
                        <Text style={styles.receiptDate}>{MONTH_NAMES[receipt.month]} {receipt.year}</Text>
                      </View>
                      <Text style={styles.receiptName}>{receipt.user_name}</Text>
                      {receipt.created_by_name && (
                        <Text style={styles.createdByText}>Creata da: {receipt.created_by_name}</Text>
                      )}
                      <View style={styles.receiptAmounts}>
                        <View>
                          <Text style={styles.amountLabel}>Importo pagato</Text>
                          <Text style={styles.amountValue}>{formatCurrency(receipt.amount_gross)}</Text>
                        </View>
                        <View>
                          <Text style={styles.amountLabel}>Standard</Text>
                          <Text style={styles.amountStandard}>{formatCurrency(receipt.standard_amount)}</Text>
                        </View>
                        <View>
                          <Text style={styles.amountLabel}>Differenza</Text>
                          <Text style={[styles.amountDiff, { color: receipt.amount_gross > receipt.standard_amount ? '#4CAF50' : '#F44336' }]}>
                            {receipt.amount_gross > receipt.standard_amount ? '+' : ''}{formatCurrency(receipt.amount_gross - receipt.standard_amount)}
                          </Text>
                        </View>
                      </View>
                      {(receipt.exceeded_5000 || receipt.exceeded_15000) && (
                        <View style={styles.thresholdBadges}>
                          {receipt.exceeded_5000 && (
                            <View style={[styles.thresholdBadge, { backgroundColor: '#FF980020' }]}>
                              <Text style={{ color: '#E65100', fontSize: 11 }}>Superato €5k</Text>
                            </View>
                          )}
                          {receipt.exceeded_15000 && (
                            <View style={[styles.thresholdBadge, { backgroundColor: '#9C27B020' }]}>
                              <Text style={{ color: '#7B1FA2', fontSize: 11 }}>Superato €15k</Text>
                            </View>
                          )}
                        </View>
                      )}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, justifyContent: 'center' }}>
                        <Ionicons name="checkmark-circle" size={14} color="#4CAF50" />
                        <Text style={{ fontSize: 12, color: '#4CAF50', fontWeight: '600' }}>{receipt.signed_on_paper ? 'Firmata su carta' : `Firmata dal ${ROLE_PLAIN[receipt.user_role] || 'firmatario'}`}</Text>
                      </View>
                      {renderAdvanceSplit(receipt)}
                      {renderReceiptActions(receipt)}
                    </View>
                  ))}
                </View>
              )}

              {/* 🆕 Quietanze standard (coach, dirigenti, collaboratori, atleti pro) */}
              {signedStandard.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>✅ Quietanze Standard Firmate ({signedStandard.length})</Text>
                  {signedStandard.map((r, i) => renderStandardCard(r, i, true))}
                </View>
              )}
              {pendingStandard.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>⏳ Quietanze Standard in Attesa ({pendingStandard.length})</Text>
                  {pendingStandard.map((r, i) => renderStandardCard(r, i, false))}
                </View>
              )}

              {filteredReceipts.length === 0 && (
                <View style={styles.emptyState}>
                  <Ionicons name="document-text-outline" size={60} color="#ccc" />
                  <Text style={styles.emptyStateText}>Nessuna quietanza</Text>
                  <Text style={styles.emptyStateSubtext}>Le quietanze mensili di coach, dirigenti, collaboratori e atleti pro appariranno qui</Text>
                </View>
              )}
            </>
          )}
        </ScrollView>
      ) : activeTab === 'dichiarazioni' ? (
        // 🆕 Archivio di tutte le dichiarazioni firmate (pregresso, previdenza, soglie) per il commercialista
        <DeclarationsArchive />
      ) : (
        // 🆕 Archivio di tutte le quietanze firmate, mese per mese (PDF singolo + ZIP)
        <QuietanzeArchive />
      )}
      
      {/* 🆕 Bonifici in blocco Modal */}
      <Modal visible={bulkModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.editModalContent}>
            <View style={styles.editModalHeader}>
              <Text style={styles.editModalTitle}>💸 Bonifici in blocco</Text>
              <TouchableOpacity onPress={() => setBulkModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>
              Segna il bonifico come pagato per TUTTE le quietanze del mese scelto{filterRole ? ` (solo ${getRoleLabel(filterRole)})` : ''}, comprese quelle gi{'\u00e0'} firmate. Utile per chiudere un mese gi{'\u00e0'} saldato.
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalLabel}>Mese (1-12)</Text>
                <TextInput style={styles.editInput} value={bulkMonth} onChangeText={setBulkMonth} keyboardType="numeric" placeholder="Es: 10" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalLabel}>Anno</Text>
                <TextInput style={styles.editInput} value={bulkYear} onChangeText={setBulkYear} keyboardType="numeric" placeholder="Es: 2026" />
              </View>
            </View>
            <View style={styles.editModalActions}>
              <TouchableOpacity style={[styles.editModalBtn, styles.editModalCancelBtn]} onPress={() => setBulkModal(false)}>
                <Text style={styles.editModalCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.editModalBtn, styles.editModalSaveBtn, bulkBusy && { opacity: 0.5 }]} onPress={runBulkPayment} disabled={bulkBusy}>
                {bulkBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.editModalSaveText}>Segna bonifici</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 🆕 Genera quietanze del mese Modal */}
      <Modal visible={genModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.editModalContent}>
            <View style={styles.editModalHeader}>
              <Text style={styles.editModalTitle}>📄 Genera quietanze del mese</Text>
              <TouchableOpacity onPress={() => setGenModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>
              Crea in un colpo solo le quietanze (bozze da firmare) del mese scelto per TUTTI i membri con un compenso mensile: coach, dirigenti, collaboratori e atleti pro. Chi ha gi{'\u00e0'} una quietanza per quel mese viene saltato. Cos{'\u00ec'} vedi subito chi pagare e quanto.
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalLabel}>Mese (1-12)</Text>
                <TextInput style={styles.editInput} value={genMonth} onChangeText={setGenMonth} keyboardType="numeric" placeholder="Es: 10" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.editModalLabel}>Anno</Text>
                <TextInput style={styles.editInput} value={genYear} onChangeText={setGenYear} keyboardType="numeric" placeholder="Es: 2026" />
              </View>
            </View>
            <View style={styles.editModalActions}>
              <TouchableOpacity style={[styles.editModalBtn, styles.editModalCancelBtn]} onPress={() => setGenModal(false)}>
                <Text style={styles.editModalCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.editModalBtn, styles.editModalSaveBtn, genBusy && { opacity: 0.5 }]} onPress={runGenerate} disabled={genBusy}>
                {genBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.editModalSaveText}>Genera</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>


      {/* 🆕 Sollecito firma in blocco Modal */}
      <Modal visible={remindModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.editModalContent, { maxHeight: '80%' }]}>
            <View style={styles.editModalHeader}>
              <Text style={styles.editModalTitle}>📣 Sollecita firma</Text>
              <TouchableOpacity onPress={() => setRemindModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 13, color: '#666', marginBottom: 10 }}>
              Persone che non hanno ancora firmato la quietanza{filterPeriod ? ` di ${MONTH_NAMES[parseInt(filterPeriod.split('-')[1], 10)]} ${filterPeriod.split('-')[0]}` : ''}{filterRole ? ` (${getRoleLabel(filterRole)})` : ''}. Tocca WhatsApp per inviare il promemoria.
            </Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {filteredReceipts.filter(r => !r.receipt_signed).map((r, i) => {
                const hasPhone = !!normalizePhone(r.phone);
                return (
                  <View key={`remind-${i}`} style={styles.remindRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#333' }}>{r.user_name}</Text>
                      <Text style={{ fontSize: 11, color: '#888' }}>
                        {getRoleLabel(r.user_role)} · {MONTH_NAMES[r.month]} {r.year}
                        {r.payment_made ? ' · bonifico fatto' : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.remindWaBtn, !hasPhone && { opacity: 0.4 }]}
                      disabled={!hasPhone}
                      onPress={() => remindWhatsApp(r)}
                    >
                      <Ionicons name="logo-whatsapp" size={16} color="#fff" />
                      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{hasPhone ? 'WhatsApp' : 'No num.'}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {filteredReceipts.filter(r => !r.receipt_signed).length === 0 && (
                <Text style={{ textAlign: 'center', color: '#888', padding: 16 }}>Tutte le quietanze sono firmate 🎉</Text>
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.editModalBtn, styles.editModalCancelBtn, { marginTop: 12 }]} onPress={() => setRemindModal(false)}>
              <Text style={styles.editModalCancelText}>Chiudi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Edit Modal */}
      <Modal visible={editModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.editModalContent}>
            <View style={styles.editModalHeader}>
              <Text style={styles.editModalTitle}>{paperOnlyMode ? '🖊️ Quietanza su carta' : '✏️ Modifica Quietanza'}</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)} testID="edit-modal-close">
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            
            {selectedReceipt && (
              <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled">
                <View style={styles.editModalInfo}>
                  <Text style={styles.editModalLabel}>Utente</Text>
                  <Text style={styles.editModalValue}>{selectedReceipt.user_name}</Text>
                  
                  <Text style={styles.editModalLabel}>Periodo</Text>
                  <Text style={styles.editModalValue}>{MONTH_NAMES[selectedReceipt.month]} {selectedReceipt.year}</Text>
                  
                  <Text style={styles.editModalLabel}>Importo standard</Text>
                  <Text style={styles.editModalValue}>{formatCurrency(selectedReceipt.standard_amount)}</Text>
                </View>
                
                {!paperOnlyMode && (<>
                <View style={styles.editInputContainer}>
                  <Text style={styles.editModalLabel}>Nuovo importo (€)</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editAmount}
                    onChangeText={setEditAmount}
                    keyboardType="numeric"
                    placeholder="Es: 5000"
                  />
                </View>
                
                <View style={styles.editModalActions}>
                  <TouchableOpacity
                    style={[styles.editModalBtn, styles.editModalCancelBtn]}
                    onPress={() => setEditModalVisible(false)}
                  >
                    <Text style={styles.editModalCancelText}>Annulla</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.editModalBtn, styles.editModalSaveBtn, saving && { opacity: 0.5 }]}
                    onPress={handleSaveEdit}
                    disabled={saving}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.editModalSaveText}>Salva</Text>
                    )}
                  </TouchableOpacity>
                </View>
                </>)}

                {/* 🆕 28/12/2026 — Quietanza su CARTA per collaboratori che non usano l'app */}
                {PAPER_ROLES.includes(selectedReceipt.user_role) && !selectedReceipt.receipt_signed && (
                  <View style={styles.paperBox} testID="paper-receipt-box">
                    <Text style={styles.paperTitle}>🖊️ Quietanza su carta</Text>
                    <TouchableOpacity
                      testID="paper-signer-toggle"
                      onPress={() => setPaperSigner(selectedReceipt.user_id, !paperSigners.has(selectedReceipt.user_id))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
                    >
                      <Ionicons name={paperSigners.has(selectedReceipt.user_id) ? 'checkbox' : 'square-outline'} size={20} color="#1E3A8A" />
                      <Text style={{ fontSize: 13, color: '#1E3A8A', fontWeight: '600' }}>Firma sempre su carta (mostra nel promemoria)</Text>
                    </TouchableOpacity>
                    <Text style={styles.paperHint}>
                      Per chi non può firmare online (collaboratori, coach, dirigenti, atleti PRO). Il documento è identico a quello online (pregresso, compenso del mese, soglie, netto), con data e firma da compilare a penna.
                    </Text>
                    <Text style={styles.editModalLabel}>{"Compensi da altre associazioni dall'ultima quietanza (€)"}</Text>
                    <TextInput
                      style={styles.editInput}
                      value={paperExternal}
                      onChangeText={setPaperExternal}
                      keyboardType="numeric"
                      placeholder="Es. 0"
                      placeholderTextColor="#9AA0A6"
                      testID="paper-external-input"
                    />
                    <TouchableOpacity style={[styles.paperBtn, { backgroundColor: '#1E3A8A' }]} onPress={handlePaperPreview} disabled={paperBusy} testID="paper-print-btn">
                      {paperBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.paperBtnText}>🖨️ 1. Stampa da far firmare</Text>}
                    </TouchableOpacity>
                    <Text style={[styles.editModalLabel, { marginTop: 12 }]}>Data della firma (AAAA-MM-GG)</Text>
                    <TextInput
                      style={styles.editInput}
                      value={paperDate}
                      onChangeText={setPaperDate}
                      placeholder="2026-12-28"
                      testID="paper-date-input"
                    />
                    <TouchableOpacity style={[styles.paperBtn, { backgroundColor: '#607D8B' }]} onPress={handlePickPaperScan} testID="paper-scan-btn">
                      <Text style={styles.paperBtnText}>{paperScan ? `📎 ${paperScan.name}` : '📎 2. Allega la scansione firmata (PDF o foto)'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.paperBtn, { backgroundColor: '#2E7D32', opacity: paperScan && paperDate && !paperBusy ? 1 : 0.5 }]}
                      onPress={handlePaperRegister}
                      disabled={!paperScan || !paperDate || paperBusy}
                      testID="paper-register-btn"
                    >
                      <Text style={styles.paperBtnText}>✅ 3. Registra come firmata</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Wipe User Data Modal */}
      <Modal
        visible={wipeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWipeModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 22 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Ionicons name="warning" size={26} color="#D32F2F" />
              <Text style={{ fontSize: 18, fontWeight: '700', marginLeft: 10, color: '#D32F2F' }}>
                Pulizia totale dati compensi
              </Text>
            </View>
            <Text style={{ color: '#444', marginBottom: 14, lineHeight: 20 }}>
              Cancella in modo DEFINITIVO tutte le quietanze, comunicazioni soglia, dichiarazioni soglia
              e file PDF di un utente. Da usare per ripartire da zero in caso di test/bug.
              {'\n\n'}
              <Text style={{ fontWeight: '700', color: '#D32F2F' }}>Operazione irreversibile.</Text>
            </Text>
            <Text style={{ fontWeight: '600', marginBottom: 6 }}>Email utente</Text>
            <TextInput
              value={wipeEmail}
              onChangeText={setWipeEmail}
              placeholder="es. lella@test.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              data-testid="wipe-email-input"
              style={{
                borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
                paddingHorizontal: 12, paddingVertical: 10, fontSize: 15,
                backgroundColor: '#fafafa', marginBottom: 12,
              }}
            />
            <Text style={{ fontWeight: '600', marginBottom: 6 }}>Anno (opzionale)</Text>
            <TextInput
              value={wipeYear}
              onChangeText={setWipeYear}
              placeholder="es. 2026 — vuoto = tutti gli anni"
              keyboardType="number-pad"
              maxLength={4}
              data-testid="wipe-year-input"
              style={{
                borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
                paddingHorizontal: 12, paddingVertical: 10, fontSize: 15,
                backgroundColor: '#fafafa', marginBottom: 16,
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <TouchableOpacity
                onPress={() => { setWipeModalVisible(false); setWipeEmail(''); setWipeYear(''); }}
                disabled={wiping}
                style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: '#e0e0e0' }}
              >
                <Text style={{ color: '#333', fontWeight: '600' }}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleWipeUser}
                disabled={wiping}
                data-testid="wipe-confirm-btn"
                style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: '#D32F2F', opacity: wiping ? 0.6 : 1 }}
              >
                {wiping ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Cancella TUTTO</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  backBtn: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#8E44AD',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  tabTextActive: {
    color: '#fff',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: '#666',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  statLabel: {
    fontSize: 11,
    color: '#666',
    marginTop: 2,
  },
  filtersRow: {
    marginBottom: 16,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#fff',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  filterChipActive: {
    backgroundColor: '#8E44AD',
    borderColor: '#8E44AD',
  },
  filterChipText: {
    fontSize: 13,
    color: '#666',
  },
  filterChipTextActive: {
    color: '#fff',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  receiptCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderLeftWidth: 4,
  },
  receiptPending: {
    borderLeftColor: '#FF9800',
  },
  receiptSigned: {
    borderLeftColor: '#4CAF50',
  },
  standardCard: {
    padding: 12,
  },
  standardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  iconDeleteBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFEBEE',
  },
  receiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '500',
  },
  receiptDate: {
    fontSize: 13,
    color: '#666',
  },
  receiptName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  createdByText: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
    marginBottom: 8,
  },
  receiptAmounts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#f9f9f9',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
  },
  amountLabel: {
    fontSize: 10,
    color: '#999',
    marginBottom: 2,
  },
  amountValue: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
  },
  amountStandard: {
    fontSize: 14,
    color: '#666',
  },
  amountDiff: {
    fontSize: 14,
    fontWeight: '600',
  },
  receiptActions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  actBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
  },
  actBtnPay: { backgroundColor: '#FB8C00' },
  actBtnDone: { backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: '#A5D6A7' },
  actBtnWa: { backgroundColor: '#25D366' },
  actBtnText: { fontSize: 13, fontWeight: '700' },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FB8C00',
    paddingVertical: 11,
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  bulkBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  genBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1565C0',
    paddingVertical: 11,
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  remindAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#25D366',
    paddingVertical: 11,
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    marginTop: -4,
  },
  remindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    gap: 8,
  },
  remindWaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#25D366',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  splitBox: {
    marginTop: 10,
    backgroundColor: '#FFF8E1',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FFE082',
    padding: 10,
  },
  splitTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8D6E00',
    marginBottom: 6,
  },
  splitTrancheRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: 8,
  },
  splitTrancheLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5D4037',
  },
  splitTrancheWhen: {
    fontSize: 10,
    color: '#A1887F',
  },
  splitTrancheAmount: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#5D4037',
  },
  splitPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  splitPayBtnDone: {
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
  },
  splitPayBtnTodo: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFCC80',
  },
  splitPayText: {
    fontSize: 12,
    fontWeight: '700',
  },
  editBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2196F3',
    paddingVertical: 8,
    borderRadius: 6,
    gap: 6,
  },
  deleteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F44336',
    paddingVertical: 8,
    borderRadius: 6,
    gap: 6,
  },
  actionBtnText: {
    color: '#fff',
    fontWeight: '500',
    fontSize: 13,
  },
  thresholdBadges: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  thresholdBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
    marginTop: 16,
  },
  emptyStateSubtext: {
    fontSize: 13,
    color: '#999',
    marginTop: 4,
    textAlign: 'center',
  },
  // Edit Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  editModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  paperBox: {
    marginTop: 18,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C5CAE9',
    backgroundColor: '#F5F7FF',
  },
  paperTitle: { fontSize: 15, fontWeight: '700', color: '#1E3A8A', marginBottom: 4 },
  paperHint: { fontSize: 12, color: '#555', marginBottom: 10, lineHeight: 17 },
  paperBtn: { minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginTop: 8 },
  paperBtnText: { color: '#fff', fontWeight: '700', fontSize: 14, textAlign: 'center' },
  editModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  editModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  editModalInfo: {
    backgroundColor: '#f5f5f5',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  editModalLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 8,
  },
  editModalValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  editInputContainer: {
    marginBottom: 20,
  },
  editInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 18,
    fontWeight: '600',
    marginTop: 6,
  },
  editModalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  editModalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  editModalCancelBtn: {
    backgroundColor: '#f0f0f0',
  },
  editModalSaveBtn: {
    backgroundColor: '#8E44AD',
  },
  editModalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#666',
  },
  editModalSaveText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});
