import React, { useState, useEffect, useRef } from 'react';
import TitoloStudioField from '../../../src/components/TitoloStudioField';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  Switch,
  Alert,
  Platform,
  Image,
  Dimensions,
  Linking,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import api from '../../../src/services/api';
import { chooseResetMode } from '../../../src/utils/compensationAdmin';
import CompensationSummaryCard from '../../../src/components/compensation/CompensationSummaryCard';
import FipavAthleteRulesPanel from '../../../src/components/FipavAthleteRulesPanel';
// 🆕 29/07/2026 — Card Calendario Gare (con export .ics)
import AthleteMatchesCard from '../../../src/components/AthleteMatchesCard';
import AdminConsentView from '../../../src/components/AdminConsentView';
import ChangeEmailButton from '../../../src/components/admin/ChangeEmailButton';
import DualRoleHubBanner from '../../../src/components/admin/DualRoleHubBanner';
import { Ionicons } from '../../../src/components/Icon';
import { Athlete, Team, Payment, Certificate } from '../../../src/types';
import { format } from 'date-fns';
import { getCurrentSeasonStart, getCurrentSeasonName } from '../../../src/utils/season';
import { it } from 'date-fns/locale';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { downloadFiscalReceipt, ReceiptData } from '../../../src/utils/fiscalReceipt';
import CodiceFiscale from 'codice-fiscale-js';
import { SportIcon } from '../../../src/components/SportIcon';
import AdminCoachCommitments from '../../../src/components/admin/AdminCoachCommitments';
import { Picker } from '@react-native-picker/picker';
import { useAuthStore } from '../../../src/store/authStore';
import { COUNTRIES, DEFAULT_COUNTRY } from '../../../src/constants/countries';

import { formatCurrency, formatAmount } from '../../../src/utils/formatCurrency';
import { computeInpsWithholding } from '../../../src/utils/inpsWithholding';

// Sub-component: Shows parents with their data password status and reset buttons
function ParentsPasswordSection({ athleteId, athleteName, token }: { athleteId: string; athleteName: string; token: any }) {
  const [parents, setParents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    loadParents();
  }, [athleteId]);

  const loadParents = async () => {
    try {
      const res = await api.get(`/athletes/${athleteId}/parents-info`);
      setParents(res.data);
    } catch (e) {
      console.error('Failed to load parents info', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAdminForceLink = async () => {
    if (Platform.OS !== 'web') return;
    const email = window.prompt(
      `Collega manualmente un genitore a ${athleteName}\n\nInserisci l'email dell'utente da collegare (deve esistere nella società):`
    );
    if (!email) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      window.alert('Email non valida');
      return;
    }
    const slot = window.confirm('OK = Genitore Primario\nAnnulla = Secondo Genitore') ? 'primary' : 'secondary';
    setLinking(true);
    try {
      // Cerca user_id via lookup per email (admin-only endpoint disponibile via /users)
      const usersRes = await api.get('/users');
      const target = (usersRes.data || []).find((u: any) => (u.email || '').toLowerCase() === cleanEmail);
      if (!target) {
        window.alert(`Nessun utente trovato con email ${cleanEmail} in questa società.`);
        return;
      }
      await api.post(`/athletes/${athleteId}/admin-link-parent`, { user_id: target.id, slot });
      window.alert(`Collegato ${target.full_name || cleanEmail} come genitore ${slot === 'primary' ? 'primario' : 'secondario'}.`);
      loadParents();
    } catch (e: any) {
      window.alert(e.response?.data?.detail || 'Errore durante il collegamento');
    } finally {
      setLinking(false);
    }
  };

  const handleReset = async (parentType: string, parentName: string) => {
    if (Platform.OS === 'web') {
      if (!window.confirm(`Cancellare la password dati di ${parentName}?\n\nAl prossimo accesso dovrà impostarne una nuova.`)) return;
    }
    setResetting(parentType);
    try {
      await api.patch(`/athletes/${athleteId}/reset-data-password`, { parent_type: parentType });
      if (Platform.OS === 'web') window.alert(`Password dati cancellata per ${parentName}.`);
      loadParents();
    } catch (e: any) {
      if (Platform.OS === 'web') window.alert(e.response?.data?.detail || 'Errore');
    } finally {
      setResetting(null);
    }
  };

  const openWhatsApp = (phone: string, parentName: string) => {
    const cleanPhone = phone.replace(/\s+/g, '').replace(/^0+/, '');
    const intlPhone = cleanPhone.startsWith('+') ? cleanPhone.replace('+', '') : `39${cleanPhone}`;
    const msg = encodeURIComponent(
      `Gentile ${parentName}, la PW protezione dati di ${athleteName} è stata rimossa come da Lei richiesto. Le verrà richiesto di inserirne una nuova al prossimo accesso del profilo di ${athleteName}.`
    );
    const url = `https://wa.me/${intlPhone}?text=${msg}`;
    if (Platform.OS === 'web') {
      window.open(url, '_blank');
    } else {
      Linking.openURL(url);
    }
  };

  if (loading) return <ActivityIndicator size="small" color="#1565C0" />;
  if (parents.length === 0) return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ color: '#999', fontSize: 13, marginBottom: 10 }}>Nessun genitore collegato</Text>
      <TouchableOpacity
        onPress={handleAdminForceLink}
        disabled={linking}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6,
          backgroundColor: '#00838F', paddingVertical: 8, paddingHorizontal: 12,
          borderRadius: 6, alignSelf: 'flex-start', opacity: linking ? 0.6 : 1,
        }}
        data-testid="admin-force-link-parent-btn"
      >
        <Ionicons name="link" size={14} color="#fff" />
        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>
          {linking ? 'Collegamento...' : 'Collega manualmente un genitore'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      {parents.map((p) => (
        <View key={p.type} style={{ backgroundColor: '#f5f7fa', borderRadius: 8, padding: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#333' }}>{p.full_name}</Text>
              <Text style={{ fontSize: 12, color: '#666' }}>{p.email}</Text>
            </View>
            <View style={{
              paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
              backgroundColor: p.has_data_password ? '#E8F5E9' : '#FFF3E0',
            }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: p.has_data_password ? '#2E7D32' : '#E65100' }}>
                {p.has_data_password ? 'PW attiva' : p.not_registered ? 'Non registrato' : 'PW non impostata'}
              </Text>
            </View>
          </View>
          {p.has_data_password && !p.not_registered && (
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 }}
              onPress={() => handleReset(p.type, p.full_name)}
              disabled={resetting === p.type}
            >
              <Ionicons name="key-outline" size={14} color="#f44336" />
              <Text style={{ fontSize: 12, color: '#f44336', fontWeight: '600' }}>
                {resetting === p.type ? 'Cancellazione...' : 'Cancella password dati'}
              </Text>
            </TouchableOpacity>
          )}
          {!p.has_data_password && !p.not_registered && p.phone && (
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6, backgroundColor: '#25D366', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, alignSelf: 'flex-start' }}
              onPress={() => openWhatsApp(p.phone, p.full_name)}
              data-testid={`wa-notify-${p.type}`}
            >
              <Ionicons name="logo-whatsapp" size={16} color="#fff" />
              <Text style={{ fontSize: 12, color: '#fff', fontWeight: '600' }}>Notifica via WhatsApp</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}
interface PaymentSummary {
  total_due: number;
  discount: number;
  discount_note: string;
  total_after_discount: number;
  total_paid: number;
  residual: number;
  installments: {
    first: number;
    second: number;
    third: number;
  };
}

interface AthleteAttendanceStats {
  total_attendances: number;
  weekly_attendances: number;
  monthly_attendances: number;
  total_percentage: number;
  monthly_percentage: number;
  weekly_percentage: number;
}

export default function AdminAthleteDetail() {
  const router = useRouter();
  const { id, section } = useLocalSearchParams();

  // 🆕 Contatta atleta/genitori via WhatsApp dalla scheda anagrafica
  const openWhatsAppContact = (phone?: string | null) => {
    if (!phone) return;
    const cleanPhone = String(phone).replace(/\s+/g, '').replace(/^0+/, '');
    const intlPhone = cleanPhone.startsWith('+') ? cleanPhone.replace('+', '') : `39${cleanPhone}`;
    const url = `https://wa.me/${intlPhone}`;
    if (Platform.OS === 'web') {
      window.open(url, '_blank');
    } else {
      Linking.openURL(url);
    }
  };

  const [athlete, setAthlete] = useState<Athlete | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(null);
  // 🆕 21/09/2026 — Piani ricorrenti Stripe dell'atleta (per mostrare stato piano attivo)
  const [recurringPlans, setRecurringPlans] = useState<any[]>([]);
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [stats, setStats] = useState<AthleteAttendanceStats | null>(null);
  // 🆕 05/07/2026 — Impostazioni società (per data inizio stagione sportiva)
  const [societySettings, setSocietySettings] = useState<{ season_start_month?: number; season_start_day?: number; compensation_payment_timing?: string }>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'dafare' | 'dati' | 'pagamenti' | 'presenze'>('dafare');
  // 🆕 09/08/2026 — Deep-link dai "Consensi Immagini": apre direttamente la scheda
  // Anagrafica dove è presente il pannello Consensi Privacy (sola lettura).
  useEffect(() => {
    if (section === 'consents') setActiveTab('dati');
  }, [section]);
  
  // Edit mode
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const { user: currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === 'admin';
  
  // Withdraw modal
  const [withdrawModalVisible, setWithdrawModalVisible] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  
  // Collapsible team sections
  const [showPrimaryTeam, setShowPrimaryTeam] = useState(false);
  const [showSecondaryTeam, setShowSecondaryTeam] = useState(false);
  // 🆕 08/07/2026 — Espansione riga N-esima per selezione squadra multipla
  const [expandedTeamSlot, setExpandedTeamSlot] = useState<number | null>(null);
  const [showAddTeamSelector, setShowAddTeamSelector] = useState(false);
  
  // Reactivate modal with team selection
  const [reactivateModalVisible, setReactivateModalVisible] = useState(false);
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [reactivating, setReactivating] = useState(false);
  
  // Add/Edit payment modal
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [newPayment, setNewPayment] = useState({
    amount: '',
    paid_date: '',
    is_cash: false,
    notes: '',
    description: '',
    payment_method: 'Bonifico',
  });
  const [savingPayment, setSavingPayment] = useState(false);

  // Certificate modal
  const [certModalVisible, setCertModalVisible] = useState(false);
  const [certExpiryDate, setCertExpiryDate] = useState('');
  const [certIssueDate, setCertIssueDate] = useState('');
  const [certValidityMonths, setCertValidityMonths] = useState('12');
  const [certImage, setCertImage] = useState<string | null>(null);
  const [certVerified, setCertVerified] = useState(false);
  const [savingCert, setSavingCert] = useState(false);
  
  // Certificate viewer modal
  const [certViewerVisible, setCertViewerVisible] = useState(false);
  
  // Society data for receipt
  const [societyData, setSocietyData] = useState<any>(null);
  
  // Athlete photo states
  const [athletePhoto, setAthletePhoto] = useState<string | null>(null);
  const [athletePhotoArtistic, setAthletePhotoArtistic] = useState<string | null>(null);
  const [transformingPhoto, setTransformingPhoto] = useState(false);
  
  // Technical data
  const [athleteRole, setAthleteRole] = useState('');
  const [athleteHeight, setAthleteHeight] = useState('');
  const [athleteWeight, setAthleteWeight] = useState('');
  const [athleteElevation, setAthleteElevation] = useState('');
  const [athleteNotes, setAthleteNotes] = useState('');
  const [athleteCharacteristics, setAthleteCharacteristics] = useState<string[]>([]);
  const [availableRoles, setAvailableRoles] = useState<string[]>([]);

  // 🆕 FASE 2B — Promozione Atleta PRO a Coach (dual-role)
  const [promoteCoachModalVisible, setPromoteCoachModalVisible] = useState(false);
  const [promoteCoachEmail, setPromoteCoachEmail] = useState('');
  const [promoteCoachPassword, setPromoteCoachPassword] = useState('');
  const [promoteCoachTeamId, setPromoteCoachTeamId] = useState('');
  const [promoteCoachCompensation, setPromoteCoachCompensation] = useState('');
  const [promoteCoachLevel, setPromoteCoachLevel] = useState('');
  const [promoteCoachAvailableTeams, setPromoteCoachAvailableTeams] = useState<Team[]>([]);
  const [promoteCoachLevels, setPromoteCoachLevels] = useState<string[]>([]);
  const [promoteCoachSubmitting, setPromoteCoachSubmitting] = useState(false);
  // 🆕 30/06/2026 — Date contratto coach nel form di promozione (richiesto
  // per Giulia: 01/10/25 - 15/05/26). Default = stagione sportiva corrente
  // (1° ottobre dell'anno corrente → 30 giugno dell'anno successivo) invece
  // dell'ultimo mese che era il vecchio default.
  const [promoteCoachContractStart, setPromoteCoachContractStart] = useState('');
  const [promoteCoachContractEnd, setPromoteCoachContractEnd] = useState('');
  const [linkedCoach, setLinkedCoach] = useState<any>(null);
  const [availableCharacteristics, setAvailableCharacteristics] = useState<string[]>([]);
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  
  // Athlete type for adult athletes (quota vs compensated)
  const [athleteType, setAthleteType] = useState<'quota' | 'compensated'>('quota');
  const [changingType, setChangingType] = useState(false);
  
  // Compensation data (for compensated athletes)
  const [compensation, setCompensation] = useState<any>(null);
  const [compensationModalVisible, setCompensationModalVisible] = useState(false);
  // 🆕 28/06/2026 — Modale "Genera Quietanza Personalizzata" (replica del flusso coach)
  const [createReceiptModalVisible, setCreateReceiptModalVisible] = useState(false);
  const [newReceiptMonth, setNewReceiptMonth] = useState<number>(new Date().getMonth() + 1);
  const [newReceiptYear, setNewReceiptYear] = useState<number>(new Date().getFullYear());
  const [newReceiptAmount, setNewReceiptAmount] = useState<string>('');
  const [creatingReceipt, setCreatingReceipt] = useState(false);
  // 🆕 21/06/2026 — Quietanze firmate (per widget "Già Percepito" + modal Gestione Quietanze)
  const [signedReceipts, setSignedReceipts] = useState<any[]>([]);
  // 🆕 14/08/2026 — Documenti firmati dell'atleta (visibili in Anagrafica)
  const [signedDocuments, setSignedDocuments] = useState<any[]>([]);
  const [docsExpanded, setDocsExpanded] = useState(false);
  // 🆕 29/06/2026 — Compensi esterni dichiarati dall'atleta (per calcolo soglie corretto)
  const [externalCompByYear, setExternalCompByYear] = useState<{ [year: number]: number }>({});
  const [receiptsModalVisible, setReceiptsModalVisible] = useState(false);
  // 🆕 22/02/2026 — Threshold status anno 1 + anno 2 (allineato a vista Collaboratore)
  const [thresholdStatus, setThresholdStatus] = useState<any>(null);
  const [thresholdStatus2, setThresholdStatus2] = useState<any>(null);
  // Trial status data
  const [trialStatus, setTrialStatus] = useState<any>(null);
  const [compensationAmount, setCompensationAmount] = useState('');
  const [compensationStartDate, setCompensationStartDate] = useState('');
  const [compensationEndDate, setCompensationEndDate] = useState('');
  const [savingCompensation, setSavingCompensation] = useState(false);
  
  // QR Code modal
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const qrCodeRef = useRef<View>(null);
  
  // Reset data password modal
  const [resetDataPasswordVisible, setResetDataPasswordVisible] = useState(false);
  const [newDataPassword, setNewDataPassword] = useState('');
  const [resettingDataPassword, setResettingDataPassword] = useState(false);
  const [hasDataPassword, setHasDataPassword] = useState(false);
  
  // Reset account password (for athlete login)
  const [resetAccountPasswordVisible, setResetAccountPasswordVisible] = useState(false);
  const [resettingAccountPassword, setResettingAccountPassword] = useState(false);
  const [directResetPassword, setDirectResetPassword] = useState('');
  const [directResetVisible, setDirectResetVisible] = useState(false);
  const [resettingDirectPassword, setResettingDirectPassword] = useState(false);
  
  // Detach parents
  const [detachingParents, setDetachingParents] = useState(false);
  const [showDetachModal, setShowDetachModal] = useState(false);
  const [detachEmail, setDetachEmail] = useState('');
  const [detachPassword, setDetachPassword] = useState('');
  
  // Delete athlete
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // 🛡️ 09/08/2026 — Conferma digitata per evitare cancellazioni accidentali
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const pickCertImage = async () => {
    // Show action sheet to choose camera or gallery
    if (Platform.OS === 'web') {
      // On web, directly launch gallery (camera not well supported)
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.7,
        base64: true,
      });
      
      if (!result.canceled && result.assets[0].base64) {
        setCertImage(result.assets[0].base64);
      }
    } else {
      // On mobile, show options
      Alert.alert(
        'Carica Certificato',
        'Come vuoi caricare l\'immagine?',
        [
          {
            text: 'Scatta Foto',
            onPress: async () => {
              const { status } = await ImagePicker.requestCameraPermissionsAsync();
              if (status !== 'granted') {
                showAlert('Permesso negato', 'È necessario il permesso per usare la fotocamera');
                return;
              }
              const result = await ImagePicker.launchCameraAsync({
                allowsEditing: true,
                aspect: [3, 4],
                quality: 0.7,
                base64: true,
              });
              if (!result.canceled && result.assets[0].base64) {
                setCertImage(result.assets[0].base64);
              }
            },
          },
          {
            text: 'Scegli dalla Galleria',
            onPress: async () => {
              const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [3, 4],
                quality: 0.7,
                base64: true,
              });
              if (!result.canceled && result.assets[0].base64) {
                setCertImage(result.assets[0].base64);
              }
            },
          },
          { text: 'Annulla', style: 'cancel' },
        ]
      );
    }
  };

  // 🆕 FASE 2B — Promozione Atleta PRO a Coach (dual-role)
  const openPromoteToCoachModal = async () => {
    try {
      const [teamsRes, settingsRes] = await Promise.all([
        api.get('/teams'),
        api.get('/settings/society').catch(() => ({ data: {} })),
      ]);
      const allTeams: Team[] = (teamsRes.data || []).filter((t: any) => t.is_active !== false);
      setPromoteCoachAvailableTeams(allTeams);
      setPromoteCoachLevels(settingsRes.data?.coach_license_levels || []);
      // Suggerisci email coach derivata dall'email atleta
      const base = (athlete?.email || '').split('@');
      const suggested = base.length === 2 ? `${base[0]}.coach@${base[1]}` : '';
      setPromoteCoachEmail(suggested);
      setPromoteCoachPassword('');
      setPromoteCoachTeamId('');
      setPromoteCoachCompensation('');
      setPromoteCoachLevel('');
      // 🆕 30/06/2026 — Default stagione sportiva: 1° ottobre anno corrente
      // → 30 giugno anno successivo. L'admin può comunque modificarle.
      {
        const today = new Date();
        const seasonStartYear = today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
        setPromoteCoachContractStart(`01/10/${seasonStartYear}`);
        setPromoteCoachContractEnd(`30/06/${seasonStartYear + 1}`);
      }
      setPromoteCoachModalVisible(true);
    } catch (e) {
      Alert.alert('Errore', 'Impossibile caricare le squadre');
    }
  };

  const submitPromoteToCoach = async () => {
    if (!promoteCoachTeamId) {
      Alert.alert('Dati mancanti', 'Seleziona la squadra del coach.');
      return;
    }
    setPromoteCoachSubmitting(true);
    try {
      // 🆕 30/06/2026 — Converti date italiane gg/mm/aaaa → ISO yyyy-mm-dd
      // (formato accettato dal backend `PromoteAthleteToCoachRequest`).
      const toIso = (it: string): string | null => {
        const m = (it || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
      };
      const csIso = toIso(promoteCoachContractStart);
      const ceIso = toIso(promoteCoachContractEnd);
      if (promoteCoachContractStart && !csIso) {
        Alert.alert('Data non valida', 'Data inizio: formato gg/mm/aaaa.');
        setPromoteCoachSubmitting(false);
        return;
      }
      if (promoteCoachContractEnd && !ceIso) {
        Alert.alert('Data non valida', 'Data fine: formato gg/mm/aaaa.');
        setPromoteCoachSubmitting(false);
        return;
      }
      const res = await api.post(`/admin/athletes/${id}/promote-to-coach`, {
        // 🆕 Niente email/password: l'atleta userà SEMPRE le sue credenziali atleta
        // e farà lo switch dalla dashboard
        team_id: promoteCoachTeamId,
        monthly_compensation: parseFloat(promoteCoachCompensation || '0') || 0,
        coach_level: promoteCoachLevel || null,
        contract_start_date: csIso,
        contract_end_date: ceIso,
      });
      setPromoteCoachModalVisible(false);
      Alert.alert(
        '✅ Atleta promosso a Coach',
        'L\'atleta userà le SUE credenziali atleta per il login. ' +
        'Dalla sua dashboard troverà il pulsante "Passa a Modalità Coach". ' +
        'Le soglie cumulative €5K/€15K sono ora attive automaticamente.'
      );
      await loadData();
    } catch (e: any) {
      Alert.alert('Errore', e?.response?.data?.detail || 'Promozione fallita');
    } finally {
      setPromoteCoachSubmitting(false);
    }
  };

  // Formatta automaticamente la data come GG/MM/AAAA
  const formatDateInput = (text: string) => {
    // Rimuovi tutto tranne i numeri
    const numbers = text.replace(/\D/g, '');
    
    // Formatta come GG/MM/AAAA
    let formatted = '';
    if (numbers.length > 0) {
      formatted = numbers.substring(0, 2);
    }
    if (numbers.length > 2) {
      formatted += '/' + numbers.substring(2, 4);
    }
    if (numbers.length > 4) {
      formatted += '/' + numbers.substring(4, 8);
    }
    
    setCertExpiryDate(formatted);
  };

  const loadData = async () => {
    try {
      const [athleteRes, paymentsRes, certRes] = await Promise.all([
        api.get(`/athletes/${id}`),
        api.get(`/payments/${id}`),
        api.get(`/certificates/${id}`).catch(() => ({ data: null })),
      ]);

      const athleteData = athleteRes.data;
      setAthlete(athleteData);
      setPayments(paymentsRes.data);
      setCertificate(certRes.data);

      // 🆕 21/09/2026 — Carica i piani ricorrenti Stripe dell'atleta
      try {
        const plansRes = await api.get(`/admin/recurring-plans/athlete/${id}`);
        setRecurringPlans(Array.isArray(plansRes.data) ? plansRes.data : []);
      } catch (e) {
        setRecurringPlans([]);
      }
      
      // 🆕 14/08/2026 — Documenti firmati dell'atleta (leggibili direttamente in Anagrafica)
      try {
        const docsRes = await api.get(`/documents/signed?related_entity_id=${id}`);
        const docs = Array.isArray(docsRes.data) ? docsRes.data : [];
        docs.sort((a: any, b: any) =>
          new Date(b.signed_at || b.created_at || 0).getTime() - new Date(a.signed_at || a.created_at || 0).getTime()
        );
        setSignedDocuments(docs);
      } catch (e) {
        setSignedDocuments([]);
      }
      
      // Load athlete type (for adult athletes)
      setAthleteType(athleteData.athlete_type || 'quota');
      
      // Load compensation data if compensated athlete
      if (athleteData.athlete_type === 'compensated') {
        try {
          const compRes = await api.get(`/athletes/${id}/compensation`);
          setCompensation(compRes.data);
        } catch (e) {
          setCompensation(null);
        }
        // 🆕 21/06/2026 — Carica anche le quietanze firmate (per widget "Già Percepito")
        try {
          const recRes = await api.get(`/athletes/${id}/compensation/receipts`);
          const rawList = Array.isArray(recRes.data) ? recRes.data : (recRes.data?.records || []);
          // 🆕 28/06/2026 — BUG FIX sincronizzazione admin/user:
          // il backend salva la firma con il campo `signed` (booleano legacy) +
          // `signed_date` + `amount`, ma il frontend admin filtra per
          // `receipt_signed` / `receipt_signed_date` / `amount_gross`.
          // Senza questa normalizzazione l'admin vedeva tutte le quietanze come
          // "Non firmata" anche dopo che l'atleta le aveva firmate.
          const list = rawList.map((r: any) => ({
            ...r,
            receipt_signed: r.receipt_signed !== undefined ? r.receipt_signed : !!r.signed,
            receipt_signed_date: r.receipt_signed_date || r.signed_date,
            amount_gross: r.amount_gross !== undefined ? r.amount_gross : r.amount,
            amount: r.amount !== undefined ? r.amount : r.amount_gross,
          }));
          setSignedReceipts(list);
        } catch (e) {
          setSignedReceipts([]);
        }
        // 🆕 29/06/2026 — Carica compensi esterni per calcolo soglie (admin)
        try {
          const extRes = await api.get(`/admin/athletes/${id}/external-compensations`);
          setExternalCompByYear(extRes.data?.by_year || {});
        } catch (e) {
          setExternalCompByYear({});
        }
        // 🆕 FASE 2B — Check se l'atleta è anche Coach (dual-role)
        try {
          const linkedRes = await api.get(`/admin/athletes/${id}/linked-coach`);
          setLinkedCoach(linkedRes.data?.linked ? linkedRes.data : null);
        } catch (e) {
          setLinkedCoach(null);
        }
        // 🆕 22/02/2026 — Carica threshold-status anno 1 + anno 2 (per blocchi "Comunicazione RAS" stile Collaboratore)
        try {
          const startYear = athleteData.contract_start_date
            ? parseInt(String(athleteData.contract_start_date).split('-')[0])
            : new Date().getFullYear();
          const endYear = athleteData.contract_end_date
            ? parseInt(String(athleteData.contract_end_date).split('-')[0])
            : startYear;
          const t1Res = await api.get(`/prime-squadre/athletes/${id}/threshold-status/${startYear}`);
          setThresholdStatus(t1Res.data);
          if (endYear > startYear) {
            const t2Res = await api.get(`/prime-squadre/athletes/${id}/threshold-status/${endYear}`);
            setThresholdStatus2(t2Res.data);
          } else {
            setThresholdStatus2(null);
          }
        } catch (e) {
          setThresholdStatus(null);
          setThresholdStatus2(null);
        }
      }
      
      // Load athlete photo
      setAthletePhoto(athleteData.athlete_photo || null);
      setAthletePhotoArtistic(athleteData.athlete_photo_artistic || null);
      
      // Sync certificate verified state from DB
      if (athleteData.medical_certificate_verified) {
        setCertVerified(true);
      }
      
      // Load technical data
      setAthleteRole(athleteData.athlete_role || '');
      setAthleteHeight(athleteData.athlete_height?.toString() || '');
      setAthleteWeight(athleteData.athlete_weight?.toString() || '');
      setAthleteElevation(athleteData.athlete_elevation?.toString() || '');
      setAthleteNotes(athleteData.athlete_notes || '');
      setAthleteCharacteristics(athleteData.athlete_characteristics || []);
      
      // Load available roles and characteristics from settings
      try {
        // 🚀 06/2026 PERF — Apertura atleta lenta: prima si scaricava SEMPRE il logo
        // base64 (include_images, ~519KB) bloccando l'apertura. Ora carichiamo le
        // impostazioni LEGGERE (ruoli/caratteristiche/stagione + campi testo) senza
        // bloccare, e recuperiamo logo/timbro IN BACKGROUND (servono solo ai PDF).
        const settingsRes = await api.get('/settings/society');
        setAvailableRoles(settingsRes.data.athlete_roles || []);
        setAvailableCharacteristics(settingsRes.data.athlete_characteristics || []);
        setSocietyData(settingsRes.data); // dati testuali società (per ricevuta)
        setSocietySettings({
          season_start_month: settingsRes.data?.season_start_month,
          season_start_day: settingsRes.data?.season_start_day,
          compensation_payment_timing: settingsRes.data?.compensation_payment_timing,
        });
        // Logo/timbro per i PDF: caricati in background, NON bloccano l'apertura scheda.
        api.get('/settings/society?include_images=true')
          .then((imgRes) => setSocietyData(imgRes.data))
          .catch(() => {});
      } catch (e) {
        console.log('Could not load settings');
      }
      
      // Load all teams for team change dropdown
      try {
        const teamsRes = await api.get('/teams');
        setAllTeams(teamsRes.data);
      } catch (e) {
        console.log('Could not load teams');
      }
      
      // Populate edit data
      setEditData({
        federal_code: athleteData.federal_code || '',
        is_registered: athleteData.is_registered || false,
        last_name: athleteData.last_name || athleteData.full_name?.split(' ')[0] || '',
        first_name: athleteData.first_name || athleteData.full_name?.split(' ').slice(1).join(' ') || '',
        date_of_birth: athleteData.date_of_birth ? formatDateForInput(athleteData.date_of_birth) : '',
        birth_place: athleteData.birth_place || '',
        birth_province: athleteData.birth_province || '',
        country_of_birth: athleteData.country_of_birth || DEFAULT_COUNTRY,
        fiscal_code: athleteData.fiscal_code || '',
        email: athleteData.email || '',
        phone_athlete: athleteData.phone_athlete || '',
        phone_mother: athleteData.phone_mother || '',
        phone_father: athleteData.phone_father || '',
        address: athleteData.address || '',
        postal_code: athleteData.postal_code || '',
        city: athleteData.city || '',
        province: athleteData.province || '',
        discount_amount: athleteData.discount_amount?.toString() || '0',
        discount_note: athleteData.discount_note || '',
        // Technical data
        athlete_role: athleteData.athlete_role || '',
        jersey_number: athleteData.jersey_number || '',
        libero: athleteData.libero || '',
        athlete_height: athleteData.athlete_height?.toString() || '',
        athlete_weight: athleteData.athlete_weight?.toString() || '',
        athlete_elevation: athleteData.athlete_elevation?.toString() || '',
        athlete_notes: athleteData.athlete_notes || '',
        // Second parent
        second_parent_email: athleteData.second_parent_email || '',
        // Team
        team_id: athleteData.team_id || '',
        team_id_2: athleteData.team_id_2 || '',
        // 🆕 08/07/2026 — Array canonico squadre (illimitato). Priorità athlete.team_ids, altrimenti costruito da legacy fields.
        team_ids: (Array.isArray(athleteData.team_ids) && athleteData.team_ids.length > 0)
          ? [...athleteData.team_ids]
          : [athleteData.team_id, athleteData.team_id_2].filter((x: any) => !!x),
        // Athlete code for payment import
        athlete_code: athleteData.athlete_code || '',
        // 🆕 03/12/2026 — Titolo di studio (atleti maggiorenni)
        titolo_studio: athleteData.titolo_studio || '',
        titolo_studio_dettaglio: athleteData.titolo_studio_dettaglio || '',
      });

      // Load team info
      if (athleteData.team_id) {
        const teamRes = await api.get(`/teams/${athleteData.team_id}`);
        setTeam(teamRes.data);
        
        // Load payment summary
        try {
          const summaryRes = await api.get(`/payments/${id}/summary`);
          setPaymentSummary(summaryRes.data);
        } catch (e) {
          console.log('Could not load payment summary');
        }
        
        // Load attendance stats
        try {
          const statsRes = await api.get(`/teams/${athleteData.team_id}/attendance-stats`);
          const athleteStats = statsRes.data.athletes.find((a: any) => a.athlete_id === id);
          if (athleteStats) {
            setStats(athleteStats);
          }
        } catch (e) {
          console.log('Could not load attendance stats');
        }
      }
      
      // Check if athlete has data password
      try {
        const hasPassRes = await api.get(`/athletes/${id}/has-password`);
        setHasDataPassword(hasPassRes.data.has_password);
      } catch (e) {
        console.log('Could not check data password');
      }
      
      // Load trial status if athlete is in trial
      if (athleteData.status === 'trial' && athleteData.trial_start_date) {
        try {
          const trialRes = await api.get(`/athletes/${id}/trial-status`);
          setTrialStatus(trialRes.data);
        } catch (e) {
          console.log('Could not load trial status');
        }
      }
    } catch (error) {
      console.error('Error loading athlete data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // 🆕 14/08/2026 — Apri/scarica un documento firmato dell'atleta
  const viewSignedDocument = async (doc: any) => {
    try {
      if (Platform.OS === 'web') {
        const response = await api.get(`/documents/download/${doc.id}`, { responseType: 'blob' });
        const rawBlob: Blob = response.data;
        if (!rawBlob || rawBlob.size === 0) {
          showAlert('Documento vuoto', 'Il PDF non è disponibile o è stato eliminato.');
          return;
        }
        const pdfBlob = new Blob([rawBlob], { type: 'application/pdf' });
        const objectUrl = window.URL.createObjectURL(pdfBlob);
        const newTab = window.open(objectUrl, '_blank');
        if (!newTab) {
          const a = document.createElement('a');
          a.href = objectUrl;
          a.download = doc.pdf_filename || `documento_${doc.id}.pdf`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        setTimeout(() => window.URL.revokeObjectURL(objectUrl), 60000);
      } else {
        const response = await api.get(`/documents/download/${doc.id}`, { responseType: 'arraybuffer' });
        const bytes = new Uint8Array(response.data as ArrayBuffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const base64 = btoa(binary);
        const FileSystem = require('expo-file-system/legacy');
        const safeName = (doc.pdf_filename || `documento_${doc.id}`).replace(/[^\w.\-]+/g, '_');
        const localUri = `${FileSystem.cacheDirectory}${safeName.endsWith('.pdf') ? safeName : safeName + '.pdf'}`;
        await FileSystem.writeAsStringAsync(localUri, base64, { encoding: FileSystem.EncodingType.Base64 });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localUri, { mimeType: 'application/pdf', dialogTitle: 'Documento firmato' });
        } else {
          showAlert('Documento salvato', `PDF salvato in:\n${localUri}`);
        }
      }
    } catch (err) {
      console.error('Errore apertura documento:', err);
      showAlert('Errore', 'Impossibile aprire il documento.');
    }
  };

  const handleResetDataPassword = async () => {
    if (!newDataPassword || newDataPassword.length < 4) {
      showAlert('Errore', 'La password deve essere di almeno 4 caratteri');
      return;
    }
    
    setResettingDataPassword(true);
    try {
      await api.patch(`/athletes/${id}/reset-data-password`, {
        new_password: newDataPassword
      });
      showAlert('Successo', `Password modifiche resettata per ${athlete?.first_name} ${athlete?.last_name}`);
      setResetDataPasswordVisible(false);
      setNewDataPassword('');
      setHasDataPassword(true);
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile resettare la password');
    } finally {
      setResettingDataPassword(false);
    }
  };

  // Reset account password (for athlete login) - sends email with reset link
  const handleResetAccountPassword = async () => {
    if (!athlete?.email) {
      showAlert('Errore', 'L\'atleta non ha un indirizzo email registrato. Aggiungi prima un\'email valida.');
      return;
    }
    
    setResettingAccountPassword(true);
    try {
      const response = await api.post(`/admin/athletes/${id}/reset-password`, {
        send_email: true
      });
      showAlert(
        '✅ Email Inviata', 
        `Email di reset password inviata a ${response.data.email}.\n\nL'atleta riceverà un codice da inserire per impostare una nuova password.`
      );
      setResetAccountPasswordVisible(false);
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile inviare l\'email di reset password');
    } finally {
      setResettingAccountPassword(false);
    }
  };

  // Direct password reset (admin sets new password)
  const handleDirectResetPassword = async () => {
    if (!directResetPassword || directResetPassword.length < 6) {
      showAlert('Errore', 'La password deve avere almeno 6 caratteri');
      return;
    }
    setResettingDirectPassword(true);
    try {
      const response = await api.post(`/admin/athletes/${id}/reset-password`, {
        send_email: false,
        new_password: directResetPassword
      });
      showAlert('Password Reimpostata', response.data.message || 'Password aggiornata con successo');
      setDirectResetVisible(false);
      setDirectResetPassword('');
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile reimpostare la password');
    } finally {
      setResettingDirectPassword(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return format(new Date(dateStr), 'dd/MM/yyyy', { locale: it });
    } catch {
      return dateStr;
    }
  };

  // Format date for input field (ISO to dd/mm/yyyy)
  const formatDateForInput = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return '';
    }
  };

  // Auto-format date input as dd/mm/yyyy
  const formatDateInputAuto = (text: string) => {
    const numbers = text.replace(/\D/g, '');
    let formatted = '';
    if (numbers.length > 0) {
      formatted = numbers.substring(0, 2);
    }
    if (numbers.length > 2) {
      formatted += '/' + numbers.substring(2, 4);
    }
    if (numbers.length > 4) {
      formatted += '/' + numbers.substring(4, 8);
    }
    return formatted;
  };

  const handleSaveData = async () => {
    setSaving(true);
    try {
      // Convert date_of_birth from dd/mm/yyyy to ISO
      let dateOfBirthISO = null;
      if (editData.date_of_birth) {
        const parts = editData.date_of_birth.split('/');
        if (parts.length === 3) {
          const date = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 12, 0, 0);
          if (!isNaN(date.getTime())) {
            dateOfBirthISO = date.toISOString();
          }
        }
      }

      const updatePayload: any = {
        federal_code: editData.federal_code || null,
        is_registered: editData.is_registered,
        first_name: editData.first_name,
        last_name: editData.last_name,
        full_name: `${editData.last_name} ${editData.first_name}`.trim(),
        date_of_birth: dateOfBirthISO,
        birth_place: editData.birth_place || null,
        birth_province: editData.birth_province || null,
        country_of_birth: editData.country_of_birth || DEFAULT_COUNTRY,
        fiscal_code: editData.fiscal_code || null,
        // 22/12/2026 — '' (non null) per permettere la cancellazione: il backend ignora i null
        email: (editData.email || '').trim(),
        phone_athlete: (editData.phone_athlete || '').trim(),
        phone_mother: (editData.phone_mother || '').trim(),
        phone_father: (editData.phone_father || '').trim(),
        address: (editData.address || '').trim(),
        postal_code: (editData.postal_code || '').trim(),
        city: (editData.city || '').trim(),
        province: (editData.province || '').trim(),
        discount_amount: parseFloat(editData.discount_amount) || 0,
        discount_note: editData.discount_note || null,
        // Technical data
        athlete_role: editData.athlete_role || null,
        jersey_number: (editData.jersey_number || '').trim(),
        libero: (editData.libero || '').trim(),
        athlete_height: editData.athlete_height ? parseInt(editData.athlete_height) : null,
        athlete_weight: editData.athlete_weight ? parseInt(editData.athlete_weight) : null,
        athlete_elevation: editData.athlete_elevation ? parseInt(editData.athlete_elevation) : null,
        athlete_notes: editData.athlete_notes || null,
        // Second parent
        second_parent_email: editData.second_parent_email?.toLowerCase().trim() || null,
        // Team change
        team_id: editData.team_id || athlete?.team_id || null,
        // 🐛 08/07/2026 — FIX: mandiamo "" (stringa vuota) per "Nessuna" invece di null,
        // perché il backend interpreta null come "campo non toccato" (ignora l'update),
        // mentre "" viene esplicitamente convertito in null lato server (=rimozione).
        team_id_2: editData.team_id_2 || "",
        // 🆕 08/07/2026 — Invia sempre l'array canonico. Sovrascrive team_id/team_id_2 lato server.
        team_ids: Array.isArray(editData.team_ids) ? editData.team_ids.filter((x: string) => !!x) : [],
        // Athlete code for payment import
        athlete_code: editData.athlete_code?.toUpperCase().trim() || null,
        // 🆕 03/12/2026 — Titolo di studio (atleti maggiorenni)
        // Inviamo '' (non null) per consentire la cancellazione: il backend ignora i null.
        titolo_studio: editData.titolo_studio || '',
        titolo_studio_dettaglio: editData.titolo_studio_dettaglio || '',
      };

      await api.patch(`/athletes/${id}`, updatePayload);
      
      showAlert('Successo', 'Dati salvati con successo');
      setEditing(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayment = async () => {
    if (!newPayment.amount || !newPayment.paid_date) {
      showAlert('Errore', 'Inserisci importo e data');
      return;
    }

    // CONFERMA OBBLIGATORIA prima di salvare
    const athleteName = `${athlete?.last_name?.toUpperCase() || ''} ${athlete?.first_name?.toUpperCase() || ''}`.trim();
    const amount = parseFloat(newPayment.amount);
    const confirmMessage = editingPaymentId 
      ? `Confermi la MODIFICA del pagamento?\n\nAtleta: ${athleteName}\nImporto: € ${amount.toFixed(2)}\nData: ${newPayment.paid_date}`
      : `Confermi la REGISTRAZIONE del pagamento?\n\nAtleta: ${athleteName}\nImporto: € ${amount.toFixed(2)}\nData: ${newPayment.paid_date}\nMetodo: ${newPayment.payment_method || 'Bonifico'}`;
    
    if (Platform.OS === 'web') {
      if (!window.confirm(confirmMessage)) {
        return;
      }
    }

    setSavingPayment(true);
    try {
      if (editingPaymentId) {
        // Update existing payment
        await api.put(`/payments/manual/${editingPaymentId}`, {
          amount: amount,
          paid_date: newPayment.paid_date,
          is_cash: newPayment.is_cash,
          notes: newPayment.notes || null,
          description: newPayment.description || null,
          payment_method: newPayment.payment_method || 'Bonifico',
        });
        showAlert('Successo', `Pagamento per ${athleteName} modificato correttamente`);
      } else {
        // Create new payment
        await api.post('/payments/manual', {
          athlete_id: id,
          amount: amount,
          paid_date: newPayment.paid_date,
          is_cash: newPayment.is_cash,
          notes: newPayment.notes || null,
          description: newPayment.description || null,
          payment_method: newPayment.payment_method || 'Bonifico',
        });
        showAlert('Successo', `Pagamento di € ${amount.toFixed(2)} registrato per ${athleteName}`);
      }

      setPaymentModalVisible(false);
      setEditingPaymentId(null);
      setNewPayment({ amount: '', paid_date: '', is_cash: false, notes: '', description: '', payment_method: 'Bonifico' });
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleEditPayment = (payment: any) => {
    // Convert date to dd/mm/yyyy format for input
    let formattedDate = '';
    if (payment.paid_date) {
      try {
        const date = new Date(payment.paid_date);
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        formattedDate = `${day}/${month}/${year}`;
      } catch {
        formattedDate = payment.paid_date;
      }
    }

    setEditingPaymentId(payment.id);
    setNewPayment({
      amount: payment.amount?.toString() || '',
      paid_date: formattedDate,
      is_cash: payment.is_cash || false,
      notes: payment.notes || '',
      description: payment.description || '',
      payment_method: payment.payment_method || 'Bonifico',
    });
    setPaymentModalVisible(true);
  };

  const openNewPaymentModal = () => {
    setEditingPaymentId(null);
    setNewPayment({ amount: '', paid_date: '', is_cash: false, notes: '', description: '', payment_method: 'Bonifico' });
    setPaymentModalVisible(true);
  };

  const handleDeletePayment = async (paymentId: string) => {
    const confirmed = Platform.OS === 'web'
      ? window.confirm('Sei sicuro di voler eliminare questo pagamento?')
      : await new Promise((resolve) => {
          Alert.alert('Conferma', 'Eliminare questo pagamento?', [
            { text: 'Annulla', onPress: () => resolve(false) },
            { text: 'Elimina', onPress: () => resolve(true), style: 'destructive' },
          ]);
        });

    if (confirmed) {
      try {
        await api.delete(`/payments/${paymentId}`);
        showAlert('Successo', 'Pagamento eliminato');
        await loadData();
      } catch (error: any) {
        showAlert('Errore', error.response?.data?.detail || 'Errore');
      }
    }
  };

  // Withdraw athlete
  const handleWithdrawAthlete = async () => {
    setWithdrawing(true);
    try {
      await api.patch(`/athletes/${id}`, {
        is_withdrawn: true,
        withdrawn_reason: withdrawReason || 'Ritiro dalla squadra',
      });
      showAlert('Successo', 'Atleta ritirato dalla squadra');
      setWithdrawModalVisible(false);
      setWithdrawReason('');
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il ritiro');
    } finally {
      setWithdrawing(false);
    }
  };

  // Reactivate athlete - open modal to select team
  const handleReactivateAthlete = async () => {
    // Load all teams first
    try {
      const teamsRes = await api.get('/teams');
      setAllTeams(teamsRes.data);
      // Pre-select current team if exists
      if (athlete?.team_id) {
        setSelectedTeamId(athlete.team_id);
      }
      setReactivateModalVisible(true);
    } catch (error) {
      showAlert('Errore', 'Impossibile caricare le squadre');
    }
  };

  // Confirm reactivation with selected team
  const confirmReactivation = async () => {
    if (!selectedTeamId) {
      showAlert('Errore', 'Seleziona una squadra');
      return;
    }

    setReactivating(true);
    try {
      await api.patch(`/athletes/${id}`, {
        is_withdrawn: false,
        team_id: selectedTeamId,
      });
      showAlert('Successo', 'Atleta riattivato e assegnato alla nuova squadra');
      setReactivateModalVisible(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante la riattivazione');
    } finally {
      setReactivating(false);
    }
  };

  // Delete athlete permanently
  const handleDeleteAthlete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/athletes/${id}`);
      showAlert('Successo', 'Atleta eliminato definitivamente');
      setDeleteModalVisible(false);
      (router.canGoBack() ? router.back() : router.replace('/admin'));
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante l\'eliminazione');
    } finally {
      setDeleting(false);
    }
  };

  // Change athlete type (quota <-> compensated)
  const handleChangeAthleteType = async (newType: 'quota' | 'compensated') => {
    const typeLabel = newType === 'quota' ? 'paga quota' : 'riceve compenso';
    const confirm = Platform.OS === 'web'
      ? window.confirm(`Confermi di voler impostare questo atleta come "${typeLabel}"?\n\n${newType === 'quota' 
          ? 'Verranno create le rate di pagamento in base alla squadra.'
          : 'Le rate di pagamento verranno rimosse e potrai configurare il compenso.'}`)
      : await new Promise(resolve => {
          Alert.alert(
            'Cambia Tipo Atleta',
            `Confermi di voler impostare questo atleta come "${typeLabel}"?\n\n${newType === 'quota' 
              ? 'Verranno create le rate di pagamento in base alla squadra.'
              : 'Le rate di pagamento verranno rimosse e potrai configurare il compenso.'}`,
            [
              { text: 'Annulla', onPress: () => resolve(false) },
              { text: 'Conferma', onPress: () => resolve(true) },
            ]
          );
        });
    
    if (!confirm) return;
    
    setChangingType(true);
    try {
      await api.patch(`/athletes/${id}`, { athlete_type: newType });
      setAthleteType(newType);
      showAlert('Successo', `Atleta impostato come "${typeLabel}"`);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il cambio tipo');
    } finally {
      setChangingType(false);
    }
  };

  // Save athlete compensation
  const handleSaveCompensation = async () => {
    if (!compensationAmount || parseFloat(compensationAmount) <= 0) {
      showAlert('Errore', 'Inserisci un importo valido');
      return;
    }
    
    setSavingCompensation(true);
    try {
      await api.post(`/athletes/${id}/compensation`, {
        monthly_amount: parseFloat(compensationAmount),
        start_date: compensationStartDate || null,
        end_date: compensationEndDate || null,
      });
      showAlert('Successo', 'Compenso salvato con successo');
      setCompensationModalVisible(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
    } finally {
      setSavingCompensation(false);
    }
  };

  // Detach parents from adult athlete - opens modal to collect email/password
  const handleDetachParents = () => {
    setDetachEmail('');
    setDetachPassword('');
    setShowDetachModal(true);
  };

  const handleConfirmDetach = async () => {
    if (!detachEmail.trim() || !detachPassword.trim()) {
      showAlert('Errore', 'Email e password sono obbligatorie per creare l\'account indipendente dell\'atleta.');
      return;
    }
    setDetachingParents(true);
    try {
      await api.post(`/athletes/${id}/detach-parents`, {
        athlete_email: detachEmail.trim().toLowerCase(),
        athlete_password: detachPassword.trim(),
      });
      showAlert('Successo', `Genitori sganciati. Account indipendente creato con email: ${detachEmail.trim().toLowerCase()}`);
      setShowDetachModal(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante lo sgancio genitori');
    } finally {
      setDetachingParents(false);
    }
  };

  // Reattach parents to athlete
  const handleReattachParents = async () => {
    const confirm = Platform.OS === 'web'
      ? window.confirm('Vuoi ricollegare i genitori a questo atleta?')
      : await new Promise(resolve => {
          Alert.alert(
            'Ricollega Genitori',
            'Vuoi ricollegare i genitori a questo atleta?',
            [
              { text: 'Annulla', onPress: () => resolve(false) },
              { text: 'Conferma', onPress: () => resolve(true) },
            ]
          );
        });
    
    if (!confirm) return;
    
    setDetachingParents(true);
    try {
      await api.post(`/athletes/${id}/reattach-parents`);
      showAlert('Successo', 'Genitori ricollegati con successo');
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il ricollegamento');
    } finally {
      setDetachingParents(false);
    }
  };

  const getPercentageColor = (percentage: number) => {
    if (percentage >= 80) return '#34C759';
    if (percentage >= 50) return '#FF9500';
    return '#FF3B30';
  };

  // 🔐 09/08/2026 — "Sono io il genitore" (spostato in fondo, pulsante discreto)
  const handleLinkMeAsParent = () => {
    if (!athlete) return;
    const confirmMsg = 'Confermo di essere il genitore o esercente la patria potestà di ' + (athlete.first_name || '') + ' ' + (athlete.last_name || '') + '.\n\nSe la scheda ha già un genitore registrato, la tua richiesta sarà inviata al genitore attuale per approvazione.';
    const ok = typeof window !== 'undefined' && (window as any).confirm ? (window as any).confirm(confirmMsg) : true;
    if (!ok) return;
    (async () => {
      try {
        const r = await api.post(`/athletes/${athlete.id}/link-me-as-parent`, {});
        if (r.data?.status === 'linked') {
          showAlert('Collegato', 'Sei ora collegato come genitore di questo atleta.');
        } else if (r.data?.status === 'pending') {
          showAlert('Richiesta inviata', r.data?.message || 'Richiesta inviata al genitore attuale. Sarai collegato dopo la sua approvazione.');
        }
        loadData();
      } catch (e: any) {
        showAlert('Non autorizzato', e?.response?.data?.detail || 'Impossibile collegarti come genitore');
      }
    })();
  };

  // 🆕 12/08/2026 — Admin: rinuncia alla prova per minore già in forza
  // 🆕 06/09/2026 — Admin: termina subito il periodo di prova
  const handleForceEndTrial = async () => {
    if (!athlete) return;
    const name = `${athlete.first_name || ''} ${athlete.last_name || ''}`.trim();
    const ok = Platform.OS === 'web'
      ? window.confirm(`Terminare subito il periodo di prova per ${name}?\n\nLa prova risulterà conclusa e la famiglia dovrà scegliere se restare (firma privacy) o lasciare.`)
      : true;
    if (!ok) return;
    try {
      const r = await api.post(`/athletes/${id}/force-end-trial`);
      showAlert('Prova conclusa', r.data?.message || 'Periodo di prova terminato.');
      await loadData();
    } catch (e: any) {
      showAlert('Errore', e?.response?.data?.detail || 'Errore durante la chiusura della prova');
    }
  };

  // 🆕 12/09/2026 — Admin: ANNULLA la prova e ATTIVA subito (vecchi tesserati).
  // Nessuna proposta resta/lascia. La privacy resta da firmare (atleta 18+ / genitore 18-).
  const handleSkipTrialActivate = async () => {
    if (!athlete) return;
    const name = `${athlete.first_name || ''} ${athlete.last_name || ''}`.trim();
    const ok = Platform.OS === 'web'
      ? window.confirm(`Annullare il periodo di prova e ATTIVARE subito ${name}?\n\nL'atleta diventa "in forza" senza fase di prova. La privacy dovrà comunque essere firmata dall'atleta (se maggiorenne) o dal genitore (se minorenne). Se il certificato medico non è ancora convalidato, l'atleta resterà in attesa del certificato.`)
      : true;
    if (!ok) return;
    try {
      const r = await api.post(`/athletes/${id}/skip-trial-activate`);
      showAlert(r.data?.status === 'active' ? 'Atleta attivato' : 'Prova annullata', r.data?.message || '');
      await loadData();
    } catch (e: any) {
      showAlert('Errore', e?.response?.data?.detail || "Errore durante l'annullamento della prova");
    }
  };

  const [waivingTrial, setWaivingTrial] = useState(false);
  const [showWaiveChoice, setShowWaiveChoice] = useState(false);
  const handleAdminWaiveTrial = async () => {
    if (!athlete) return;
    const name = `${athlete.first_name || ''} ${athlete.last_name || ''}`.trim();
    const ok = Platform.OS === 'web'
      ? window.confirm(`Rinuncia al periodo di prova per ${name} (minore già tesserato/in forza).\n\nVerrà registrata l'accettazione della privacy per conto del genitore. L'atleta sarà "in forza" solo dopo la convalida della data del certificato medico.\n\nProcedere?`)
      : true;
    if (!ok) return;
    setShowWaiveChoice(false);
    setWaivingTrial(true);
    try {
      const r = await api.post(`/athletes/${id}/waive-trial`, { images_internal: false, images_promo: false });
      showAlert(r.data?.status === 'active' ? 'Atleta in forza' : 'Prova saltata', r.data?.message || '');
      await loadData();
    } catch (e: any) {
      showAlert('Errore', e?.response?.data?.detail || 'Errore durante la rinuncia alla prova');
    } finally {
      setWaivingTrial(false);
    }
  };

  const handleUnlinkMeAsParent = () => {
    if (!athlete) return;
    const confirmMsg = 'Sei sicuro di voler rimuovere il collegamento come genitore di ' + athlete.first_name + ' ' + athlete.last_name + '?';
    const ok = typeof window !== 'undefined' && (window as any).confirm ? (window as any).confirm(confirmMsg) : true;
    if (!ok) return;
    (async () => {
      try {
        await api.delete(`/athletes/${athlete.id}/unlink-me-as-parent`);
        showAlert('Fatto', 'Collegamento rimosso.');
        loadData();
      } catch (e: any) {
        showAlert('Errore', e?.response?.data?.detail || 'Impossibile scollegare');
      }
    })();
  };

  const handleVerifyCertificate = async () => {
    if (!certificate) return;
    const newVerified = !athlete?.medical_certificate_verified;
    try {
      const resp = await api.post('/certificates/simple', {
        athlete_id: id,
        issue_date: certificate.issue_date || athlete?.medical_certificate_date,
        expiry_date: certificate.expiry_date,
        verified: newVerified,
      });
      setAthlete((prev: any) => prev ? { ...prev, medical_certificate_verified: newVerified } : prev);
      // 🆕 31/07/2026 — Se il backend ha auto-attivato un atleta 18+ PRO (no periodo di prova),
      // avvisiamo l'admin con un messaggio dedicato.
      const activated = !!resp?.data?.athlete_activated;
      const activatedAsPro = !!resp?.data?.activated_as_pro;
      if (newVerified && activated) {
        showAlert('Atleta attivato', activatedAsPro
          ? 'Certificato verificato. Atleta 18+ PRO attivato automaticamente (nessun periodo di prova).'
          : 'Certificato verificato. Atleta attivato.');
      } else {
        showAlert('Successo', newVerified ? 'Certificato verificato' : 'Verifica rimossa');
      }
      loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante la verifica');
    }
  };

  const handleToggleOriginal = async () => {
    const newVal = !athlete?.medical_certificate_original_received;
    try {
      const resp = await api.patch(`/admin/athletes/${id}/certificate-original`, {
        original_received: newVal,
      });
      setAthlete((prev: any) => prev ? {
        ...prev,
        medical_certificate_original_received: resp.data.medical_certificate_original_received,
        medical_certificate_original_received_by_name: resp.data.medical_certificate_original_received_by_name,
        medical_certificate_original_received_at: resp.data.medical_certificate_original_received_at,
      } : prev);
      showAlert('Successo', newVal ? 'Copia originale registrata come ricevuta' : 'Registrazione copia originale rimossa');
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore aggiornamento copia originale');
    }
  };

  const handleSaveCertificate = async () => {
    if (!certIssueDate) {
      showAlert('Errore', 'Inserisci la data di emissione');
      return;
    }
    
    // Converti da DD/MM/YYYY a Date
    const parts = certIssueDate.split('/');
    if (parts.length !== 3) {
      showAlert('Errore', 'Formato data non valido. Usa GG/MM/AAAA');
      return;
    }
    
    const issueDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 12, 0, 0);
    if (isNaN(issueDate.getTime())) {
      showAlert('Errore', 'Data non valida');
      return;
    }
    
    // Calcola data di scadenza usando i mesi di validità
    const validityMonths = parseInt(certValidityMonths) || 12;
    const expiryDate = new Date(issueDate);
    expiryDate.setMonth(expiryDate.getMonth() + validityMonths);
    expiryDate.setDate(expiryDate.getDate() - 1);
    
    setSavingCert(true);
    try {
      const response = await api.post('/certificates/simple', {
        athlete_id: id,
        issue_date: issueDate.toISOString(),
        expiry_date: expiryDate.toISOString(),
        verified: certVerified,
      });
      setCertificate({
        id: response.data.id,
        athlete_id: id as string,
        expiry_date: response.data.expiry_date,
        verified: response.data.verified,
      });
      setCertModalVisible(false);
      setCertIssueDate('');
      setCertVerified(false);
      // 🆕 31/07/2026 — Messaggio dedicato se atleta 18+ PRO auto-attivato
      if (response?.data?.athlete_activated) {
        showAlert('Atleta attivato', response?.data?.activated_as_pro
          ? 'Certificato salvato. Atleta 18+ PRO attivato automaticamente (nessun periodo di prova).'
          : 'Certificato salvato. Atleta attivato.');
      } else {
        showAlert('Successo', 'Certificato medico salvato');
      }
      loadData();
    } catch (error: any) {
      console.error('Error saving certificate:', error);
      showAlert('Errore', error.response?.data?.detail || 'Errore nel salvataggio');
    } finally {
      setSavingCert(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}>
              <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#007AFF" /></View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.replace('/admin')} testID="header-home-btn" style={{ marginLeft: 8 }}>
              <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
          </View>
          <Text style={styles.headerName}>Caricamento...</Text>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      </View>
    );
  }

  if (!athlete) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}>
              <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#007AFF" /></View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.replace('/admin')} testID="header-home-btn" style={{ marginLeft: 8 }}>
              <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
          </View>
          <Text style={styles.headerName}>Errore</Text>
        </View>
        <View style={styles.loadingContainer}>
          <Text>Atleta non trovato</Text>
        </View>
      </View>
    );
  }

  const isCertificateExpired = certificate && new Date(certificate.expiry_date) < new Date();
  const isCertificateExpiringSoon = certificate && !isCertificateExpired && 
    new Date(certificate.expiry_date) < new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  
  // Determine certificate color: red=expired, orange=expiring soon, green=valid
  const getCertificateColor = () => {
    if (isCertificateExpired) return '#FF3B30'; // Red
    if (isCertificateExpiringSoon) return '#FF9500'; // Orange
    if (!athlete?.medical_certificate_verified) return '#FF9500'; // Orange - not yet verified
    return '#34C759'; // Green - valid and verified
  };

  // Generate payment statement (attestato di versamento)
  const generatePaymentStatement = async (action: 'print' | 'share') => {
    if (!athlete) {
      showAlert('Attenzione', 'Dati atleta non disponibili');
      return;
    }

    try {
      // Check if athlete is adult (no parent_id means adult)
      const isAdultAthlete = !(athlete as any).parent_id;
      
      // 🐛 19/07/2026 — Fix: usa la stagione configurata dalle impostazioni
      // della società (season_start_month/day) invece di hardcodarla dal
      // calendario. Prima mostrava "2025/2026" anche quando l'admin aveva
      // impostato la stagione 2026/2027 in Impostazioni.
      const season = getCurrentSeasonName(societySettings).replace('-', '/');

      // For adult athletes, use a simple receipt (same as what the athlete sees)
      if (isAdultAthlete) {
        const paidPayments = payments.filter((p: any) => p.paid_date || p.paid === true);
        const totalPaid = paidPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
        
        // Simple receipt HTML for adult athletes - A4 optimized
        const simpleReceiptHtml = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Attestato di Versamento - ${(athlete as any).last_name || ''} ${(athlete as any).first_name || ''}</title>
            <style>
              @page {
                size: A4;
                margin: 20mm;
              }
              * {
                box-sizing: border-box;
              }
              body {
                font-family: Arial, Helvetica, sans-serif;
                margin: 0;
                padding: 0;
                background: #fff;
                color: #333;
                font-size: 14px;
                line-height: 1.5;
              }
              .receipt-container {
                width: 100%;
                max-width: 210mm;
                min-height: 297mm;
                margin: 0 auto;
                padding: 15mm;
                background: #fff;
              }
              .header {
                text-align: center;
                margin-bottom: 30px;
                padding-bottom: 20px;
                border-bottom: 3px solid #007AFF;
              }
              .header h1 {
                font-size: 28px;
                margin: 0 0 10px 0;
                color: #007AFF;
                letter-spacing: 2px;
              }
              .society-name {
                font-size: 18px;
                font-weight: bold;
                color: #333;
                margin: 10px 0;
              }
              .season {
                font-size: 14px;
                color: #666;
              }
              .section {
                margin-bottom: 25px;
              }
              .section-title {
                font-size: 16px;
                font-weight: bold;
                color: #007AFF;
                border-bottom: 2px solid #007AFF;
                padding-bottom: 8px;
                margin-bottom: 15px;
              }
              .info-row {
                display: flex;
                justify-content: space-between;
                padding: 10px 0;
                border-bottom: 1px solid #eee;
              }
              .info-label {
                color: #666;
                font-size: 14px;
              }
              .info-value {
                font-weight: bold;
                font-size: 14px;
                color: #333;
              }
              .payments-table {
                width: 100%;
                border-collapse: collapse;
                margin-top: 10px;
              }
              .payments-table th {
                background: #f5f5f5;
                padding: 12px;
                text-align: left;
                font-size: 13px;
                color: #666;
                border-bottom: 2px solid #ddd;
              }
              .payments-table td {
                padding: 12px;
                border-bottom: 1px solid #eee;
                font-size: 14px;
              }
              .payments-table .amount {
                text-align: right;
                font-weight: bold;
                color: #4CAF50;
                font-size: 16px;
              }
              .payments-table .method {
                color: #888;
                font-size: 12px;
                font-style: italic;
              }
              .total-section {
                margin-top: 30px;
                padding: 20px;
                background: #f8f9fa;
                border-radius: 8px;
                text-align: right;
              }
              .total-label {
                font-size: 16px;
                color: #666;
              }
              .total-amount {
                font-size: 28px;
                font-weight: bold;
                color: #4CAF50;
                margin-top: 5px;
              }
              .footer {
                margin-top: 50px;
                padding-top: 20px;
                border-top: 1px solid #eee;
                text-align: center;
                font-size: 11px;
                color: #999;
              }
              @media print {
                body {
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }
                .receipt-container {
                  padding: 0;
                  min-height: auto;
                }
              }
            </style>
          </head>
          <body>
            <div class="receipt-container">
              <div class="header">
                <h1>RICEVUTA PAGAMENTI</h1>
                <div class="society-name">${societyData?.name || societyData?.ragione_sociale || societyData?.society_name || 'Società Sportiva'}</div>
                ${societyData?.address ? `<div style="font-size: 12px; color: #555; margin-top: 2px;">${societyData.address}${societyData.city ? ', ' + societyData.city : ''}${societyData.province ? ' (' + societyData.province + ')' : ''}</div>` : ''}
                ${societyData?.fiscal_code ? `<div style="font-size: 12px; color: #555;">C.F.: ${societyData.fiscal_code}</div>` : ''}
                <div class="season">Stagione Sportiva ${season}</div>
              </div>
              
              <div class="section">
                <div class="section-title">Dati Atleta</div>
                <div class="info-row">
                  <span class="info-label">Cognome e Nome:</span>
                  <span class="info-value">${(athlete as any).last_name || ''} ${(athlete as any).first_name || ''}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Codice Fiscale:</span>
                  <span class="info-value">${(athlete as any).fiscal_code || '-'}</span>
                </div>
              </div>
              
              <div class="section">
                <div class="section-title">Pagamenti Effettuati</div>
                ${paidPayments.length === 0 ? '<p style="color: #666; padding: 20px 0;">Nessun pagamento registrato</p>' : `
                <table class="payments-table">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Modalità</th>
                      <th style="text-align: right;">Importo</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${paidPayments.map((p: any) => {
                      const payDate = p.paid_date ? new Date(p.paid_date).toLocaleDateString('it-IT') : '-';
                      const method = p.payment_method || 'Non specificato';
                      return `
                      <tr>
                        <td>${payDate}</td>
                        <td class="method">${method}</td>
                        <td class="amount">€ ${(p.amount || 0).toFixed(2)}</td>
                      </tr>
                    `}).join('')}
                  </tbody>
                </table>
                `}
              </div>
              
              <div class="total-section">
                <div class="total-label">Totale Pagato</div>
                <div class="total-amount">€ ${totalPaid.toFixed(2)}</div>
              </div>
              
              <div class="footer">
                Documento generato il ${new Date().toLocaleDateString('it-IT')} alle ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          </body>
          </html>
        `;

        const filename = `Attestato_Versamento_${(athlete as any).last_name || 'Atleta'}_${(athlete as any).first_name || ''}.html`;

        if (action === 'print') {
          if (Platform.OS === 'web') {
            const printWindow = window.open('', '_blank');
            if (printWindow) {
              printWindow.document.write(simpleReceiptHtml);
              printWindow.document.close();
              printWindow.onload = () => {
                printWindow.focus();
                printWindow.print();
              };
            }
          }
        } else {
          // Share/Download
          if (Platform.OS === 'web') {
            // Try Web Share API first
            if (navigator.share) {
              try {
                const blob = new Blob([simpleReceiptHtml], { type: 'text/html' });
                const file = new File([blob], filename, { type: 'text/html' });
                await navigator.share({
                  title: `Attestato di Versamento ${(athlete as any).last_name} ${(athlete as any).first_name}`,
                  text: `Attestato di Versamento per ${(athlete as any).last_name} ${(athlete as any).first_name}`,
                  files: [file]
                });
              } catch (shareError: any) {
                // Fallback to download if share fails or is cancelled
                if (shareError.name !== 'AbortError') {
                  const blob = new Blob([simpleReceiptHtml], { type: 'text/html;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = filename;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  setTimeout(() => URL.revokeObjectURL(url), 100);
                }
              }
            } else {
              // Fallback for browsers without Web Share API
              const blob = new Blob([simpleReceiptHtml], { type: 'text/html;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              setTimeout(() => URL.revokeObjectURL(url), 100);
            }
          }
        }
        return;
      }

      // For minor athletes, use the formal Attestato di Versamento

      // Prepare receipt data - works even with 0 payments
      const receiptData: ReceiptData = {
        athlete: {
          first_name: (athlete as any).first_name || athlete.full_name?.split(' ').slice(1).join(' ') || '',
          last_name: (athlete as any).last_name || athlete.full_name?.split(' ')[0] || '',
          fiscal_code: (athlete as any).fiscal_code || '',
          address: (athlete as any).address || '',
          postal_code: (athlete as any).postal_code || '',
          city: (athlete as any).city || '',
          province: (athlete as any).province || '',
          date_of_birth: (athlete as any).date_of_birth || '',
          birth_place: (athlete as any).birth_place || '',
          birth_province: (athlete as any).birth_province || '',
        },
        parent: {
          first_name: (athlete as any).tax_payer_first_name || '',
          last_name: (athlete as any).tax_payer_last_name || '',
          fiscal_code: (athlete as any).tax_payer_fiscal_code || '',
          share_50: !!(athlete as any).tax_share_50,
        },
        society: {
          name: societyData?.ragione_sociale || societyData?.society_name || societyData?.name || 'Società Sportiva',
          address: societyData?.address || societyData?.company_address || '',
          city: societyData?.city || societyData?.company_city || '',
          postal_code: societyData?.postal_code || societyData?.company_zip_code || '',
          province: societyData?.province || societyData?.company_province || '',
          fiscal_code: societyData?.fiscal_code || societyData?.company_tax_code || '',
          phone: societyData?.phone || societyData?.phone1 || '',
          phone2: societyData?.phone2 || '',
          president_name: societyData?.president_name || '',
          logo: societyData?.logo || societyData?.company_logo_base64 || '',
          stamp_signature: societyData?.stamp_signature || societyData?.stamp_signature_base64 || '',
          sport_type: societyData?.sport_type || societyData?.sport_praticato || 'PALLAVOLO',
        },
        // Filter only payments with paid_date for the attestato - use receipt_number from database
        payments: payments.filter((p: any) => p.paid_date).length > 0 
          ? payments.filter((p: any) => p.paid_date).map((p: any, index) => ({
              date: p.paid_date || '',
              receipt_number: p.receipt_number || `${index + 1}`,
              amount: p.amount || 0,
              notes: p.notes || '',
              payment_method: p.payment_method || (p.is_cash ? 'Contanti' : 'Bonifico'),
            })) 
          : [], // Empty array if no payments
        season: season,
        receipt_number: '', // Not used for individual receipts
        team_name: team?.name || '',
      };

      // Import generateReceiptHTML from fiscalReceipt
      const { generateReceiptHTML } = await import('../../../src/utils/fiscalReceipt');
      const html = generateReceiptHTML(receiptData);
      const filename = `Attestato_${(athlete as any).last_name || 'Atleta'}_${(athlete as any).first_name || ''}_${season.replace('/', '-')}.pdf`;

      if (action === 'print') {
        // Print action
        if (Platform.OS === 'web') {
          const printWindow = window.open('', '_blank');
          if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            printWindow.onload = () => {
              printWindow.focus();
              printWindow.print();
            };
          } else {
            showAlert('Errore', 'Popup bloccato. Abilita i popup per stampare.');
          }
        } else {
          await Print.printAsync({ html });
        }
      } else {
        // Share action - download HTML file directly
        if (Platform.OS === 'web') {
          try {
            // Create blob and download HTML file directly
            const blob = new Blob([html], { type: 'text/html' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Attestato_${(athlete as any).last_name || 'Atleta'}_${(athlete as any).first_name || ''}_${season.replace('/', '-')}.html`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            showAlert('Download completato', 'Il file HTML è stato scaricato. Aprilo per visualizzare o stampare.');
          } catch (e) {
            console.error('Share error:', e);
            showAlert('Errore', 'Impossibile scaricare il documento');
          }
        } else {
          // Mobile: generate PDF and share
          const { uri } = await Print.printToFileAsync({ html });
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uri, {
              mimeType: 'application/pdf',
              dialogTitle: 'Attestato di Versamento',
              UTI: 'com.adobe.pdf',
            });
          } else {
            showAlert('Errore', 'Condivisione non disponibile');
          }
        }
      }
    } catch (error) {
      console.error('Error generating payment statement:', error);
      showAlert('Errore', 'Impossibile generare l\'attestato di versamento');
    }
  };

  // 🆕 19/07/2026 — Genera la Richiesta di Visita Medico-Sportiva (D.M. 18.2.82)
  // Template USL Umbria 1 pre-compilato con dati atleta + società + firma/timbro
  // digitali del Presidente. Le checkbox "prima affiliazione / rinnovo" restano
  // vuote, l'admin le crocetta a mano sul foglio stampato.
  const generateMedicalVisitRequestPdf = async () => {
    if (!athlete) {
      showAlert('Attenzione', 'Dati atleta non disponibili');
      return;
    }
    try {
      const { downloadMedicalVisitRequest } = await import('../../../src/utils/medicalVisitRequest');
      await downloadMedicalVisitRequest({
        athlete: {
          first_name: (athlete as any).first_name || '',
          last_name: (athlete as any).last_name || '',
          address: (athlete as any).address || '',
          city: (athlete as any).city || '',
          province: (athlete as any).province || '',
          postal_code: (athlete as any).postal_code || '',
          date_of_birth: (athlete as any).date_of_birth || '',
          birth_place: (athlete as any).birth_place || '',
          birth_province: (athlete as any).birth_province || '',
        },
        society: {
          name: societyData?.ragione_sociale || societyData?.society_name || societyData?.name || '',
          address: societyData?.address || societyData?.company_address || '',
          city: societyData?.city || societyData?.company_city || '',
          postal_code: societyData?.postal_code || societyData?.company_zip_code || '',
          province: societyData?.province || societyData?.company_province || '',
          president_name: societyData?.president_name || '',
          stamp_signature: societyData?.stamp_signature || societyData?.stamp_signature_base64 || '',
          region: societyData?.region || '',
        },
      });
    } catch (error) {
      console.error('Error generating medical visit request:', error);
      showAlert('Errore', 'Impossibile generare la richiesta di visita medico-sportiva');
    }
  };

  // Print QR Code function
  const printQRCode = async () => {
    if (!athlete?.qr_code) {
      showAlert('Errore', 'QR Code non disponibile');
      return;
    }
    
    try {
      // Get QR code - handle both data URI and base64
      let qrCodeSrc = athlete.qr_code;
      
      // If it's just base64, add the prefix
      if (!qrCodeSrc.startsWith('data:')) {
        qrCodeSrc = `data:image/png;base64,${qrCodeSrc}`;
      }
      
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>QR Code - ${athlete.full_name}</title>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              body { 
                font-family: Arial, sans-serif; 
                text-align: center; 
                padding: 40px;
                background: white;
              }
              h1 { font-size: 28px; margin-bottom: 10px; color: #333; }
              h2 { font-size: 18px; color: #666; margin-bottom: 30px; }
              .qr-container {
                display: flex;
                flex-direction: column;
                justify-content: center;
                align-items: center;
                margin: 20px auto;
              }
              .qr-image { 
                width: 280px; 
                height: 280px; 
                border: 2px solid #ddd;
                padding: 10px;
                background: white;
              }
              .athlete-code {
                margin-top: 15px;
                font-size: 16px;
                font-weight: bold;
                color: #333;
                background: #f5f5f5;
                padding: 8px 16px;
                border-radius: 4px;
              }
              p { margin-top: 25px; font-size: 14px; color: #666; }
              @media print {
                body { padding: 20px; }
                .qr-image { width: 250px; height: 250px; }
              }
            </style>
          </head>
          <body>
            <h1>${athlete.full_name}</h1>
            <h2>QR Code Atleta</h2>
            <div class="qr-container">
              <img class="qr-image" src="${qrCodeSrc}" alt="QR Code" />
              <div class="athlete-code">Codice: ${(athlete as any).qr_identifier || (athlete as any).athlete_code || athlete.id}</div>
            </div>
            <p>Presentare questo codice all'allenatore per registrare la presenza</p>
          </body>
        </html>
      `;
      
      // On web, open print dialog directly
      if (Platform.OS === 'web') {
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(html);
          printWindow.document.close();
          printWindow.onload = () => {
            printWindow.focus();
            printWindow.print();
          };
        } else {
          showAlert('Errore', 'Popup bloccato. Abilita i popup per stampare.');
        }
      } else {
        // Mobile: use expo-print
        await Print.printAsync({ html });
      }
    } catch (error) {
      console.error('Errore stampa:', error);
      showAlert('Errore', 'Impossibile stampare il QR code. Riprova.');
    }
  };

  // Share QR Code function
  const shareQRCode = async () => {
    if (!athlete?.qr_code) {
      showAlert('Errore', 'QR Code non disponibile');
      return;
    }
    
    try {
      // Get QR code source
      let qrCodeSrc = athlete.qr_code;
      
      // Ensure it's a proper data URI
      if (!qrCodeSrc.startsWith('data:')) {
        qrCodeSrc = `data:image/png;base64,${qrCodeSrc}`;
      }
      
      // On web, generate HTML and download
      if (Platform.OS === 'web') {
        const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>QR Code - ${athlete.full_name}</title>
  <style>
    body { font-family: Arial, sans-serif; text-align: center; padding: 40px; }
    h1 { color: #333; margin-bottom: 10px; }
    h2 { color: #666; font-weight: normal; margin-bottom: 30px; }
    .qr-image { width: 250px; height: 250px; border: 2px solid #007AFF; padding: 10px; border-radius: 10px; }
    .code { margin-top: 15px; font-size: 14px; color: #666; background: #f5f5f5; padding: 8px 16px; border-radius: 4px; display: inline-block; }
    .footer { margin-top: 30px; font-size: 12px; color: #999; }
  </style>
</head>
<body>
  <h1>${athlete.full_name}</h1>
  <h2>QR Code Atleta</h2>
  <img class="qr-image" src="${qrCodeSrc}" alt="QR Code" />
  <div class="code">Codice: ${(athlete as any).athlete_code || athlete.id}</div>
  <p class="footer">Presentare questo codice all'allenatore per registrare la presenza</p>
</body>
</html>`;
        
        // Download HTML file
        const blob = new Blob([htmlContent], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `QRCode_${athlete.full_name.replace(/\s+/g, '_')}.html`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showAlert('Download completato', 'Il file HTML è stato scaricato. Aprilo e condividilo.');
        return;
      }
      
      // Mobile: Check if sharing is available
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) {
        showAlert('Errore', 'La condivisione non è disponibile su questo dispositivo');
        return;
      }
      
      // Save QR code to file and share
      const FileSystem = require('expo-file-system/legacy');
      let base64Data = qrCodeSrc;
      if (base64Data.startsWith('data:')) {
        base64Data = base64Data.split(',')[1];
      }
      
      const fileUri = FileSystem.cacheDirectory + `qr_${athlete.id}.png`;
      await FileSystem.writeAsStringAsync(fileUri, base64Data, {
        encoding: FileSystem.EncodingType.Base64,
      });
      
      await Sharing.shareAsync(fileUri, {
        mimeType: 'image/png',
        dialogTitle: `QR Code - ${athlete.full_name}`,
      });
    } catch (error) {
      console.error('Errore condivisione:', error);
      showAlert('Errore', 'Impossibile condividere il QR code. Riprova.');
    }
  };

  // 🆕 22/02/2026 — Helpers per blocchi "Comunicazione RAS" e "Calcolo per Anno Solare" (stile Pedretti)
  const parseAthleteDate = (dateStr: any): Date | null => {
    if (!dateStr) return null;
    const s = String(dateStr);
    if (s.includes('/')) {
      const [dd, mm, yyyy] = s.split('/');
      return new Date(parseInt(yyyy), parseInt(mm) - 1, parseInt(dd));
    }
    if (s.includes('-')) return new Date(s);
    return null;
  };
  const getAthleteCompensationBreakdown = () => {
    const monthly = Number((athlete as any)?.monthly_compensation || 0);
    const prior = Number((athlete as any)?.other_annual_compensation || 0);
    const monthNames = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
    let monthsInContract = 12;
    let startMonthName = 'Gennaio';
    let endMonthName = 'Dicembre';
    let startYear = new Date().getFullYear();
    let endYear = startYear;
    const start = parseAthleteDate((athlete as any)?.contract_start_date);
    const end = parseAthleteDate((athlete as any)?.contract_end_date);
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      monthsInContract = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
      if (monthsInContract < 1) monthsInContract = 1;
      startMonthName = monthNames[start.getMonth()];
      endMonthName = monthNames[end.getMonth()];
      startYear = start.getFullYear();
      endYear = end.getFullYear();
    }
    const thisClubTotal = monthly * monthsInContract;
    let supplementaryTotal = 0;
    if (start && end && signedReceipts && signedReceipts.length > 0) {
      const cs = start.getMonth();
      const ce = end.getMonth();
      const sy = start.getFullYear();
      const ey = end.getFullYear();
      signedReceipts.forEach((r: any) => {
        const amt = r.amount_gross || r.amount || 0;
        const ry = r.year;
        const rm = (r.month || 1) - 1;
        let isIn = false;
        if (sy === ey) isIn = ry === sy && rm >= cs && rm <= ce;
        else if (ry === sy) isIn = rm >= cs;
        else if (ry === ey) isIn = rm <= ce;
        else if (ry > sy && ry < ey) isIn = true;
        if (isIn && amt > monthly) supplementaryTotal += amt - monthly;
      });
    }
    return { monthly, prior, monthsInContract, startMonthName, endMonthName, startYear, endYear, thisClubTotal, supplementaryTotal, grandTotal: thisClubTotal + supplementaryTotal };
  };
  const getAthleteYearlyBreakdown = () => {
    const monthly = Number((athlete as any)?.monthly_compensation || 0);
    const prior = Number((athlete as any)?.other_annual_compensation || 0);
    const monthNames = ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'];
    const shift = societySettings?.compensation_payment_timing === 'next_month' ? 1 : 0;
    const years: { [year: number]: any } = {};
    const start = parseAthleteDate((athlete as any)?.contract_start_date);
    const end = parseAthleteDate((athlete as any)?.contract_end_date);
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      const sy = start.getFullYear();
      const ey = end.getFullYear();
      const sMonth = start.getMonth() + 1; // 1-12
      const eMonth = end.getMonth() + 1;
      const withinContract = (cy: number, cm: number) => {
        if (cy < sy || (cy === sy && cm < sMonth)) return false;
        if (cy > ey || (cy === ey && cm > eMonth)) return false;
        return true;
      };
      for (let y = sy; y <= ey; y++) {
        // Mesi di COMPETENZA i cui pagamenti cadono nell'anno solare y
        const comp: { cy: number; cm: number }[] = [];
        for (let p = 1; p <= 12; p++) {
          let cy: number, cm: number;
          if (shift === 1) { if (p > 1) { cy = y; cm = p - 1; } else { cy = y - 1; cm = 12; } }
          else { cy = y; cm = p; }
          if (withinContract(cy, cm)) comp.push({ cy, cm });
        }
        if (comp.length === 0) continue;
        const monthsThisYear = comp.length;
        let supplementary = 0;
        comp.forEach(({ cy, cm }) => {
          const r = (signedReceipts || []).find((rr: any) => rr.year === cy && rr.month === cm);
          const amt = r ? (r.amount_gross || r.amount || 0) : 0;
          if (amt > monthly) supplementary += amt - monthly;
        });
        const baseAmount = monthly * monthsThisYear;
        const total = baseAmount + supplementary;
        const priorThis = (y === sy) ? prior : 0;
        const grandTotal = priorThis + total;
        const cms = comp.map(c => c.cm);
        years[y] = {
          months: monthsThisYear,
          startMonth: monthNames[cms[0] - 1],
          endMonth: monthNames[cms[cms.length - 1] - 1],
          baseAmount, supplementary, total,
          priorCompensation: priorThis,
          grandTotal,
          exceedsThreshold5k: grandTotal > 5000,
          exceedsThreshold15k: grandTotal > 15000,
        };
      }
    }
    return years;
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#007AFF" /></View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.replace('/admin')} testID="header-home-btn" style={{ marginLeft: 8 }}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {athlete.qr_code && (
            <TouchableOpacity
              onPress={() => setQrModalVisible(true)}
              style={styles.miniQrButton}
              testID="mini-qr-button"
            >
              <Image
                source={{ uri: athlete.qr_code.startsWith('data:') ? athlete.qr_code : `data:image/png;base64,${athlete.qr_code}` }}
                style={styles.miniQrImage}
                resizeMode="contain"
              />
            </TouchableOpacity>
          )}
          {activeTab === 'dati' && (
            <TouchableOpacity onPress={() => setEditing(!editing)} testID="athlete-edit-toggle">
              <Ionicons name={editing ? "close" : "create"} size={24} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.headerName} numberOfLines={2}>{athlete.full_name}</Text>
        {(() => {
          const a: any = athlete;
          const tids: string[] = (Array.isArray(a.team_ids) && a.team_ids.length > 0)
            ? a.team_ids
            : [a.team_id, a.team_id_2].filter(Boolean);
          let names = allTeams.filter((t) => tids.includes(t.id)).map((t) => t.name);
          if (names.length === 0 && a.team_name) names = [a.team_name];
          return names.length > 0 ? <Text style={styles.headerTeams} numberOfLines={2}>{names.join('  ·  ')}</Text> : null;
        })()}
      </View>

      {/* Tab Selector */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'dafare' && styles.tabActive]}
          onPress={() => setActiveTab('dafare')}
          data-testid="admin-athlete-tab-dafare"
        >
          <Ionicons name="checkbox-outline" size={18} color={activeTab === 'dafare' ? '#007AFF' : '#666'} />
          <Text style={[styles.tabText, activeTab === 'dafare' && styles.tabTextActive]}>Da fare</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'dati' && styles.tabActive]}
          onPress={() => setActiveTab('dati')}
          data-testid="admin-athlete-tab-anagrafica"
        >
          <Ionicons name="person" size={18} color={activeTab === 'dati' ? '#007AFF' : '#666'} />
          <Text style={[styles.tabText, activeTab === 'dati' && styles.tabTextActive]}>Anagrafica</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tab, 
            activeTab === 'pagamenti' && styles.tabActive,
            athleteType === 'compensated' && styles.tabGold,
            athleteType === 'compensated' && activeTab === 'pagamenti' && styles.tabGoldActive
          ]}
          onPress={() => setActiveTab('pagamenti')}
          data-testid="admin-athlete-tab-compensi"
        >
          <Ionicons 
            name={athleteType === 'compensated' ? "trophy" : "card"} 
            size={18} 
            color={activeTab === 'pagamenti' ? (athleteType === 'compensated' ? '#B8860B' : '#007AFF') : '#666'} 
          />
          <Text style={[
            styles.tabText, 
            activeTab === 'pagamenti' && styles.tabTextActive,
            athleteType === 'compensated' && activeTab === 'pagamenti' && styles.tabTextGold
          ]}>
            {athleteType === 'compensated' ? 'Compensi' : 'Pagamenti'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'presenze' && styles.tabActive]}
          onPress={() => setActiveTab('presenze')}
        >
          <Ionicons name="calendar" size={18} color={activeTab === 'presenze' ? '#007AFF' : '#666'} />
          <Text style={[styles.tabText, activeTab === 'presenze' && styles.tabTextActive]}>Presenze</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Withdrawn Banner */}
        {athlete.is_withdrawn && (
          <View style={styles.withdrawnBanner}>
            <Ionicons name="warning" size={24} color="#fff" />
            <View style={styles.withdrawnBannerText}>
              <Text style={styles.withdrawnBannerTitle}>ATLETA RITIRATO</Text>
              {athlete.withdrawn_reason && (
                <Text style={styles.withdrawnBannerSubtitle}>Motivo: {athlete.withdrawn_reason}</Text>
              )}
            </View>
            <TouchableOpacity 
              style={styles.reactivateButton}
              onPress={handleReactivateAthlete}
            >
              <Text style={styles.reactivateButtonText}>Riattiva</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 🆕 01/07/2026 — Banner "Compenso da riconfermare" (post-import stagionale) */}
        {(athlete as any).pro_data_pending_review && (
          <View style={{ margin: 12, padding: 12, backgroundColor: '#FFEBEE', borderLeftWidth: 4, borderLeftColor: '#C62828', borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="warning" size={22} color="#C62828" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: '#C62828', fontSize: 14 }}>
                Compenso da riconfermare per stagione {(athlete as any).pro_data_pending_review_season || ''}
              </Text>
              <Text style={{ color: '#B71C1C', fontSize: 12, marginTop: 2 }}>
                I valori riportati (compenso mensile, pregresso annuale) sono default dalla stagione precedente. Verificali/aggiornali col nuovo contratto o lettera d&apos;incarico, poi conferma.
              </Text>
              {typeof (athlete as any).monthly_compensation_previous_season === 'number' && (
                <Text style={{ color: '#666', fontSize: 11, marginTop: 4 }}>
                  Vecchia stagione: compenso mensile €{Number((athlete as any).monthly_compensation_previous_season || 0).toFixed(2)}
                  {typeof (athlete as any).other_annual_compensation_previous_season === 'number' ? ` • pregresso €${Number((athlete as any).other_annual_compensation_previous_season || 0).toFixed(2)}` : ''}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={async () => {
                try {
                  await api.post(`/seasons/athletes/${athlete.id}/confirm-pro-data`);
                  await loadData();
                } catch (e: any) {
                  Alert.alert('Errore', e?.response?.data?.detail || 'Conferma non riuscita');
                }
              }}
              style={{ backgroundColor: '#2E7D32', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 }}
              data-testid="confirm-pro-data-btn"
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Conferma</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 🆕 04/07/2026 — Banner "Riconferma da controllare" (post-riconferma bulk).
            Mostra squadra precedente e permette all'admin di richiedere all'atleta
            (o al genitore se minore) di firmare privacy + accettare periodo di prova. */}
        {((athlete as any).team_id_previous_season || (athlete as any).privacy_pending_renewal) && (
          <View style={{ margin: 12, padding: 12, backgroundColor: '#F3E5F5', borderLeftWidth: 4, borderLeftColor: '#9C27B0', borderRadius: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Ionicons name="mail-unread" size={22} color="#6A1B9A" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: '#6A1B9A', fontSize: 14 }}>
                  Riconferma da controllare
                </Text>
                <Text style={{ color: '#4A148C', fontSize: 12, marginTop: 2 }}>
                  L&apos;atleta è stato riconfermato dalla stagione precedente. Assegnalo alla nuova squadra e chiedigli di rifirmare la privacy + accettare il periodo di prova.
                </Text>
                {(athlete as any).team_id_previous_season && (
                  <Text style={{ color: '#666', fontSize: 11, marginTop: 4, fontStyle: 'italic' }}>
                    Squadra precedente: {(athlete as any).team_id_previous_season}
                  </Text>
                )}
              </View>
            </View>
            <TouchableOpacity
              onPress={async () => {
                try {
                  await api.post(`/seasons/athletes/${athlete.id}/request-renewal`);
                  Alert.alert('Richiesta inviata', 'L&apos;atleta (o il genitore se minore) vedrà il banner Privacy al prossimo accesso e potrà firmare la privacy + accettare il periodo di prova.');
                  await loadData();
                } catch (e: any) {
                  Alert.alert('Errore', e?.response?.data?.detail || 'Invio richiesta non riuscito');
                }
              }}
              style={{ backgroundColor: '#6A1B9A', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 6, alignItems: 'center' }}
              data-testid="request-renewal-btn"
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>📩 Reinvia richiesta privacy + periodo prova</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 🆕 23/06/2026 — DA FARE TAB (impegni atleta 7 giorni) */}
        {activeTab === 'dafare' && athlete && (
          <>
            <AdminCoachCommitments
              athleteId={athlete.id}
              userId={linkedCoach?.coach_user_id || undefined}
              roleLabel={linkedCoach ? 'atleta + coach' : 'atleta'}
            />
          </>
        )}

        {/* DATI TAB */}
        {activeTab === 'dati' && (
          <>
            {/* 🆕 12/09/2026 — Annulla prova e attiva (vecchi tesserati) — in cima all'Anagrafica */}
            {(athlete.status === 'trial' || athlete.status === 'pending_trial') && (
              <TouchableOpacity
                style={{ backgroundColor: '#2E7D32', borderRadius: 12, padding: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center' }}
                onPress={handleSkipTrialActivate}
                testID="skip-trial-activate-btn-anagrafica"
              >
                <Ionicons name="checkmark-done" size={30} color="#fff" />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#fff' }}>Annulla prova e attiva</Text>
                  <Text style={{ fontSize: 12, color: '#E8F5E9' }}>Per i tesserati confermati: salta la prova. La privacy resta da firmare.</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#fff" />
              </TouchableOpacity>
            )}
            {/* Cronologia Atleta Button */}
            <TouchableOpacity 
              style={{ backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#AF52DE40' }}
              onPress={() => router.push(`/admin/athlete/timeline?id=${athlete.id}`)}
              data-testid="admin-timeline-btn"
            >
              <Ionicons name="time" size={32} color="#AF52DE" />
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#333' }}>Cronologia Atleta</Text>
                <Text style={{ fontSize: 12, color: '#888' }}>Timeline eventi e storia completa</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#999" />
            </TouchableOpacity>

            {/* 🆕 14/08/2026 — Documenti Firmati (leggibili direttamente in Anagrafica) */}
            <View style={{ backgroundColor: '#fff', borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#34C75940', overflow: 'hidden' }}>
              <TouchableOpacity
                style={{ padding: 14, flexDirection: 'row', alignItems: 'center' }}
                onPress={() => setDocsExpanded((v) => !v)}
                testID="admin-signed-docs-toggle"
              >
                <Ionicons name="document-text" size={30} color="#34C759" />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#333' }}>Documenti Firmati</Text>
                  <Text style={{ fontSize: 12, color: '#888' }}>
                    {signedDocuments.length === 0 ? 'Nessun documento firmato' : `${signedDocuments.length} document${signedDocuments.length === 1 ? 'o' : 'i'} · tocca per ${docsExpanded ? 'chiudere' : 'vedere'}`}
                  </Text>
                </View>
                <Ionicons name={docsExpanded ? 'chevron-up' : 'chevron-down'} size={20} color="#999" />
              </TouchableOpacity>

              {docsExpanded && signedDocuments.length > 0 && (
                <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                  {signedDocuments.map((doc: any, index: number) => {
                    const dt = doc.document_type || '';
                    const color = dt === 'privacy_consent' ? '#4CAF50' :
                      dt.includes('compensation') ? '#007AFF' :
                      dt.includes('5000') ? '#FF9800' :
                      dt.includes('15000') ? '#8E44AD' :
                      dt.includes('trial') ? '#FF3B30' : '#007AFF';
                    const icon = dt === 'privacy_consent' ? 'shield-checkmark' :
                      dt.includes('compensation') ? 'receipt' :
                      dt.includes('5000') ? 'alert-circle' :
                      dt.includes('15000') ? 'warning' :
                      dt.includes('trial') ? 'walk' : 'document-text';
                    return (
                      <TouchableOpacity
                        key={doc.id || index}
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 10, backgroundColor: '#fafafa', borderRadius: 8, marginTop: 8, borderLeftWidth: 3, borderLeftColor: color }}
                        onPress={() => viewSignedDocument(doc)}
                        testID={`admin-signed-doc-${doc.id || index}`}
                      >
                        <Ionicons name={icon as any} size={22} color={color} />
                        <View style={{ marginLeft: 12, flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: '500', color: '#333' }} numberOfLines={2}>
                            {doc.document_title || doc.title || 'Documento'}
                          </Text>
                          <Text style={{ fontSize: 12, color: '#666', marginTop: 3 }}>
                            {(doc.signed_at || doc.created_at) ? new Date(doc.signed_at || doc.created_at).toLocaleDateString('it-IT') : 'Firmato'}
                          </Text>
                        </View>
                        <Ionicons name="eye-outline" size={22} color={color} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>


            {/* 🆕 22/02/2026 — Status Alerts (Email non verificata / Cosa manca) in card dedicata in cima */}
            {(athlete.status === 'pending_email' || (!!(athlete as any).pending_reason && athlete.status !== 'active')) && (
              <View style={styles.card}>
                {/* Box "Forza verifica email" - solo per atleti pending_email */}
                {athlete.status === 'pending_email' && (
                  <View style={{ marginBottom: (athlete as any).pending_reason ? 12 : 0 }}>
                    <View style={{ backgroundColor: '#FFF3E0', borderRadius: 10, padding: 14, borderLeftWidth: 3, borderLeftColor: '#FF9800' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', marginBottom: 4 }}>Email non verificata</Text>
                      <Text style={{ fontSize: 13, color: '#666', marginBottom: 10 }}>
                        L'atleta non ha cliccato il link di verifica nella mail. Puoi forzare la verifica come Admin se sai che l'email è valida (utile per test o per utenti che hanno problemi a ricevere la mail).
                      </Text>
                      <TouchableOpacity
                        onPress={async () => {
                          try {
                            const resp = await api.post(`/admin/users/${athlete.id}/force-verify-email`);
                            Alert.alert('Successo', resp.data?.message || 'Email verificata forzatamente');
                            loadAthleteData();
                          } catch (e: any) {
                            Alert.alert('Errore', e?.response?.data?.detail || 'Operazione non riuscita');
                          }
                        }}
                        style={{ backgroundColor: '#FF9800', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                        data-testid="admin-force-verify-email-btn"
                      >
                        <Ionicons name="checkmark-circle" size={18} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Forza verifica email</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* 🐛 28/08/2026 — Banner "cosa manca" GUIDATO DAI DATI (backend pending_reason),
                    non dallo status: due atlete nello stesso stato documentale mostrano ora lo
                    stesso messaggio (es. "manca la data di emissione del certificato medico"),
                    a prescindere dallo status enum (pending_certificate vs pending_trial). */}
                {!!(athlete as any).pending_reason && athlete.status !== 'active' && (
                  <View style={{ backgroundColor: '#FFF3E0', borderRadius: 10, padding: 14, borderLeftWidth: 3, borderLeftColor: '#FF9800' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', marginBottom: 4 }}>Cosa manca per l&apos;attivazione</Text>
                    <Text style={{ fontSize: 13, color: '#666' }}>{String((athlete as any).pending_reason).replace(/^In attesa:\s*/i, '')}</Text>
                  </View>
                )}
              </View>
            )}

            {/* 🆕 22/02/2026 — Certificato Medico spostato in cima (ex-posizione di Dati Tecnici) */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Certificato Medico</Text>
              {certificate ? (
                <View>
                  {(() => {
                    const expiryDate = new Date(certificate.expiry_date);
                    const today = new Date();
                    const daysLeft = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                    const isExpired = daysLeft < 0;
                    const isExpiringSoon = daysLeft >= 0 && daysLeft <= 30;
                    const statusColor = isExpired ? '#FF3B30' : isExpiringSoon ? '#FF9500' : '#34C759';
                    const statusBg = isExpired ? '#FFF0F0' : isExpiringSoon ? '#FFF8E1' : '#E8F5E9';
                    const statusText = isExpired ? 'SCADUTO' : isExpiringSoon ? `Scade tra ${daysLeft} giorni` : 'In corso di validità';
                    return (
                      <View style={{ backgroundColor: statusBg, padding: 12, borderRadius: 10, borderLeftWidth: 4, borderLeftColor: statusColor }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Ionicons name={isExpired ? 'close-circle' : isExpiringSoon ? 'alert-circle' : 'checkmark-circle'} size={22} color={statusColor} />
                          <Text style={{ fontSize: 16, fontWeight: '700', color: statusColor }}>
                            Scadenza: {formatDate(certificate.expiry_date)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12, color: statusColor, fontWeight: '600', marginTop: 4, paddingLeft: 30 }}>
                          {statusText}
                        </Text>
                      </View>
                    );
                  })()}
                  {athlete?.medical_certificate_date && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, paddingLeft: 4 }}>
                      <Ionicons name="document-text-outline" size={18} color="#666" />
                      <Text style={{ marginLeft: 8, fontSize: 13, color: '#333' }}>
                        Data emissione: <Text style={{ fontWeight: '600' }}>{formatDate(athlete.medical_certificate_date)}</Text>
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, paddingLeft: 4 }}>
                    <Ionicons
                      name={athlete?.medical_certificate_verified ? 'shield-checkmark' : 'shield-outline'}
                      size={18}
                      color={athlete?.medical_certificate_verified ? '#4CAF50' : '#FF9500'}
                    />
                    <Text style={{ marginLeft: 8, fontSize: 13, color: athlete?.medical_certificate_verified ? '#4CAF50' : '#FF9500', fontWeight: '600' }}>
                      {athlete?.medical_certificate_verified ? 'Verificato dall\'admin' : 'Non ancora verificato dall\'admin'}
                    </Text>
                  </View>
                  {/* Metadati tracciabilità */}
                  {athlete?.medical_certificate_updated_by_name && (
                    <View style={{ marginTop: 8, paddingLeft: 4 }}>
                      <Text style={{ fontSize: 11, color: '#999' }}>
                        Inserito da: {athlete.medical_certificate_inserted_by_name || athlete.medical_certificate_updated_by_name}
                        {athlete.medical_certificate_inserted_at ? ` il ${formatDate(athlete.medical_certificate_inserted_at)}` : ''}
                      </Text>
                      {athlete.medical_certificate_verified_by_name && (
                        <Text style={{ fontSize: 11, color: '#999', marginTop: 2 }}>
                          Verificato da: {athlete.medical_certificate_verified_by_name}
                          {athlete.medical_certificate_verified_at ? ` il ${formatDate(athlete.medical_certificate_verified_at)}` : ''}
                        </Text>
                      )}
                      {athlete.medical_certificate_updated_by_name !== athlete.medical_certificate_inserted_by_name && (
                        <Text style={{ fontSize: 11, color: '#999', marginTop: 2 }}>
                          Ultimo aggiornamento: {athlete.medical_certificate_updated_by_name}
                          {athlete.medical_certificate_updated_at ? ` il ${formatDate(athlete.medical_certificate_updated_at)}` : ''}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.warningBox}>
                  <Ionicons name="warning" size={20} color="#FF9500" />
                  <Text style={styles.warningText}>Nessun certificato</Text>
                </View>
              )}
              {/* Admin: sempre visibile - Modifica date + Verifica (font ridotto 20/07/2026) */}
              <TouchableOpacity
                style={{
                  backgroundColor: '#EDE7F6', borderRadius: 8, padding: 8, marginTop: 10,
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                  borderWidth: 1, borderColor: '#CE93D8',
                }}
                onPress={() => setCertModalVisible(true)}
              >
                <Ionicons name={certificate ? "create-outline" : "calendar-outline"} size={15} color="#7B1FA2" />
                <Text style={{ fontSize: 12, fontWeight: '600', color: '#7B1FA2' }}>
                  {certificate ? 'Modifica date certificato' : 'Inserisci dati certificato'}
                </Text>
              </TouchableOpacity>
              {certificate && (
                <TouchableOpacity
                  style={{
                    backgroundColor: athlete?.medical_certificate_verified ? '#E8F5E9' : '#FFF8E1',
                    borderRadius: 8, padding: 8, marginTop: 6,
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                    borderWidth: 1, borderColor: athlete?.medical_certificate_verified ? '#66BB6A' : '#FFB74D',
                  }}
                  onPress={handleVerifyCertificate}
                >
                  <Ionicons name={athlete?.medical_certificate_verified ? "shield-checkmark" : "shield-outline"} size={15} color={athlete?.medical_certificate_verified ? '#2E7D32' : '#E65100'} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: athlete?.medical_certificate_verified ? '#2E7D32' : '#E65100' }}>
                    {athlete?.medical_certificate_verified ? 'Certificato verificato ✓' : 'Segna come verificato'}
                  </Text>
                </TouchableOpacity>
              )}
              {/* 🆕 06/2026 — Copia ORIGINALE cartacea ricevuta (requisito FIPAV). Indipendente
                  dalla convalida (che può avvenire su foto anticipata dal genitore).
                  🐛 06/2026 — Condizione resa robusta: mostra il pulsante se il certificato
                  esiste da QUALSIASI fonte (documento separato OPPURE campi sull'atleta), così
                  non manca mai quando è presente "Certificato verificato". */}
              {(certificate || athlete?.medical_certificate_expiry) && (
                <>
                  <TouchableOpacity
                    testID="cert-original-toggle"
                    style={{
                      backgroundColor: athlete?.medical_certificate_original_received ? '#E3F2FD' : '#FFF3E0',
                      borderRadius: 8, padding: 8, marginTop: 6,
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                      borderWidth: 1, borderColor: athlete?.medical_certificate_original_received ? '#42A5F5' : '#FFB74D',
                    }}
                    onPress={handleToggleOriginal}
                  >
                    <Ionicons name={athlete?.medical_certificate_original_received ? "document-attach" : "document-attach-outline"} size={15} color={athlete?.medical_certificate_original_received ? '#1565C0' : '#E65100'} />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: athlete?.medical_certificate_original_received ? '#1565C0' : '#E65100' }}>
                      {athlete?.medical_certificate_original_received ? 'Copia originale ricevuta ✓' : 'Copia originale NON ricevuta'}
                    </Text>
                  </TouchableOpacity>
                  {!athlete?.medical_certificate_original_received && (
                    <Text style={{ fontSize: 10, color: '#888', textAlign: 'center', marginTop: 4, fontStyle: 'italic' }}>
                      Tocca per confermare di avere in sede la copia originale cartacea (obbligo FIPAV)
                    </Text>
                  )}
                  {athlete?.medical_certificate_original_received && athlete?.medical_certificate_original_received_by_name && (
                    <Text style={{ fontSize: 10, color: '#888', textAlign: 'center', marginTop: 4 }}>
                      Registrata da {athlete.medical_certificate_original_received_by_name}
                      {athlete.medical_certificate_original_received_at ? ` il ${formatDate(athlete.medical_certificate_original_received_at)}` : ''}
                    </Text>
                  )}
                </>
              )}
              {/* 🆕 20/07/2026 — Richiesta Visita Medico-Sportiva integrata nella card certificato */}
              {/* 🐛 27/07/2026 — Nascosta per atleti 18+ (adulti): non serve il modulo ASL per minori */}
              {(() => {
                const dob = (athlete as any)?.date_of_birth;
                if (!dob) return null;
                const d = new Date(dob);
                if (isNaN(d.getTime())) return null;
                const now = new Date();
                let age = now.getFullYear() - d.getFullYear();
                const m = now.getMonth() - d.getMonth();
                if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
                if (age >= 18) return null;
                return (
                  <>
                    <TouchableOpacity
                      style={{
                        backgroundColor: '#E0F2F1', borderRadius: 8, padding: 10, marginTop: 10,
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                        borderWidth: 1, borderColor: '#4DB6AC',
                      }}
                      onPress={generateMedicalVisitRequestPdf}
                      testID="medical-visit-request-btn-inline"
                    >
                      <Ionicons name="document-text-outline" size={16} color="#00695C" />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#00695C' }}>
                        📄 Richiesta Visita Medico-Sportiva
                      </Text>
                    </TouchableOpacity>
                    <Text style={{ fontSize: 10, color: '#888', textAlign: 'center', marginTop: 4, fontStyle: 'italic' }}>
                      Modulo D.M. 18.2.82 (USL Umbria 1) pre-compilato con firma e timbro del Presidente
                    </Text>
                  </>
                );
              })()}
            </View>

            {/* 🗑️ 22/02/2026 — Card Squadra spostata nel tab Presenze */}
            {/* 🔀 20/07/2026 — Card Tesseramento spostata DOPO Anagrafica */}

            {/* Anagrafica */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>👤 Anagrafica</Text>
              {editing ? (
                <>
                  <Text style={styles.inputLabel}>Cognome</Text>
                  <TextInput
                    style={styles.input}
                    value={editData.last_name}
                    onChangeText={(t) => setEditData({...editData, last_name: t.toUpperCase()})}
                    autoCapitalize="characters"
                  />
                  <Text style={styles.inputLabel}>Nome</Text>
                  <TextInput
                    style={styles.input}
                    value={editData.first_name}
                    onChangeText={(t) => setEditData({...editData, first_name: t.toUpperCase()})}
                    autoCapitalize="characters"
                  />
                  <Text style={styles.inputLabel}>Data di Nascita (GG/MM/AAAA)</Text>
                  <TextInput
                    style={styles.input}
                    value={editData.date_of_birth}
                    onChangeText={(t) => setEditData({...editData, date_of_birth: formatDateInputAuto(t)})}
                    placeholder="01/01/2010"
                    placeholderTextColor="#999"
                    keyboardType="number-pad"
                    maxLength={10}
                  />
                  <Text style={styles.inputLabel}>Stato di Nascita</Text>
                  <View style={styles.pickerContainer}>
                    <Picker
                      selectedValue={editData.country_of_birth || DEFAULT_COUNTRY}
                      onValueChange={(value) => {
                        const updates: any = { country_of_birth: value };
                        if (value !== 'Italia' && value !== 'ITALIA') {
                          updates.birth_place = '';
                          updates.place_of_birth = '';
                          updates.birth_province = '';
                          updates.province_of_birth = '';
                        }
                        setEditData({...editData, ...updates});
                      }}
                      style={styles.picker}
                    >
                      {COUNTRIES.map((country) => (
                        <Picker.Item key={country} label={country} value={country} />
                      ))}
                    </Picker>
                  </View>
                  {(!editData.country_of_birth || editData.country_of_birth === 'Italia' || editData.country_of_birth === 'ITALIA') && (
                  <View style={styles.row}>
                    <View style={styles.flex2}>
                      <Text style={styles.inputLabel}>Luogo di nascita</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.birth_place}
                        onChangeText={(t) => setEditData({...editData, birth_place: t.toUpperCase()})}
                        autoCapitalize="characters"
                      />
                    </View>
                    <View style={styles.flex1}>
                      <Text style={styles.inputLabel}>Prov. (2 lett.)</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.birth_province}
                        onChangeText={(t) => setEditData({...editData, birth_province: t.toUpperCase().slice(0, 2)})}
                        maxLength={2}
                        autoCapitalize="characters"
                        placeholder="PG"
                        placeholderTextColor="#999"
                      />
                    </View>
                  </View>
                  )}
                  <Text style={styles.inputLabel}>Codice Fiscale</Text>
                  {/* Gender selection */}
                  <Text style={styles.inputLabel}>Sesso</Text>
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                    {Platform.OS === 'web' ? (
                      <>
                        <div
                          onClick={() => setEditData({...editData, gender: 'M'})}
                          style={{ flex: 1, paddingTop: 10, paddingBottom: 10, borderRadius: 8, textAlign: 'center', cursor: 'pointer', backgroundColor: editData.gender === 'M' ? '#1565C0' : '#f0f0f0', color: editData.gender === 'M' ? '#fff' : '#333', fontWeight: 700, fontSize: 15, border: 'none' } as any}
                        >M</div>
                        <div
                          onClick={() => setEditData({...editData, gender: 'F'})}
                          style={{ flex: 1, paddingTop: 10, paddingBottom: 10, borderRadius: 8, textAlign: 'center', cursor: 'pointer', backgroundColor: editData.gender === 'F' ? '#E91E63' : '#f0f0f0', color: editData.gender === 'F' ? '#fff' : '#333', fontWeight: 700, fontSize: 15, border: 'none' } as any}
                        >F</div>
                      </>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={{ flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center', backgroundColor: editData.gender === 'M' ? '#1565C0' : '#f0f0f0' }}
                          onPress={() => setEditData({...editData, gender: 'M'})}
                        >
                          <Text style={{ color: editData.gender === 'M' ? '#fff' : '#333', fontWeight: '700', fontSize: 15 }}>M</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{ flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center', backgroundColor: editData.gender === 'F' ? '#E91E63' : '#f0f0f0' }}
                          onPress={() => setEditData({...editData, gender: 'F'})}
                        >
                          <Text style={{ color: editData.gender === 'F' ? '#fff' : '#333', fontWeight: '700', fontSize: 15 }}>F</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginRight: 8 }]}
                      value={editData.fiscal_code}
                      onChangeText={(t) => setEditData({...editData, fiscal_code: t.toUpperCase()})}
                      autoCapitalize="characters"
                      maxLength={16}
                    />
                    {Platform.OS === 'web' ? (
                      <div
                        onClick={() => {
                          try {
                            const dob = editData.date_of_birth;
                            const isEstero = editData.country_of_birth && editData.country_of_birth !== 'Italia' && editData.country_of_birth !== 'ITALIA';
                            
                            if (!dob || !editData.last_name || !editData.first_name || !editData.gender) {
                              alert('Per calcolare il CF servono: Cognome, Nome, Data di Nascita e Sesso');
                              return;
                            }
                            if (!isEstero && !editData.place_of_birth && !editData.birth_place) {
                              alert('Compila il Luogo di Nascita per calcolare il CF');
                              return;
                            }
                            
                            let day, month, year;
                            if (dob.includes('/')) {
                              const parts = dob.split('/');
                              day = parseInt(parts[0]);
                              month = parseInt(parts[1]);
                              year = parseInt(parts[2]);
                            } else if (dob.includes('-')) {
                              const parts = dob.split('-');
                              year = parseInt(parts[0]);
                              month = parseInt(parts[1]);
                              day = parseInt(parts[2]);
                            } else {
                              const d = new Date(dob);
                              day = d.getDate();
                              month = d.getMonth() + 1;
                              year = d.getFullYear();
                            }
                            
                            const birthplaceValue = isEstero 
                              ? editData.country_of_birth.toUpperCase() 
                              : (editData.birth_place || editData.place_of_birth || '').toUpperCase();
                            const cf = new CodiceFiscale({
                              name: editData.first_name.toUpperCase(),
                              surname: editData.last_name.toUpperCase(),
                              gender: editData.gender as 'M' | 'F',
                              day: day,
                              month: month,
                              year: year,
                              birthplace: birthplaceValue,
                              birthplaceProvincia: isEstero ? 'EE' : (editData.birth_province?.toUpperCase() || editData.province_of_birth?.toUpperCase() || ''),
                            });
                            
                            setEditData({...editData, fiscal_code: cf.toString()});
                            alert('Codice Fiscale calcolato!');
                          } catch (error: any) {
                            console.error('CF calculation error:', error);
                            alert('Impossibile calcolare il CF. Verifica i dati inseriti.');
                          }
                        }}
                        style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#4CAF50', paddingLeft: 14, paddingRight: 14, paddingTop: 10, paddingBottom: 10, borderRadius: 8, cursor: 'pointer' } as any}
                        data-testid="calculate-cf-btn"
                      >
                        <Ionicons name="calculator" size={18} color="#fff" />
                        <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Calcola</Text>
                      </div>
                    ) : (
                    <TouchableOpacity
                      style={{
                        backgroundColor: '#4CAF50',
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 8,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                      onPress={() => {
                        try {
                          const dob = editData.date_of_birth;
                          const isEstero = editData.country_of_birth && editData.country_of_birth !== 'Italia' && editData.country_of_birth !== 'ITALIA';
                          
                          if (!dob || !editData.last_name || !editData.first_name || !editData.gender) {
                            Alert.alert('Dati Mancanti', 'Per calcolare il CF servono: Cognome, Nome, Data di Nascita e Sesso');
                            return;
                          }
                          if (!isEstero && !editData.place_of_birth && !editData.birth_place) {
                            Alert.alert('Dati Mancanti', 'Compila il Luogo di Nascita per calcolare il CF');
                            return;
                          }
                          
                          let day, month, year;
                          if (dob.includes('/')) {
                            const parts = dob.split('/');
                            day = parseInt(parts[0]);
                            month = parseInt(parts[1]);
                            year = parseInt(parts[2]);
                          } else if (dob.includes('-')) {
                            const parts = dob.split('-');
                            year = parseInt(parts[0]);
                            month = parseInt(parts[1]);
                            day = parseInt(parts[2]);
                          } else {
                            const d = new Date(dob);
                            day = d.getDate();
                            month = d.getMonth() + 1;
                            year = d.getFullYear();
                          }
                          
                          const birthplaceValue = isEstero 
                            ? editData.country_of_birth.toUpperCase() 
                            : (editData.birth_place || editData.place_of_birth || '').toUpperCase();
                          const cf = new CodiceFiscale({
                            name: editData.first_name.toUpperCase(),
                            surname: editData.last_name.toUpperCase(),
                            gender: editData.gender as 'M' | 'F',
                            day: day,
                            month: month,
                            year: year,
                            birthplace: birthplaceValue,
                            birthplaceProvincia: isEstero ? 'EE' : (editData.birth_province?.toUpperCase() || editData.province_of_birth?.toUpperCase() || ''),
                          });
                          
                          setEditData({...editData, fiscal_code: cf.toString()});
                          Alert.alert('Successo', 'Codice Fiscale calcolato!');
                        } catch (error: any) {
                          console.error('CF calculation error:', error);
                          Alert.alert('Errore', 'Impossibile calcolare il CF. Verifica i dati inseriti.');
                        }
                      }}
                    >
                      <Ionicons name="calculator" size={18} color="#fff" />
                      <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Calcola</Text>
                    </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.inputLabel}>Email</Text>
                  <TextInput
                    style={styles.input}
                    testID="admin-edit-email-input"
                    value={editData.email}
                    onChangeText={(t) => setEditData({...editData, email: t.toLowerCase()})}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <Text style={styles.inputLabel}>Tel. Atleta</Text>
                  <TextInput
                    style={styles.input}
                    testID="admin-edit-phone-athlete-input"
                    value={editData.phone_athlete}
                    onChangeText={(t) => setEditData({...editData, phone_athlete: t})}
                    keyboardType="phone-pad"
                  />
                  <Text style={styles.inputLabel}>Tel. Madre</Text>
                  <TextInput
                    style={styles.input}
                    testID="admin-edit-phone-mother-input"
                    value={editData.phone_mother}
                    onChangeText={(t) => setEditData({...editData, phone_mother: t})}
                    keyboardType="phone-pad"
                  />
                  <Text style={styles.inputLabel}>Tel. Padre</Text>
                  <TextInput
                    style={styles.input}
                    testID="admin-edit-phone-father-input"
                    value={editData.phone_father}
                    onChangeText={(t) => setEditData({...editData, phone_father: t})}
                    keyboardType="phone-pad"
                  />
                  {!athlete?.parents_detached && (
                    <>
                      <Text style={styles.inputLabel}>Email Secondo Genitore</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.second_parent_email}
                        onChangeText={(t) => setEditData({...editData, second_parent_email: t.toLowerCase()})}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        placeholder="email@esempio.com"
                        placeholderTextColor="#999"
                      />
                      <Text style={styles.inputHint}>👨‍👩‍👧 Se il secondo genitore si registra con questa email, vedrà automaticamente questo atleta</Text>
                    </>
                  )}
                  <Text style={styles.inputLabel}>Indirizzo</Text>
                  <TextInput
                    style={styles.input}
                    testID="admin-edit-address-input"
                    value={editData.address}
                    onChangeText={(t) => setEditData({...editData, address: t})}
                  />
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inputLabel}>CAP</Text>
                      <TextInput
                        style={styles.input}
                        testID="admin-edit-postal-code-input"
                        value={editData.postal_code}
                        onChangeText={(t) => setEditData({...editData, postal_code: t})}
                        keyboardType="number-pad"
                        maxLength={5}
                      />
                    </View>
                    <View style={{ flex: 3 }}>
                      <Text style={styles.inputLabel}>Città</Text>
                      <TextInput
                        style={styles.input}
                        testID="admin-edit-city-input"
                        value={editData.city}
                        onChangeText={(t) => setEditData({...editData, city: t.toUpperCase()})}
                        autoCapitalize="characters"
                      />
                    </View>
                  </View>
                  <Text style={styles.inputLabel}>Provincia (2 lettere)</Text>
                  <TextInput
                    style={[styles.input, { maxWidth: 120 }]}
                    testID="admin-edit-province-input"
                    value={editData.province}
                    onChangeText={(t) => setEditData({...editData, province: t.toUpperCase().slice(0, 2)})}
                    maxLength={2}
                    autoCapitalize="characters"
                    placeholder="PG"
                    placeholderTextColor="#999"
                  />
                </>
              ) : (
                <>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Cognome</Text>
                    <Text style={styles.value}>{(editData.last_name || '-').toUpperCase()}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Nome</Text>
                    <Text style={styles.value}>{(editData.first_name || '-').toUpperCase()}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Data di nascita</Text>
                    <Text style={styles.value}>{athlete.date_of_birth ? formatDate(athlete.date_of_birth) : '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Stato di nascita</Text>
                    <Text style={styles.value}>{athlete.country_of_birth || 'Italia'}</Text>
                  </View>
                  {(!athlete.country_of_birth || athlete.country_of_birth === 'Italia' || athlete.country_of_birth === 'ITALIA') && (
                  <>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Luogo di nascita</Text>
                    <Text style={styles.value}>{athlete.birth_place || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Prov.</Text>
                    <Text style={styles.value}>{athlete.birth_province || '-'}</Text>
                  </View>
                  </>
                  )}
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Cod. Fiscale</Text>
                    <Text style={[styles.value, styles.valueSmall]}>{athlete.fiscal_code || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Email</Text>
                    <Text style={styles.value}>{athlete.email || '-'}</Text>
                  </View>
                  <View style={{ marginTop: 4, marginBottom: 8 }}>
                    <ChangeEmailButton
                      userId={athlete.id}
                      userName={athlete.full_name}
                      currentEmail={athlete.email}
                      onSuccess={(newEmail) => setAthlete({ ...athlete, email: newEmail })}
                    />
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Tel. Atleta</Text>
                    <View style={styles.phoneValueRow}>
                      <Text style={styles.value}>{athlete.phone_athlete || '-'}</Text>
                      {!!athlete.phone_athlete && (
                        <TouchableOpacity
                          testID="wa-athlete"
                          style={styles.waBtn}
                          onPress={() => openWhatsAppContact(athlete.phone_athlete)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Tel. Madre</Text>
                    <View style={styles.phoneValueRow}>
                      <Text style={styles.value}>{athlete.phone_mother || '-'}</Text>
                      {!!athlete.phone_mother && (
                        <TouchableOpacity
                          testID="wa-mother"
                          style={styles.waBtn}
                          onPress={() => openWhatsAppContact(athlete.phone_mother)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Tel. Padre</Text>
                    <View style={styles.phoneValueRow}>
                      <Text style={styles.value}>{athlete.phone_father || '-'}</Text>
                      {!!athlete.phone_father && (
                        <TouchableOpacity
                          testID="wa-father"
                          style={styles.waBtn}
                          onPress={() => openWhatsAppContact(athlete.phone_father)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  {/* 🔐 09/08/2026 — Il banner viola "Sono io il genitore" è stato
                      spostato in fondo alla scheda (pulsante discreto) perché troppo
                      invasivo su ogni profilo atleta per lo staff. Vedi sezione
                      "Collegamento genitore" prima del pulsante Elimina. */}
                  {!athlete.parents_detached && (
                    <View style={styles.infoRow}>
                      <Text style={styles.label}>Email 2° Genitore</Text>
                      <Text style={styles.value}>{(athlete as any).second_parent_email || '-'}</Text>
                    </View>
                  )}
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Indirizzo</Text>
                    <Text style={styles.value}>{athlete.address || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>CAP</Text>
                    <Text style={styles.value}>{athlete.postal_code || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Città</Text>
                    <Text style={styles.value}>{athlete.city || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Provincia</Text>
                    <Text style={styles.value}>{athlete.province || '-'}</Text>
                  </View>
                </>
              )}
              {!athlete.is_minor && (
                <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: '#EEE', paddingTop: 10 }}>
                  <TitoloStudioField
                    editing={editing}
                    showStudentOption
                    value={editData.titolo_studio}
                    detail={editData.titolo_studio_dettaglio}
                    onChange={(v, d) => setEditData({ ...editData, titolo_studio: v, titolo_studio_dettaglio: d })}
                  />
                </View>
              )}
            </View>

            {/* 🆕 21/08/2026 — Dati Bancari (sola lettura). Utile per atleti 18+ PRO/compensati.
                I dati sono salvati sul record atleta e sincronizzati sul record Coach (doppio incarico).
                🐛 24/09/2026 — Per le atlete 18+ PRO la sezione veniva NASCOSTA quando l'IBAN
                non era ancora stato inserito: ora, come per i coach, resta sempre visibile per gli
                atleti compensati (mostra "-" finché l'atleta non compila i dati nel proprio profilo). */}
            {(() => {
              const a: any = athlete;
              const holder = a.iban_holder || a.account_holder
                || [a.iban_holder_last_name, a.iban_holder_first_name].filter(Boolean).join(' ').trim()
                || '';
              const iban = a.iban || '';
              const bank = a.bank_name || '';
              const isCompensated = (a.athlete_type === 'compensated') || athleteType === 'compensated';
              // Atleti QUOTA senza dati bancari → sezione nascosta (non ricevono compensi).
              // Atleti PRO/compensati → sezione sempre visibile.
              if (!isCompensated && !iban && !holder && !bank) return null;
              return (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>🏦 Dati Bancari</Text>
                  {isCompensated && (
                    <Text style={{ fontSize: 12, color: '#888', fontStyle: 'italic', marginBottom: 8 }}>* Dati inseriti dall'atleta nel proprio profilo (necessari per i compensi)</Text>
                  )}
                  {(iban || holder || bank) ? (
                    <>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>IBAN</Text>
                        <Text style={[styles.value, styles.valueSmall]}>{iban || '-'}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Intestatario</Text>
                        <Text style={styles.value}>{holder ? String(holder).toUpperCase() : '-'}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Banca</Text>
                        <Text style={styles.value}>{bank || '-'}</Text>
                      </View>
                    </>
                  ) : (
                    <Text style={{ color: '#E65100', fontSize: 13, backgroundColor: '#FFF3E0', padding: 10, borderRadius: 8 }}>
                      ⚠️ Dati bancari non ancora inseriti dall&apos;atleta
                    </Text>
                  )}
                </View>
              );
            })()}


            {/* 🔀 20/07/2026 — Tesseramento spostato QUI, subito dopo Anagrafica */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>🏅 Tesseramento</Text>
              {editing ? (
                <>
                  <Text style={styles.inputLabel}>Codice Federale</Text>
                  <TextInput
                    style={styles.input}
                    value={editData.federal_code}
                    onChangeText={(t) => setEditData({...editData, federal_code: t.toUpperCase()})}
                    placeholder="Inserisci codice federale"
                    placeholderTextColor="#999"
                    autoCapitalize="characters"
                  />
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>Tesserato</Text>
                    <Switch
                      value={editData.is_registered}
                      onValueChange={(v) => setEditData({...editData, is_registered: v})}
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Codice Federale</Text>
                    <Text style={styles.valueCode}>{athlete.federal_code || '-'}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.label}>Tesserato</Text>
                    <View style={[styles.badge, athlete.is_registered ? styles.badgeGreen : styles.badgeRed]}>
                      <Text style={styles.badgeText}>{athlete.is_registered ? 'SÌ' : 'NO'}</Text>
                    </View>
                  </View>
                </>
              )}
            </View>

            {/* 🆕 22/02/2026 — Dati Tecnici spostato in fondo (ex-posizione di Certificato Medico) */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Dati Tecnici</Text>
              {editing ? (
                <>
                  <Text style={styles.inputLabel}>Ruolo</Text>
                  {availableRoles.length > 0 ? (
                    <View style={styles.roleSelector}>
                      {availableRoles.map((role) => (
                        <TouchableOpacity
                          key={role}
                          style={[
                            styles.roleOption,
                            editData.athlete_role === role && styles.roleOptionSelected
                          ]}
                          onPress={() => setEditData({...editData, athlete_role: editData.athlete_role === role ? '' : role})}
                        >
                          <Text style={[
                            styles.roleOptionText,
                            editData.athlete_role === role && styles.roleOptionTextSelected
                          ]}>{role}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : (
                    <TextInput
                      style={styles.input}
                      value={editData.athlete_role}
                      onChangeText={(t) => setEditData({...editData, athlete_role: t})}
                      placeholder="Es. Palleggiatore, Schiacciatore..."
                      placeholderTextColor="#999"
                    />
                  )}
                  <View style={styles.liberoRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inputLabel}>N° maglia</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.jersey_number}
                        onChangeText={(t) => setEditData({...editData, jersey_number: t.replace(/\D/g, '')})}
                        placeholder="Es. 10"
                        placeholderTextColor="#999"
                        keyboardType="numeric"
                        maxLength={3}
                      />
                    </View>
                    <View style={{ flex: 1.5 }}>
                      <Text style={styles.inputLabel}>Libero</Text>
                      <View style={styles.liberoChipsRow}>
                        {['L', 'L1', 'L2'].map((opt) => (
                          <TouchableOpacity
                            key={opt}
                            style={[styles.liberoChipBtn, editData.libero === opt && styles.liberoChipBtnActive]}
                            onPress={() => setEditData({ ...editData, libero: editData.libero === opt ? '' : opt })}
                          >
                            <Text style={[styles.liberoChipBtnText, editData.libero === opt && styles.liberoChipBtnTextActive]}>{opt}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>
                  <Text style={styles.liberoHintText}>L = libero. Con due liberi usa L1 (primo) e L2 (secondo). Compare in convocazione.</Text>
                  <View style={styles.rowInputsThree}>
                    <View style={styles.thirdInput}>
                      <Text style={styles.inputLabel}>Altezza cm.</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.athlete_height}
                        onChangeText={(t) => setEditData({...editData, athlete_height: t.replace(/\D/g, '')})}
                        placeholder="175"
                        placeholderTextColor="#999"
                        keyboardType="numeric"
                        maxLength={3}
                      />
                    </View>
                    <View style={styles.thirdInput}>
                      <Text style={styles.inputLabel}>Peso kg.</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.athlete_weight}
                        onChangeText={(t) => setEditData({...editData, athlete_weight: t.replace(/\D/g, '')})}
                        placeholder="65"
                        placeholderTextColor="#999"
                        keyboardType="numeric"
                        maxLength={3}
                      />
                    </View>
                    <View style={styles.thirdInput}>
                      <Text style={styles.inputLabel}>Elevaz. cm.</Text>
                      <TextInput
                        style={styles.input}
                        value={editData.athlete_elevation}
                        onChangeText={(t) => setEditData({...editData, athlete_elevation: t.replace(/\D/g, '')})}
                        placeholder="45"
                        placeholderTextColor="#999"
                        keyboardType="numeric"
                        maxLength={3}
                      />
                    </View>
                  </View>
                  <Text style={styles.inputLabel}>Note sull'atleta</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={editData.athlete_notes}
                    onChangeText={(t) => setEditData({...editData, athlete_notes: t})}
                    placeholder="Note, osservazioni, informazioni utili..."
                    placeholderTextColor="#999"
                    multiline
                    numberOfLines={3}
                  />
                </>
              ) : (
                <>
                  {/* Ruolo */}
                  {athleteRole ? (
                    <View style={styles.roleDisplay}>
                      <Text style={styles.techDataLabel}>Ruolo</Text>
                      <Text style={styles.roleValue}>{athleteRole}</Text>
                    </View>
                  ) : null}

                  {/* Numero di maglia — modificabile inline senza entrare in modifica */}
                  <View style={styles.roleDisplay}>
                    <Text style={styles.techDataLabel}>Numero di maglia</Text>
                    <TextInput
                      style={styles.jerseyInlineInput}
                      value={athlete?.jersey_number || ''}
                      onChangeText={(t) => {
                        const v = t.replace(/\D/g, '').slice(0, 3);
                        setAthlete((prev: any) => prev ? { ...prev, jersey_number: v } : prev);
                      }}
                      keyboardType="number-pad"
                      placeholder="-"
                      placeholderTextColor="#999"
                      returnKeyType="done"
                      maxLength={3}
                      onBlur={async () => {
                        const val = athlete?.jersey_number || '';
                        try {
                          await api.patch(`/athletes/${id}/technical-data`, { jersey_number: val });
                        } catch (e) {
                          showAlert('Errore', 'Impossibile salvare il numero di maglia. Riprova.');
                        }
                      }}
                      onSubmitEditing={async () => {
                        const val = athlete?.jersey_number || '';
                        try {
                          await api.patch(`/athletes/${id}/technical-data`, { jersey_number: val });
                        } catch (e) {
                          showAlert('Errore', 'Impossibile salvare il numero di maglia. Riprova.');
                        }
                      }}
                    />
                  </View>

                  {/* Libero — selezione rapida L/L1/L2 senza entrare in modifica (come coach) */}
                  <View style={styles.roleDisplay}>
                    <Text style={styles.techDataLabel}>Libero</Text>
                    <View style={styles.liberoChipsRow}>
                      {['L', 'L1', 'L2'].map((opt) => (
                        <TouchableOpacity
                          key={opt}
                          style={[styles.liberoChipBtn, athlete?.libero === opt && styles.liberoChipBtnActive]}
                          onPress={async () => {
                            const prevVal = athlete?.libero || '';
                            const next = prevVal === opt ? '' : opt;
                            setAthlete((prev: any) => prev ? { ...prev, libero: next } : prev);
                            try {
                              await api.patch(`/athletes/${id}/technical-data`, { libero: next });
                            } catch (e) {
                              setAthlete((prev: any) => prev ? { ...prev, libero: prevVal } : prev);
                              showAlert('Errore', 'Impossibile salvare il libero. Riprova.');
                            }
                          }}
                        >
                          <Text style={[styles.liberoChipBtnText, athlete?.libero === opt && styles.liberoChipBtnTextActive]}>{opt}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>

                  {/* Dati fisici in riga */}
                  <View style={styles.physicalDataRow}>
                    <View style={styles.physicalDataItem}>
                      <Text style={styles.physicalDataLabel}>Altezza cm.</Text>
                      <Text style={styles.physicalDataValue}>{athleteHeight || '-'}</Text>
                    </View>
                    <View style={styles.physicalDataItem}>
                      <Text style={styles.physicalDataLabel}>Peso kg.</Text>
                      <Text style={styles.physicalDataValue}>{athleteWeight || '-'}</Text>
                    </View>
                    <View style={styles.physicalDataItem}>
                      <Text style={styles.physicalDataLabel}>Elevaz. cm.</Text>
                      <Text style={styles.physicalDataValue}>{athleteElevation || '-'}</Text>
                    </View>
                  </View>

                  {athleteNotes ? (
                    <View style={styles.notesSection}>
                      <Text style={styles.techDataLabel}>Note</Text>
                      <Text style={styles.notesText}>{athleteNotes}</Text>
                    </View>
                  ) : null}
                  {athleteCharacteristics.length > 0 && (
                    <View style={styles.characteristicsSection}>
                      <Text style={styles.techDataLabel}>Caratteristiche</Text>
                      <View style={styles.characteristicsTags}>
                        {athleteCharacteristics.map((char, idx) => (
                          <View key={idx} style={styles.characteristicTag}>
                            <Text style={styles.characteristicTagText}>{char}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </>
              )}
            </View>

      {/* Privacy Status */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>🔒 Privacy GDPR</Text>
              {athlete.privacy_accepted ? (
                <View style={styles.certRow}>
                  <Ionicons name="checkmark-circle" size={24} color="#34C759" />
                  <Text style={[styles.certText, { color: '#34C759' }]}>
                    Accettata il {athlete.privacy_accepted_date ? formatDate(athlete.privacy_accepted_date) : '-'}
                  </Text>
                </View>
              ) : (
                <View style={styles.warningBox}>
                  <Ionicons name="warning" size={20} color="#FF9500" />
                  <Text style={styles.warningText}>Privacy non ancora accettata</Text>
                </View>
              )}
            </View>

            {/* 🆕 09/08/2026 — Pannello Consensi Privacy (sola lettura) per l'admin:
                stato firma privacy, consensi immagine (con dettaglio per-genitore per i
                minori) e cronologia. Utile per capire cosa manca a ciascun atleta. */}
            <AdminConsentView
              entityType="athlete"
              entityId={String(id)}
              defaultOpen={section === 'consents'}
            />

            {/* 🆕 22/02/2026 — Dati Genitore Detraente (visibile solo per atleti fiscalmente minori: età ≤ 18 nell'anno corrente) */}
            {(() => {
              if (!athlete.date_of_birth) return null;
              try {
                const birthYear = new Date(athlete.date_of_birth).getFullYear();
                const currentYear = new Date().getFullYear();
                const eligible = (currentYear - birthYear) <= 18;
                if (!eligible) return null;
              } catch {
                return null;
              }
              const taxPayerLast = (athlete as any).tax_payer_last_name || '';
              const taxPayerFirst = (athlete as any).tax_payer_first_name || '';
              const taxPayerCF = (athlete as any).tax_payer_fiscal_code || '';
              const isMissing = !taxPayerLast || !taxPayerFirst || !taxPayerCF;
              return (
                <View style={styles.card} data-testid="admin-tax-deductor-card">
                  <Text style={styles.cardTitle}>🧾 Genitore Detraente Fiscale</Text>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 10, fontStyle: 'italic' }}>
                    Dati del genitore che porta in detrazione la spesa sportiva (deducibilità fino al 18° anno di età ai sensi del DPR 917/86 art. 15). Modificabile solo dal genitore nella sua area.
                  </Text>
                  {isMissing ? (
                    <View style={{ backgroundColor: '#FFF3E0', padding: 12, borderRadius: 8, borderLeftWidth: 3, borderLeftColor: '#FF9800' }}>
                      <Text style={{ fontSize: 13, color: '#E65100', fontWeight: '600' }}>
                        ⚠️ Dati non ancora compilati dal genitore.
                      </Text>
                      <Text style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                        Senza questi dati l'attestato di versamento non potrà essere usato ai fini fiscali.
                      </Text>
                    </View>
                  ) : (
                    <>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Cognome</Text>
                        <Text style={styles.value}>{taxPayerLast}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Nome</Text>
                        <Text style={styles.value}>{taxPayerFirst}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Codice Fiscale</Text>
                        <Text style={[styles.value, { fontFamily: 'monospace' }]}>{taxPayerCF}</Text>
                      </View>
                    </>
                  )}
                  {(athlete as any).tax_share_50 && (
                    <View style={styles.infoRow}>
                      <Text style={styles.label}>Quota</Text>
                      <Text style={styles.value}>Quota spettante 50%</Text>
                    </View>
                  )}
                </View>
              );
            })()}

            {/* Password Dati Genitori (for minors) */}
            {athlete.is_minor && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Password Protezione Dati</Text>
                <Text style={styles.cardSubtitle}>
                  Ogni genitore ha una password personale per accedere e modificare i dati del figlio
                </Text>
                <ParentsPasswordSection athleteId={athlete.id} athleteName={athlete.full_name} token={null} />
              </View>
            )}

            {/* Withdraw Athlete Button */}
            {!athlete.is_withdrawn && (
              <TouchableOpacity
                style={styles.withdrawButton}
                onPress={() => setWithdrawModalVisible(true)}
              >
                <Ionicons name="remove-circle" size={20} color="#FF3B30" />
                <Text style={styles.withdrawButtonText}>Ritira Atleta dalla Squadra</Text>
              </TouchableOpacity>
            )}

            {/* Reset Account Password Button - For athletes with email */}
            {(athlete as any).email && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Password Accesso App</Text>
                <Text style={styles.cardSubtitle}>
                  Gestisci la password di accesso dell'atleta
                </Text>
                <Text style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>
                  Email: {(athlete as any).email}
                </Text>
                <TouchableOpacity
                  style={[styles.resetDataPasswordBtn, { backgroundColor: '#007AFF' }]}
                  onPress={() => setResetAccountPasswordVisible(true)}
                  data-testid="reset-account-password-btn"
                >
                  <Ionicons name="mail-outline" size={20} color="#fff" />
                  <Text style={styles.resetDataPasswordBtnText}>Invia Email Reset Password</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.resetDataPasswordBtn, { backgroundColor: '#34C759', marginTop: 10 }]}
                  onPress={() => setDirectResetVisible(true)}
                  data-testid="direct-reset-password-btn"
                >
                  <Ionicons name="key-outline" size={20} color="#fff" />
                  <Text style={styles.resetDataPasswordBtnText}>Reimposta Password Manualmente</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Detach/Reattach Parents Button - Only for adult athletes */}
            {!athlete.is_minor && (
              <View style={styles.parentsActionSection}>
                {!athlete.parents_detached ? (
                  <TouchableOpacity
                    style={styles.detachParentsButton}
                    onPress={handleDetachParents}
                    disabled={detachingParents}
                  >
                    <Ionicons name="people" size={20} color="#FF9500" />
                    <Text style={styles.detachParentsButtonText}>
                      {detachingParents ? 'Sganciamento...' : 'Sgancia Genitori (Maggiorenne)'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View>
                    <View style={styles.parentsDetachedBadge}>
                      <Text style={styles.parentsDetachedText}>👤 Genitori sganciati</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.reattachParentsButton}
                      onPress={handleReattachParents}
                      disabled={detachingParents}
                    >
                      <Ionicons name="people" size={18} color="#007AFF" />
                      <Text style={styles.reattachParentsButtonText}>
                        {detachingParents ? 'Ricollegamento...' : 'Ricollega Genitori'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {/* 🔐 09/08/2026 — Collegamento genitore (spostato in fondo, discreto) */}
            {currentUser && ['admin','viewer','dirigente','coordinatore'].includes(currentUser.role) && (
              (currentUser && ((athlete as any).parent_id === currentUser.id || (athlete as any).second_parent_id === currentUser.id)) ? (
                <TouchableOpacity
                  onPress={handleUnlinkMeAsParent}
                  style={styles.linkParentBtnLinked}
                  testID="unlink-me-as-parent-btn"
                >
                  <Ionicons name="checkmark-circle" size={16} color="#2E7D32" />
                  <Text style={styles.linkParentBtnLinkedText}>Sei collegato come genitore · Rimuovi</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={handleLinkMeAsParent}
                  style={styles.linkParentBtn}
                  testID="link-me-as-parent-btn"
                >
                  <Ionicons name="person-add-outline" size={13} color="#8E8E93" />
                  <Text style={styles.linkParentBtnText}>Sono io il genitore di questo atleta</Text>
                </TouchableOpacity>
              )
            )}

            {/* Delete Athlete Button */}
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => { setDeleteConfirmText(''); setDeleteModalVisible(true); }}
              testID="delete-athlete-btn"
            >
              <Ionicons name="trash" size={20} color="#fff" />
              <Text style={styles.deleteButtonText}>Elimina Atleta Definitivamente</Text>
            </TouchableOpacity>
          </>
        )}

        {/* PAGAMENTI TAB */}
        {activeTab === 'pagamenti' && (
          <>
            {/* Sezione per atleti che PAGANO QUOTA */}
            {athleteType === 'quota' && (
              <>
                {/* Riepilogo Quote */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>💰 Riepilogo Quote</Text>
                  {paymentSummary && (
                    <>
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Quota Totale</Text>
                        <Text style={styles.value}>{formatCurrency(paymentSummary.total_due)}</Text>
                      </View>
                      {/* 🐛 28/07/2026 — Rendering DINAMICO di tutte le rate (max 12) dal
                          backend `installments_list`. Prima erano cablate solo 3 righe
                          (first/second/third) e chi aveva 4+ rate ne vedeva mancare almeno una. */}
                      {(paymentSummary as any).installments_list && (paymentSummary as any).installments_list.length > 0 ? (
                        (paymentSummary as any).installments_list.map((inst: any, idx: number) => (
                          <View key={idx} style={styles.infoRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.label}>
                                {inst.name}{inst.discounted ? ' (con sconto)' : ''}
                              </Text>
                              {inst.due_date ? (
                                <Text style={{ fontSize: 11, color: '#888' }}>
                                  Scad. {new Date(inst.due_date).toLocaleDateString('it-IT')}
                                </Text>
                              ) : null}
                            </View>
                            <Text style={styles.value}>{formatCurrency(inst.amount)}</Text>
                          </View>
                        ))
                      ) : (
                        <>
                          <View style={styles.infoRow}>
                            <Text style={styles.label}>1ª Rata</Text>
                            <Text style={styles.value}>{formatCurrency(paymentSummary.installments.first)}</Text>
                          </View>
                          <View style={styles.infoRow}>
                            <Text style={styles.label}>2ª Rata</Text>
                            <Text style={styles.value}>{formatCurrency(paymentSummary.installments.second)}</Text>
                          </View>
                          <View style={styles.infoRow}>
                            <Text style={styles.label}>3ª Rata (con sconto)</Text>
                            <Text style={styles.value}>{formatCurrency(paymentSummary.installments.third)}</Text>
                          </View>
                        </>
                      )}
                </>
              )}
            </View>

            {/* Sconto */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>🎁 Sconto</Text>
              <Text style={styles.inputLabel}>Importo Sconto (€)</Text>
              <TextInput
                style={styles.input}
                value={editData.discount_amount === '0' ? '' : editData.discount_amount}
                onChangeText={(t) => {
                  // Allow only numbers and one decimal point
                  let cleanValue = t.replace(/[^0-9.]/g, '');
                  // Remove leading zeros (but keep "0" or "0.x")
                  if (cleanValue.length > 1 && cleanValue.startsWith('0') && cleanValue[1] !== '.') {
                    cleanValue = cleanValue.replace(/^0+/, '');
                  }
                  // Prevent multiple decimal points
                  const parts = cleanValue.split('.');
                  if (parts.length > 2) {
                    cleanValue = parts[0] + '.' + parts.slice(1).join('');
                  }
                  setEditData({...editData, discount_amount: cleanValue || '0'});
                }}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor="#999"
              />
              <Text style={styles.inputLabel}>Nota Sconto</Text>
              <TextInput
                style={styles.input}
                value={editData.discount_note}
                onChangeText={(t) => setEditData({...editData, discount_note: t})}
                placeholder="Es: Sconto fratello"
                placeholderTextColor="#999"
              />
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveData}>
                <Text style={styles.saveBtnText}>Salva Sconto</Text>
              </TouchableOpacity>
              
              {paymentSummary && paymentSummary.discount > 0 && (
                <View style={styles.discountApplied}>
                  <Ionicons name="checkmark-circle" size={16} color="#34C759" />
                  <Text style={styles.discountAppliedText}>
                    Sconto applicato: {formatCurrency(paymentSummary.discount)}
                  </Text>
                </View>
              )}
            </View>

            {/* 🧪 26/12/2026 — Atleta di test (quota): pagamenti esclusi dalla contabilità */}
            <View style={{ marginBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F3E5F5', borderRadius: 8, borderWidth: 1, borderColor: '#CE93D8' }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#6A1B9A' }}>🧪 Atleta di test</Text>
                <Text style={{ fontSize: 11, color: '#8E24AA' }}>I suoi pagamenti non entrano in Prima Nota, riepiloghi incassi, solleciti e report commercialista</Text>
              </View>
              <Switch
                testID="quota-test-flag-switch"
                value={!!athlete?.is_test_user}
                onValueChange={async (v) => {
                  try {
                    await api.patch(`/admin/athletes/${id}/test-flag`, { is_test_user: v });
                    loadData();
                  } catch (e: any) {
                    const msg = e?.response?.data?.detail || 'Errore';
                    if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Errore', msg); }
                  }
                }}
              />
            </View>

            {/* Totale Residuo */}
            {paymentSummary && (
              <View style={[styles.card, styles.residualCard]}>
                <View style={styles.residualRow}>
                  <Text style={styles.residualLabel}>Totale Pagato</Text>
                  <Text style={styles.residualValue}>{formatCurrency(paymentSummary.total_paid)}</Text>
                </View>
                <View style={styles.residualRow}>
                  <Text style={styles.residualLabel}>Totale Dovuto</Text>
                  <Text style={styles.residualValue}>{formatCurrency(paymentSummary.total_after_discount)}</Text>
                </View>
                <View style={[styles.residualRow, styles.residualTotal]}>
                  {paymentSummary.residual < 0 ? (
                    <>
                      <Text style={styles.residualTotalLabel}>DA RESTITUIRE</Text>
                      <Text style={[styles.residualTotalValue, styles.residualOverpaid]}>
                        {formatCurrency(Math.abs(paymentSummary.residual))}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.residualTotalLabel}>RESIDUO</Text>
                      <Text style={[styles.residualTotalValue, paymentSummary.residual === 0 && styles.residualZero]}>
                        {formatCurrency(paymentSummary.residual)}
                      </Text>
                    </>
                  )}
                </View>
                {paymentSummary.residual < 0 && (
                  <View style={styles.overpaidWarning}>
                    <Ionicons name="warning" size={16} color="#FF3B30" />
                    <Text style={styles.overpaidWarningText}>
                      L'atleta ha versato {formatCurrency(Math.abs(paymentSummary.residual))} in più del dovuto
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Storico Pagamenti */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>📜 Storico Pagamenti</Text>
                <TouchableOpacity 
                  style={styles.addPaymentBtn}
                  onPress={openNewPaymentModal}
                >
                  <Ionicons name="add" size={20} color="#fff" />
                  <Text style={styles.addPaymentBtnText}>Aggiungi</Text>
                </TouchableOpacity>
              </View>

              {/* 🆕 27/07/2026 — Piano ricorrente Stripe. 🆕 21/09/2026: mostra stato piano attivo */}
              {(() => {
                const activePlan = recurringPlans.find((p: any) =>
                  ['pending', 'active', 'paused', 'completed'].includes(p.status)
                );
                if (activePlan) {
                  const statusMap: any = {
                    pending: { label: 'In attesa attivazione', color: '#B8860B', bg: '#FFF8E1', border: '#FFE082' },
                    active: { label: 'Attivo', color: '#2E7D32', bg: '#E8F5E9', border: '#A5D6A7' },
                    paused: { label: 'In pausa', color: '#E65100', bg: '#FFF3E0', border: '#FFCC80' },
                    completed: { label: 'Completato', color: '#1565C0', bg: '#E3F2FD', border: '#90CAF9' },
                  };
                  const st = statusMap[activePlan.status] || statusMap.active;
                  const done = activePlan.charges_completed || 0;
                  const total = activePlan.installments_count || (activePlan.installment_amounts || []).length || 0;
                  const nextDate = activePlan.next_charge_date
                    ? new Date(activePlan.next_charge_date).toLocaleDateString('it-IT')
                    : null;
                  return (
                    <TouchableOpacity
                      style={{
                        flexDirection: 'row', alignItems: 'center', gap: 10,
                        backgroundColor: st.bg, borderRadius: 8, padding: 12, marginBottom: 10,
                        borderWidth: 1, borderColor: st.border,
                      }}
                      onPress={() => router.push(`/admin/recurring-plan/${id}`)}
                      data-testid="open-recurring-plan-btn"
                    >
                      <Ionicons name="repeat" size={20} color={st.color} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#635BFF' }}>
                            Piano rate automatiche (Stripe)
                          </Text>
                          <View style={{ backgroundColor: st.color, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#fff' }}>{st.label}</Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 12, color: '#333', marginTop: 3, fontWeight: '600' }}>
                          € {Number(activePlan.total_amount || 0).toFixed(2)} · {total} rate · Progresso {done}/{total}
                        </Text>
                        {nextDate && activePlan.status === 'active' ? (
                          <Text style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                            Prossimo addebito: {nextDate}
                          </Text>
                        ) : null}
                        {activePlan.status === 'pending' ? (
                          <Text style={{ fontSize: 11, color: '#B8860B', marginTop: 2 }}>
                            In attesa che il genitore attivi il link inviato
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={st.color} />
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 8,
                      backgroundColor: '#F5F3FF', borderRadius: 8, padding: 12, marginBottom: 10,
                      borderWidth: 1, borderColor: '#D6D2FF',
                    }}
                    onPress={() => router.push(`/admin/recurring-plan/${id}`)}
                    data-testid="open-recurring-plan-btn"
                  >
                    <Ionicons name="repeat" size={20} color="#635BFF" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#635BFF' }}>
                        Piano rate automatiche (Stripe)
                      </Text>
                      <Text style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                        Crea un link di attivazione da inviare al genitore per addebiti automatici
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#635BFF" />
                  </TouchableOpacity>
                );
              })()}
              
              {/* Nota esplicativa */}
              <View style={styles.paymentInfoNote}>
                <Ionicons name="information-circle" size={16} color="#666" />
                <Text style={styles.paymentInfoNoteText}>
                  Ogni pagamento registrato scala automaticamente dal residuo. Puoi registrare più pagamenti parziali.
                </Text>
              </View>
              
              {(() => {
                // 🆕 05/07/2026 — Usa utility centrale che rispetta le impostazioni della società
                const seasonStart = getCurrentSeasonStart(societySettings);
                const isPrevSeason = (p: any) => {
                  if (p.is_previous_season) return true;
                  if (!p.paid_date) return false;
                  try { return new Date(p.paid_date) < seasonStart; } catch { return false; }
                };
                // Banner residuo stagione precedente (SOLO se ci sono pagamenti prev NON saldati)
                const prevUnpaid = payments.filter((p: any) => isPrevSeason(p) && !p.paid_date);
                if (prevUnpaid.length === 0) return null;
                const residuo = prevUnpaid.reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0);
                return (
                  <View style={{ marginBottom: 10, padding: 12, backgroundColor: '#FFF8E1', borderLeftWidth: 4, borderLeftColor: '#F9A825', borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="alert-circle" size={22} color="#F57F17" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: '#F57F17', fontSize: 13 }}>
                        Residuo stagione precedente
                      </Text>
                      <Text style={{ color: '#8D6E63', fontSize: 12, marginTop: 2 }}>
                        Rimasti {prevUnpaid.length} pagamenti non saldati per un totale di {formatCurrency(residuo)}.
                      </Text>
                    </View>
                  </View>
                );
              })()}
              {(() => {
                const seasonStart = getCurrentSeasonStart(societySettings);
                const isCurrent = (p: any) => {
                  if (p.is_previous_season) return false;
                  if (!p.paid_date && !(p.paid_amount > 0)) return true;
                  const dt = p.paid_date || (p.partial_payments && p.partial_payments[0]?.paid_at);
                  if (!dt) return true;
                  try { return new Date(dt) >= seasonStart; } catch { return true; }
                };
                const current = payments.filter((p: any) => (p.paid_date || p.paid_amount > 0) && isCurrent(p));
                if (current.length === 0) {
                  return (
                    <View style={styles.emptyPayments}>
                      <Ionicons name="card-outline" size={32} color="#ccc" />
                      <Text style={styles.emptyText}>Nessun pagamento registrato</Text>
                    </View>
                  );
                }
                return current.map((payment: any, index: number) => (
                        <View key={payment.id || index} style={styles.paymentItem}>
                          <View style={styles.paymentInfo}>
                            <Text style={styles.paymentAmount}>{formatCurrency(payment.amount)}</Text>
                      <Text style={styles.paymentDate}>
                        {payment.paid_date ? formatDate(payment.paid_date) : '-'}
                      </Text>
                      {/* 🆕 28/07/2026 — Barra progresso per pagamenti parziali */}
                      {payment.paid_amount != null && payment.paid_amount < payment.amount && payment.paid_amount > 0 && (() => {
                        const perc = Math.min(100, Math.round((payment.paid_amount / payment.amount) * 100));
                        const residuo = (payment.amount - payment.paid_amount);
                        return (
                          <View style={{ marginTop: 6 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 }}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#EF6C00' }}>
                                ACCONTO: {formatCurrency(payment.paid_amount)} / {formatCurrency(payment.amount)} ({perc}%)
                              </Text>
                              <Text style={{ fontSize: 11, color: '#C62828', fontWeight: '700' }}>
                                Residuo {formatCurrency(residuo)}
                              </Text>
                            </View>
                            <View style={{ height: 6, backgroundColor: '#FFE0B2', borderRadius: 3, overflow: 'hidden' }}>
                              <View style={{ width: `${perc}%`, height: '100%', backgroundColor: '#EF6C00' }} />
                            </View>
                            {payment.partial_payments && payment.partial_payments.length > 0 && (
                              <Text style={{ fontSize: 10, color: '#888', marginTop: 3 }}>
                                {payment.partial_payments.length} acconto{payment.partial_payments.length > 1 ? 'i' : ''} registrato{payment.partial_payments.length > 1 ? 'i' : ''}
                              </Text>
                            )}
                          </View>
                        );
                      })()}
                      {payment.payment_method && (
                        <View style={[styles.cashBadge, { backgroundColor: payment.payment_method === 'Contanti' ? '#FF9500' : '#007AFF' }]}>
                          <Text style={styles.cashBadgeText}>{payment.payment_method.toUpperCase()}</Text>
                        </View>
                      )}
                      {payment.description && (
                        <Text style={styles.paymentDescription}>{payment.description}</Text>
                      )}
                      {payment.notes && (
                        <Text style={styles.paymentNotes}>{payment.notes}</Text>
                      )}
                    </View>
                    <View style={styles.paymentActions}>
                      <TouchableOpacity 
                        style={styles.editPaymentBtn}
                        onPress={() => handleEditPayment(payment)}
                      >
                        <Ionicons name="pencil" size={18} color="#007AFF" />
                      </TouchableOpacity>
                      {/* 🆕 Modifica numero ricevuta fiscale (per correggere incassi riconciliati) */}
                      {payment.paid && (
                        <TouchableOpacity
                          style={styles.editPaymentBtn}
                          onPress={async () => {
                            const current = payment.receipt_number || '';
                            let val: string | null = null;
                            if (Platform.OS === 'web') {
                              val = window.prompt(`Numero ricevuta fiscale per questo pagamento\n(${payment.description || ''})\n\nAttuale: ${current || '—'}`, current);
                            } else {
                              Alert.alert('Modifica n. ricevuta', 'Questa operazione è disponibile dalla versione web dell\'app.');
                              return;
                            }
                            if (val === null) return;
                            const rn = val.trim();
                            if (!rn) return;
                            try {
                              await api.patch(`/admin/payments/${payment.id}/receipt-number`, { receipt_number: rn });
                              window.alert(`✅ Numero ricevuta impostato: ${rn}`);
                              await loadData();
                            } catch (e: any) {
                              window.alert(e?.response?.data?.detail || 'Errore nel salvataggio');
                            }
                          }}
                        >
                          <Ionicons name="pricetag-outline" size={18} color="#6A1B9A" />
                        </TouchableOpacity>
                      )}
                      {/* 🆕 27/07/2026 — Bottone Rimborsa (solo per pagamenti Stripe non ancora rimborsati completamente) */}
                      {payment.stripe_payment_intent && !payment.refunded && (
                        <TouchableOpacity
                          onPress={async () => {
                            if (Platform.OS !== 'web') return;
                            const totAmt = parseFloat(payment.amount) || 0;
                            const alreadyRef = parseFloat(payment.refund_amount || 0);
                            const remaining = totAmt - alreadyRef;
                            const amtInput = window.prompt(
                              `Rimborso pagamento Stripe\n\nImporto originale: € ${totAmt.toFixed(2)}\n${alreadyRef > 0 ? `Già rimborsato: € ${alreadyRef.toFixed(2)}\nResiduo rimborsabile: € ${remaining.toFixed(2)}\n\n` : ''}Importo da rimborsare (invio = tutto il residuo):`,
                              String(remaining.toFixed(2))
                            );
                            if (amtInput === null) return;
                            const amt = parseFloat(amtInput);
                            if (isNaN(amt) || amt <= 0 || amt > remaining + 0.01) {
                              window.alert('Importo non valido');
                              return;
                            }
                            const reason = window.prompt('Motivo del rimborso (obbligatorio):');
                            if (!reason || !reason.trim()) {
                              window.alert('Motivo obbligatorio');
                              return;
                            }
                            if (!window.confirm(`Confermi rimborso di € ${amt.toFixed(2)}?\n\nMotivo: ${reason}\n\nIl rimborso arriverà sulla carta del genitore in 5-10 giorni lavorativi.`)) return;
                            try {
                              const r = await api.post(`/admin/payments/${payment.id}/refund`, { amount: amt, reason: reason.trim() });
                              window.alert(`✅ ${r.data?.message}\n\nRefund ID: ${r.data?.refund_id}\nStato Stripe: ${r.data?.stripe_status}`);
                              await loadData();
                            } catch (e: any) {
                              window.alert(`Errore: ${e?.response?.data?.detail || 'Rimborso fallito'}`);
                            }
                          }}
                          style={{ marginHorizontal: 4 }}
                          data-testid={`refund-btn-${payment.id}`}
                        >
                          <Ionicons name="return-down-back" size={20} color="#EF6C00" />
                        </TouchableOpacity>
                      )}
                      {payment.refunded && (
                        <View style={{
                          paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
                          backgroundColor: '#FFEBEE', marginHorizontal: 4,
                        }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#C62828' }}>RIMB</Text>
                        </View>
                      )}
                      <TouchableOpacity onPress={() => handleDeletePayment(payment.id)}>
                        <Ionicons name="trash-outline" size={20} color="#FF3B30" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ));
              })()}
            </View>

            {/* Attestato di Versamento Button - Sempre visibile */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>📄 Attestato di Versamento</Text>
              <View style={styles.attestatoButtonsRow}>
                <TouchableOpacity 
                  style={[styles.attestatoButton, styles.attestatoPrintBtn]}
                  onPress={() => generatePaymentStatement('print')}
                  data-testid="print-attestato-button"
                >
                  <Ionicons name="print" size={20} color="#fff" />
                  <Text style={styles.attestatoButtonText}>Stampa</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.attestatoButton, styles.attestatoShareBtn]}
                  onPress={() => generatePaymentStatement('share')}
                  data-testid="share-attestato-button"
                >
                  <Ionicons name="share-outline" size={20} color="#fff" />
                  <Text style={styles.attestatoButtonText}>Condividi</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.attestatoHint}>
                {payments.length > 0 
                  ? 'Documento con riepilogo pagamenti, dati società e firma del presidente'
                  : 'Nessun pagamento registrato - l\'attestato mostrerà importo versato: € 0,00'}
              </Text>
            </View>
              </>
            )}

            {/* Sezione per atleti che RICEVONO COMPENSO */}
            {athleteType === 'compensated' && (
              <>
                {/* 🆕 22/02/2026 — Compenso card SEMPLIFICATA stile user-side athlete/compensation */}
                {(() => {
                  const monthly = Number(athlete?.monthly_compensation || 0);
                  const breakdown = athlete?.contract_start_date && athlete?.contract_end_date ? getAthleteCompensationBreakdown() : null;
                  const grand = breakdown?.grandTotal || 0;
                  const showBadge15 = grand > 15000;
                  const showBadge5 = !showBadge15 && grand > 5000;
                  const fmt = (d: string) => {
                    try { return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return d; }
                  };
                  return (
                    <View style={{
                      backgroundColor: '#fff',
                      borderRadius: 12,
                      padding: 16,
                      marginBottom: 16,
                      shadowColor: '#000',
                      shadowOpacity: 0.08,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 2,
                    }}>
                      {/* Header con titolo + pill + pencil edit */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Text style={{ fontSize: 22 }}>💰</Text>
                          <Text style={{ fontSize: 20, fontWeight: '700', color: '#333', marginLeft: 8 }}>Compensi</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          {(showBadge5 || showBadge15) && (
                            <View style={{
                              backgroundColor: showBadge15 ? '#F3E5F5' : '#FFF3E0',
                              paddingHorizontal: 10,
                              paddingVertical: 4,
                              borderRadius: 12,
                            }}>
                              <Text style={{ color: showBadge15 ? '#8E44AD' : '#E65100', fontWeight: '700', fontSize: 12 }}>
                                {showBadge15 ? '>15K' : '>5K'}
                              </Text>
                            </View>
                          )}
                          <TouchableOpacity
                            onPress={() => router.push(`/admin/athlete/${id}/compensation`)}
                            data-testid="edit-compensation-btn"
                            style={{ padding: 4 }}
                          >
                            <Text style={{ fontSize: 22 }}>✏️</Text>
                          </TouchableOpacity>
                        </View>
                      </View>

                      {/* 🆕 24/02/2026 — CompensationSummaryCard riusabile (replica grafica user Dirigente)
                          🆕 30/07/2026 — allowZeroCompensation=true perché la sezione è già
                          renderizzata per athlete_type='compensated' (18+ PRO): anche a 0€
                          vogliamo mostrare lo stato "Accettato ✓ / ✗ No". */}
                      <CompensationSummaryCard
                        fullName={athlete?.full_name || 'Atleta'}
                        monthlyCompensation={monthly}
                        compensationAccepted={!!athlete?.compensation_accepted}
                        contractStartDate={athlete?.contract_start_date}
                        contractEndDate={athlete?.contract_end_date}
                        priorCompensation={Number((athlete as any)?.other_annual_compensation || 0)}
                        formatCurrency={formatCurrency}
                        readOnly
                        allowZeroCompensation
                        adminUserId={athlete?.id}
                      />
                      {/* 🐛 28/07/2026 — Regole FIPAV rimosse da qui (tab Compensi) e
                          spostate nella tab Anagrafica per essere visibili anche per i
                          minori a cui la regola si applica realmente. */}
                    </View>
                  );
                })()}

                  {/* 🆕 26/06/2026 — Card "Compenso Atleta" + "Compenso Coach" (replica della vista USER foto 2U) */}
                  {/* 🚫 28/06/2026 — Mostra il riepilogo doppio ruolo SOLO se l'atleta è anche Coach
                      (linkedCoach con compenso > 0). Per atleti single-role evitiamo la
                      ripetizione del compenso (già presente nella CompensationSummaryCard sopra). */}
                  {athlete?.contract_start_date && athlete?.contract_end_date && linkedCoach && Number(linkedCoach?.monthly_compensation || 0) > 0 && (() => {
                    const fmtDate2 = (d: string) => {
                      try { return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
                      catch { return d; }
                    };
                    const monthlyA = Number(athlete?.monthly_compensation || 0);
                    const monthlyC = Number(linkedCoach?.monthly_compensation || 0);
                    const teamLabel = athlete?.team_name || '';
                    const coachTeamLabel = (linkedCoach?.assigned_teams || []).join(', ');
                    return (
                      <View style={{ marginTop: 8 }}>
                        {/* Card Compenso Atleta — bordo arancione */}
                        <View style={{ backgroundColor: '#FFF8E1', borderRadius: 10, padding: 14, marginBottom: 10, borderLeftWidth: 4, borderLeftColor: '#FB8C00' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                            <Text style={{ fontSize: 20 }}>🏐</Text>
                            <Text style={{ fontSize: 15, fontWeight: '700', color: '#111' }}>Compenso Atleta</Text>
                            {teamLabel ? (
                              <Text style={{ fontSize: 12, color: '#555' }}>{teamLabel}</Text>
                            ) : null}
                          </View>
                          <Text style={{ fontSize: 22, fontWeight: '700', color: '#1565C0' }}>
                            {formatCurrency(monthlyA)} <Text style={{ fontSize: 14, color: '#777', fontWeight: '500' }}>/ mese</Text>
                          </Text>
                          {/* 🆕 26/06/2026 — Periodo come badge evidenziato (uniforme con card header) */}
                          <View style={{ marginTop: 8, alignSelf: 'flex-start', backgroundColor: '#FFE0B2', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontSize: 14 }}>📅</Text>
                            <Text style={{ fontSize: 13, color: '#E65100', fontWeight: '700' }}>
                              {fmtDate2(athlete.contract_start_date)} → {fmtDate2(athlete.contract_end_date)}
                            </Text>
                          </View>
                          {/* 🚫 26/06/2026 — Box "Pregresso dichiarato" RIMOSSO dalla card Compenso Atleta:
                              era duplicato (già presente nella card header in cima). */}
                        </View>
                        {/* Card Compenso Coach — bordo viola (solo se dual-role) */}
                        {monthlyC > 0 && (
                          <View style={{ backgroundColor: '#F3E5F5', borderRadius: 10, padding: 14, marginBottom: 10, borderLeftWidth: 4, borderLeftColor: '#8E44AD' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 20 }}>🏋️‍♂️</Text>
                              <Text style={{ fontSize: 15, fontWeight: '700', color: '#111' }}>Compenso Coach</Text>
                              {coachTeamLabel ? (
                                <Text style={{ fontSize: 12, color: '#555' }}>{coachTeamLabel}</Text>
                              ) : null}
                            </View>
                            <Text style={{ fontSize: 22, fontWeight: '700', color: '#6A1B9A' }}>
                              {formatCurrency(monthlyC)} <Text style={{ fontSize: 14, color: '#777', fontWeight: '500' }}>/ mese</Text>
                            </Text>
                            {(linkedCoach?.contract_start_date && linkedCoach?.contract_end_date) && (
                              <View style={{ marginTop: 8, alignSelf: 'flex-start', backgroundColor: '#E1BEE7', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={{ fontSize: 14 }}>📅</Text>
                                <Text style={{ fontSize: 13, color: '#6A1B9A', fontWeight: '700' }}>
                                  {fmtDate2(linkedCoach.contract_start_date)} → {fmtDate2(linkedCoach.contract_end_date)}
                                </Text>
                              </View>
                            )}
                          </View>
                        )}
                      </View>
                    );
                  })()}

                  {/* 🆕 22/02/2026 — Blocco "Comunicazione RAS" + "Calcolo per Anno Solare" stile Pedretti Pedro */}
                  {athlete?.contract_start_date && athlete?.contract_end_date && (() => {
                    const breakdown = getAthleteCompensationBreakdown();
                    const yearlyBreakdown = getAthleteYearlyBreakdown();
                    const years = Object.keys(yearlyBreakdown).map(Number).sort();
                    const monthly = Number(athlete?.monthly_compensation || 0);
                    const prior = Number(athlete?.other_annual_compensation || 0);
                    const fmtDate = (d: string) => {
                      try {
                        return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
                      } catch { return d; }
                    };
                    // 🆕 26/06/2026 — Dual-role: aggiungo compenso Coach al TOTALE RAS lato admin
                    // (replica della logica già presente nel CompensationSummaryCard lato user).
                    const coachMonthly = Number(linkedCoach?.monthly_compensation || 0);
                    const coachStart = linkedCoach?.contract_start_date || '';
                    const coachEnd = linkedCoach?.contract_end_date || '';
                    let coachMonths = 0;
                    if (coachStart && coachEnd) {
                      try {
                        const s = new Date(coachStart);
                        const e = new Date(coachEnd);
                        coachMonths = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()) + 1;
                        if (coachMonths < 0) coachMonths = 0;
                      } catch {}
                    }
                    const coachBaseTotal = coachMonths * coachMonthly;
                    const grandTotalWithCoach = (breakdown.grandTotal || 0) + coachBaseTotal;
                    return (
                      <View style={{ marginTop: 12 }}>
                        {/* Comunicazione RAS - Totale Contratto */}
                        <View style={{ backgroundColor: '#E3F2FD', borderRadius: 10, padding: 14, marginBottom: 12 }}>
                          <Text style={{ color: '#1565C0', fontWeight: 'bold', fontSize: 14 }}>📄 Comunicazione RAS - Totale Contratto</Text>
                          <View style={{ marginTop: 8 }}>
                            {/* Compenso Atleta: cifra → periodo → (mesi × tariffa) */}
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 2 }}>• Compenso Atleta: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.thisClubTotal)}</Text></Text>
                            <Text style={{ fontSize: 12, color: '#1565C0', marginLeft: 10 }}>Dal {fmtDate(athlete.contract_start_date)} al {fmtDate(athlete.contract_end_date)} = {breakdown.monthsInContract} mesi</Text>
                            <Text style={{ fontSize: 11, color: '#1565C0', marginLeft: 10, marginBottom: 6 }}>({breakdown.monthsInContract} mesi × {formatCurrency(monthly)})</Text>
                            {coachBaseTotal > 0 && (
                              <>
                                <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 2 }}>• Compenso Coach: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(coachBaseTotal)}</Text></Text>
                                {(coachStart && coachEnd) && (
                                  <Text style={{ fontSize: 12, color: '#1565C0', marginLeft: 10 }}>Dal {fmtDate(coachStart)} al {fmtDate(coachEnd)} = {coachMonths} mesi</Text>
                                )}
                                <Text style={{ fontSize: 11, color: '#1565C0', marginLeft: 10, marginBottom: 6 }}>({coachMonths} mesi × {formatCurrency(coachMonthly)})</Text>
                              </>
                            )}
                            {(breakdown.supplementaryTotal || 0) > 0 && (
                              <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.supplementaryTotal || 0)}</Text></Text>
                            )}
                            <Text style={{ fontSize: 15, color: '#1565C0', fontWeight: 'bold', marginTop: 4, borderTopWidth: 1, borderTopColor: '#90CAF9', paddingTop: 8 }}>• TOTALE RAS: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(grandTotalWithCoach)}</Text></Text>
                          </View>
                        </View>

                        {/* Header Calcolo per Anno */}
                        <View style={{ backgroundColor: '#f5f5f5', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                          <Text style={{ fontSize: 13, fontWeight: '600', color: '#333' }}>📊 Calcolo per Anno Solare (soglie €5k/€15k)</Text>
                        </View>

                        {/* Box anni — 🆕 28/06/2026: grafica allineata al Coach (Foto B/C):
                            primo anno verde, secondo anno blu, border-left 4px colorato. */}
                        {years.map((y, idx) => {
                          const yb = yearlyBreakdown[y];
                          if (!yb) return null;
                          const isStartYear = idx === 0;
                          const dateRange = `${yb.startMonth}-${yb.endMonth}`;
                          // 🆕 26/06/2026 — Mesi di contratto Coach in questo anno solare
                          // (allineato al criterio di cassa: con "mese successivo" dicembre slitta)
                          let coachMonthsThisYear = 0;
                          if (coachMonthly > 0 && coachStart && coachEnd) {
                            try {
                              const cs = new Date(coachStart);
                              const ce = new Date(coachEnd);
                              const csIdx = cs.getFullYear() * 12 + cs.getMonth();
                              const ceIdx = ce.getFullYear() * 12 + ce.getMonth();
                              const shift = societySettings?.compensation_payment_timing === 'next_month' ? 1 : 0;
                              for (let p = 1; p <= 12; p++) {
                                let cyy: number, cmm: number;
                                if (shift === 1) { if (p > 1) { cyy = y; cmm = p - 1; } else { cyy = y - 1; cmm = 12; } }
                                else { cyy = y; cmm = p; }
                                const mIdx = cyy * 12 + (cmm - 1);
                                if (mIdx >= csIdx && mIdx <= ceIdx) coachMonthsThisYear += 1;
                              }
                            } catch {}
                          }
                          const coachYearAmount = coachMonthsThisYear * coachMonthly;
                          // 🆕 Color scheme replica Coach user view: primo anno verde, secondo anno blu
                          const bgColor = isStartYear ? '#E8F5E9' : '#E3F2FD';
                          const borderColor = isStartYear ? '#4CAF50' : '#2196F3';
                          const headerColor = isStartYear ? '#2E7D32' : '#1565C0';
                          return (
                            <View key={y} style={{ backgroundColor: bgColor, borderRadius: 12, padding: 16, marginBottom: 12, borderLeftWidth: 4, borderLeftColor: borderColor }}>
                              <Text style={{ color: headerColor, fontWeight: 'bold', fontSize: 16, marginBottom: 8 }}>
                                {yb.exceedsThreshold15k ? '🚨' : yb.exceedsThreshold5k ? '⚠️' : '✅'} Anno {y} ({dateRange}: {yb.months} mesi)
                              </Text>
                              <View style={{ marginTop: 8 }}>
                                {yb.priorCompensation > 0 && (
                                  <Text style={{ fontSize: 13, color: '#E65100', marginBottom: 4 }}>• Compenso pregresso: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yb.priorCompensation)}</Text></Text>
                                )}
                                <Text style={{ fontSize: 13, color: '#333', marginBottom: 2 }}>• Compenso Atleta: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yb.baseAmount || yb.total)}</Text></Text>
                                <Text style={{ fontSize: 11, color: '#1565C0', marginLeft: 10, marginBottom: 6 }}>({yb.months} mesi × {formatCurrency(monthly)})</Text>
                                {coachYearAmount > 0 && (
                                  <>
                                    <Text style={{ fontSize: 13, color: '#333', marginBottom: 2 }}>• Compenso Coach: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(coachYearAmount)}</Text></Text>
                                    <Text style={{ fontSize: 11, color: '#1565C0', marginLeft: 10, marginBottom: 6 }}>🎒 ({coachMonthsThisYear} mesi × {formatCurrency(coachMonthly)})</Text>
                                  </>
                                )}
                                {(yb.supplementary || 0) > 0 && (
                                  <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yb.supplementary || 0)}</Text></Text>
                                )}
                                <Text style={{ fontSize: 15, color: yb.exceedsThreshold15k ? '#8E44AD' : yb.exceedsThreshold5k ? '#F57F17' : '#2E7D32', fontWeight: 'bold', marginTop: 4 }}>• Totale Anno: <Text style={{ fontWeight: 'bold' }}>{formatCurrency((yb.grandTotal || 0) + coachYearAmount)}</Text></Text>
                              </View>
                            </View>
                          );
                        })}

                        {/* Threshold Warnings / Signed Banners */}
                        {(thresholdStatus || thresholdStatus2) && (
                          <View style={{ marginTop: 4, gap: 10 }}>
                            {[{ ts: thresholdStatus, year: years[0] }, { ts: thresholdStatus2, year: years[1] }].filter(x => x.ts && x.year).map((entry, ei) => {
                              const ts: any = entry.ts;
                              const yr = entry.year;
                              const mn = ['', 'Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
                              const blocks: any[] = [];
                              const t5 = ts?.thresholds?.['5000'];
                              const t15 = ts?.thresholds?.['15000'];
                              // 🆕 29/06/2026 — Fallback locale: il backend threshold-status
                              // somma solo le quietanze FIRMATE. Se l'admin ha già creato una
                              // quietanza custom non firmata (es. Nov €6001), il backend non
                              // la conta → il banner non si attiva. Qui forziamo il warning
                              // se la breakdown locale (che include i custom) supera la soglia.
                              const localYb = yearlyBreakdown?.[yr];
                              const local15kNeedsWarning = !!(localYb?.exceedsThreshold15k && !t15?.declaration_signed);
                              const local5kNeedsWarning = !!(localYb?.exceedsThreshold5k && !t5?.declaration_signed);
                              // Calcola mese soglia locale iterando i mesi contrattuali con custom
                              const computeLocalThresholdMonth = (limit: number): number => {
                                const priorY = Number(athlete?.other_annual_compensation || 0);
                                const monthlyY = Number(athlete?.monthly_compensation || 0);
                                const contractStartYr = athlete?.contract_start_date ? parseInt(String(athlete.contract_start_date).split('-')[0]) : new Date().getFullYear();
                                // Build months in this year that fall in contract
                                const cStart = athlete?.contract_start_date;
                                const cEnd = athlete?.contract_end_date;
                                if (!cStart || !cEnd) return 0;
                                const [sy, sm] = String(cStart).split('-').map(Number);
                                const [ey, em] = String(cEnd).split('-').map(Number);
                                const months: number[] = [];
                                for (let m = 1; m <= 12; m++) {
                                  // include month m of year yr if within contract
                                  if (yr < sy || yr > ey) continue;
                                  if (yr === sy && m < sm) continue;
                                  if (yr === ey && m > em) continue;
                                  months.push(m);
                                }
                                let cum = (yr === contractStartYr ? priorY : 0) + (externalCompByYear[yr] || 0);
                                for (const month of months) {
                                  const r = signedReceipts.find((x: any) => x.year === yr && x.month === month);
                                  const amt = Number((r?.amount_gross ?? r?.amount ?? monthlyY) || 0);
                                  cum += amt;
                                  if (cum > limit) return month;
                                }
                                return 0;
                              };
                              const t15ThresholdMonth = t15?.threshold_month || (local15kNeedsWarning ? computeLocalThresholdMonth(15000) : 0);
                              const t5ThresholdMonth = t5?.threshold_month || (local5kNeedsWarning ? computeLocalThresholdMonth(5000) : 0);
                              // Warning 5k
                              if ((t5?.needs_warning || local5kNeedsWarning) && !t5?.declaration_signed) {
                                blocks.push(
                                  <View key={`w5-${yr}`} style={{ backgroundColor: '#FFF3E0', borderWidth: 1, borderColor: '#FF9800', borderRadius: 8, padding: 12, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 4 }}>⚠️ Anno {yr}: Soglia dei €5.000</Text>
                                    <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                                      {(ei === 0 && Number((athlete as any)?.other_annual_compensation || 0) >= 5000)
                                        ? 'Soglia già superata all\'ingresso (pregressi oltre i €5.000): contributi dovuti dalla prima quietanza.'
                                        : <>Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{mn[t5ThresholdMonth || 0]}</Text> supererà la soglia previdenziale di €5.000.</>}
                                    </Text>
                                    <Text style={{ fontSize: 11, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                                  </View>
                                );
                              }
                              // Warning 15k
                              if ((t15?.needs_warning || local15kNeedsWarning) && !t15?.declaration_signed) {
                                blocks.push(
                                  <View key={`w15-${yr}`} style={{ backgroundColor: '#F3E5F5', borderWidth: 1, borderColor: '#9C27B0', borderRadius: 8, padding: 12, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 4 }}>🚨 Anno {yr}: Soglia dei €15.000</Text>
                                    <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                                      {(ei === 0 && Number((athlete as any)?.other_annual_compensation || 0) >= 15000)
                                        ? 'Soglia già superata all\'ingresso (pregressi oltre i €15.000): comunicazione dovuta dalla prima quietanza.'
                                        : <>Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{mn[t15ThresholdMonth || 0]}</Text> supererà la soglia fiscale di €15.000.</>}
                                    </Text>
                                    <Text style={{ fontSize: 11, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                                  </View>
                                );
                              }
                              // Signed 5k
                              if (t5?.declaration_signed) {
                                const bg = ei === 0 ? '#D4EDDA' : '#E3F2FD';
                                const bd = ei === 0 ? '#28A745' : '#2196F3';
                                const tc = ei === 0 ? '#155724' : '#1565C0';
                                blocks.push(
                                  <View key={`s5-${yr}`} style={{ backgroundColor: bg, borderWidth: 1, borderColor: bd, borderRadius: 8, padding: 12, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: tc, textAlign: 'center', marginBottom: 4 }}>✅ Anno {yr}: Dichiarazione €5.000 firmata</Text>
                                    <Text style={{ fontSize: 13, color: tc, textAlign: 'center', fontStyle: 'italic' }}>{(ei === 0 && Number((athlete as any)?.other_annual_compensation || 0) >= 5000) ? 'Soglia già superata all\'ingresso (pregressi oltre i €5.000): contributi dovuti dalla prima quietanza.' : <>Soglia previdenziale comunicata{(t5?.threshold_month >= 1 && t5?.threshold_month <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{mn[t5.threshold_month]}</Text>{')'}</> : null}</>}</Text>
                                  </View>
                                );
                              }
                              // Signed 15k
                              if (t15?.declaration_signed) {
                                const bg = ei === 0 ? '#D4EDDA' : '#E3F2FD';
                                const bd = ei === 0 ? '#28A745' : '#2196F3';
                                const tc = ei === 0 ? '#155724' : '#1565C0';
                                blocks.push(
                                  <View key={`s15-${yr}`} style={{ backgroundColor: bg, borderWidth: 1, borderColor: bd, borderRadius: 8, padding: 12, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: tc, textAlign: 'center', marginBottom: 4 }}>✅ Anno {yr}: Dichiarazione €15.000 firmata</Text>
                                    <Text style={{ fontSize: 13, color: tc, textAlign: 'center', fontStyle: 'italic' }}>{(ei === 0 && Number((athlete as any)?.other_annual_compensation || 0) >= 15000) ? 'Soglia già superata all\'ingresso (pregressi oltre i €15.000): comunicazione dovuta dalla prima quietanza.' : <>Soglia fiscale comunicata{(t15?.threshold_month >= 1 && t15?.threshold_month <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{mn[t15.threshold_month]}</Text>{')'}</> : null}</>}</Text>
                                  </View>
                                );
                              }
                              return blocks.length > 0 ? <View key={`blk-${yr}`} style={{ gap: 10 }}>{blocks}</View> : null;
                            })}
                          </View>
                        )}
                      </View>
                    );
                  })()}

                  {/* 🆕 22/02/2026 — Già Percepito + Genera Quietanza (in fondo, dopo le warning soglie) */}
                  {athlete?.contract_start_date && athlete?.contract_end_date && (
                    <View style={{ marginTop: 12 }}>
                      <TouchableOpacity
                        style={{ padding: 12, backgroundColor: '#E3F2FD', borderRadius: 8, borderWidth: 1, borderColor: '#90CAF9', marginBottom: 12 }}
                        onPress={() => setReceiptsModalVisible(true)}
                        activeOpacity={0.7}
                        data-testid="admin-athlete-gia-percepito-btn"
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={{ color: '#1565C0', fontWeight: '500', fontSize: 13 }}>💰 Già Percepito:</Text>
                            <Ionicons name="chevron-forward" size={14} color="#1565C0" style={{ marginLeft: 4 }} />
                          </View>
                          <Text style={{ fontWeight: 'bold', color: '#1565C0', fontSize: 14 }}>
                            {formatCurrency(signedReceipts
                              .filter((r: any) => r.receipt_signed)
                              .reduce((sum: number, r: any) => sum + (r.amount_gross || r.amount || 0), 0)
                            )}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11, color: '#666', marginTop: 4 }}>
                          {signedReceipts.filter((r: any) => r.receipt_signed).length} quietanze firmate - Tocca per vedere
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={{ backgroundColor: '#34C759', borderRadius: 8, padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                        onPress={() => {
                          // 🆕 28/06/2026 — Apre modale "Genera Quietanza Personalizzata" (replica flusso coach)
                          setNewReceiptAmount(String(athlete?.monthly_compensation ?? 0));
                          setNewReceiptMonth(new Date().getMonth() + 1);
                          setNewReceiptYear(new Date().getFullYear());
                          setCreateReceiptModalVisible(true);
                        }}
                        data-testid="admin-genera-quietanza-personalizzata-btn"
                      >
                        <Ionicons name="add-circle-outline" size={18} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Genera Quietanza Personalizzata</Text>
                      </TouchableOpacity>

                      {/* 🛠️ 10/07/2026 (v7.15) — Bottone diagnostico + normalizzazione record legacy.
                          Serve a chiarire discrepanze tipo "Già Percepito €750 ma nessun mese firmato". */}
                      <TouchableOpacity
                        style={{ backgroundColor: '#6A1B9A', borderRadius: 8, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}
                        onPress={async () => {
                          try {
                            const diag = await api.get(`/admin/athletes/${id}/compensation/receipts/diagnostic`);
                            const t = diag.data.totals;
                            const details = `Record totali: ${t.records}\nFirmati: ${t.signed_records}\nSomma firmati: €${t.signed_total_eur}\nRecord legacy con mese in stringa: ${t.legacy_month_strings}\nRecord senza campo receipt_signed: ${t.missing_receipt_signed_field}`;
                            if (!t.needs_normalization) {
                              const msgOk = `✅ Nessuna anomalia:\n\n${details}`;
                              if (Platform.OS === 'web') { window.alert(msgOk); } else { Alert.alert('Diagnostica quietanze', msgOk); }
                              return;
                            }
                            const doIt = Platform.OS === 'web'
                              ? window.confirm(`⚠ Trovati record da normalizzare:\n\n${details}\n\nProcedo a convertirli in formato moderno? (idempotente, nessun dato viene cancellato)`)
                              : await new Promise<boolean>((res) => Alert.alert('Normalizza quietanze legacy', `${details}\n\nProcedo?`, [
                                  { text: 'Annulla', style: 'cancel', onPress: () => res(false) },
                                  { text: 'Normalizza', onPress: () => res(true) },
                                ]));
                            if (!doIt) return;
                            const r = await api.post(`/admin/athletes/${id}/compensation/normalize-legacy`);
                            const msg = `✅ Normalizzati ${r.data.records_updated} record.`;
                            if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Fatto', msg); }
                            // Ricarica quietanze
                            const rec = await api.get(`/athletes/${id}/compensation/receipts`);
                            setSignedReceipts(Array.isArray(rec.data) ? rec.data : []);
                          } catch (e: any) {
                            const msg = e?.response?.data?.detail || 'Errore diagnostica';
                            if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Errore', msg); }
                          }
                        }}
                        data-testid="admin-normalize-receipts-btn"
                      >
                        <Ionicons name="construct-outline" size={16} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🩺 Diagnostica quietanze (legacy fix)</Text>
                      </TouchableOpacity>

                      {/* 🧪 Utente di test — escludi dai report */}
                      <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F3E5F5', borderRadius: 8, borderWidth: 1, borderColor: '#CE93D8' }}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#6A1B9A' }}>🧪 Atleta di test</Text>
                          <Text style={{ fontSize: 11, color: '#8E24AA' }}>Escluso da report commercialista, Prima Nota pagamenti e generazione quietanze</Text>
                        </View>
                        <Switch
                          value={!!athlete?.is_test_user}
                          onValueChange={async (v) => {
                            try {
                              await api.patch(`/admin/athletes/${id}/test-flag`, { is_test_user: v });
                              loadData();
                            } catch (e: any) {
                              const msg = e?.response?.data?.detail || 'Errore';
                              if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Errore', msg); }
                            }
                          }}
                        />
                      </View>

                      {/* 🗑️ Azzera compensi (con scelta) */}
                      <TouchableOpacity
                        style={{ backgroundColor: '#C62828', borderRadius: 8, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}
                        onPress={async () => {
                          const mode = await chooseResetMode(athlete?.full_name);
                          if (!mode) return;
                          try {
                            await api.delete(`/admin/athletes/${id}/compensation/reset-all?mode=${mode}`);
                            const msg = mode === 'unsigned'
                              ? '✅ Eliminate le quietanze NON firmate (i firmati sono stati mantenuti).'
                              : '✅ Tutte le quietanze e i compensi sono stati eliminati.';
                            if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Fatto', msg); }
                            try {
                              const rec = await api.get(`/athletes/${id}/compensation/receipts`);
                              setSignedReceipts(Array.isArray(rec.data) ? rec.data : []);
                            } catch {}
                            loadData();
                          } catch (e: any) {
                            const msg = e?.response?.data?.detail || 'Errore durante l\'azzeramento';
                            if (Platform.OS === 'web') { window.alert(msg); } else { Alert.alert('Errore', msg); }
                          }
                        }}
                        data-testid="admin-athlete-reset-all-btn"
                      >
                        <Ionicons name="trash-outline" size={16} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🗑️ Azzera compensi</Text>
                      </TouchableOpacity>

                    </View>
                  )}

                  {/* 🆕 13/06/2026 — Riepilogo Compensi Doppio Ruolo: RIMOSSO da qui
                      e spostato in /admin/persona/[id]/compensi (Step 2). */}
                  {athlete?.id && <DualRoleHubBanner personId={athlete.id} currentRole="atleta" />}

                  {/* 🆕 FASE 2B — Promozione Atleta PRO a Coach (dual-role) */}
                  {linkedCoach ? (
                    <View
                      data-testid="linked-coach-badge"
                      style={{
                        marginTop: 14,
                        backgroundColor: '#0D1B2A',
                        borderRadius: 12,
                        padding: 16,
                        shadowColor: '#000',
                        shadowOpacity: 0.15,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 4 },
                        elevation: 4,
                      }}
                    >
                      {/* Header */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                        <View style={{
                          width: 36, height: 36, borderRadius: 18, backgroundColor: '#1565C0',
                          alignItems: 'center', justifyContent: 'center', marginRight: 10,
                        }}>
                          <Ionicons name="people-circle" size={22} color="#fff" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '800', color: '#fff', fontSize: 15 }}>
                            Anche Coach (Doppio Ruolo)
                          </Text>
                          <Text style={{ fontSize: 11, color: '#90CAF9', marginTop: 1 }}>
                            Atleta retribuito + collaboratore tecnico
                          </Text>
                        </View>
                      </View>

                      {/* Info coach */}
                      <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 12 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                          <Text style={{ fontSize: 12, color: '#B0BEC5' }}>Email Coach</Text>
                          <Text style={{ fontSize: 12, color: '#fff', fontWeight: '600' }}>{linkedCoach.coach_email}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                          <Text style={{ fontSize: 12, color: '#B0BEC5' }}>Squadre</Text>
                          <Text style={{ fontSize: 12, color: '#fff', fontWeight: '600' }}>{(linkedCoach.assigned_teams || []).join(', ') || '—'}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: '#B0BEC5' }}>Compenso Coach</Text>
                          <Text style={{ fontSize: 13, color: '#FFD54F', fontWeight: '800' }}>€ {Number(linkedCoach.monthly_compensation || 0).toFixed(2)}/mese</Text>
                        </View>
                      </View>

                      {/* Info soglie cumulative */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 }}>
                        <Ionicons name="checkmark-circle" size={14} color="#66BB6A" />
                        <Text style={{ fontSize: 11, color: '#B0BEC5', flex: 1 }}>
                          Soglie €5K/€15K calcolate cumulativamente (atleta + coach)
                        </Text>
                      </View>

                      {/* A — Pulsante primario "Apri scheda Coach" */}
                      <TouchableOpacity
                        data-testid="open-linked-coach-btn"
                        onPress={() => router.push(`/admin/coach/${linkedCoach.coach_user_id}`)}
                        style={{
                          marginTop: 14,
                          backgroundColor: '#1565C0',
                          borderRadius: 10,
                          paddingVertical: 13,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        <Ionicons name="open" size={18} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>
                          Apri scheda Coach
                        </Text>
                      </TouchableOpacity>

                      {/* Separatore */}
                      <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 16, marginBottom: 10 }} />

                      {/* B — Azione distruttiva secondaria "Rimuovi ruolo Coach" */}
                      <TouchableOpacity
                        data-testid="unlink-coach-btn"
                        onPress={() => {
                          Alert.alert(
                            'Rimuovere il ruolo Coach?',
                            "L'atleta tornerà ad essere solo Atleta PRO. Il profilo Coach verrà eliminato (con squadre e impostazioni). Potrai ricrearlo in qualsiasi momento. Le quietanze coach già firmate impediscono la rimozione.",
                            [
                              { text: 'Annulla', style: 'cancel' },
                              { text: 'Rimuovi ruolo Coach', style: 'destructive', onPress: async () => {
                                try {
                                  await api.delete(`/admin/athletes/${id}/promote-to-coach`);
                                  setLinkedCoach(null);
                                  Alert.alert('OK', 'Ruolo Coach rimosso correttamente.');
                                } catch (e: any) {
                                  Alert.alert('Errore', e?.response?.data?.detail || 'Rimozione fallita');
                                }
                              }},
                            ]
                          );
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          paddingVertical: 8,
                        }}
                      >
                        <Ionicons name="person-remove-outline" size={14} color="#EF9A9A" />
                        <Text style={{ color: '#EF9A9A', fontSize: 12, fontWeight: '600' }}>
                          Rimuovi ruolo Coach
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      data-testid="promote-to-coach-btn"
                      onPress={openPromoteToCoachModal}
                      style={{
                        marginTop: 12, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#FFF8E1',
                        borderRadius: 8, borderWidth: 1, borderColor: '#F9A825',
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                      }}
                    >
                      <Text style={{ fontWeight: '700', color: '#F57F17', fontSize: 13, flex: 1 }}>
                        🎓 Aggiungi anche come Coach
                      </Text>
                      <Ionicons name="add-circle" size={22} color="#F57F17" />
                    </TouchableOpacity>
                  )}
              </>
            )}
          </>
        )}

        {/* PRESENZE TAB */}
        {activeTab === 'presenze' && (
          <>
          {/* 🐛 28/07/2026 — Regole FIPAV Minorenni: qui i contatori (presenze
              Serie Superiore max 10, campionati categoria max 2, gare settimanali
              max 3) sono nel loro contesto naturale. Si nasconde da solo se la
              feature FIPAV non è abilitata per la società. */}
          {athlete?.id && <FipavAthleteRulesPanel athleteId={athlete.id} />}
          {/* 🆕 29/07/2026 — Calendario Gare con export .ics */}
          {athlete?.id && <AthleteMatchesCard athleteId={athlete.id} athleteName={athlete?.full_name} />}
          {/* 🆕 22/02/2026 — Card "Periodo di Prova" (solo atleti quota in trial) — spostata da Anagrafica */}
          {athlete.status === 'trial' && athleteType === 'quota' && (() => {
            // 🆕 05/07/2026 — La prova è ATTIVA solo se:
            //  1) la dichiarazione è stata firmata
            //  2) il coach ha fatto la prima scansione QR (trial_start_date valorizzato)
            // I 7gg / 3 allenamenti decorrono dalla prima scansione.
            const trialActive = !!athlete.trial_document_generated && !!athlete.trial_start_date;
            return (
            <View style={styles.card}>
              <Text style={[styles.cardTitle, { marginTop: 0 }]}>🏁 Periodo di Prova</Text>
              <View style={{ backgroundColor: trialActive ? '#E3F2FD' : '#F3E5F5', borderRadius: 10, padding: 14, borderLeftWidth: 3, borderLeftColor: trialActive ? '#1976D2' : '#9C27B0', marginTop: 8 }} data-testid="admin-trial-info-box">
                <Text style={{ fontSize: 15, fontWeight: '700', color: trialActive ? '#1565C0' : '#7B1FA2', marginBottom: 8 }}>
                  {trialActive ? 'Periodo di prova attivo' : 'In attesa di inizio prova'}
                </Text>
                {!trialActive && (
                  <Text style={{ fontSize: 12, color: '#7B1FA2', marginBottom: 8, fontStyle: 'italic' }}>
                    {!athlete.trial_document_generated
                      ? 'La dichiarazione di prova deve essere firmata dal genitore.'
                      : 'La prova partirà al primo allenamento (scansione QR del coach).'}
                  </Text>
                )}
                {trialActive && (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Ionicons name="calendar-outline" size={16} color="#1976D2" />
                      <Text style={{ fontSize: 13, color: '#333' }}>
                        Inizio: <Text style={{ fontWeight: '700' }}>{new Date(athlete.trial_start_date).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })}</Text>
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Ionicons name="calendar" size={16} color="#1976D2" />
                      <Text style={{ fontSize: 13, color: '#333' }}>
                        Scadenza: <Text style={{ fontWeight: '700' }}>{athlete.trial_end_date ? new Date(athlete.trial_end_date).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '-'}</Text>
                      </Text>
                    </View>
                    {trialStatus && (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <Ionicons name="fitness" size={16} color="#1976D2" />
                          <Text style={{ fontSize: 13, color: '#333' }}>
                            <Text style={{ fontWeight: '700' }}>{trialStatus.sessions_remaining}</Text> allenamenti disponibili ({trialStatus.sessions_count}/{trialStatus.max_sessions})
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <Ionicons name="calendar" size={16} color="#1976D2" />
                          <Text style={{ fontSize: 13, color: '#333' }}>
                            <Text style={{ fontWeight: '700' }}>{trialStatus.days_remaining}</Text> giorni rimanenti
                          </Text>
                        </View>
                      </>
                    )}
                  </>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <Ionicons name={athlete.trial_document_generated ? "checkmark-circle" : "close-circle"} size={16} color={athlete.trial_document_generated ? '#4CAF50' : '#E53935'} />
                  <Text style={{ fontSize: 13, color: athlete.trial_document_generated ? '#4CAF50' : '#E53935', fontWeight: '600' }}>
                    {athlete.trial_document_generated ? 'Dichiarazione di prova firmata' : 'Dichiarazione non ancora firmata'}
                  </Text>
                </View>
                {(athlete.status === 'trial' || athlete.status === 'pending_trial') && !(trialStatus && trialStatus.trial_expired) && (
                  <TouchableOpacity
                    onPress={handleForceEndTrial}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: 8, backgroundColor: '#FB8C00' }}
                    testID="force-end-trial-btn"
                  >
                    <Ionicons name="flag" size={16} color="#fff" />
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Termina prova ora</Text>
                  </TouchableOpacity>
                )}
                {(athlete.status === 'trial' || athlete.status === 'pending_trial') && (
                  <TouchableOpacity
                    onPress={handleSkipTrialActivate}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, paddingVertical: 10, borderRadius: 8, backgroundColor: '#2E7D32' }}
                    testID="skip-trial-activate-btn"
                  >
                    <Ionicons name="checkmark-done" size={16} color="#fff" />
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Annulla prova e attiva</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            );
          })()}

          {/* 🆕 22/02/2026 — Card "Squadra" spostata qui da Anagrafica */}
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <SportIcon size={20} />
                <Text style={[styles.cardTitle, { marginLeft: 6, marginTop: 0 }]}>Squadra</Text>
              </View>
              {/* 🆕 28/06/2026 — Toggle ✏️/✕ inline per modificare la squadra direttamente dal tab Presenze */}
              <TouchableOpacity
                onPress={() => setEditing(!editing)}
                data-testid="toggle-edit-team-presenze"
                style={{ padding: 6 }}
              >
                <Text style={{ fontSize: 18 }}>{editing ? '✕' : '✏️'}</Text>
              </TouchableOpacity>
            </View>
            {editing ? (
              <>
                {/* 🆕 08/07/2026 — Lista dinamica squadre (illimitate).
                    La prima squadra è la Principale, le successive sono Secondarie.
                    Ogni riga può essere espansa per cambiare la squadra o rimossa. */}
                {(editData.team_ids || []).map((tid: string, idx: number) => {
                  const isPrimary = idx === 0;
                  const teamName = allTeams.find(t => t.id === tid)?.name || '(non trovata)';
                  const isExpanded = expandedTeamSlot === idx;
                  // squadre disponibili = tutte tranne quelle già presenti in altri slot
                  const usedInOtherSlots = (editData.team_ids || []).filter((_id: string, j: number) => j !== idx);
                  const availableTeams = allTeams.filter(t => !usedInOtherSlots.includes(t.id));
                  return (
                    <View key={`team-slot-${idx}`} style={{ marginBottom: 8 }}>
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                          backgroundColor: isPrimary ? '#F0F7FF' : '#F5F5F5', borderRadius: 10, padding: 12,
                        }}
                        onPress={() => setExpandedTeamSlot(isExpanded ? null : idx)}
                        data-testid={`toggle-team-slot-${idx}`}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: isPrimary ? '#007AFF' : '#666' }}>
                            {isPrimary ? 'Squadra Principale' : `Squadra ${idx + 1}`}
                          </Text>
                          {!isExpanded && (
                            <Text style={{ fontSize: 13, color: '#333', marginTop: 2 }}>{teamName}</Text>
                          )}
                        </View>
                        {!isPrimary && (
                          <TouchableOpacity
                            style={{ padding: 4, marginRight: 8 }}
                            onPress={() => {
                              const next = [...(editData.team_ids || [])];
                              next.splice(idx, 1);
                              setEditData({
                                ...editData,
                                team_ids: next,
                                team_id: next[0] || '',
                                team_id_2: next[1] || '',
                              });
                              setExpandedTeamSlot(null);
                            }}
                            data-testid={`remove-team-slot-${idx}`}
                          >
                            <Ionicons name="trash-outline" size={20} color="#E53935" />
                          </TouchableOpacity>
                        )}
                        <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={20} color={isPrimary ? '#007AFF' : '#666'} />
                      </TouchableOpacity>
                      {isExpanded && (
                        <View style={styles.teamSelector}>
                          {availableTeams.map((t) => (
                            <TouchableOpacity
                              key={t.id}
                              style={[
                                styles.teamOption,
                                tid === t.id && styles.teamOptionSelected,
                              ]}
                              onPress={() => {
                                const next = [...(editData.team_ids || [])];
                                next[idx] = t.id;
                                setEditData({
                                  ...editData,
                                  team_ids: next,
                                  team_id: next[0] || '',
                                  team_id_2: next[1] || '',
                                });
                              }}
                              data-testid={`team-slot-${idx}-option-${t.id}`}
                            >
                              <Ionicons
                                name={tid === t.id ? 'radio-button-on' : 'radio-button-off'}
                                size={20}
                                color={tid === t.id ? '#007AFF' : '#999'}
                              />
                              <Text style={[
                                styles.teamOptionText,
                                tid === t.id && styles.teamOptionTextSelected,
                              ]}>{t.name}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}

                {/* Bottone "Aggiungi squadra" — mostra il selettore per una nuova squadra */}
                {(() => {
                  const currentIds = editData.team_ids || [];
                  const remaining = allTeams.filter(t => !currentIds.includes(t.id));
                  if (remaining.length === 0) return null;
                  return (
                    <View style={{ marginTop: 4 }}>
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                          backgroundColor: '#E8F5E9', borderRadius: 10, padding: 12,
                          borderWidth: 1, borderColor: '#4CAF50', borderStyle: 'dashed',
                        }}
                        onPress={() => setShowAddTeamSelector(!showAddTeamSelector)}
                        data-testid="add-team-button"
                      >
                        <Ionicons name="add-circle-outline" size={20} color="#2E7D32" />
                        <Text style={{ fontSize: 14, fontWeight: '600', color: '#2E7D32' }}>
                          {currentIds.length === 0 ? 'Aggiungi squadra' : 'Aggiungi un\'altra squadra'}
                        </Text>
                      </TouchableOpacity>
                      {showAddTeamSelector && (
                        <View style={styles.teamSelector}>
                          {remaining.map((t) => (
                            <TouchableOpacity
                              key={t.id}
                              style={styles.teamOption}
                              onPress={() => {
                                const next = [...currentIds, t.id];
                                setEditData({
                                  ...editData,
                                  team_ids: next,
                                  team_id: next[0] || '',
                                  team_id_2: next[1] || '',
                                });
                                setShowAddTeamSelector(false);
                              }}
                              data-testid={`add-team-option-${t.id}`}
                            >
                              <Ionicons name="radio-button-off" size={20} color="#999" />
                              <Text style={styles.teamOptionText}>{t.name}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })()}
              </>
            ) : (
              <>
                {/* Read-only: mostra tutte le squadre in team_ids (fallback su legacy fields). */}
                {(() => {
                  const readIds: string[] = (Array.isArray(athlete?.team_ids) && (athlete?.team_ids as string[]).length > 0)
                    ? (athlete?.team_ids as string[])
                    : [athlete?.team_id, athlete?.team_id_2].filter((x: any) => !!x) as string[];
                  if (readIds.length === 0) {
                    return (
                      <View style={styles.infoRow}>
                        <Text style={styles.label}>Squadra Principale</Text>
                        <Text style={styles.value}>-</Text>
                      </View>
                    );
                  }
                  return readIds.map((tid, idx) => {
                    const name = allTeams.find(t => t.id === tid)?.name || (idx === 0 ? (team?.name || '-') : '-');
                    return (
                      <View key={`ro-team-${idx}`} style={styles.infoRow}>
                        <Text style={styles.label}>{idx === 0 ? 'Squadra Principale' : `Squadra ${idx + 1}`}</Text>
                        <Text style={[
                          styles.value,
                          idx === 0 ? { color: '#E53935', fontWeight: 'bold' } : {},
                        ]}>
                          {name}
                        </Text>
                      </View>
                    );
                  });
                })()}
              </>
            )}
            {/* 🆕 28/06/2026 — Save button in-line per salvare la modifica squadra dal tab Presenze */}
            {editing && (
              <TouchableOpacity
                style={{
                  marginTop: 16, backgroundColor: '#007AFF', borderRadius: 10, padding: 14,
                  alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8,
                  opacity: saving ? 0.6 : 1,
                }}
                onPress={handleSaveData}
                disabled={saving}
                data-testid="save-team-presenze"
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={20} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>💾 SALVA SQUADRA</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>📅 Statistiche Presenze</Text>
            {stats ? (
              <>
                <View style={styles.statRow}>
                  <View style={styles.statInfo}>
                    <Ionicons name="calendar-outline" size={20} color="#007AFF" />
                    <Text style={styles.statLabel}>Settimana</Text>
                  </View>
                  <View style={styles.statValues}>
                    <Text style={styles.statCount}>{stats.weekly_attendances} presenze</Text>
                    <View style={[styles.percentBadge, { backgroundColor: getPercentageColor(stats.weekly_percentage) + '20' }]}>
                      <Text style={[styles.percentText, { color: getPercentageColor(stats.weekly_percentage) }]}>
                        {stats.weekly_percentage}%
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.statRow}>
                  <View style={styles.statInfo}>
                    <Ionicons name="calendar" size={20} color="#FF9500" />
                    <Text style={styles.statLabel}>Mese</Text>
                  </View>
                  <View style={styles.statValues}>
                    <Text style={styles.statCount}>{stats.monthly_attendances} presenze</Text>
                    <View style={[styles.percentBadge, { backgroundColor: getPercentageColor(stats.monthly_percentage) + '20' }]}>
                      <Text style={[styles.percentText, { color: getPercentageColor(stats.monthly_percentage) }]}>
                        {stats.monthly_percentage}%
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.statRow}>
                  <View style={styles.statInfo}>
                    <Ionicons name="stats-chart" size={20} color="#5856D6" />
                    <Text style={styles.statLabel}>Totale</Text>
                  </View>
                  <View style={styles.statValues}>
                    <Text style={styles.statCount}>{stats.total_attendances} presenze</Text>
                    <View style={[styles.percentBadge, { backgroundColor: getPercentageColor(stats.total_percentage) + '20' }]}>
                      <Text style={[styles.percentText, { color: getPercentageColor(stats.total_percentage) }]}>
                        {stats.total_percentage}%
                      </Text>
                    </View>
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.emptyPayments}>
                <Ionicons name="calendar-outline" size={32} color="#ccc" />
                <Text style={styles.emptyText}>Nessuna statistica</Text>
              </View>
            )}
          </View>
          </>
        )}

        <View style={{ height: editing ? 100 : 40 }} />
      </ScrollView>

      {/* QR Code Modal */}
      <Modal
        visible={qrModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setQrModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.qrModalContent}>
            <Text style={styles.qrModalTitle}>{athlete.full_name}</Text>
            <View ref={qrCodeRef} collapsable={false} style={styles.qrModalImageContainer}>
              <Image
                source={{ uri: athlete.qr_code?.startsWith('data:') ? athlete.qr_code : `data:image/png;base64,${athlete.qr_code}` }}
                style={styles.qrModalImage}
                resizeMode="contain"
              />
              <Text style={styles.qrModalCodeText}>Codice: {athlete.qr_identifier || athlete.athlete_code || athlete.id}</Text>
            </View>
            <Text style={styles.qrModalInstructions}>
              Mostra questo QR code al coach per registrare la presenza
            </Text>
            <View style={styles.qrButtonsRow}>
              <TouchableOpacity
                style={[styles.qrActionButton, styles.printButton]}
                onPress={printQRCode}
                data-testid="qr-print-button"
              >
                <Ionicons name="print" size={20} color="#fff" />
                <Text style={styles.qrActionButtonText}>Stampa</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.qrActionButton, styles.shareButton]}
                onPress={shareQRCode}
                data-testid="qr-share-button"
              >
                <Ionicons name="share-outline" size={20} color="#fff" />
                <Text style={styles.qrActionButtonText}>Condividi</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.qrCloseButton}
              onPress={() => setQrModalVisible(false)}
            >
              <Text style={styles.qrCloseButtonText}>Chiudi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Floating Save Button */}
      {editing && (
        <View style={styles.floatingSaveContainer}>
          <TouchableOpacity
            style={[styles.floatingSaveButton, saving && styles.floatingSaveButtonDisabled]}
            onPress={handleSaveData}
            disabled={saving}
            testID="athlete-floating-save-btn"
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="checkmark" size={24} color="#fff" />
                <Text style={styles.floatingSaveText}>SALVA MODIFICHE</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Add/Edit Payment Modal */}
      <Modal
        visible={paymentModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          setPaymentModalVisible(false);
          setEditingPaymentId(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollContent}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingPaymentId ? 'Modifica Pagamento' : 'Nuovo Pagamento'}
            </Text>
            
            {/* IMPORTANTE: Banner di conferma atleta */}
            <View style={styles.athleteConfirmBanner} data-testid="payment-athlete-confirm-banner">
              <Text style={styles.athleteConfirmLabel}>Pagamento per:</Text>
              <Text style={styles.athleteConfirmName}>
                {athlete?.last_name?.toUpperCase()} {athlete?.first_name?.toUpperCase()}
              </Text>
              <Text style={styles.athleteConfirmTeam}>
                {athlete?.team_name || 'Squadra non assegnata'}
              </Text>
            </View>
            
            <Text style={styles.inputLabel}>Importo (€) *</Text>
            <TextInput
              style={styles.input}
              value={newPayment.amount}
              onChangeText={(t) => setNewPayment({...newPayment, amount: t})}
              keyboardType="decimal-pad"
              placeholder="Es: 150"
              placeholderTextColor="#999"
            />
            
            <Text style={styles.inputLabel}>Data Pagamento (GG/MM/AAAA) *</Text>
            <TextInput
              style={styles.input}
              value={newPayment.paid_date}
              onChangeText={(t) => setNewPayment({...newPayment, paid_date: formatDateInputAuto(t)})}
              placeholder="Es: 15/01/2025"
              placeholderTextColor="#999"
              keyboardType="number-pad"
              maxLength={10}
            />
            
            <Text style={styles.inputLabel}>Causale/Descrizione</Text>
            <TextInput
              style={styles.input}
              value={newPayment.description}
              onChangeText={(t) => setNewPayment({...newPayment, description: t})}
              placeholder="Es: Quota Gennaio-Febbraio"
              placeholderTextColor="#999"
            />
            
            <Text style={styles.inputLabel}>Metodo di Pagamento</Text>
            <View style={styles.paymentMethodRow}>
              {['Bonifico', 'POS', 'Contanti', 'Assegno'].map((method) => (
                <TouchableOpacity
                  key={method}
                  style={[
                    styles.paymentMethodBtn,
                    newPayment.payment_method === method && styles.paymentMethodBtnActive
                  ]}
                  onPress={() => setNewPayment({...newPayment, payment_method: method, is_cash: method === 'Contanti'})}
                >
                  <Text style={[
                    styles.paymentMethodBtnText,
                    newPayment.payment_method === method && styles.paymentMethodBtnTextActive
                  ]}>{method}</Text>
                </TouchableOpacity>
              ))}
            </View>
            
            <Text style={styles.inputLabel}>Note</Text>
            <TextInput
              style={styles.input}
              value={newPayment.notes}
              onChangeText={(t) => setNewPayment({...newPayment, notes: t})}
              placeholder="Note opzionali"
              placeholderTextColor="#999"
            />
            
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  setPaymentModalVisible(false);
                  setEditingPaymentId(null);
                }}
              >
                <Text style={styles.cancelBtnText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, savingPayment && { opacity: 0.7 }]}
                onPress={handleAddPayment}
                disabled={savingPayment}
              >
                <Text style={styles.saveBtnText}>
                  {savingPayment ? 'Salvataggio...' : 'Salva'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          </ScrollView>
        </View>
      </Modal>

      {/* 🆕 FASE 2B — Modal Promozione Atleta a Coach */}
      <Modal
        visible={promoteCoachModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setPromoteCoachModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxWidth: 480 }]}>
            <View style={styles.modalHeader}>
              <Ionicons name="people-circle" size={32} color="#F57F17" />
              <Text style={[styles.modalTitle, { color: '#F57F17' }]}>Promuovi a Coach</Text>
            </View>
            <Text style={[styles.modalSubtitle, { marginBottom: 12 }]}>
              Crea un secondo profilo Coach per <Text style={{ fontWeight: '700' }}>{athlete?.full_name}</Text>.{'\n'}
              L'atleta userà <Text style={{ fontWeight: '700' }}>le SUE stesse credenziali</Text> per il login,
              e dalla dashboard troverà il pulsante "Passa a Modalità Coach". Le soglie €5K/€15K vengono calcolate cumulativamente.
            </Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {/* Team */}
              <Text style={{ fontWeight: '600', marginBottom: 4, marginTop: 4 }}>Squadra assegnata *</Text>
              <View style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 8 }}>
                <Picker
                  selectedValue={promoteCoachTeamId}
                  onValueChange={setPromoteCoachTeamId}
                  data-testid="promote-coach-team-picker"
                >
                  <Picker.Item label="-- Seleziona squadra --" value="" />
                  {promoteCoachAvailableTeams.map((t) => (
                    <Picker.Item key={t.id} label={t.name} value={t.id} />
                  ))}
                </Picker>
              </View>
              {/* Livello */}
              <Text style={{ fontWeight: '600', marginBottom: 4, marginTop: 12 }}>Livello / Grado (opzionale)</Text>
              {promoteCoachLevels.length > 0 ? (
                <View style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 8 }}>
                  <Picker
                    selectedValue={promoteCoachLevel}
                    onValueChange={setPromoteCoachLevel}
                    data-testid="promote-coach-level-picker"
                  >
                    <Picker.Item label="-- Nessuno --" value="" />
                    {promoteCoachLevels.map((lvl) => (
                      <Picker.Item key={lvl} label={lvl} value={lvl} />
                    ))}
                  </Picker>
                </View>
              ) : (
                <View
                  data-testid="promote-coach-no-levels-warning"
                  style={{
                    padding: 10, backgroundColor: '#FFF3E0',
                    borderRadius: 8, borderWidth: 1, borderColor: '#F57C00',
                  }}
                >
                  <Text style={{ fontSize: 12, color: '#E65100', marginBottom: 6 }}>
                    Nessun livello configurato per la società. Aggiungili da
                    Impostazioni → Altro → Livelli/Gradi Coach.
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setPromoteCoachModalVisible(false);
                      router.push('/admin/settings/other');
                    }}
                  >
                    <Text style={{ color: '#1976D2', fontWeight: '600', fontSize: 13 }}>
                      → Apri Impostazioni
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              {/* Compenso */}
              <Text style={{ fontWeight: '600', marginBottom: 4, marginTop: 12 }}>Compenso mensile coach (€)</Text>
              <TextInput
                data-testid="promote-coach-compensation-input"
                value={promoteCoachCompensation}
                onChangeText={setPromoteCoachCompensation}
                placeholder="0.00"
                keyboardType="decimal-pad"
                style={styles.input}
              />

              {/* 🆕 30/06/2026 — Periodo contratto coach (Giulia: 01/10/25 - 15/05/26).
                  Default: 01/10 → 30/06 della stagione sportiva corrente. */}
              <Text style={{ fontWeight: '600', marginBottom: 4, marginTop: 12 }}>Periodo contratto coach</Text>
              <Text style={{ fontSize: 11, color: '#666', marginBottom: 6, fontStyle: 'italic' }}>
                Default stagione sportiva (1° ottobre → 30 giugno). Modificabile.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 2 }}>Dal</Text>
                  <TextInput
                    data-testid="promote-coach-contract-start-input"
                    value={promoteCoachContractStart}
                    onChangeText={(v) => setPromoteCoachContractStart(formatDateInputAuto(v))}
                    placeholder="gg/mm/aaaa"
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 2 }}>Al</Text>
                  <TextInput
                    data-testid="promote-coach-contract-end-input"
                    value={promoteCoachContractEnd}
                    onChangeText={(v) => setPromoteCoachContractEnd(formatDateInputAuto(v))}
                    placeholder="gg/mm/aaaa"
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', marginTop: 16, gap: 8 }}>
              <TouchableOpacity
                data-testid="promote-coach-cancel-btn"
                onPress={() => setPromoteCoachModalVisible(false)}
                style={[styles.cancelBtn, { flex: 1 }]}
              >
                <Text style={styles.cancelBtnText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                data-testid="promote-coach-submit-btn"
                onPress={submitPromoteToCoach}
                disabled={promoteCoachSubmitting}
                style={[styles.saveBtn, { flex: 1, backgroundColor: '#F57F17' }]}
              >
                <Text style={styles.saveBtnText}>
                  {promoteCoachSubmitting ? 'Creazione...' : 'Crea Coach'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Withdraw Modal */}
      <Modal
        visible={withdrawModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setWithdrawModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="remove-circle" size={32} color="#FF3B30" />
              <Text style={styles.modalTitleDanger}>Ritira Atleta</Text>
            </View>
            <Text style={styles.modalSubtitle}>
              L'atleta non sarà più visibile nella squadra e non potrà accedere agli allenamenti.
            </Text>
            <Text style={styles.inputLabel}>Motivo del ritiro (opzionale)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Es: Trasferimento ad altra squadra"
              placeholderTextColor="#999"
              value={withdrawReason}
              onChangeText={setWithdrawReason}
              multiline
            />
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => {
                  setWithdrawModalVisible(false);
                  setWithdrawReason('');
                }}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonDanger]}
                onPress={handleWithdrawAthlete}
                disabled={withdrawing}
              >
                <Text style={styles.modalButtonDangerText}>
                  {withdrawing ? 'Ritiro...' : 'Conferma Ritiro'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 🆕 12/08/2026 — Modal a 2 scelte "Rinuncia alla prova" */}
      <Modal
        visible={showWaiveChoice}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowWaiveChoice(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, overflow: 'hidden' }}>
            <View style={{ backgroundColor: '#2E7D32', paddingVertical: 16, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Rinuncia alla prova</Text>
              <TouchableOpacity onPress={() => setShowWaiveChoice(false)} testID="waive-choice-close">
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 20 }}>
              <Text style={{ fontSize: 13, color: '#555', marginBottom: 16, lineHeight: 19 }}>
                Scegli come procedere per {athlete?.first_name} {athlete?.last_name}:
              </Text>

              {/* Opzione A — resta */}
              <TouchableOpacity
                style={{ borderWidth: 1.5, borderColor: '#2E7D32', borderRadius: 12, padding: 14, marginBottom: 12, backgroundColor: '#F1F8E9', opacity: waivingTrial ? 0.6 : 1 }}
                onPress={handleAdminWaiveTrial}
                disabled={waivingTrial}
                testID="waive-choice-stay"
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Ionicons name="shield-checkmark" size={20} color="#2E7D32" />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#1B5E20', flex: 1 }}>
                    Rinuncia alla prova, firma la privacy e resta in {societyData?.name || societyData?.ragione_sociale || societyData?.society_name || 'società'}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: '#558B2F', lineHeight: 17 }}>
                  Ricordati di inserire la data di emissione del certificato medico e consegnare l&apos;originale in società.
                </Text>
              </TouchableOpacity>

              {/* Opzione B — lascia */}
              <TouchableOpacity
                style={{ borderWidth: 1.5, borderColor: '#C62828', borderRadius: 12, padding: 14, backgroundColor: '#FFEBEE' }}
                onPress={() => { setShowWaiveChoice(false); setDeleteConfirmText(''); setDeleteModalVisible(true); }}
                testID="waive-choice-leave"
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Ionicons name="trash-outline" size={20} color="#C62828" />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#B71C1C', flex: 1 }}>
                    Rinuncia alla prova e lascia {societyData?.name || societyData?.ragione_sociale || societyData?.society_name || 'la società'}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: '#C62828', lineHeight: 17 }}>
                  Confermando la cancellazione di tutti i dati inseriti.
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>


      {/* Delete Confirmation Modal */}
      <Modal
        visible={deleteModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="warning" size={40} color="#FF3B30" />
              <Text style={styles.modalTitleDanger}>Elimina Atleta</Text>
            </View>
            <Text style={[styles.modalSubtitle, { color: '#FF3B30', fontWeight: '600' }]}>
              ⚠️ ATTENZIONE: Questa azione è IRREVERSIBILE!
            </Text>
            <Text style={styles.modalSubtitle}>
              Verranno eliminati definitivamente:{'\n'}
              • Tutti i dati dell'atleta{'\n'}
              • Tutti i pagamenti registrati{'\n'}
              • Tutte le presenze{'\n'}
              • Tutti i certificati medici
            </Text>
            <View style={[styles.deleteConfirmBox]}>
              <Text style={styles.deleteConfirmText}>
                Stai per eliminare: {athlete?.first_name} {athlete?.last_name}
              </Text>
            </View>
            {/* 🛡️ Conferma digitata: scrivi ELIMINA per abilitare */}
            <Text style={{ fontSize: 13, color: '#666', marginBottom: 6 }}>
              Per confermare, scrivi <Text style={{ fontWeight: '700', color: '#FF3B30' }}>ELIMINA</Text> qui sotto:
            </Text>
            <TextInput
              style={styles.input}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="ELIMINA"
              placeholderTextColor="#bbb"
              autoCapitalize="characters"
              testID="delete-confirm-input"
            />
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => { setDeleteModalVisible(false); setDeleteConfirmText(''); }}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonDanger, (deleting || deleteConfirmText.trim().toUpperCase() !== 'ELIMINA') && { opacity: 0.5 }]}
                onPress={handleDeleteAthlete}
                disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'ELIMINA'}
                testID="confirm-delete-athlete-btn"
              >
                <Text style={styles.modalButtonDangerText}>
                  {deleting ? 'Eliminazione...' : 'ELIMINA DEFINITIVAMENTE'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reset Account Password Confirmation Modal */}
      <Modal
        visible={resetAccountPasswordVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setResetAccountPasswordVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="mail" size={40} color="#007AFF" />
              <Text style={styles.modalTitle}>Reset Password Accesso</Text>
            </View>
            <Text style={styles.modalSubtitle}>
              Verrà inviata un'email a:
            </Text>
            <Text style={{ fontSize: 16, fontWeight: '600', color: '#333', textAlign: 'center', marginVertical: 10 }}>
              {(athlete as any)?.email || 'N/A'}
            </Text>
            <Text style={styles.modalSubtitle}>
              L'atleta riceverà un codice per impostare una nuova password di accesso all'app.
            </Text>
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => setResetAccountPasswordVisible(false)}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: '#007AFF' }]}
                onPress={handleResetAccountPassword}
                disabled={resettingAccountPassword}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>
                  {resettingAccountPassword ? 'Invio...' : 'Invia Email'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Direct Reset Password Modal */}
      <Modal
        visible={directResetVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setDirectResetVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="key" size={40} color="#34C759" />
              <Text style={styles.modalTitle}>Reimposta Password Manualmente</Text>
            </View>
            <Text style={styles.modalSubtitle}>
              Inserisci la nuova password per l'atleta (min. 6 caratteri)
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Nuova password"
              value={directResetPassword}
              onChangeText={setDirectResetPassword}
              secureTextEntry={false}
              data-testid="direct-reset-password-input"
            />
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => { setDirectResetVisible(false); setDirectResetPassword(''); }}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: '#34C759' }]}
                onPress={handleDirectResetPassword}
                disabled={resettingDirectPassword || directResetPassword.length < 6}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>
                  {resettingDirectPassword ? 'Salvataggio...' : 'Salva Password'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reactivate Modal with Team Selection */}
      <Modal
        visible={reactivateModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setReactivateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="checkmark-circle" size={32} color="#34C759" />
              <Text style={styles.modalTitleSuccess}>Riattiva Atleta</Text>
            </View>
            <Text style={styles.modalSubtitle}>
              Seleziona la squadra in cui vuoi inserire l'atleta.
            </Text>
            
            <Text style={styles.inputLabel}>Squadra *</Text>
            <View style={styles.teamPickerContainer}>
              {allTeams.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[
                    styles.teamOption,
                    selectedTeamId === t.id && styles.teamOptionSelected,
                  ]}
                  onPress={() => setSelectedTeamId(t.id)}
                >
                  <Text
                    style={[
                      styles.teamOptionText,
                      selectedTeamId === t.id && styles.teamOptionTextSelected,
                    ]}
                  >
                    {t.name}
                  </Text>
                  {selectedTeamId === t.id && (
                    <Ionicons name="checkmark" size={20} color="#007AFF" />
                  )}
                </TouchableOpacity>
              ))}
            </View>
            
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => {
                  setReactivateModalVisible(false);
                  setSelectedTeamId('');
                }}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.saveButton]}
                onPress={confirmReactivation}
                disabled={reactivating || !selectedTeamId}
              >
                <Text style={styles.saveButtonText}>
                  {reactivating ? 'Riattivazione...' : 'Riattiva'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Certificate Modal */}
      <Modal
        visible={certModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setCertModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {certificate ? 'Aggiorna Certificato Medico' : 'Aggiungi Certificato Medico'}
            </Text>
            
            <Text style={styles.inputLabel}>Data di Emissione (GG/MM/AAAA)</Text>
            <TextInput
              style={styles.modalInput}
              value={certIssueDate}
              onChangeText={(text) => {
                let cleaned = text.replace(/\D/g, '');
                if (cleaned.length >= 2) cleaned = cleaned.slice(0, 2) + '/' + cleaned.slice(2);
                if (cleaned.length >= 5) cleaned = cleaned.slice(0, 5) + '/' + cleaned.slice(5);
                if (cleaned.length > 10) cleaned = cleaned.slice(0, 10);
                setCertIssueDate(cleaned);
              }}
              placeholder="gg/mm/aaaa"
              placeholderTextColor="#999"
              keyboardType="number-pad"
              maxLength={10}
            />
            
            <Text style={[styles.inputLabel, { marginTop: 12 }]}>Validità (mesi)</Text>
            <TextInput
              style={styles.modalInput}
              value={certValidityMonths}
              onChangeText={setCertValidityMonths}
              placeholder="12"
              placeholderTextColor="#999"
              keyboardType="number-pad"
              maxLength={2}
            />
            
            {certIssueDate.length === 10 && parseInt(certValidityMonths) > 0 && (
              <View style={{ backgroundColor: '#E8F5E9', padding: 12, borderRadius: 8, marginTop: 8, alignItems: 'center' }}>
                <Text style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>SCADENZA CERTIFICATO</Text>
                <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#2E7D32' }}>
                  {(() => {
                    const parts = certIssueDate.split('/');
                    if (parts.length === 3) {
                      const issueDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]), 12, 0, 0);
                      const expiryDate = new Date(issueDate);
                      const months = parseInt(certValidityMonths) || 12;
                      expiryDate.setMonth(expiryDate.getMonth() + months);
                      expiryDate.setDate(expiryDate.getDate() - 1);
                      return `${expiryDate.getDate().toString().padStart(2, '0')}/${(expiryDate.getMonth() + 1).toString().padStart(2, '0')}/${expiryDate.getFullYear()}`;
                    }
                    return '';
                  })()}
                </Text>
                <Text style={{ fontSize: 10, color: '#666', marginTop: 2 }}>(data emissione + {certValidityMonths || '12'} mesi - 1 giorno)</Text>
              </View>
            )}
            
            {/* Checkbox verifica certificato - SOLO ADMIN e SOLO se certificato già salvato */}
            {isAdmin && certificate && (
            <TouchableOpacity 
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, padding: 12, backgroundColor: certVerified ? '#E8F5E9' : '#f5f5f5', borderRadius: 8, borderWidth: 1, borderColor: certVerified ? '#4CAF50' : '#ddd' }}
              onPress={() => setCertVerified(!certVerified)}
            >
              <View style={{ width: 24, height: 24, borderRadius: 4, borderWidth: 2, borderColor: certVerified ? '#4CAF50' : '#999', backgroundColor: certVerified ? '#4CAF50' : '#fff', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                {certVerified && <Ionicons name="checkmark" size={18} color="#fff" />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: certVerified ? '#2E7D32' : '#333' }}>
                  Certificato medico verificato dall'admin
                </Text>
                <Text style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                  Confermo di aver verificato il certificato medico originale dell'atleta
                </Text>
              </View>
            </TouchableOpacity>
            )}
            {!isAdmin && (
              <View style={{ marginTop: 16, padding: 12, backgroundColor: '#FFF3E0', borderRadius: 8 }}>
                <Text style={{ fontSize: 12, color: '#E65100' }}>
                  La verifica del certificato può essere effettuata solo dall'admin
                </Text>
              </View>
            )}
            
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setCertModalVisible(false);
                  setCertIssueDate('');
                  setCertValidityMonths('12');
                  setCertVerified(false);
                }}
              >
                <Text style={styles.cancelButtonText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.saveButton]}
                onPress={handleSaveCertificate}
                disabled={savingCert}
              >
                <Text style={styles.saveButtonText}>
                  {savingCert ? 'Salvataggio...' : 'Salva'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Photo Enlargement Modal */}
      <Modal
        visible={photoModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setPhotoModalVisible(false)}
      >
        <TouchableOpacity 
          style={styles.photoModalOverlay}
          activeOpacity={1}
          onPress={() => setPhotoModalVisible(false)}
        >
          <View style={styles.photoModalContent}>
            {(athletePhotoArtistic || athletePhoto) && (
              <Image 
                source={{ uri: `data:image/jpeg;base64,${athletePhotoArtistic || athletePhoto}` }}
                style={styles.photoModalImage}
              />
            )}
            <TouchableOpacity 
              style={styles.closePhotoBtn}
              onPress={() => setPhotoModalVisible(false)}
            >
              <Text style={styles.closePhotoBtnText}>Chiudi</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Reset Data Password Modal */}
      <Modal
        visible={resetDataPasswordVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setResetDataPasswordVisible(false)}
      >
        <View style={styles.modalOverlayPassword}>
          <View style={styles.modalContentPassword}>
            <Text style={styles.modalTitlePassword}>🔑 Reset Password Modifiche</Text>
            <Text style={styles.modalSubtitlePassword}>
              Imposta una nuova password per {athlete?.first_name} {athlete?.last_name}.
              {'\n'}Questa password protegge i dati sensibili dell'atleta minorenne.
            </Text>
            <TextInput
              style={styles.modalInputPassword}
              placeholder="Nuova password (min 4 caratteri)"
              placeholderTextColor="#999"
              value={newDataPassword}
              onChangeText={setNewDataPassword}
              secureTextEntry={false}
              autoCapitalize="none"
            />
            <View style={styles.modalButtonsPassword}>
              <TouchableOpacity
                style={styles.modalCancelBtnPassword}
                onPress={() => {
                  setResetDataPasswordVisible(false);
                  setNewDataPassword('');
                }}
              >
                <Text style={styles.modalCancelBtnTextPassword}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtnPassword, resettingDataPassword && styles.disabledBtnPassword]}
                onPress={handleResetDataPassword}
                disabled={resettingDataPassword}
              >
                {resettingDataPassword ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmBtnTextPassword}>Conferma</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Sgancio Genitori */}
      <Modal
        visible={showDetachModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowDetachModal(false)}
      >
        <View style={styles.modalOverlayPassword}>
          <View style={styles.modalContentPassword}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 8 }}>Sgancia Genitori</Text>
            <Text style={{ fontSize: 13, color: '#666', marginBottom: 16, lineHeight: 18 }}>
              Per sganciare i genitori, devi creare un account indipendente per l'atleta.
              L'atleta potrà accedere con le credenziali qui sotto.
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 4 }}>Email Atleta *</Text>
            <TextInput
              style={styles.inputPassword}
              value={detachEmail}
              onChangeText={setDetachEmail}
              placeholder="email@atleta.com"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
              data-testid="detach-email-input"
            />
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 4, marginTop: 12 }}>Password *</Text>
            <TextInput
              style={styles.inputPassword}
              value={detachPassword}
              onChangeText={setDetachPassword}
              placeholder="Password per il nuovo account"
              placeholderTextColor="#999"
              secureTextEntry
              data-testid="detach-password-input"
            />
            <View style={{ flexDirection: 'row', marginTop: 20, gap: 12 }}>
              <TouchableOpacity
                style={[styles.modalCancelBtnPassword, { flex: 1 }]}
                onPress={() => setShowDetachModal(false)}
              >
                <Text style={styles.modalCancelBtnTextPassword}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtnPassword, { flex: 1, backgroundColor: '#FF9500' }, detachingParents && styles.disabledBtnPassword]}
                onPress={handleConfirmDetach}
                disabled={detachingParents}
                data-testid="confirm-detach-btn"
              >
                {detachingParents ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmBtnTextPassword}>Sgancia</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 🆕 28/06/2026 — Modal "Genera Quietanza Personalizzata" (replica flusso coach) */}
      <Modal
        visible={createReceiptModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setCreateReceiptModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '90%', maxWidth: 400 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 16 }}>
              📝 Genera Quietanza Personalizzata
            </Text>
            <Text style={{ fontSize: 12, color: '#666', marginBottom: 12 }}>
              Crea una quietanza con importo personalizzato per questo mese. L&apos;atleta dovrà poi firmarla.
            </Text>
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Mese</Text>
                <View style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 8 }}>
                  <Picker
                    selectedValue={newReceiptMonth}
                    onValueChange={(value) => setNewReceiptMonth(value)}
                    style={{ height: 50 }}
                  >
                    {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
                      <Picker.Item key={m} label={['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'][m-1]} value={m} />
                    ))}
                  </Picker>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Anno</Text>
                <View style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 8 }}>
                  <Picker
                    selectedValue={newReceiptYear}
                    onValueChange={(value) => setNewReceiptYear(value)}
                    style={{ height: 50 }}
                  >
                    {[2024,2025,2026,2027].map(y => (
                      <Picker.Item key={y} label={y.toString()} value={y} />
                    ))}
                  </Picker>
                </View>
              </View>
            </View>
            <View style={{ marginBottom: 16 }}>
              <Text style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Importo Lordo (€)</Text>
              <TextInput
                style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 18, fontWeight: 'bold', textAlign: 'center' }}
                value={newReceiptAmount}
                onChangeText={setNewReceiptAmount}
                keyboardType="numeric"
                placeholder="0.00"
                data-testid="admin-athlete-new-receipt-amount"
              />
              <Text style={{ fontSize: 11, color: '#999', marginTop: 4, textAlign: 'center' }}>
                Compenso base: {formatCurrency(athlete?.monthly_compensation || 0)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity
                style={{ flex: 1, padding: 12, backgroundColor: '#f5f5f5', borderRadius: 8, alignItems: 'center' }}
                onPress={() => setCreateReceiptModalVisible(false)}
                data-testid="admin-athlete-cancel-create-receipt"
              >
                <Text style={{ color: '#666' }}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, padding: 12, backgroundColor: creatingReceipt ? '#ccc' : '#4CAF50', borderRadius: 8, alignItems: 'center' }}
                disabled={creatingReceipt}
                onPress={async () => {
                  if (!newReceiptAmount || parseFloat(String(newReceiptAmount).replace(',', '.')) <= 0) {
                    showAlert('Errore', 'Inserisci un importo valido');
                    return;
                  }
                  setCreatingReceipt(true);
                  try {
                    const response = await api.post(`/admin/athletes/${id}/compensation/create-receipt`, {
                      month: newReceiptMonth,
                      year: newReceiptYear,
                      amount_gross: parseFloat(String(newReceiptAmount).replace(',', '.')),
                    });
                    showAlert('Successo', response.data.message);
                    setCreateReceiptModalVisible(false);
                    await loadData();
                  } catch (error: any) {
                    showAlert('Errore', error.response?.data?.detail || 'Errore nella creazione');
                  } finally {
                    setCreatingReceipt(false);
                  }
                }}
                data-testid="admin-athlete-confirm-create-receipt"
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>
                  {creatingReceipt ? 'Creazione...' : 'Genera'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 🆕 21/06/2026 — Modal "Gestione Quietanze" (mesi contratto: grigi + colorati per soglia) */}
      <Modal
        visible={receiptsModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setReceiptsModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#333' }}>📋 Gestione Quietanze</Text>
              <TouchableOpacity onPress={() => setReceiptsModalVisible(false)} data-testid="close-quietanze-modal">
                <Ionicons name="close-circle" size={28} color="#999" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ padding: 12 }}>
              {/* Totale Percepito */}
              <View style={{ backgroundColor: '#E8F5E9', padding: 12, borderRadius: 10, marginBottom: 12 }}>
                <Text style={{ color: '#2E7D32', fontWeight: '600', fontSize: 13 }}>💰 Totale Percepito</Text>
                <Text style={{ color: '#2E7D32', fontWeight: 'bold', fontSize: 24, marginTop: 2 }}>
                  {formatCurrency(signedReceipts
                    .filter((r: any) => r.receipt_signed)
                    .reduce((sum: number, r: any) => sum + (r.amount_gross || r.amount || 0), 0)
                  )}
                </Text>
                <Text style={{ color: '#666', fontSize: 11 }}>
                  {signedReceipts.filter((r: any) => r.receipt_signed).length} quietanze firmate
                </Text>
                <View style={{ height: 1, backgroundColor: '#C8E6C9', marginVertical: 8 }} />
                <Text style={{ color: '#1B5E20', fontWeight: '700', fontSize: 13 }}>💸 Netto erogato (firmate)</Text>
                <Text style={{ color: '#2E7D32', fontWeight: 'bold', fontSize: 20, marginTop: 2 }}>
                  {formatCurrency(signedReceipts.filter((r: any) => r.receipt_signed).reduce((s: number, r: any) => s + (typeof r.amount_net === 'number' ? r.amount_net : (r.amount_gross || r.amount || 0)), 0))}
                </Text>
              </View>

              {/* Lista TUTTI i mesi del contratto: grigi (non firmati) + colorati (firmati con soglia) */}
              {(() => {
                const MONTH_NAMES = ['', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
                const onlySigned = signedReceipts.filter((r: any) => r.receipt_signed);
                // 🆕 26/06/2026 — Importo previsto per mese (Atleta + Coach se dual-role attivo nel mese)
                const atletaMonthly = Number(athlete?.monthly_compensation || 0);
                const coachMonthly = Number(linkedCoach?.monthly_compensation || 0);
                const coachStart = linkedCoach?.contract_start_date || '';
                const coachEnd = linkedCoach?.contract_end_date || '';
                const computeMonthExpected = (y: number, m: number): number => {
                  // 🆕 29/06/2026 — Se esiste già un record (anche non firmato, es. custom),
                  // restituiamo il suo amount. Solo se non c'è alcun record fallback al
                  // calcolo standard (atletaMonthly + eventuale coach).
                  const existing = signedReceipts.find((r: any) => r.year === y && r.month === m);
                  if (existing) {
                    const amt = Number(existing.amount_gross ?? existing.amount ?? 0);
                    if (amt > 0) return amt;
                  }
                  let coachExtra = 0;
                  if (coachMonthly > 0 && coachStart && coachEnd) {
                    try {
                      const cs = new Date(coachStart);
                      const ce = new Date(coachEnd);
                      const csIdx = cs.getFullYear() * 12 + cs.getMonth();
                      const ceIdx = ce.getFullYear() * 12 + ce.getMonth();
                      const mIdx = y * 12 + (m - 1);
                      if (mIdx >= csIdx && mIdx <= ceIdx) coachExtra = coachMonthly;
                    } catch {}
                  }
                  return atletaMonthly + coachExtra;
                };

                // 🆕 29/06/2026 — Calcolo soglie cronologiche proiettato su TUTTI i mesi
                // contrattuali (signed + monthlyComp fallback) + compensi esterni dichiarati.
                // Replica esatta del flusso lato user (athlete/compensation.tsx) così le card
                // mostrano gli stessi badge >5K / >15K nello stesso mese.
                const priorComp = Number(athlete?.other_annual_compensation || 0);
                const contractYear = athlete?.contract_start_date ? parseInt(String(athlete.contract_start_date).split('-')[0]) : new Date().getFullYear();
                const monthlyComp = Number(athlete?.monthly_compensation || 0);
                // 🆕 Config anticipo/saldo (parità con la vista atleta)
                const advSplit = !!(athlete as any)?.advance_split_enabled;
                const advLbl = (athlete as any)?.advance_label || 'Anticipo';
                const advAmtRaw = Number((athlete as any)?.advance_amount || 0);
                // Aggrega compensi esterni dichiarati per anno
                // 🆕 29/06/2026 — Fonte: endpoint /admin/athletes/{id}/external-compensations
                // (replica esatta dei dati visualizzati lato user)
                const externalByYearAdmin: { [year: number]: number } = { ...externalCompByYear };
                // Genera tutti i mesi contrattuali ordinati cronologicamente
                const allContractMonths: Array<{ year: number; month: number }> = [];
                const cStart = athlete?.contract_start_date;
                const cEnd = athlete?.contract_end_date;
                if (cStart && cEnd) {
                  const [sy, sm] = String(cStart).split('-').map(Number);
                  const [ey, em] = String(cEnd).split('-').map(Number);
                  let y = sy, m = sm;
                  while (y < ey || (y === ey && m <= em)) {
                    allContractMonths.push({ year: y, month: m });
                    m++;
                    if (m > 12) { m = 1; y++; }
                  }
                }
                const thresholdsByYear: { [year: number]: { first5k: number | null; first15k: number | null } } = {};
                // 🆕 Criterio di CASSA: dicembre (pagato a gennaio) conta nell'anno di
                // PAGAMENTO successivo; in quell'anno il pregresso non si riporta. Accumuliamo
                // in ordine di pagamento e teniamo il "lordo già maturato PRIMA" di ogni mese.
                const _shift = societySettings?.compensation_payment_timing === 'next_month' ? 1 : 0;
                const _insuredElse = !!(athlete as any)?.inps_insured_elsewhere;
                const _payItems = allContractMonths.map(({ year, month }) => ({
                  year, month,
                  py: (_shift === 1 && month === 12) ? year + 1 : year,
                  pm: (_shift === 1) ? (month === 12 ? 1 : month + 1) : month,
                }));
                const _byPay = [..._payItems].sort((a, b) => (a.py !== b.py ? a.py - b.py : a.pm - b.pm));
                const beforeByKey: { [k: string]: number } = {};
                const afterByKey: { [k: string]: number } = {};
                const cross5kKey: { [py: number]: string } = {};
                const cross15kKey: { [py: number]: string } = {};
                const cumByPy: { [py: number]: number } = {};
                for (const it of _byPay) {
                  if (cumByPy[it.py] === undefined) cumByPy[it.py] = (it.py === contractYear ? priorComp : 0) + (externalByYearAdmin[it.py] || 0);
                  const rr = signedReceipts.find((x: any) => x.year === it.year && x.month === it.month);
                  const amt = Number((rr?.amount_gross ?? rr?.amount ?? monthlyComp) || 0);
                  const key = `${it.year}-${it.month}`;
                  beforeByKey[key] = cumByPy[it.py];
                  cumByPy[it.py] += amt;
                  afterByKey[key] = cumByPy[it.py];
                  if (cumByPy[it.py] > 5000 && cross5kKey[it.py] === undefined) cross5kKey[it.py] = key;
                  if (cumByPy[it.py] > 15000 && cross15kKey[it.py] === undefined) cross15kKey[it.py] = key;
                }
                const payYearOf = (y: number, m: number) => (_shift === 1 && m === 12) ? y + 1 : y;
                const netForMonth = (y: number, m: number, gross: number, signedNet: any): number => {
                  if (typeof signedNet === 'number') return signedNet;
                  const bd = computeInpsWithholding(beforeByKey[`${y}-${m}`] || 0, gross, _insuredElse);
                  return bd.applies ? bd.amount_net : gross;
                };
                void thresholdsByYear;

                // Genera TUTTI i mesi del contratto
                const allMonths: Array<{ year: number; month: number; receipt: any | null }> = allContractMonths.map(({ year, month }) => {
                  const r = onlySigned.find((x: any) => x.year === year && x.month === month) || null;
                  return { year, month, receipt: r };
                });
                // Most recent first
                const sortedAllMonths = [...allMonths].sort((a, b) => {
                  if (a.year !== b.year) return b.year - a.year;
                  return b.month - a.month;
                });

                if (sortedAllMonths.length === 0) {
                  return (
                    <View style={{ padding: 20, alignItems: 'center' }}>
                      <Text style={{ color: '#999', fontStyle: 'italic' }}>
                        Nessun contratto attivo: imposta date contratto per vedere i mesi.
                      </Text>
                    </View>
                  );
                }

                return sortedAllMonths.map(({ year, month, receipt }, index: number) => {
                  // 🆕 29/06/2026 — Calcola lo stato soglia anche per i mesi NON firmati
                  // (replica grafica user: i mesi futuri che supereranno >5K/>15K devono
                  // comunque essere colorati arancione/viola).
                  const yt = thresholdsByYear[year] || { first5k: null, first15k: null };
                  void yt;
                  const _key = `${year}-${month}`;
                  const monthIsAfter5k = (afterByKey[_key] || 0) > 5000.005;
                  const monthIsAfter15k = (afterByKey[_key] || 0) > 15000.005;
                  if (!receipt) {
                    const expected = computeMonthExpected(year, month);
                    const expectedNet = netForMonth(year, month, expected, null);
                    const showNet = expectedNet < expected - 0.005;
                    // 🆕 29/06/2026 — Mesi NON firmati: SEMPRE grigi (nessun bg colorato).
                    // Solo il badge ">5K"/">15K" indica il mese di superamento soglia.
                    const bg = '#F5F5F5';
                    const border = '#BDBDBD';
                    return (
                      <View
                        key={`empty-${year}-${month}`}
                        style={{
                          backgroundColor: bg,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          marginBottom: 6,
                          borderLeftWidth: 3,
                          borderLeftColor: border,
                          borderRadius: 6,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={{ fontSize: 14, fontWeight: '500', color: '#616161' }}>
                              {MONTH_NAMES[month]} {year}
                            </Text>
                            {monthIsAfter15k && (
                              <View style={{ backgroundColor: '#9C27B0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>&gt;15K</Text>
                              </View>
                            )}
                            {!monthIsAfter15k && monthIsAfter5k && (
                              <View style={{ backgroundColor: '#FF9800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>&gt;5K</Text>
                              </View>
                            )}
                          </View>
                          {expected > 0 && (
                            <Text style={{ fontSize: 14, fontWeight: '700', color: '#1565C0' }}>
                              {formatCurrency(expected)}
                            </Text>
                          )}
                        </View>
                        {showNet && (
                          <View style={{ marginTop: 4, backgroundColor: '#E8F5E9', borderRadius: 6, paddingVertical: 3, paddingHorizontal: 6, alignSelf: 'flex-start' }}>
                            <Text style={{ fontSize: 8, fontWeight: '700', color: '#1B5E20' }}>DA PAGARE (NETTO)</Text>
                            <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#2E7D32' }}>{formatCurrency(expectedNet)}</Text>
                          </View>
                        )}
                        {advSplit && advAmtRaw > 0 && expected > 0 && (() => {
                          const a = Math.min(advAmtRaw, expected);
                          const s = Math.max(0, expectedNet - a);
                          return (
                            <View style={{ marginTop: 4, backgroundColor: '#FFF8E1', borderRadius: 6, padding: 6, borderWidth: 1, borderColor: '#FFE082' }}>
                              <Text style={{ fontSize: 9, fontWeight: '800', color: '#8D6E00', marginBottom: 2 }}>💶 Pagamento in due tranche</Text>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                <Text style={{ fontSize: 11, color: '#6D4C00' }}>{advLbl} · subito</Text>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D4C00' }}>{formatCurrency(a)}</Text>
                              </View>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
                                <Text style={{ fontSize: 11, color: '#6D4C00' }}>Saldo · a seguire</Text>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D4C00' }}>{formatCurrency(s)}</Text>
                              </View>
                            </View>
                          );
                        })()}
                        <Text style={{ fontSize: 11, color: '#9E9E9E', fontStyle: 'italic', marginTop: 2 }}>Non firmata</Text>
                      </View>
                    );
                  }

                  const _skey = `${receipt.year}-${receipt.month}`;
                  const _spy = payYearOf(receipt.year, receipt.month);
                  const isAfter5k = (afterByKey[_skey] || 0) > 5000.005;
                  const isAfter15k = (afterByKey[_skey] || 0) > 15000.005;
                  const isThreshold5kMonth = cross5kKey[_spy] === _skey;
                  const isThreshold15kMonth = cross15kKey[_spy] === _skey;
                  const _sGross = (receipt.amount_gross || receipt.amount || 0);
                  const _sNet = netForMonth(receipt.year, receipt.month, _sGross, (typeof receipt.amount_net === 'number' ? receipt.amount_net : null));
                  const _sShowNet = _sNet < _sGross - 0.005;

                  return (
                    <View
                      key={`signed-${receipt.year}-${receipt.month}-${index}`}
                      style={{
                        backgroundColor: isAfter15k ? '#F3E5F5' : isAfter5k ? '#FFF8E1' : '#E8F5E9',
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        marginBottom: 6,
                        borderLeftWidth: 3,
                        borderLeftColor: isAfter15k ? '#8E44AD' : isAfter5k ? '#FF9800' : '#4CAF50',
                        borderRadius: 6,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: '600', color: '#333' }}>
                            {MONTH_NAMES[receipt.month]} {receipt.year}
                          </Text>
                          {isThreshold5kMonth && !isThreshold15kMonth && (
                            <View style={{ backgroundColor: '#FF9800', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, marginLeft: 6 }}>
                              <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>&gt;5K</Text>
                            </View>
                          )}
                          {isThreshold15kMonth && (
                            <View style={{ backgroundColor: '#8E44AD', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, marginLeft: 6 }}>
                              <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>&gt;15K</Text>
                            </View>
                          )}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#2E7D32' }}>
                            {formatCurrency(_sGross)}
                          </Text>
                          {_sShowNet && (
                            <View style={{ marginTop: 3, backgroundColor: '#E8F5E9', borderRadius: 6, paddingVertical: 2, paddingHorizontal: 5 }}>
                              <Text style={{ fontSize: 8, fontWeight: '700', color: '#1B5E20' }}>DA PAGARE (NETTO)</Text>
                              <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#2E7D32' }}>{formatCurrency(_sNet)}</Text>
                            </View>
                          )}
                        </View>
                        {/* 🆕 29/06/2026 — REQUEST DELETE (parità Coach/Collaboratore):
                            l'admin NON cancella più direttamente la quietanza atleta.
                            Invia una richiesta che l'atleta deve approvare dal suo dashboard. */}
                        <TouchableOpacity
                          onPress={async () => {
                            const docId = receipt.document_id;
                            if (!docId) {
                              const msg = 'Documento firmato non trovato per questa quietanza';
                              if (Platform.OS === 'web') window.alert(`Errore\n\n${msg}`);
                              else Alert.alert('Errore', msg);
                              return;
                            }
                            const fullName = athlete?.full_name || `${athlete?.first_name || ''} ${athlete?.last_name || ''}`.trim();
                            const msg = `Inviare a ${fullName} la richiesta di cancellazione della quietanza ${MONTH_NAMES[receipt.month]} ${receipt.year}?\n\n⚠️ La cancellazione effettiva avverrà solo dopo l'autorizzazione dell'atleta.`;
                            const ok = Platform.OS === 'web'
                              ? window.confirm(msg)
                              : await new Promise<boolean>((resolve) => {
                                  Alert.alert('Richiedi cancellazione quietanza', msg, [
                                    { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
                                    { text: 'Invia richiesta', style: 'destructive', onPress: () => resolve(true) },
                                  ]);
                                });
                            if (!ok) return;
                            try {
                              const resp = await api.delete(`/documents/${docId}`);
                              const m = resp.data?.message || 'Richiesta inviata';
                              if (Platform.OS === 'web') window.alert(`✅ Richiesta inviata\n\n${m}`);
                              else Alert.alert('✅ Richiesta inviata', m);
                              await loadData();
                            } catch (e: any) {
                              const detail = e?.response?.data?.detail || 'Operazione non riuscita';
                              if (Platform.OS === 'web') window.alert(`Errore: ${detail}`);
                              else Alert.alert('Errore', String(detail));
                            }
                          }}
                          style={{ marginLeft: 8, padding: 4 }}
                          testID={`request-delete-receipt-${receipt.month}-${receipt.year}`}
                          accessibilityLabel="Richiedi cancellazione quietanza"
                        >
                          <Ionicons name="trash-outline" size={18} color="#C62828" />
                        </TouchableOpacity>
                      </View>
                      {advSplit && advAmtRaw > 0 && (() => {
                        const a = Math.min(advAmtRaw, _sGross);
                        const s = Math.max(0, _sNet - a);
                        return (
                          <View style={{ marginTop: 6, backgroundColor: '#FFF8E1', borderRadius: 6, padding: 6, borderWidth: 1, borderColor: '#FFE082' }}>
                            <Text style={{ fontSize: 9, fontWeight: '800', color: '#8D6E00', marginBottom: 2 }}>💶 Pagamento in due tranche</Text>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                              <Text style={{ fontSize: 11, color: '#6D4C00' }}>{advLbl} · subito</Text>
                              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D4C00' }}>{formatCurrency(a)}{receipt.advance_paid ? ' ✓' : ''}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
                              <Text style={{ fontSize: 11, color: '#6D4C00' }}>Saldo · a seguire</Text>
                              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D4C00' }}>{formatCurrency(s)}{receipt.balance_paid ? ' ✓' : ''}</Text>
                            </View>
                          </View>
                        );
                      })()}
                    </View>
                  );
                });
              })()}

              <View style={{ height: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: {
    backgroundColor: '#007AFF',
    paddingTop: 50,
    paddingBottom: 18,
    paddingHorizontal: 20,
    flexDirection: 'column',
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center' },
  headerName: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginTop: 12, textAlign: 'left' },
  headerTeams: { fontSize: 13, color: 'rgba(255,255,255,0.9)', marginTop: 4, fontWeight: '500' },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff', flex: 1, textAlign: 'center', marginHorizontal: 10 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabContainer: { flexDirection: 'row', backgroundColor: '#fff', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: '#007AFF' },
  tabText: { fontSize: 13, color: '#666', marginLeft: 6 },
  tabTextActive: { color: '#007AFF', fontWeight: '600' },
  content: { flex: 1 },
  card: { backgroundColor: '#fff', margin: 16, marginBottom: 8, padding: 16, borderRadius: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 12 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  label: { fontSize: 14, color: '#666', flex: 1 },
  value: { fontSize: 14, fontWeight: '500', color: '#333', flex: 1, textAlign: 'right' },
  phoneValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flex: 1, gap: 8 },
  waBtn: { backgroundColor: '#25D366', width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  valueCode: { fontSize: 14, fontWeight: '600', color: '#007AFF', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  valueSmall: { fontSize: 12 },
  input: { backgroundColor: '#f5f5f5', borderRadius: 8, padding: 12, fontSize: 14, borderWidth: 1, borderColor: '#e0e0e0' },
  row: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  switchLabel: { fontSize: 14, color: '#333' },
  paymentMethodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  // Banner di conferma atleta nel modal pagamenti
  athleteConfirmBanner: {
    backgroundColor: '#E3F2FD',
    borderWidth: 2,
    borderColor: '#1976D2',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    alignItems: 'center',
  },
  athleteConfirmLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  athleteConfirmName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1976D2',
    textAlign: 'center',
  },
  athleteConfirmTeam: {
    fontSize: 13,
    color: '#555',
    marginTop: 4,
  },
  paymentMethodBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#f0f0f0', borderWidth: 1, borderColor: '#e0e0e0' },
  paymentMethodBtnActive: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  paymentMethodBtnText: { fontSize: 13, color: '#666' },
  paymentMethodBtnTextActive: { color: '#fff', fontWeight: '600' },
  modalScrollContent: { flexGrow: 1, justifyContent: 'center' },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  badgeGreen: { backgroundColor: '#E8F5E9' },
  badgeRed: { backgroundColor: '#FFEBEE' },
  badgeText: { fontSize: 12, fontWeight: 'bold' },
  saveBtn: { backgroundColor: '#007AFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 14, borderRadius: 10, marginTop: 16 },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600', marginLeft: 6 },
  certRow: { flexDirection: 'row', alignItems: 'center' },
  certText: { fontSize: 14, marginLeft: 8, fontWeight: '500' },
  warningBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF3E0', padding: 12, borderRadius: 8 },
  warningText: { fontSize: 14, color: '#FF9500', marginLeft: 8 },
  residualCard: { backgroundColor: '#F5F5F5' },
  residualRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  residualLabel: { fontSize: 14, color: '#666' },
  residualValue: { fontSize: 14, fontWeight: '500', color: '#333' },
  residualTotal: { borderTopWidth: 2, borderTopColor: '#007AFF', marginTop: 8, paddingTop: 12 },
  residualTotalLabel: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  residualTotalValue: { fontSize: 20, fontWeight: 'bold', color: '#FF3B30' },
  residualZero: { color: '#34C759' },
  residualOverpaid: { color: '#FF3B30', backgroundColor: '#FFE5E5', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  overpaidWarning: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFE5E5', padding: 10, borderRadius: 8, marginTop: 12, gap: 8 },
  overpaidWarningText: { color: '#FF3B30', fontSize: 13, fontWeight: '500', flex: 1 },
  discountApplied: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  discountAppliedText: { fontSize: 13, color: '#34C759', marginLeft: 6 },
  addPaymentBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#34C759', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  addPaymentBtnText: { color: '#fff', fontSize: 14, fontWeight: '600', marginLeft: 4 },
  paymentInfoNote: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F5F5F5', padding: 10, borderRadius: 8, marginBottom: 12 },
  paymentInfoNoteText: { fontSize: 12, color: '#666', marginLeft: 8, flex: 1 },
  emptyPayments: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 14, color: '#999', marginTop: 8 },
  paymentItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  paymentInfo: { flex: 1 },
  paymentActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  editPaymentBtn: { padding: 4 },
  paymentAmount: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  paymentDate: { fontSize: 13, color: '#666', marginTop: 2 },
  paymentDescription: { fontSize: 13, color: '#333', marginTop: 4 },
  paymentNotes: { fontSize: 12, color: '#999', marginTop: 2, fontStyle: 'italic' },
  cashBadge: { backgroundColor: '#E3F2FD', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginTop: 4 },
  cashBadgeText: { fontSize: 10, color: '#fff', fontWeight: 'bold' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  statInfo: { flexDirection: 'row', alignItems: 'center' },
  statLabel: { fontSize: 14, color: '#333', marginLeft: 10 },
  statValues: { alignItems: 'flex-end' },
  statCount: { fontSize: 13, color: '#666' },
  percentBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, marginTop: 4 },
  percentText: { fontSize: 14, fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', borderRadius: 16, padding: 24, width: '90%', maxWidth: 400 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', textAlign: 'center', marginBottom: 20 },
  modalTitleDanger: { fontSize: 20, fontWeight: 'bold', color: '#FF3B30', textAlign: 'center', marginTop: 12 },
  modalTitleSuccess: { fontSize: 20, fontWeight: 'bold', color: '#34C759', textAlign: 'center', marginTop: 12 },
  modalSubtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 16 },
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 20 },
  modalButtonsRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  modalButton: { flex: 1, paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  modalButtonCancel: { backgroundColor: '#f5f5f5' },
  modalButtonCancelText: { fontSize: 16, color: '#666', fontWeight: '600' },
  modalButtonDanger: { backgroundColor: '#FF3B30' },
  modalButtonDangerText: { fontSize: 16, color: '#fff', fontWeight: '600' },
  modalHeader: { alignItems: 'center', marginBottom: 12 },
  modalInput: { backgroundColor: '#f5f5f5', borderRadius: 8, padding: 12, fontSize: 14, minHeight: 60, textAlignVertical: 'top' },
  cancelBtn: { flex: 1, padding: 14, backgroundColor: '#f5f5f5', borderRadius: 10, alignItems: 'center' },
  cancelBtnText: { fontSize: 16, color: '#666' },
  // Team picker styles
  teamPickerContainer: { maxHeight: 200, marginBottom: 8 },
  teamOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: '#f5f5f5', borderRadius: 8, marginBottom: 8 },
  teamOptionSelected: { backgroundColor: '#E3F2FD', borderWidth: 1, borderColor: '#007AFF' },
  teamOptionText: { fontSize: 15, color: '#333' },
  teamOptionTextSelected: { color: '#007AFF', fontWeight: '600' },
  // Withdrawn styles
  withdrawnBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FF3B30', marginHorizontal: 16, marginTop: 16, padding: 16, borderRadius: 12 },
  withdrawnBannerText: { flex: 1, marginLeft: 12 },
  withdrawnBannerTitle: { fontSize: 16, fontWeight: 'bold', color: '#fff' },
  withdrawnBannerSubtitle: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  reactivateButton: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  reactivateButtonText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  withdrawButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0F0', marginHorizontal: 16, marginVertical: 8, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#FFCDD2' },
  withdrawButtonText: { color: '#FF3B30', fontSize: 14, fontWeight: '600', marginLeft: 8 },
  deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF3B30', marginHorizontal: 16, marginVertical: 8, padding: 14, borderRadius: 12 },
  deleteButtonText: { color: '#fff', fontSize: 14, fontWeight: '600', marginLeft: 8 },
  linkParentBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 5, backgroundColor: 'transparent', marginHorizontal: 16, marginTop: 4, marginBottom: 4, paddingVertical: 6, paddingHorizontal: 2, alignSelf: 'flex-start' },
  linkParentBtnText: { color: '#8E8E93', fontSize: 12, fontWeight: '500', textDecorationLine: 'underline' },
  linkParentBtnLinked: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 5, backgroundColor: 'transparent', marginHorizontal: 16, marginTop: 4, marginBottom: 4, paddingVertical: 6, paddingHorizontal: 2, alignSelf: 'flex-start' },
  linkParentBtnLinkedText: { color: '#2E7D32', fontSize: 12, fontWeight: '600' },
  deleteConfirmBox: { backgroundColor: '#FFEBEE', padding: 12, borderRadius: 8, marginVertical: 12, borderWidth: 1, borderColor: '#FFCDD2' },
  deleteConfirmText: { color: '#C62828', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  parentsActionSection: { marginHorizontal: 16, marginVertical: 8 },
  detachParentsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF8E1', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#FFE082' },
  detachParentsButtonText: { color: '#FF9500', fontSize: 14, fontWeight: '600', marginLeft: 8 },
  parentsDetachedBadge: { backgroundColor: '#E8F5E9', padding: 10, borderRadius: 8, alignItems: 'center', marginBottom: 8 },
  parentsDetachedText: { color: '#4CAF50', fontSize: 13, fontWeight: '500' },
  reattachParentsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3F2FD', padding: 10, borderRadius: 8 },
  reattachParentsButtonText: { color: '#007AFF', fontSize: 13, fontWeight: '500', marginLeft: 6 },
  addCertButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3F2FD', marginTop: 12, padding: 10, borderRadius: 8 },
  addCertButtonText: { color: '#007AFF', fontSize: 14, fontWeight: '600', marginLeft: 6 },
  viewCertButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F5E9', marginTop: 8, padding: 10, borderRadius: 8 },
  viewCertButtonText: { color: '#34C759', fontSize: 14, fontWeight: '600', marginLeft: 6 },
  inputLabel: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 8, marginTop: 12 },
  inputHint: { fontSize: 12, color: '#666', fontStyle: 'italic', marginTop: 4, marginBottom: 8, backgroundColor: '#f0f0f0', padding: 8, borderRadius: 6 },
  certImageBtn: { backgroundColor: '#f5f5f5', borderRadius: 8, borderWidth: 1, borderColor: '#ddd', borderStyle: 'dashed', marginBottom: 16, overflow: 'hidden' },
  certImagePlaceholder: { height: 80, justifyContent: 'center', alignItems: 'center' },
  certImageText: { color: '#007AFF', fontSize: 12, marginTop: 4 },
  certImagePreview: { width: '100%', height: 120, resizeMode: 'cover' },
  cancelButton: { backgroundColor: '#f5f5f5' },
  cancelButtonText: { fontSize: 16, color: '#666', fontWeight: '600' },
  saveButton: { backgroundColor: '#007AFF' },
  saveButtonText: { fontSize: 16, color: '#fff', fontWeight: '600' },
  // Certificate Viewer Modal - FULL SCREEN styles
  certViewerFullScreen: { 
    flex: 1, 
    backgroundColor: '#fff',
  },
  certViewerHeaderFull: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between',
    paddingTop: 50, 
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  certViewerBackBtn: {
    padding: 8,
  },
  certViewerTitleFull: { 
    fontSize: 18, 
    fontWeight: '600', 
    color: '#333',
  },
  printBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  printBtnText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  certViewerScrollView: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  certViewerScrollContent: {
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100%',
  },
  certViewerImageFull: { 
    width: Dimensions.get('window').width - 32, 
    height: Dimensions.get('window').height - 250,
    backgroundColor: '#fff',
    borderRadius: 8,
  },
  certViewerFooter: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  certViewerInfoFull: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  certViewerInfoTextFull: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  certViewerButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
  },
  shareBtnText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  closeCertBtn: {
    backgroundColor: '#34C759',
    paddingHorizontal: 40,
    paddingVertical: 12,
    borderRadius: 25,
  },
  closeCertBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Photo section styles
  photoSection: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  athletePhotoPreview: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f0f0f0',
  },
  photoPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#e0e0e0',
    borderStyle: 'dashed',
  },
  photoPlaceholderText: {
    color: '#aaa',
    fontSize: 12,
    marginTop: 4,
  },
  transformingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 8,
  },
  transformingText: {
    color: '#007AFF',
    fontSize: 13,
  },
  uploadPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    marginTop: 12,
    gap: 6,
  },
  uploadPhotoBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  // Technical data styles
  techDataGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  techDataItem: {
    flex: 1,
    minWidth: 80,
    backgroundColor: '#f9f9f9',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  techDataLabel: {
    fontSize: 11,
    color: '#666',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  techDataValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  characteristicsSection: {
    marginTop: 12,
  },
  characteristicsTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  characteristicTag: {
    backgroundColor: '#E3F2FD',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  characteristicTagText: {
    fontSize: 12,
    color: '#007AFF',
    fontWeight: '500',
  },
  // Role selector styles
  roleSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  roleOption: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  roleOptionSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  roleOptionText: {
    fontSize: 14,
    color: '#666',
  },
  roleOptionTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  // Row inputs
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  rowInputsThree: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInput: {
    flex: 1,
  },
  thirdInput: {
    flex: 1,
    minWidth: 90,
  },
  // Physical data display row
  physicalDataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#f8f9fa',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  physicalDataItem: {
    flex: 1,
    alignItems: 'center',
  },
  physicalDataLabel: {
    fontSize: 11,
    color: '#666',
    marginBottom: 4,
    fontWeight: '500',
  },
  physicalDataValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  roleDisplay: {
    marginBottom: 12,
  },
  liberoChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  liberoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  liberoChipBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
  },
  liberoChipBtnActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  liberoChipBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#555',
  },
  liberoChipBtnTextActive: {
    color: '#fff',
  },
  liberoHintText: {
    fontSize: 11,
    color: '#888',
    marginTop: 8,
    fontStyle: 'italic',
  },
  jerseyInlineInput: {
    minWidth: 64,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: '#007AFF',
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#90CAF9',
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  roleValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  // Team selector styles
  teamSelector: {
    gap: 8,
  },
  // Photo modal
  photoModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoModalContent: {
    alignItems: 'center',
  },
  photoModalImage: {
    width: 300,
    height: 300,
    borderRadius: 150,
  },
  closePhotoBtn: {
    marginTop: 24,
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 25,
  },
  closePhotoBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  // Floating Save Button
  floatingSaveContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
  },
  floatingSaveButton: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  floatingSaveButtonDisabled: {
    opacity: 0.6,
  },
  floatingSaveText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  // Reset Data Password Styles
  cardSubtitle: {
    fontSize: 13,
    color: '#666',
    marginBottom: 12,
    lineHeight: 18,
  },
  resetDataPasswordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF9500',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
    marginTop: 8,
  },
  resetDataPasswordBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  modalOverlayPassword: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContentPassword: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitlePassword: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalSubtitlePassword: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  modalInputPassword: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    marginBottom: 20,
  },
  modalButtonsPassword: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtnPassword: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalCancelBtnTextPassword: {
    fontSize: 16,
    color: '#666',
    fontWeight: '600',
  },
  modalConfirmBtnPassword: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: '#FF9500',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalConfirmBtnTextPassword: {
    fontSize: 16,
    color: '#fff',
    fontWeight: '600',
  },
  disabledBtnPassword: {
    opacity: 0.6,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  notesSection: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#FFF8E1',
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#FF9500',
  },
  notesText: {
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },
  // QR Code styles
  qrCodeContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  qrCodeImage: {
    width: 200,
    height: 200,
    borderRadius: 12,
    backgroundColor: '#fff',
  },
  qrCodeLabel: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    backgroundColor: '#f0f0f0',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  qrCodeHint: {
    marginTop: 12,
    fontSize: 13,
    color: '#666',
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  // Header center styles for QR
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 10,
  },
  miniQrButton: {
    marginRight: 10,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#fff',
    padding: 2,
  },
  miniQrImage: {
    width: 36,
    height: 36,
    borderRadius: 4,
  },
  // QR Modal styles
  qrModalContent: {
    backgroundColor: '#fff',
    margin: 20,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    maxWidth: 400,
    width: '90%',
    alignSelf: 'center',
  },
  qrModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
    textAlign: 'center',
  },
  qrModalImageContainer: {
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#007AFF',
  },
  qrModalImage: {
    width: 200,
    height: 200,
  },
  qrModalCodeText: {
    marginTop: 12,
    fontSize: 14,
    color: '#666',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  qrModalInstructions: {
    marginTop: 16,
    fontSize: 13,
    color: '#666',
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  qrButtonsRow: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 12,
  },
  qrActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
  },
  printButton: {
    backgroundColor: '#007AFF',
  },
  shareButton: {
    backgroundColor: '#34C759',
  },
  qrActionButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  qrCloseButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 40,
  },
  qrCloseButtonText: {
    fontSize: 16,
    color: '#007AFF',
    fontWeight: '600',
  },
  // Attestato button styles
  attestatoButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  attestatoButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 10,
    gap: 8,
  },
  attestatoPrintBtn: {
    backgroundColor: '#007AFF',
  },
  attestatoShareBtn: {
    backgroundColor: '#34C759',
  },
  attestatoButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  attestatoHint: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 12,
  },
  // Athlete Type Selector Styles
  athleteTypeSelector: {
    backgroundColor: '#fff',
    margin: 16,
    marginBottom: 8,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  athleteTypeSelectorLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
  },
  athleteTypeButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  athleteTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    backgroundColor: '#F9F9F9',
    gap: 8,
  },
  athleteTypeBtnSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  athleteTypeBtnSelectedGold: {
    backgroundColor: '#B8860B',
    borderColor: '#B8860B',
  },
  athleteTypeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  athleteTypeBtnTextSelected: {
    color: '#fff',
  },
  // Tab Gold Styles
  tabGold: {
    borderBottomColor: 'transparent',
  },
  tabGoldActive: {
    borderBottomColor: '#B8860B',
  },
  tabTextGold: {
    color: '#B8860B',
  },
  // Compensation Styles
  compensationCard: {
    backgroundColor: '#1565C0',
    borderRadius: 16,
    padding: 20,
    marginTop: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 5,
  },
  compensationCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  compensationCardIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#B8860B',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  compensationCardHeaderText: {
    flex: 1,
  },
  compensationCardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFD700',
  },
  compensationCardSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 2,
  },
  compensationStats: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  compensationStatItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  compensationStatLabel: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  compensationStatValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFD700',
  },
  compensationStatDate: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  compensationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#B8860B',
    paddingVertical: 14,
    borderRadius: 10,
    gap: 8,
  },
  compensationButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  compensationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  compensationTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#B8860B',
  },
  compensationAmountBox: {
    backgroundColor: '#FFF8DC',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  compensationAmountLabel: {
    fontSize: 13,
    color: '#B8860B',
    marginBottom: 4,
  },
  compensationAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#B8860B',
  },
  compensationDates: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  compensationDateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  compensationDateLabel: {
    fontSize: 14,
    color: '#666',
  },
  compensationDateValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  editCompensationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#B8860B',
    gap: 8,
  },
  editCompensationBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#B8860B',
  },
  noCompensation: {
    alignItems: 'center',
    padding: 20,
  },
  noCompensationText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
  },
  addCompensationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#B8860B',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  addCompensationBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: '#FFF8DC',
    padding: 12,
    borderRadius: 8,
    gap: 10,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
  },
});
