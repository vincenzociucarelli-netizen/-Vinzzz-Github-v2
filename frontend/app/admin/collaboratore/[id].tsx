import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Platform,
  Image,
  Modal,
  Linking,
  Switch,
} from 'react-native';
import { chooseResetMode } from '../../../src/utils/compensationAdmin';
import { Picker } from '@react-native-picker/picker';
import { useRouter, useLocalSearchParams } from 'expo-router';
import api from '../../../src/services/api';
import OfflineAnagraficaCard from '../../../src/components/admin/OfflineAnagraficaCard';
import CompensationSummaryCard from '../../../src/components/compensation/CompensationSummaryCard';
import AdminConsentView from '../../../src/components/AdminConsentView';
import AdminRoleChange from '../../../src/components/AdminRoleChange';
import ChangeEmailButton from '../../../src/components/admin/ChangeEmailButton';
import AdminPersonTabs, { TabSection, type AdminPersonTab } from '../../../src/components/admin/AdminPersonTabs';
import AdminCoachCommitments from '../../../src/components/admin/AdminCoachCommitments';
import AdminMonthsSemaforo from '../../../src/components/admin/AdminMonthsSemaforo';
import { Ionicons } from '../../../src/components/Icon';
import { SportIcon } from '../../../src/components/SportIcon';

import { formatCurrency, formatAmount } from '../../../src/utils/formatCurrency';
import { computeInpsWithholding } from '../../../src/utils/inpsWithholding';
interface Collaboratore {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  assigned_teams: string[];
  assigned_venues: string[];
  created_at: string;
  approved_at?: string;
  first_name?: string;
  last_name?: string;
  date_of_birth?: string;
  place_of_birth?: string;
  country_of_birth?: string;
  fiscal_code?: string;
  address?: string;
  city?: string;
  postal_code?: string;
  province?: string;
  phone?: string;
  monthly_compensation?: number;
  other_annual_compensation?: number;
  contract_start_date?: string;
  contract_end_date?: string;
  compensation_accepted?: boolean;
  profile_photo?: string;
  profile_photo_artistic?: string;
  document_type?: string;
  document_front?: string;
  document_back?: string;
  iban?: string;
  iban_holder?: string;
  bank_name?: string;
  onboarding_checklist?: {
    contract_signed?: boolean;
    ras_registered?: boolean;
    id_acquired?: boolean;
    fiscal_code_acquired?: boolean;
    criminal_record?: boolean;
  };
  onboarding_completed?: boolean;
}

interface Team {
  id: string;
  name: string;
}

const showAlert = (title: string, message: string, onOk?: () => void) => {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
    onOk?.();
  } else {
    Alert.alert(title, message, [{ text: 'OK', onPress: onOk }]);
  }
};

export default function AdminCollaboratoreDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const [collaboratore, setCollaboratore] = useState<Collaboratore | null>(null);
  // 🆕 19/06/2026 — Tab attivo (Da fare / Anagrafica / Compensi)
  // 🔧 22/06/2026 — Default: 'impegni' (Da fare)
  const [activeTab, setActiveTab] = useState<AdminPersonTab>('impegni');
  // Last reset audit info (admin info banner near reset button)
  const [lastReset, setLastReset] = useState<any | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  
  // Image viewer modal
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [viewingImageTitle, setViewingImageTitle] = useState('');
  
  // Reset password modal
  const [resetPasswordVisible, setResetPasswordVisible] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  
  // Onboarding checklist edit state
  const [editingOnboarding, setEditingOnboarding] = useState(false);
  const [savingOnboarding, setSavingOnboarding] = useState(false);
  const [checklistItems, setChecklistItems] = useState({
    contract_signed: false,
    ras_registered: false,
    id_acquired: false,
    fiscal_code_acquired: false,
    criminal_record: false,
  });
  
  // Quietanze firmate
  const [signedReceipts, setSignedReceipts] = useState<any[]>([]);
  const [thresholdStatus, setThresholdStatus] = useState<any>(null);
  const [thresholdStatus2, setThresholdStatus2] = useState<any>(null);
  const [quietanzeModalVisible, setQuietanzeModalVisible] = useState(false);
  
  // Modal per creare quietanza (Admin)
  const [createReceiptModalVisible, setCreateReceiptModalVisible] = useState(false);
  const [newReceiptMonth, setNewReceiptMonth] = useState(new Date().getMonth() + 1);
  const [newReceiptYear, setNewReceiptYear] = useState(new Date().getFullYear());
  const [newReceiptAmount, setNewReceiptAmount] = useState('');
  const [creatingReceipt, setCreatingReceipt] = useState(false);
  
  // Documenti firmati
  const [userDocuments, setUserDocuments] = useState<any[]>([]);
  const [documentsModalVisible, setDocumentsModalVisible] = useState(false);
  
  // Edit state
  const [monthlyCompensation, setMonthlyCompensation] = useState('');
  const [otherAnnualCompensation, setOtherAnnualCompensation] = useState('0');
  const [paymentShift, setPaymentShift] = useState(0);
  const [contractStartDate, setContractStartDate] = useState('');
  const [contractEndDate, setContractEndDate] = useState('');
  
  // Assegnazioni
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [selectedVenueNames, setSelectedVenueNames] = useState<string[]>([]);
  const [availableVenues, setAvailableVenues] = useState<{name: string, address: string, city: string}[]>([]);
  const [originalTeamIds, setOriginalTeamIds] = useState<string[]>([]);
  // 🆕 22/06/2026 — edit inline Squadre Assegnate nel tab Da fare
  const [editingTeamsInline, setEditingTeamsInline] = useState(false);
  const [originalVenueNames, setOriginalVenueNames] = useState<string[]>([]);
  
  // Check if assignments have changed
  const hasAssignmentChanges = () => {
    const teamsChanged = JSON.stringify([...selectedTeamIds].sort()) !== JSON.stringify([...originalTeamIds].sort());
    const venuesChanged = JSON.stringify([...selectedVenueNames].sort()) !== JSON.stringify([...originalVenueNames].sort());
    return teamsChanged || venuesChanged;
  };
  // Helper: genera i mesi del contratto
  const getContractMonths = () => {
    const monthNames = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const months: { name: string; month: number; year: number }[] = [];
    
    if (!collaboratore?.contract_start_date || !collaboratore?.contract_end_date) {
      return months;
    }
    
    const startDate = new Date(collaboratore.contract_start_date);
    const endDate = new Date(collaboratore.contract_end_date);
    
    let current = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    
    while (current <= endDate) {
      months.push({
        name: monthNames[current.getMonth()],
        month: current.getMonth() + 1,
        year: current.getFullYear()
      });
      current.setMonth(current.getMonth() + 1);
    }
    
    return months;
  };

  const contractMonths = collaboratore ? getContractMonths() : [];

  const openImageViewer = (imageBase64: string, title: string) => {
    setViewingImage(imageBase64);
    setViewingImageTitle(title);
    setImageViewerVisible(true);
  };

  const handleResetPassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      showAlert('Errore', 'La password deve essere di almeno 6 caratteri');
      return;
    }
    
    setResettingPassword(true);
    try {
      await api.patch(`/users/${id}/reset-password`, {
        new_password: newPassword
      });
      showAlert('Successo', `Password resettata per ${collaboratore?.full_name}`);
      setResetPasswordVisible(false);
      setNewPassword('');
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile resettare la password');
    } finally {
      setResettingPassword(false);
    }
  };

  const loadData = async () => {
    try {
      const [collabRes, teamsRes, settingsRes] = await Promise.all([
        api.get(`/users/${id}`),
        api.get('/teams'),
        api.get('/settings/society'),
      ]);
      setCollaboratore(collabRes.data);
      setTeams(teamsRes.data);
      // Fetch last reset audit info (silent fail if user is not admin)
      try {
        const lr = await api.get(`/admin/audit/last-reset/${id}`);
        setLastReset(lr.data || null);
      } catch {}
      setAvailableVenues(settingsRes.data.venues || []);
      setPaymentShift(settingsRes.data?.compensation_payment_timing === 'next_month' ? 1 : 0);
      setMonthlyCompensation(collabRes.data.monthly_compensation?.toString() || '0');
      setOtherAnnualCompensation(collabRes.data.other_annual_compensation?.toString() || '0');
      setSelectedTeamIds(collabRes.data.assigned_teams || []);
      setSelectedVenueNames(collabRes.data.assigned_venues || []);
      // Store original values to track changes
      setOriginalTeamIds(collabRes.data.assigned_teams || []);
      setOriginalVenueNames(collabRes.data.assigned_venues || []);
      
      // Load contract dates and convert to Italian format dd/mm/yyyy
      if (collabRes.data.contract_start_date) {
        // Parse ISO date string directly to avoid timezone issues
        const dateStr = collabRes.data.contract_start_date.split('T')[0]; // Get only date part
        const [yyyy, mm, dd] = dateStr.split('-');
        setContractStartDate(`${dd}/${mm}/${yyyy}`);
      }
      if (collabRes.data.contract_end_date) {
        const dateStr = collabRes.data.contract_end_date.split('T')[0];
        const [yyyy, mm, dd] = dateStr.split('-');
        setContractEndDate(`${dd}/${mm}/${yyyy}`);
      }
      
      // Initialize onboarding checklist state
      const checklist = collabRes.data.onboarding_checklist || {};
      setChecklistItems({
        contract_signed: checklist.contract_signed || false,
        ras_registered: checklist.ras_registered || false,
        id_acquired: checklist.id_acquired || false,
        fiscal_code_acquired: checklist.fiscal_code_acquired || false,
        criminal_record: checklist.criminal_record || false,
      });
      
      // Load signed receipts
      // Load signed receipts
      try {
        const compensationRes = await api.get(`/collaboratore/${id}/compensation`);
        // API returns {collaboratore: {...}, records: [...]}
        const records = compensationRes.data?.records || [];
        setSignedReceipts(records);
      } catch (compError) {
        setSignedReceipts([]);
      }
      
      // Load threshold status (year 1 + year 2)
      try {
        const startYear = collabRes.data.contract_start_date 
          ? parseInt(collabRes.data.contract_start_date.split('-')[0]) 
          : new Date().getFullYear();
        const endYear = collabRes.data.contract_end_date 
          ? parseInt(collabRes.data.contract_end_date.split('-')[0]) 
          : startYear;
        const t1Res = await api.get(`/collaboratore/${id}/threshold-status/${startYear}`);
        setThresholdStatus(t1Res.data);
        if (endYear > startYear) {
          const t2Res = await api.get(`/collaboratore/${id}/threshold-status/${endYear}`);
          setThresholdStatus2(t2Res.data);
        } else {
          setThresholdStatus2(null);
        }
      } catch (e) {
        setThresholdStatus(null);
        setThresholdStatus2(null);
      }
      
      // Load user's signed documents (admin can see all with signer_id)
      try {
        const docsRes = await api.get(`/documents/my-documents?signer_id=${id}`);
        // Filter only signed documents (with signed_at date)
        const signedDocs = (docsRes.data?.documents || []).filter((doc: any) => doc.signed_at);
        signedDocs.sort((a: any, b: any) => new Date(b.signed_at).getTime() - new Date(a.signed_at).getTime());
        setUserDocuments(signedDocs);
      } catch (docError) {
        console.log('No documents found for user');
        setUserDocuments([]);
      }
    } catch (error) {
      console.error('Error loading collaboratore:', error);
      showAlert('Errore', 'Impossibile caricare i dati del collaboratore');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const handleSaveCompensation = async () => {
    setSaving(true);
    try {
      // Convert dd/mm/yyyy to ISO format for backend
      let isoStartDate = null;
      let isoEndDate = null;
      
      if (contractStartDate && contractStartDate.length === 10) {
        const [dd, mm, yyyy] = contractStartDate.split('/');
        isoStartDate = `${yyyy}-${mm}-${dd}`;
      }
      if (contractEndDate && contractEndDate.length === 10) {
        const [dd, mm, yyyy] = contractEndDate.split('/');
        isoEndDate = `${yyyy}-${mm}-${dd}`;
      }
      
      // Convert Italian format (comma) to standard format (dot) for parseFloat
      const newCompensation = parseFloat(monthlyCompensation.replace(',', '.')) || 0;
      const oldCompensation = collaboratore?.monthly_compensation || 0;
      
      await api.patch(`/users/${id}`, {
        monthly_compensation: newCompensation,
        contract_start_date: isoStartDate,
        contract_end_date: isoEndDate,
        assigned_teams: selectedTeamIds,
        assigned_venues: selectedVenueNames,
      });
      
      // Show different message if compensation changed
      if (newCompensation !== oldCompensation && newCompensation > 0) {
        showAlert('Compenso Aggiornato', `Il compenso è stato modificato da €${oldCompensation.toFixed(2)} a €${newCompensation.toFixed(2)}.\n\nIl collaboratore dovrà ri-accettare il nuovo importo.`);
      } else {
        showAlert('Successo', 'Dati aggiornati');
      }
      setEditing(false);
      loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile salvare');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOnboarding = async () => {
    setSavingOnboarding(true);
    try {
      await api.patch(`/users/${id}`, {
        onboarding_checklist: checklistItems,
        onboarding_completed: Object.values(checklistItems).every(v => v),
        onboarding_date: Object.values(checklistItems).every(v => v) ? new Date().toISOString() : null,
      });
      showAlert('Successo', 'Checklist aggiornata');
      setEditingOnboarding(false);
      loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile salvare');
    } finally {
      setSavingOnboarding(false);
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'N/D';
    try {
      // If already in dd/mm/yyyy format, return as is
      if (dateString.includes('/')) {
        return dateString;
      }
      // Convert ISO format to Italian dd/mm/yyyy
      const datePart = dateString.split('T')[0];
      const [yyyy, mm, dd] = datePart.split('-');
      return `${dd}/${mm}/${yyyy}`;
    } catch {
      return dateString;
    }
  };

  // Admin: REQUEST deletion of a single signed receipt (per-mese).
  const handleRequestDeleteReceipt = async (receipt: any) => {
    const docId = receipt.receipt_document_id;
    if (!docId) {
      showAlert('Errore', 'Documento firmato non trovato per questa quietanza');
      return;
    }
    const MONTH_NAMES = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
    const fullName = (collaboratore?.full_name || `${(collaboratore as any)?.last_name || ''} ${(collaboratore as any)?.first_name || ''}`).trim();
    const msg = `Inviare a ${fullName} la richiesta di cancellazione della quietanza ${MONTH_NAMES[receipt.month]} ${receipt.year}?\n\n⚠️ La cancellazione effettiva avverrà solo dopo l'autorizzazione del firmatario.`;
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
      showAlert('✅ Richiesta inviata', m);
      await loadData();
    } catch (e: any) {
      const detail = e?.response?.data?.detail || 'Operazione non riuscita';
      showAlert('Errore', String(detail));
    }
  };

  // Helper per parsare date in formato dd/mm/yyyy o yyyy-mm-dd
  const parseDate = (dateStr: string): Date | null => {
    if (!dateStr) return null;
    // Se è in formato dd/mm/yyyy
    if (dateStr.includes('/')) {
      const [dd, mm, yyyy] = dateStr.split('/');
      return new Date(parseInt(yyyy), parseInt(mm) - 1, parseInt(dd));
    }
    // Se è in formato yyyy-mm-dd (ISO)
    if (dateStr.includes('-')) {
      return new Date(dateStr);
    }
    return null;
  };

  // Calcolo breakdown per anno solare
  const getYearlyBreakdown = () => {
    const monthly = parseFloat(monthlyCompensation) || 0;
    const prior = parseFloat(otherAnnualCompensation) || 0;
    const monthNames = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    
    const years: { [year: number]: { months: number, startMonth: string, endMonth: string, total: number, baseAmount: number, supplementary: number, prior: number, grandTotal: number, exceedsThreshold5k: boolean, exceedsThreshold15k: boolean } } = {};
    
    const start = parseDate(contractStartDate);
    const end = parseDate(contractEndDate);
    
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      const startYear = start.getFullYear();
      const endYear = end.getFullYear();
      const sMonth1 = start.getMonth() + 1;
      const eMonth1 = end.getMonth() + 1;
      const withinC = (cy: number, cm: number) => {
        if (cy < startYear || (cy === startYear && cm < sMonth1)) return false;
        if (cy > endYear || (cy === endYear && cm > eMonth1)) return false;
        return true;
      };
      
      for (let year = startYear; year <= endYear; year++) {
        // Mesi di COMPETENZA i cui pagamenti cadono nell'anno solare (criterio di cassa)
        const comp: { cy: number; cm: number }[] = [];
        for (let p = 1; p <= 12; p++) {
          let cy: number, cm: number;
          if (paymentShift === 1) { if (p > 1) { cy = year; cm = p - 1; } else { cy = year - 1; cm = 12; } }
          else { cy = year; cm = p; }
          if (withinC(cy, cm)) comp.push({ cy, cm });
        }
        if (comp.length === 0) continue;
        const monthsThisYear = comp.length;
        
        let supplementaryThisYear = 0;
        comp.forEach(({ cy, cm }) => {
          const receipt = (signedReceipts || []).find((r: any) => r.year === cy && r.month === cm);
          const receiptAmount = receipt ? (receipt.amount_gross || receipt.amount || 0) : 0;
          if (receiptAmount > monthly) supplementaryThisYear += receiptAmount - monthly;
        });
        
        const baseAmountThisYear = monthly * monthsThisYear;
        
        const totalThisYear = baseAmountThisYear + supplementaryThisYear;
        const priorThisYear = (year === startYear) ? prior : 0;
        const grandTotalThisYear = priorThisYear + totalThisYear;
        const cms = comp.map(c => c.cm);
        
        years[year] = {
          months: monthsThisYear,
          startMonth: monthNames[cms[0] - 1],
          endMonth: monthNames[cms[cms.length - 1] - 1],
          total: totalThisYear,
          baseAmount: baseAmountThisYear,
          supplementary: supplementaryThisYear,
          prior: priorThisYear,
          grandTotal: grandTotalThisYear,
          exceedsThreshold5k: grandTotalThisYear > 5000,
          exceedsThreshold15k: grandTotalThisYear > 15000
        };
      }
    }
    
    return years;
  };
  
  const getCompensationBreakdown = () => {
    const monthly = parseFloat(monthlyCompensation) || 0;
    const prior = parseFloat(otherAnnualCompensation) || 0;
    const monthNames = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
                        'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
    
    let monthsInContract = 12;
    let startMonthName = 'Gennaio';
    let endMonthName = 'Dicembre';
    let startYear = new Date().getFullYear();
    let endYear = startYear;
    
    const start = parseDate(contractStartDate);
    const end = parseDate(contractEndDate);
    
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
    let contractStartMonth = 0;
    let contractEndMonth = 11;
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
      contractStartMonth = start.getMonth();
      contractEndMonth = end.getMonth();
      startYear = start.getFullYear();
      endYear = end.getFullYear();
    }
    
    if (signedReceipts && signedReceipts.length > 0) {
      signedReceipts.forEach((receipt: any) => {
        const receiptAmount = receipt.amount_gross || receipt.amount || 0;
        const receiptYear = receipt.year;
        const receiptMonth = receipt.month - 1;
        
        let isInContract = false;
        if (startYear === endYear) {
          isInContract = receiptYear === startYear && receiptMonth >= contractStartMonth && receiptMonth <= contractEndMonth;
        } else {
          if (receiptYear === startYear) {
            isInContract = receiptMonth >= contractStartMonth;
          } else if (receiptYear === endYear) {
            isInContract = receiptMonth <= contractEndMonth;
          } else if (receiptYear > startYear && receiptYear < endYear) {
            isInContract = true;
          }
        }
        
        if (isInContract && receiptAmount > monthly) {
          supplementaryTotal += receiptAmount - monthly;
        }
      });
    }
    
    return {
      monthly,
      prior,
      monthsInContract,
      startMonthName,
      endMonthName,
      startYear,
      endYear,
      thisClubTotal,
      supplementaryTotal,
      grandTotal: thisClubTotal + supplementaryTotal
    };
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  if (!collaboratore) {
    return (
      <View style={styles.loadingContainer}>
        <Text>Collaboratore non trovato</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))} style={[styles.backButton, { backgroundColor: 'transparent' }]}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#7B1FA2" /></View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.replace('/admin')} testID="header-home-btn" style={{ marginLeft: 8 }}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={() => setResetPasswordVisible(true)} style={{ backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 20, padding: 8 }}>
            <Ionicons name="key" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
        <Text style={styles.headerName} numberOfLines={2}>{collaboratore.full_name}</Text>
      </View>

      {/* 🆕 23/02/2026 — Tab Navigator STICKY fuori dalla ScrollView */}
      <AdminPersonTabs activeTab={activeTab} onChange={setActiveTab} />

      <ScrollView
        style={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        {collaboratore && (<OfflineAnagraficaCard key={collaboratore.id + String((collaboratore as any).fiscal_code || '')} user={collaboratore} onSaved={loadData} />)}
        {/* 🆕 01/07/2026 — Banner "Compenso da riconfermare" (post-import stagionale) */}
        {(collaboratore as any)?.pro_data_pending_review && (
          <View style={{ margin: 12, padding: 12, backgroundColor: '#FFEBEE', borderLeftWidth: 4, borderLeftColor: '#C62828', borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="warning" size={22} color="#C62828" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: '#C62828', fontSize: 14 }}>
                Compenso da riconfermare per stagione {(collaboratore as any).pro_data_pending_review_season || ''}
              </Text>
              <Text style={{ color: '#B71C1C', fontSize: 12, marginTop: 2 }}>
                I valori riportati (compenso mensile, pregresso annuale) sono default della stagione precedente. Verificali/aggiornali col nuovo contratto o lettera d&apos;incarico, poi conferma.
              </Text>
              {typeof (collaboratore as any).monthly_compensation_previous_season === 'number' && (
                <Text style={{ color: '#666', fontSize: 11, marginTop: 4 }}>
                  Vecchia stagione: compenso mensile €{Number((collaboratore as any).monthly_compensation_previous_season || 0).toFixed(2)}
                  {typeof (collaboratore as any).other_annual_compensation_previous_season === 'number' ? ` • pregresso €${Number((collaboratore as any).other_annual_compensation_previous_season || 0).toFixed(2)}` : ''}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={async () => {
                try {
                  await api.post(`/seasons/users/${collaboratore.id}/confirm-pro-data`);
                  await loadData();
                } catch (e: any) {
                  Alert.alert('Errore', e?.response?.data?.detail || 'Conferma non riuscita');
                }
              }}
              style={{ backgroundColor: '#2E7D32', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 }}
              testID="confirm-pro-data-btn"
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Conferma</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 🆕 06/07/2026 — Bottone reset FORZATO compenso/contratto (per residui da vecchia stagione) */}
        {(collaboratore?.compensation_accepted || collaboratore?.contract_start_date || (collaboratore?.monthly_compensation || 0) > 0 || (collaboratore?.other_annual_compensation || 0) > 0 || (collaboratore?.prior_compensation || 0) > 0) && (
          <TouchableOpacity
            onPress={async () => {
              const msg = `Azzerare compenso, contratto, pregresso e onboarding di ${collaboratore?.full_name || 'questo collaboratore'}?\n\nGli attuali valori verranno salvati come snapshot "*_previous_season".\nProcedere?`;
              const ok = Platform.OS === 'web' ? window.confirm(msg) : await new Promise<boolean>(res => {
                Alert.alert('Reset dati stagione', msg, [
                  { text: 'Annulla', style: 'cancel', onPress: () => res(false) },
                  { text: 'Reset', style: 'destructive', onPress: () => res(true) },
                ]);
              });
              if (!ok) return;
              try {
                await api.post(`/seasons/users/${collaboratore.id}/reset-compensation`);
                Alert.alert('Fatto', 'Compenso e contratto azzerati.');
                await loadData();
              } catch (e: any) {
                Alert.alert('Errore', e?.response?.data?.detail || 'Reset non riuscito');
              }
            }}
            style={{ marginHorizontal: 12, marginBottom: 4, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F57C00', borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            testID="reset-collaboratore-compensation-btn"
          >
            <Ionicons name="refresh-circle" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🔄 Reset dati compenso/contratto stagione</Text>
          </TouchableOpacity>
        )}

        {/* Sezione profilo: ATTIVO a sinistra, WhatsApp (ridotto) a destra sulla stessa riga.
            Le squadre/palestre sono già mostrate nella card "Stagione" più sotto. */}
        <View style={styles.profileSection}>
          <View style={styles.statusRow}>
            <View style={[styles.statusBadge, { backgroundColor: collaboratore.status === 'approved' ? '#34C759' : '#FF9500' }]}>
              <Text style={styles.statusBadgeText}>{collaboratore.status === 'approved' ? 'ATTIVO' : 'IN ATTESA'}</Text>
            </View>

            {/* WhatsApp Button (compatto) */}
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: collaboratore.phone ? '#25D366' : '#ccc',
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 20,
              }}
              onPress={() => {
                if (!collaboratore.phone) {
                  Alert.alert('Telefono non disponibile', 'Questo collaboratore non ha un numero di telefono registrato');
                  return;
                }
                const phone = collaboratore.phone?.replace(/\D/g, '');
                const phoneWithCountry = phone?.startsWith('39') ? phone : `39${phone}`;
                Linking.openURL(`https://wa.me/${phoneWithCountry}`);
              }}
            >
              <Ionicons name="logo-whatsapp" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600', marginLeft: 6, fontSize: 13 }}>WhatsApp</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 🆕 19/06/2026 — Tab Navigator: Da fare / Anagrafica / Compensi (ora sticky FUORI ScrollView) */}

        {/* 🗓️ TAB DA FARE OGGI — Impegni reali del collaboratore */}
        <TabSection tab="impegni" activeTab={activeTab}>
          <AdminCoachCommitments userId={collaboratore.id} roleLabel="collaboratore" />

          {/* 🆕 22/02/2026 — "🏆 Stagione" card (allineato a vista Admin Dirigente) */}
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.cardTitle, { marginTop: 0 }]}>🏆 Stagione</Text>
              <TouchableOpacity onPress={() => setEditingTeamsInline(!editingTeamsInline)} testID="admin-coll-teams-edit-btn">
                <Ionicons name={editingTeamsInline ? 'close' : 'create'} size={22} color="#007AFF" />
              </TouchableOpacity>
            </View>

            {editingTeamsInline ? (
              <View style={{ marginTop: 8 }}>
                <Text style={{ fontSize: 13, color: '#666', marginBottom: 6, fontWeight: '600' }}>⚽ Squadre:</Text>
                {teams.map((team) => {
                  const isAssigned = selectedTeamIds.includes(team.id);
                  return (
                    <TouchableOpacity
                      key={team.id}
                      onPress={() => {
                        if (isAssigned) {
                          setSelectedTeamIds(selectedTeamIds.filter((t) => t !== team.id));
                        } else {
                          setSelectedTeamIds([...selectedTeamIds, team.id]);
                        }
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 6,
                        paddingHorizontal: 6,
                        borderRadius: 8,
                        backgroundColor: isAssigned ? '#E3F2FD' : '#fff',
                        marginBottom: 4,
                      }}
                    >
                      <Ionicons
                        name={isAssigned ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={isAssigned ? '#007AFF' : '#999'}
                      />
                      <Text style={{ marginLeft: 10, fontSize: 14, color: isAssigned ? '#007AFF' : '#333', fontWeight: isAssigned ? '600' : '400' }}>
                        {team.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                <Text style={{ fontSize: 13, color: '#666', marginTop: 10, marginBottom: 6, fontWeight: '600' }}>🏟️ Palestre:</Text>
                {availableVenues.length === 0 ? (
                  <Text style={{ fontSize: 12, color: '#999', fontStyle: 'italic' }}>Nessuna palestra configurata in Impostazioni.</Text>
                ) : (
                  availableVenues.map((venue) => {
                    const isAssigned = selectedVenueNames.includes(venue.name);
                    return (
                      <TouchableOpacity
                        key={venue.name}
                        onPress={() => {
                          if (isAssigned) {
                            setSelectedVenueNames(selectedVenueNames.filter((v) => v !== venue.name));
                          } else {
                            setSelectedVenueNames([...selectedVenueNames, venue.name]);
                          }
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingVertical: 6,
                          paddingHorizontal: 6,
                          borderRadius: 8,
                          backgroundColor: isAssigned ? '#FFF3E0' : '#fff',
                          marginBottom: 4,
                        }}
                      >
                        <Ionicons
                          name={isAssigned ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={isAssigned ? '#FF9500' : '#999'}
                        />
                        <Text style={{ marginLeft: 10, fontSize: 14, color: isAssigned ? '#E65100' : '#333', fontWeight: isAssigned ? '600' : '400' }}>
                          {venue.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}

                <TouchableOpacity
                  style={{ marginTop: 10, backgroundColor: '#9C27B0', borderRadius: 8, padding: 12, alignItems: 'center' }}
                  onPress={async () => {
                    try {
                      await api.patch(`/users/${id}`, {
                        assigned_teams: selectedTeamIds,
                        assigned_venues: selectedVenueNames,
                      });
                      setOriginalTeamIds([...selectedTeamIds]);
                      setOriginalVenueNames([...selectedVenueNames]);
                      setEditingTeamsInline(false);
                      if (Platform.OS === 'web') {
                        const banner = document.createElement('div');
                        banner.textContent = '✓ Assegnazioni salvate';
                        banner.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#4CAF50;color:white;padding:12px 24px;border-radius:8px;z-index:9999;font-weight:600;';
                        document.body.appendChild(banner);
                        setTimeout(() => banner.remove(), 2000);
                      } else {
                        Alert.alert('Successo', 'Assegnazioni salvate');
                      }
                    } catch (e: any) {
                      showAlert('Errore', e.response?.data?.detail || 'Errore salvataggio');
                    }
                  }}
                  testID="admin-coll-teams-save-btn"
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>💾 Salva Assegnazioni</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                {/* Squadre */}
                {selectedTeamIds.length > 0 ? (
                  <View style={{ marginTop: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                      <Ionicons name="people" size={16} color="#007AFF" />
                      <Text style={{ marginLeft: 6, fontSize: 13, fontWeight: '600', color: '#333' }}>Squadre Assegnate</Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {teams.filter((t) => selectedTeamIds.includes(t.id)).map((t) => (
                        <View key={t.id} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: '#E3F2FD', borderWidth: 1, borderColor: '#007AFF' }}>
                          <Text style={{ color: '#007AFF', fontWeight: '500', fontSize: 12 }}>{t.name}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <Text style={{ marginTop: 8, color: '#999', fontSize: 12, fontStyle: 'italic' }}>
                    Nessuna squadra assegnata in questa stagione.
                  </Text>
                )}

                {/* Palestre */}
                {selectedVenueNames.length > 0 && (
                  <View style={{ marginTop: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                      <Ionicons name="location" size={16} color="#FF9500" />
                      <Text style={{ marginLeft: 6, fontSize: 13, fontWeight: '600', color: '#333' }}>Palestre</Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {selectedVenueNames.map((v, i) => (
                        <View key={i} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFF3E0', borderWidth: 1, borderColor: '#FF9500' }}>
                          <Text style={{ color: '#E65100', fontWeight: '500', fontSize: 12 }}>{v}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
        </TabSection>

        {/* 📋 TAB ANAGRAFICA — parte 1 */}
        <TabSection tab="anagrafica" activeTab={activeTab}>

        {/* Info Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>👤 Informazioni Personali</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email:</Text>
            <Text style={styles.infoValue}>{collaboratore.email}</Text>
          </View>
          <View style={{ marginTop: 4, marginBottom: 4 }}>
            <ChangeEmailButton
              userId={collaboratore.id}
              userName={collaboratore.full_name}
              currentEmail={collaboratore.email}
              onSuccess={(newEmail) => setCollaboratore({ ...collaboratore, email: newEmail })}
            />
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Telefono:</Text>
            <Text style={styles.infoValue}>{collaboratore.phone || 'N/D'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Data di nascita:</Text>
            <Text style={styles.infoValue}>{formatDate(collaboratore.date_of_birth)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Stato di nascita:</Text>
            <Text style={styles.infoValue}>{collaboratore.country_of_birth || 'Italia'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Luogo di nascita:</Text>
            <Text style={styles.infoValue}>{collaboratore.place_of_birth || 'N/D'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Codice Fiscale:</Text>
            <Text style={styles.infoValue}>{collaboratore.fiscal_code || 'N/D'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Indirizzo:</Text>
            <Text style={styles.infoValue}>
              {collaboratore.address ? `${collaboratore.address}, ${collaboratore.city} (${collaboratore.province})` : 'N/D'}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Registrato il:</Text>
            <Text style={styles.infoValue}>{formatDate(collaboratore.created_at)}</Text>
          </View>
          
          {/* Reset Password Button */}
          <TouchableOpacity
            style={{ 
              flexDirection: 'row', 
              alignItems: 'center', 
              justifyContent: 'center',
              backgroundColor: '#FF9500', 
              padding: 12, 
              borderRadius: 8, 
              marginTop: 15 
            }}
            onPress={() => setResetPasswordVisible(true)}
          >
            <Ionicons name="key" size={20} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '600', marginLeft: 8 }}>Reset Password</Text>
          </TouchableOpacity>
        </View>

        </TabSection>
        {/* End of TAB ANAGRAFICA parte 1 */}

        {/* 💰 TAB COMPENSI */}
        <TabSection tab="compensi" activeTab={activeTab}>

        {/* Compensation Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.cardTitle}>💰 Compensi</Text>
              {/* 🆕 23/02/2026 — Pill <5K / >5K / >15K unificata su tutti i ruoli paid */}
              {(() => {
                const total = getCompensationBreakdown().grandTotal || 0;
                const pill = total > 15000
                  ? { text: '>15K', color: '#8E44AD', bg: '#F3E5F5' }
                  : total > 5000
                    ? { text: '>5K', color: '#E65100', bg: '#FFF3E0' }
                    : { text: '<5K', color: '#2E7D32', bg: '#E8F5E9' };
                return (
                  <View style={{ backgroundColor: pill.bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 }}>
                    <Text style={{ color: pill.color, fontWeight: '700', fontSize: 12 }}>{pill.text}</Text>
                  </View>
                );
              })()}
            </View>
            <TouchableOpacity onPress={() => setEditing(!editing)} testID="admin-collab-compensi-edit-btn">
              <Ionicons name={editing ? "close" : "create"} size={22} color="#007AFF" />
            </TouchableOpacity>
          </View>
          
          {editing ? (
            <>
              <Text style={styles.inputLabel}>Compenso Mensile (€)</Text>
              <TextInput
                style={styles.input}
                value={monthlyCompensation}
                onChangeText={(text) => {
                  // Allow numbers and comma for decimals (Italian format)
                  const cleaned = text.replace(/[^0-9,]/g, '');
                  // Allow only one comma
                  const parts = cleaned.split(',');
                  const formatted = parts.length > 2 ? parts[0] + ',' + parts.slice(1).join('') : cleaned;
                  setMonthlyCompensation(formatted);
                }}
                onFocus={() => { 
                  if (monthlyCompensation === '0' || monthlyCompensation === '') {
                    setMonthlyCompensation('');
                  }
                }}
                keyboardType="decimal-pad"
                placeholder="€ 0,00"
                placeholderTextColor="#999"
                selectTextOnFocus={true}
              />
              
              <Text style={styles.inputLabel}>Compensi Pregressi da altre ASD/SSD (€)</Text>
              <View style={{ backgroundColor: '#F3F4F6', borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', paddingHorizontal: 12, paddingVertical: 12 }} testID="collab-prior-comp-readonly">
                <Text style={{ fontSize: 16, color: '#111827', fontWeight: '600' }}>
                  {`€ ${((parseFloat((otherAnnualCompensation || '0').replace(',', '.')) || 0)).toFixed(2).replace('.', ',')}`}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: '#666', marginTop: 4, marginBottom: 8 }}>
                🔒 Dichiarato e firmato dal collaboratore nel proprio profilo. L&apos;admin può solo visualizzarlo, non inserirlo.
              </Text>
              
              <Text style={styles.inputLabel}>Data Inizio Contratto</Text>
              <TextInput
                style={styles.input}
                value={contractStartDate}
                onChangeText={(text) => {
                  // Auto-format as dd/mm/yyyy
                  const cleaned = text.replace(/\D/g, '');
                  let formatted = '';
                  if (cleaned.length > 0) formatted = cleaned.substring(0, 2);
                  if (cleaned.length > 2) formatted += '/' + cleaned.substring(2, 4);
                  if (cleaned.length > 4) formatted += '/' + cleaned.substring(4, 8);
                  setContractStartDate(formatted);
                }}
                placeholder="gg/mm/aaaa"
                placeholderTextColor="#999"
                keyboardType="numeric"
                maxLength={10}
              />
              
              <Text style={styles.inputLabel}>Data Fine Contratto</Text>
              <TextInput
                style={styles.input}
                value={contractEndDate}
                onChangeText={(text) => {
                  // Auto-format as dd/mm/yyyy
                  const cleaned = text.replace(/\D/g, '');
                  let formatted = '';
                  if (cleaned.length > 0) formatted = cleaned.substring(0, 2);
                  if (cleaned.length > 2) formatted += '/' + cleaned.substring(2, 4);
                  if (cleaned.length > 4) formatted += '/' + cleaned.substring(4, 8);
                  setContractEndDate(formatted);
                }}
                placeholder="gg/mm/aaaa"
                placeholderTextColor="#999"
                keyboardType="numeric"
                maxLength={10}
              />
              
              {/* Assegnazione Squadre */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
                <SportIcon size={18} />
                <Text style={[styles.inputLabel, { marginLeft: 6, marginTop: 0, marginBottom: 0 }]}>Squadre Assegnate</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {teams.map((team) => (
                  <TouchableOpacity
                    key={team.id}
                    onPress={() => {
                      if (selectedTeamIds.includes(team.id)) {
                        setSelectedTeamIds(selectedTeamIds.filter(t => t !== team.id));
                      } else {
                        setSelectedTeamIds([...selectedTeamIds, team.id]);
                      }
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: selectedTeamIds.includes(team.id) ? '#007AFF' : '#ddd',
                      backgroundColor: selectedTeamIds.includes(team.id) ? '#E3F2FD' : '#f9f9f9',
                    }}
                  >
                    <Text style={{ color: selectedTeamIds.includes(team.id) ? '#007AFF' : '#666', fontWeight: selectedTeamIds.includes(team.id) ? '600' : '400' }}>
                      {team.name}
                    </Text>
                  </TouchableOpacity>
                ))}
                {teams.length === 0 && (
                  <Text style={{ color: '#999', fontStyle: 'italic' }}>Nessuna squadra disponibile</Text>
                )}
              </View>

              {/* Assegnazione Palestre */}
              <Text style={[styles.inputLabel, { marginTop: 8 }]}>🏟️ Palestre Assegnate</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {availableVenues.map((venue, idx) => (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => {
                      if (selectedVenueNames.includes(venue.name)) {
                        setSelectedVenueNames(selectedVenueNames.filter(v => v !== venue.name));
                      } else {
                        setSelectedVenueNames([...selectedVenueNames, venue.name]);
                      }
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: selectedVenueNames.includes(venue.name) ? '#FF9500' : '#ddd',
                      backgroundColor: selectedVenueNames.includes(venue.name) ? '#FFF3E0' : '#f9f9f9',
                    }}
                  >
                    <Text style={{ color: selectedVenueNames.includes(venue.name) ? '#E65100' : '#666', fontWeight: selectedVenueNames.includes(venue.name) ? '600' : '400' }}>
                      {venue.name}
                    </Text>
                  </TouchableOpacity>
                ))}
                {availableVenues.length === 0 && (
                  <Text style={{ color: '#999', fontStyle: 'italic' }}>Nessuna palestra configurata nelle impostazioni</Text>
                )}
              </View>
              
              <TouchableOpacity
                style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                onPress={handleSaveCompensation}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>Salva Compenso</Text>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              {/* 🆕 24/02/2026 — CompensationSummaryCard riusabile (replica grafica user Dirigente) */}
              <CompensationSummaryCard
                fullName={collaboratore?.full_name || 'Collaboratore'}
                monthlyCompensation={collaboratore?.monthly_compensation || 0}
                compensationAccepted={!!collaboratore?.compensation_accepted}
                contractStartDate={contractStartDate}
                contractEndDate={contractEndDate}
                priorCompensation={Number(collaboratore?.other_annual_compensation || 0)}
                formatCurrency={formatCurrency}
                readOnly
                adminUserId={collaboratore?.id}
              />

              {/* 🆕 09/08/2026 — Proposta cambio ruolo (admin propone, persona accetta) */}
              <AdminRoleChange userId={String(id)} currentRole="collaboratore" userName={collaboratore?.full_name} />

              {/* 🆕 09/08/2026 — Consensi Privacy (sola lettura) */}
              <AdminConsentView entityType="user" entityId={String(id)} entityName={collaboratore?.full_name} />
              
              {/* Totale già percepito (quietanze firmate) - Cliccabile - sempre visibile se contratto definito */}
              {contractStartDate && contractEndDate && (
                <TouchableOpacity 
                  onPress={() => setQuietanzeModalVisible(true)}
                  style={{ marginTop: 12, padding: 12, backgroundColor: '#E3F2FD', borderRadius: 8, borderWidth: 1, borderColor: '#90CAF9' }}
                >
                  <View style={[styles.infoRow, { alignItems: 'center' }]}>
                    <Text style={[styles.infoLabel, { color: '#1565C0' }]}>💰 Già Percepito:</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={[styles.infoValue, { fontWeight: 'bold', color: '#1565C0', fontSize: 16, marginRight: 8 }]}>
                        {formatCurrency(signedReceipts
                          .filter((r: any) => r.receipt_signed)
                          .reduce((sum: number, r: any) => sum + (r.amount_gross || 0), 0)
                          )}
                      </Text>
                      <Ionicons name="chevron-forward" size={18} color="#1565C0" />
                    </View>
                  </View>
                  <Text style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                    {signedReceipts.filter((r: any) => r.receipt_signed).length} quietanze firmate • Tocca per vedere tutti i mesi
                  </Text>
                </TouchableOpacity>
              )}
              
              {/* Calcolo per Anno Solare - Enhanced UI */}
              {contractStartDate && contractEndDate && (
                <View style={{ marginTop: 16 }}>
                  {(() => {
                    const breakdown = getCompensationBreakdown();
                    const yearlyBreakdown = getYearlyBreakdown();
                    const years = Object.keys(yearlyBreakdown).map(Number).sort();
                    const prior = parseFloat(otherAnnualCompensation) || 0;
                    
                    return (
                      <>
                        {/* Box RAS - Totale Contratto */}
                        <View style={[styles.totalBox, { backgroundColor: '#E3F2FD', marginBottom: 12 }]}>
                          <Text style={[styles.totalLabel, { color: '#1565C0', fontWeight: 'bold' }]}>
                            📄 Comunicazione RAS - Totale Contratto
                          </Text>
                          <Text style={{ color: '#1565C0', fontSize: 12, marginTop: 4 }}>
                            Dal {contractStartDate} al {contractEndDate} = {breakdown.monthsInContract} mesi
                          </Text>
                          {/* Linear layout */}
                          <View style={{ marginTop: 8 }}>
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.thisClubTotal)}</Text></Text>
                            <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({breakdown.monthsInContract} mesi × {formatCurrency(parseFloat(monthlyCompensation) || 0)})</Text>
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.supplementaryTotal || 0)}</Text></Text>
                            <Text style={{ fontSize: 15, color: '#1565C0', fontWeight: 'bold', marginTop: 4, borderTopWidth: 1, borderTopColor: '#90CAF9', paddingTop: 8 }}>• TOTALE RAS: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.grandTotal)}</Text></Text>
                          </View>
                        </View>
                        
                        {/* Header Calcolo per Anno */}
                        <View style={{ backgroundColor: '#f5f5f5', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                          <Text style={{ fontSize: 13, fontWeight: '600', color: '#333' }}>📊 Calcolo per Anno Solare (soglie €5k/€15k)</Text>
                        </View>
                        
                        {/* Box Anno Inizio */}
                        {years.length > 0 && years[0] && yearlyBreakdown[years[0]] && (
                          <View style={[styles.totalBox, { 
                            backgroundColor: yearlyBreakdown[years[0]].exceedsThreshold5k ? '#FFF8E1' : '#E8F5E9',
                            marginBottom: 12 
                          }]}>
                            <Text style={[styles.totalLabel, { 
                              color: yearlyBreakdown[years[0]].exceedsThreshold5k ? '#F57F17' : '#2E7D32',
                              fontWeight: 'bold' 
                            }]}>
                              {yearlyBreakdown[years[0]].exceedsThreshold5k ? '⚠️' : '✅'} Anno {years[0]} ({yearlyBreakdown[years[0]].startMonth}-{yearlyBreakdown[years[0]].endMonth}: {yearlyBreakdown[years[0]].months} mesi)
                            </Text>
                            <View style={{ marginTop: 8 }}>
                              <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].baseAmount || yearlyBreakdown[years[0]].total)}</Text></Text>
                              <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({yearlyBreakdown[years[0]].months} mesi × {formatCurrency(parseFloat(monthlyCompensation) || 0)})</Text>
                              <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].supplementary || 0)}</Text></Text>
                              {prior > 0 && (
                                <Text style={{ fontSize: 13, color: '#E65100', marginBottom: 4 }}>• Pregressi: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(prior)}</Text></Text>
                              )}
                              <Text style={{ fontSize: 15, color: yearlyBreakdown[years[0]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[0]].exceedsThreshold5k ? '#F57F17' : '#2E7D32', fontWeight: 'bold', marginTop: 4 }}>• Totale Anno: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].grandTotal)}</Text></Text>
                            </View>
                          </View>
                        )}
                        
                        {/* Box Anno Fine (se diverso) */}
                        {years.length > 1 && years[1] && yearlyBreakdown[years[1]] && (
                          <View style={[styles.totalBox, { 
                            backgroundColor: yearlyBreakdown[years[1]].exceedsThreshold5k ? '#FFF8E1' : '#E8F5E9',
                            marginBottom: 12 
                          }]}>
                            <Text style={[styles.totalLabel, { 
                              color: yearlyBreakdown[years[1]].exceedsThreshold5k ? '#F57F17' : '#2E7D32',
                              fontWeight: 'bold' 
                            }]}>
                              {yearlyBreakdown[years[1]].exceedsThreshold5k ? '⚠️' : '✅'} Anno {years[1]} ({yearlyBreakdown[years[1]].startMonth}-{yearlyBreakdown[years[1]].endMonth}: {yearlyBreakdown[years[1]].months} mesi)
                            </Text>
                            <View style={{ marginTop: 8 }}>
                              <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].baseAmount || yearlyBreakdown[years[1]].total)}</Text></Text>
                              <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({yearlyBreakdown[years[1]].months} mesi × {formatCurrency(parseFloat(monthlyCompensation) || 0)})</Text>
                              <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].supplementary || 0)}</Text></Text>
                              {yearlyBreakdown[years[1]].priorCompensation > 0 && (
                                <Text style={{ fontSize: 13, color: '#E65100', marginBottom: 4 }}>• Pregressi: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].priorCompensation)}</Text></Text>
                              )}
                              <Text style={{ fontSize: 15, color: yearlyBreakdown[years[1]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[1]].exceedsThreshold5k ? '#F57F17' : '#2E7D32', fontWeight: 'bold', marginTop: 4 }}>• Totale Anno: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].grandTotal)}</Text></Text>
                            </View>
                          </View>
                        )}
                      </>
                    );
                  })()}
                </View>
              )}

              {/* 🗑️ 22/06/2026 — Semaforo mesi rimosso (ridondante con "Già Percepito" / Gestione Quietanze) */}
              
              {/* Threshold Warnings/Signed Banners (admin view) */}
              {(thresholdStatus || thresholdStatus2) && (
                <View style={{ marginTop: 12, gap: 10 }}>
                  {/* Warning 5k - YEAR 1 */}
                  {thresholdStatus?.thresholds?.['5000']?.needs_warning && !thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {collaboratore?.contract_start_year || (collaboratore?.contract_start_date?.split('-')[0])}: Soglia dei €5.000</Text>
                      <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                        Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                      </Text>
                      <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                    </View>
                  )}
                  {/* Warning 15k - YEAR 1 */}
                  {thresholdStatus?.thresholds?.['15000']?.needs_warning && !thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {collaboratore?.contract_start_year || (collaboratore?.contract_start_date?.split('-')[0])}: Soglia dei €15.000</Text>
                      <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                        Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                      </Text>
                      <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                    </View>
                  )}
                  {/* Warning 5k - YEAR 2 */}
                  {thresholdStatus2?.thresholds?.['5000']?.needs_warning && !thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {collaboratore?.contract_end_year || (collaboratore?.contract_end_date?.split('-')[0])}: Soglia dei €5.000</Text>
                      <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                        Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                      </Text>
                      <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                    </View>
                  )}
                  {/* Warning 15k - YEAR 2 */}
                  {thresholdStatus2?.thresholds?.['15000']?.needs_warning && !thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {collaboratore?.contract_end_year || (collaboratore?.contract_end_date?.split('-')[0])}: Soglia dei €15.000</Text>
                      <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                        Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                      </Text>
                      <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                    </View>
                  )}
                  {/* Signed declarations - YEAR 1 */}
                  {thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {collaboratore?.contract_start_year || (collaboratore?.contract_start_date?.split('-')[0])}: Dichiarazione €5.000 firmata</Text>
                      <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus?.thresholds?.['5000']?.threshold_month) && (thresholdStatus?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                    </View>
                  )}
                  {thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {collaboratore?.contract_start_year || (collaboratore?.contract_start_date?.split('-')[0])}: Dichiarazione €15.000 firmata</Text>
                      <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus?.thresholds?.['15000']?.threshold_month) && (thresholdStatus?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                    </View>
                  )}
                  {/* Signed declarations - YEAR 2 */}
                  {thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#E3F2FD', borderWidth: 2, borderColor: '#2196F3', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#1565C0', textAlign: 'center', marginBottom: 6 }}>✅ Anno {collaboratore?.contract_end_year || (collaboratore?.contract_end_date?.split('-')[0])}: Dichiarazione €5.000 firmata</Text>
                      <Text style={{ fontSize: 13, color: '#1565C0', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus2?.thresholds?.['5000']?.threshold_month) && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                    </View>
                  )}
                  {thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                    <View style={{ backgroundColor: '#E3F2FD', borderWidth: 2, borderColor: '#2196F3', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#1565C0', textAlign: 'center', marginBottom: 6 }}>✅ Anno {collaboratore?.contract_end_year || (collaboratore?.contract_end_date?.split('-')[0])}: Dichiarazione €15.000 firmata</Text>
                      <Text style={{ fontSize: 13, color: '#1565C0', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus2?.thresholds?.['15000']?.threshold_month) && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                    </View>
                  )}
                </View>
              )}
              
              {/* Visualizzazione Assegnazioni */}
              {(selectedTeamIds.length > 0 || selectedVenueNames.length > 0) && (
                <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#f0f0f0' }}>
                  {selectedTeamIds.length > 0 && (
                    <View style={{ marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <SportIcon size={16} />
                        <Text style={[styles.infoLabel, { marginLeft: 4 }]}>Squadre:</Text>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                        {selectedTeamIds.map((teamId) => {
                          const team = teams.find(t => t.id === teamId);
                          return team ? (
                            <View key={teamId} style={{ backgroundColor: '#E3F2FD', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                              <Text style={{ color: '#007AFF', fontSize: 13, fontWeight: '500' }}>{team.name}</Text>
                            </View>
                          ) : null;
                        })}
                      </View>
                    </View>
                  )}
                  {selectedVenueNames.length > 0 && (
                    <View>
                      <Text style={styles.infoLabel}>🏟️ Palestre:</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                        {selectedVenueNames.map((venueName, idx) => (
                          <View key={idx} style={{ backgroundColor: '#FFF3E0', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                            <Text style={{ color: '#E65100', fontSize: 13, fontWeight: '500' }}>{venueName}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              )}
            </>
          )}
          
          {/* Pulsante Genera Quietanza - Solo Admin */}
          <TouchableOpacity 
            style={{ 
              marginTop: 12, 
              padding: 12, 
              backgroundColor: '#4CAF50', 
              borderRadius: 8,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onPress={() => {
              setNewReceiptAmount(collaboratore?.monthly_compensation?.toString() || '0');
              setCreateReceiptModalVisible(true);
            }}
          >
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '600', marginLeft: 8 }}>
              Genera Quietanza Personalizzata
            </Text>
          </TouchableOpacity>

          {/* 🩺 10/07/2026 (v7.15) — Diagnostica quietanze legacy */}
          <TouchableOpacity
            style={{ marginTop: 8, padding: 10, backgroundColor: '#6A1B9A', borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            onPress={async () => {
              try {
                const diag = await api.get(`/admin/collaboratore/${id}/compensation/diagnostic`);
                const t = diag.data.totals;
                const details = `Record totali: ${t.records}\nFirmati: ${t.signed_records}\nSomma firmati: €${t.signed_total_eur}\nRecord con mese in stringa: ${t.legacy_month_strings}\nRecord senza campo receipt_signed: ${t.missing_receipt_signed_field}`;
                if (!t.needs_normalization) {
                  if (Platform.OS === 'web') window.alert(`✅ Nessuna anomalia:\n\n${details}`);
                  else Alert.alert('Diagnostica quietanze', `✅ Nessuna anomalia:\n\n${details}`);
                  return;
                }
                const ok = Platform.OS === 'web'
                  ? window.confirm(`⚠ Trovati record da normalizzare:\n\n${details}\n\nProcedo a convertirli in formato moderno? (idempotente, nessun dato viene cancellato)`)
                  : await new Promise<boolean>((res) => Alert.alert('Normalizza quietanze legacy', `${details}\n\nProcedo?`, [
                      { text: 'Annulla', style: 'cancel', onPress: () => res(false) },
                      { text: 'Normalizza', onPress: () => res(true) },
                    ]));
                if (!ok) return;
                const r = await api.post(`/admin/collaboratore/${id}/compensation/normalize-legacy`);
                const msg = `✅ Normalizzati ${r.data.records_updated} record.`;
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
              } catch (e: any) {
                const msg = e?.response?.data?.detail || 'Errore diagnostica';
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
              }
            }}
            testID="admin-collaboratore-normalize-receipts-btn"
          >
            <Ionicons name="construct-outline" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🩺 Diagnostica quietanze (legacy fix)</Text>
          </TouchableOpacity>

          {/* 🧪 Utente di test — escludi dai report */}
          <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F3E5F5', borderRadius: 8, borderWidth: 1, borderColor: '#CE93D8' }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#6A1B9A' }}>🧪 Utente di test</Text>
              <Text style={{ fontSize: 11, color: '#8E24AA' }}>Escluso da report commercialista, pagamenti e generazione quietanze</Text>
            </View>
            <Switch
              value={!!collaboratore?.is_test_user}
              onValueChange={async (v) => {
                try {
                  await api.patch(`/admin/users/${id}/test-flag`, { is_test_user: v });
                  await loadData();
                } catch (e: any) {
                  const msg = e?.response?.data?.detail || 'Errore';
                  if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
                }
              }}
            />
          </View>

          {/* 🗑️ Azzera compensi (con scelta) */}
          <TouchableOpacity
            style={{ marginTop: 8, padding: 10, backgroundColor: '#C62828', borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            onPress={async () => {
              const mode = await chooseResetMode(collaboratore?.full_name);
              if (!mode) return;
              try {
                const r = await api.delete(`/admin/collaboratore/${id}/compensation/reset-all?mode=${mode}`);
                const msg = `✅ Eliminati i compensi di ${r.data.deleted_months || 0} mesi (${r.data.mode}).`;
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
                await loadData();
              } catch (e: any) {
                const msg = e?.response?.data?.detail || 'Errore durante l\'azzeramento';
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
              }
            }}
            testID="admin-collaboratore-reset-all-btn"
          >
            <Ionicons name="trash-outline" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🗑️ Azzera compensi</Text>
          </TouchableOpacity>
        </View>

        {/* Assegnazioni Squadre e Palestre - Sezione separata sempre visibile */}
        <View style={[styles.card, { backgroundColor: '#F3E5F5', borderWidth: 1, borderColor: '#9C27B0' }]}>
          <Text style={[styles.cardTitle, { color: '#7B1FA2' }]}>📍 Assegnazioni</Text>
          
          {/* Squadre */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 8 }}>
            <SportIcon size={18} />
            <Text style={[styles.inputLabel, { color: '#7B1FA2', marginLeft: 6, marginTop: 0 }]}>Squadre</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {teams.length === 0 ? (
              <Text style={{ color: '#999', fontStyle: 'italic' }}>Nessuna squadra disponibile</Text>
            ) : (
              teams.map((team) => (
                <TouchableOpacity
                  key={team.id}
                  onPress={() => {
                    if (selectedTeamIds.includes(team.id)) {
                      setSelectedTeamIds(selectedTeamIds.filter(t => t !== team.id));
                    } else {
                      setSelectedTeamIds([...selectedTeamIds, team.id]);
                    }
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 20,
                    borderWidth: 2,
                    borderColor: selectedTeamIds.includes(team.id) ? '#9C27B0' : '#ddd',
                    backgroundColor: selectedTeamIds.includes(team.id) ? '#E1BEE7' : '#fff',
                  }}
                >
                  <Text style={{ 
                    color: selectedTeamIds.includes(team.id) ? '#7B1FA2' : '#666', 
                    fontWeight: selectedTeamIds.includes(team.id) ? '600' : '400' 
                  }}>
                    {selectedTeamIds.includes(team.id) ? '✓ ' : ''}{team.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>

          {/* Palestre */}
          <Text style={[styles.inputLabel, { color: '#7B1FA2', marginTop: 8 }]}>🏟️ Palestre</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {availableVenues.length === 0 ? (
              <Text style={{ color: '#999', fontStyle: 'italic' }}>Nessuna palestra configurata (vai in Impostazioni)</Text>
            ) : (
              availableVenues.map((venue, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => {
                    if (selectedVenueNames.includes(venue.name)) {
                      setSelectedVenueNames(selectedVenueNames.filter(v => v !== venue.name));
                    } else {
                      setSelectedVenueNames([...selectedVenueNames, venue.name]);
                    }
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 20,
                    borderWidth: 2,
                    borderColor: selectedVenueNames.includes(venue.name) ? '#FF9500' : '#ddd',
                    backgroundColor: selectedVenueNames.includes(venue.name) ? '#FFF3E0' : '#fff',
                  }}
                >
                  <Text style={{ 
                    color: selectedVenueNames.includes(venue.name) ? '#E65100' : '#666', 
                    fontWeight: selectedVenueNames.includes(venue.name) ? '600' : '400' 
                  }}>
                    {selectedVenueNames.includes(venue.name) ? '✓ ' : ''}{venue.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>

          {/* Pulsante Salva Assegnazioni - Visibile solo quando ci sono modifiche */}
          {hasAssignmentChanges() && (
          <TouchableOpacity
            style={[styles.saveButton, { backgroundColor: '#9C27B0', marginTop: 8 }]}
            onPress={async () => {
              try {
                await api.patch(`/users/${id}`, {
                  assigned_teams: selectedTeamIds,
                  assigned_venues: selectedVenueNames,
                });
                // Update original values so button disappears
                setOriginalTeamIds([...selectedTeamIds]);
                setOriginalVenueNames([...selectedVenueNames]);
                // Banner auto-closing: use toast-style alert
                if (Platform.OS === 'web') {
                  const banner = document.createElement('div');
                  banner.textContent = '✓ Assegnazioni salvate';
                  banner.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#4CAF50;color:white;padding:12px 24px;border-radius:8px;z-index:9999;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,0.2);';
                  document.body.appendChild(banner);
                  setTimeout(() => banner.remove(), 2500);
                } else {
                  Alert.alert('Successo', 'Assegnazioni salvate');
                }
              } catch (error: any) {
                showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
              }
            }}
          >
            <Text style={styles.saveButtonText}>💾 Salva Assegnazioni</Text>
          </TouchableOpacity>
          )}
        </View>

        {/* Onboarding Checklist Button */}
        {(() => {
          const totalItems = 4; // contract_signed, ras_registered, fiscal_code_acquired, criminal_record
          const completedItems = [
            checklistItems.contract_signed,
            checklistItems.ras_registered,
            checklistItems.fiscal_code_acquired,
            checklistItems.criminal_record
          ].filter(Boolean).length;
          
          const isComplete = completedItems === totalItems;
          
          return (
            <TouchableOpacity 
              style={[
                styles.checklistButton,
                isComplete ? styles.checklistButtonComplete : styles.checklistButtonIncomplete
              ]}
              onPress={() => setEditingOnboarding(true)}
            >
              <Ionicons 
                name={isComplete ? "checkmark-circle" : "alert-circle"} 
                size={24} 
                color="#fff" 
              />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.checklistButtonTitle}>
                  Checklist Onboarding
                </Text>
                <Text style={styles.checklistButtonSubtitle}>
                  {completedItems}/{totalItems} completati
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#fff" />
            </TouchableOpacity>
          );
        })()}

        {/* Documenti Firmati Button - Same style as Checklist Onboarding */}
        <TouchableOpacity 
          style={[
            styles.checklistButton,
            { backgroundColor: '#3498DB' }  // Blue for documents
          ]}
          onPress={() => setDocumentsModalVisible(true)}
        >
          <Ionicons name="folder-open" size={24} color="#fff" />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.checklistButtonTitle}>
              Documenti Firmati
            </Text>
            <Text style={styles.checklistButtonSubtitle}>
              {userDocuments.length} documenti
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </TouchableOpacity>

        {/* Create Receipt Modal - Admin Only */}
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
                Crea una quietanza con importo personalizzato per questo mese. Il collaboratore dovrà poi firmarla.
              </Text>
              
              {/* Mese e Anno */}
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
              
              {/* Importo */}
              <View style={{ marginBottom: 16 }}>
                <Text style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Importo Lordo (€)</Text>
                <TextInput
                  style={{
                    borderWidth: 1,
                    borderColor: '#ddd',
                    borderRadius: 8,
                    padding: 12,
                    fontSize: 18,
                    fontWeight: 'bold',
                    textAlign: 'center'
                  }}
                  value={newReceiptAmount}
                  onChangeText={setNewReceiptAmount}
                  keyboardType="numeric"
                  placeholder="0.00"
                />
                <Text style={{ fontSize: 11, color: '#999', marginTop: 4, textAlign: 'center' }}>
                  Compenso base: {formatCurrency(collaboratore?.monthly_compensation || 0)}
                </Text>
              </View>
              
              {/* Buttons */}
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <TouchableOpacity
                  style={{ flex: 1, padding: 12, backgroundColor: '#f5f5f5', borderRadius: 8, alignItems: 'center' }}
                  onPress={() => setCreateReceiptModalVisible(false)}
                >
                  <Text style={{ color: '#666' }}>Annulla</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ 
                    flex: 1, 
                    padding: 12, 
                    backgroundColor: creatingReceipt ? '#ccc' : '#4CAF50', 
                    borderRadius: 8, 
                    alignItems: 'center' 
                  }}
                  disabled={creatingReceipt}
                  onPress={async () => {
                    if (!newReceiptAmount || parseFloat(newReceiptAmount) <= 0) {
                      showAlert('Errore', 'Inserisci un importo valido');
                      return;
                    }
                    setCreatingReceipt(true);
                    try {
                      const response = await api.post(`/admin/collaboratore/${id}/compensation/create-receipt`, {
                        month: newReceiptMonth,
                        year: newReceiptYear,
                        amount_gross: parseFloat(newReceiptAmount)
                      });
                      showAlert('Successo', response.data.message);
                      setCreateReceiptModalVisible(false);
                      loadData();
                    } catch (error: any) {
                      showAlert('Errore', error.response?.data?.detail || 'Errore nella creazione');
                    } finally {
                      setCreatingReceipt(false);
                    }
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '600' }}>
                    {creatingReceipt ? 'Creazione...' : 'Genera'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Documents Modal */}
        <Modal
          visible={documentsModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setDocumentsModalVisible(false)}
        >
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' }}>
                <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#333' }}>📁 Documenti Firmati</Text>
                <TouchableOpacity onPress={() => setDocumentsModalVisible(false)}>
                  <Ionicons name="close-circle" size={28} color="#999" />
                </TouchableOpacity>
              </View>
              
              <ScrollView style={{ padding: 12 }}>
                {userDocuments.length === 0 ? (
                  <Text style={{ color: '#666', fontStyle: 'italic', padding: 20, textAlign: 'center' }}>
                    Nessun documento firmato
                  </Text>
                ) : (
                  userDocuments
                    .sort((a: any, b: any) => new Date(b.signed_at || 0).getTime() - new Date(a.signed_at || 0).getTime())
                    .map((doc: any, index: number) => (
                    <TouchableOpacity
                      key={doc.id || index}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 12,
                        paddingHorizontal: 10,
                        backgroundColor: '#fff',
                        borderRadius: 8,
                        marginBottom: 8,
                        borderLeftWidth: 3,
                        borderLeftColor: doc.document_type === 'privacy_consent' ? '#4CAF50' : 
                                        doc.document_type?.includes('compensation') ? '#007AFF' :
                                        doc.document_type?.includes('5000') ? '#FF9800' :
                                        doc.document_type?.includes('15000') ? '#8E44AD' : '#007AFF',
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 1 },
                        shadowOpacity: 0.1,
                        shadowRadius: 2,
                        elevation: 2,
                      }}
                      onPress={async () => {
                        try {
                          const response = await api.get(`/documents/download/${doc.id}`, { responseType: 'blob' });
                          if (Platform.OS === 'web') {
                            const url = window.URL.createObjectURL(new Blob([response.data]));
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = doc.pdf_filename || 'documento.pdf';
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            window.URL.revokeObjectURL(url);
                          }
                        } catch (err) {
                          showAlert('Errore', 'Impossibile scaricare il documento');
                        }
                      }}
                    >
                      <Ionicons 
                        name={doc.document_type === 'privacy_consent' ? 'shield-checkmark' : 
                              doc.document_type?.includes('compensation') ? 'receipt' :
                              doc.document_type?.includes('5000') ? 'alert-circle' :
                              doc.document_type?.includes('15000') ? 'warning' : 'document-text'} 
                        size={22} 
                        color={doc.document_type === 'privacy_consent' ? '#4CAF50' : 
                               doc.document_type?.includes('compensation') ? '#007AFF' :
                               doc.document_type?.includes('5000') ? '#FF9800' :
                               doc.document_type?.includes('15000') ? '#8E44AD' : '#007AFF'} 
                      />
                      <View style={{ marginLeft: 12, flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '500', color: '#333' }} numberOfLines={2}>
                          {doc.document_title}
                        </Text>
                        <Text style={{ fontSize: 12, color: '#666', marginTop: 3 }}>
                          {doc.signed_at ? new Date(doc.signed_at).toLocaleDateString('it-IT') : ''}
                        </Text>
                      </View>
                      <Ionicons name="download-outline" size={20} color="#007AFF" />
                    </TouchableOpacity>
                  ))
                )}
                <View style={{ height: 20 }} />
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Onboarding Modal */}
        <Modal
          visible={editingOnboarding}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setEditingOnboarding(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.onboardingModalContent}>
              <Text style={styles.onboardingModalTitle}>📋 Checklist Onboarding</Text>
              <Text style={{ color: '#666', marginBottom: 16, textAlign: 'center' }}>
                Seleziona le attività completate
              </Text>
              
              {Object.entries(checklistItems).filter(([key]) => key !== 'id_acquired').map(([key, value]) => (
                <TouchableOpacity
                  key={key}
                  style={[styles.onboardingChecklistItem, value && styles.onboardingChecklistItemChecked]}
                  onPress={() => setChecklistItems({ ...checklistItems, [key]: !value })}
                >
                  <Text style={{ fontSize: 22 }}>{value ? '☑️' : '⬜'}</Text>
                  <Text style={styles.onboardingChecklistText}>
                    {key === 'contract_signed' && 'Contratto/Lettera d\'incarico firmata'}
                    {key === 'ras_registered' && 'Iscrizione RAS (Registro Attività Sportive)'}
                    {key === 'fiscal_code_acquired' && 'Codice fiscale acquisito'}
                    {key === 'criminal_record' && 'Certificato casellario giudiziale (se richiesto)'}
                  </Text>
                </TouchableOpacity>
              ))}
              
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setEditingOnboarding(false)}
                >
                  <Text style={styles.modalCancelBtnText}>Annulla</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveButton, savingOnboarding && styles.saveButtonDisabled]}
                  onPress={handleSaveOnboarding}
                  disabled={savingOnboarding}
                >
                  {savingOnboarding ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveButtonText}>Salva</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        </TabSection>
        {/* End of TAB COMPENSI */}

        {/* 📋 TAB ANAGRAFICA — parte 2 (Dati Bancari) */}
        <TabSection tab="anagrafica" activeTab={activeTab}>

        {/* Bank Info — sempre visibile; avviso se mancante */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🏦 Dati Bancari</Text>
          {collaboratore.iban ? (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>IBAN:</Text>
                <Text style={styles.infoValue}>{collaboratore.iban}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Intestatario:</Text>
                <Text style={styles.infoValue}>{collaboratore.iban_holder || collaboratore.full_name}</Text>
              </View>
              {collaboratore.bank_name && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Banca:</Text>
                  <Text style={styles.infoValue}>{collaboratore.bank_name}</Text>
                </View>
              )}
            </>
          ) : (
            <Text style={{ color: '#E65100', fontSize: 13, backgroundColor: '#FFF3E0', padding: 10, borderRadius: 8 }}>
              ⚠️ Dati bancari non ancora inseriti dal collaboratore
            </Text>
          )}
        </View>

        </TabSection>
        {/* End of TAB ANAGRAFICA parte 2 */}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Image Viewer Modal */}
      <Modal visible={imageViewerVisible} transparent animationType="fade">
        <View style={styles.imageViewerOverlay}>
          <View style={styles.imageViewerHeader}>
            <Text style={styles.imageViewerTitle}>{viewingImageTitle}</Text>
            <TouchableOpacity onPress={() => setImageViewerVisible(false)}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          {viewingImage && (
            <Image source={{ uri: viewingImage }} style={styles.imageViewerImage} resizeMode="contain" />
          )}
        </View>
      </Modal>

      {/* Reset Password Modal */}
      <Modal visible={resetPasswordVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>🔑 Reset Password</Text>
            <Text style={styles.modalSubtitle}>{collaboratore.full_name}</Text>
            
            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Nuova password (min 6 caratteri)"
              placeholderTextColor="#999"
            />
            
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => { setResetPasswordVisible(false); setNewPassword(''); }}
              >
                <Text style={styles.modalButtonCancelText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonConfirm, resettingPassword && styles.saveButtonDisabled]}
                onPress={handleResetPassword}
                disabled={resettingPassword}
              >
                {resettingPassword ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.modalButtonConfirmText}>Reset</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Quietanze Modal - Stile Coach */}
      <Modal visible={quietanzeModalVisible} transparent animationType="slide">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#333' }}>📋 Gestione Quietanze</Text>
              <TouchableOpacity onPress={() => setQuietanzeModalVisible(false)}>
                <Ionicons name="close-circle" size={28} color="#999" />
              </TouchableOpacity>
            </View>
            
            <ScrollView style={{ padding: 12 }}>
              {/* Quietanze in attesa di firma */}
              {signedReceipts.filter((r: any) => !r.receipt_signed).length > 0 && (
                <View style={{ marginBottom: 16 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: '#FF9800', marginBottom: 8 }}>
                    ⏳ In attesa di firma ({signedReceipts.filter((r: any) => !r.receipt_signed).length})
                  </Text>
                  {signedReceipts
                    .filter((r: any) => !r.receipt_signed)
                    .sort((a: any, b: any) => {
                      if (a.year !== b.year) return b.year - a.year;
                      return b.month - a.month;
                    })
                    .map((receipt: any) => {
                      const MONTH_NAMES = ['', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
                      return (
                        <View key={`pending-${receipt.month}-${receipt.year}`} style={{ 
                          flexDirection: 'row', 
                          justifyContent: 'space-between', 
                          alignItems: 'center',
                          backgroundColor: '#FFF3E0', 
                          padding: 12, 
                          borderRadius: 8, 
                          marginBottom: 8,
                          borderLeftWidth: 3,
                          borderLeftColor: '#FF9800'
                        }}>
                          <View>
                            <Text style={{ fontWeight: '600', color: '#E65100' }}>
                              {MONTH_NAMES[receipt.month]} {receipt.year}
                            </Text>
                            <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#333' }}>
                              {formatCurrency(receipt.amount_gross || receipt.amount || 0)}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TouchableOpacity
                              style={{ backgroundColor: '#2196F3', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 }}
                              onPress={() => {
                                setNewReceiptMonth(receipt.month);
                                setNewReceiptYear(receipt.year);
                                setNewReceiptAmount(String(receipt.amount_gross || receipt.amount || ''));
                                setQuietanzeModalVisible(false);
                                setCreateReceiptModalVisible(true);
                              }}
                            >
                              <Text style={{ color: '#fff', fontWeight: '500', fontSize: 12 }}>Modifica</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={{ backgroundColor: '#F44336', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 }}
                              onPress={async () => {
                                const msg = `Eliminare la quietanza di ${MONTH_NAMES[receipt.month]} ${receipt.year}?`;
                                const ok = Platform.OS === 'web'
                                  ? window.confirm(msg)
                                  : await new Promise<boolean>((resolve) => {
                                      Alert.alert('Elimina Quietanza', msg, [
                                        { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
                                        { text: 'Elimina', style: 'destructive', onPress: () => resolve(true) },
                                      ]);
                                    });
                                if (!ok) return;
                                try {
                                  await api.delete(`/admin/collaboratore/${id}/compensation/${receipt.year}/${receipt.month}`);
                                  showAlert('Eliminata', 'Quietanza eliminata');
                                  loadData();
                                } catch (error: any) {
                                  showAlert('Errore', error?.response?.data?.detail || 'Impossibile eliminare la quietanza');
                                }
                              }}
                            >
                              <Text style={{ color: '#fff', fontWeight: '500', fontSize: 12 }}>Elimina</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                </View>
              )}
              
              {/* Totale firmato */}
              <View style={{ backgroundColor: '#E8F5E9', padding: 12, borderRadius: 10, marginBottom: 12 }}>
                <Text style={{ color: '#2E7D32', fontWeight: '600', fontSize: 13 }}>💰 Totale Percepito</Text>
                <Text style={{ color: '#2E7D32', fontWeight: 'bold', fontSize: 24, marginTop: 2 }}>
                  {formatCurrency(signedReceipts.filter((r: any) => r.receipt_signed).reduce((sum: number, r: any) => sum + (r.amount_gross || r.amount || 0), 0))}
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

              {/* Lista quietanze compatta - con calcolo soglie dinamico */}
              {(() => {
                // Filter only signed receipts
                const onlySignedReceipts = signedReceipts.filter((r: any) => r.receipt_signed);
                
                // Sort chronologically to calculate thresholds
                const sortedForCalc = [...onlySignedReceipts].sort((a: any, b: any) => {
                  if (a.year !== b.year) return a.year - b.year;
                  return a.month - b.month;
                });
                
                // Threshold per anno — 🆕 criterio di CASSA (mappe sotto, dopo allMonths)
                const thresholdsByYear: { [year: number]: { first5k: number | null, first15k: number | null } } = {};
                void thresholdsByYear;
                const priorComp = collaboratore?.other_annual_compensation || 0;
                const monthlyComp = collaboratore?.monthly_compensation || 0;
                const contractYear = collaboratore?.contract_start_date ? parseInt(collaboratore.contract_start_date.split('-')[0]) : new Date().getFullYear();
                const _insuredElse = !!(collaboratore as any)?.inps_insured_elsewhere;
                
                // 🆕 Genera TUTTI i mesi del contratto (firmati e non) per visualizzazione completa
                const MONTH_NAMES = ['', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
                const allMonths: Array<{ year: number; month: number; receipt: any | null }> = [];
                const cStart = collaboratore?.contract_start_date;
                const cEnd = collaboratore?.contract_end_date;
                if (cStart && cEnd) {
                  const [sy, sm] = cStart.split('-').map(Number);
                  const [ey, em] = cEnd.split('-').map(Number);
                  let y = sy, m = sm;
                  while (y < ey || (y === ey && m <= em)) {
                    const r = onlySignedReceipts.find((x: any) => x.year === y && x.month === m) || null;
                    allMonths.push({ year: y, month: m, receipt: r });
                    m++;
                    if (m > 12) { m = 1; y++; }
                  }
                }
                // Most recent first
                const sortedAllMonths = [...allMonths].sort((a, b) => {
                  if (a.year !== b.year) return b.year - a.year;
                  return b.month - a.month;
                });

                // 🆕 Mappe criterio di CASSA (dic→anno+1, pregresso solo se py==anno assunzione)
                const _payItems = allMonths.map(({ year, month, receipt }) => ({
                  year, month, receipt,
                  py: (paymentShift === 1 && month === 12) ? year + 1 : year,
                  pm: (paymentShift === 1) ? (month === 12 ? 1 : month + 1) : month,
                }));
                const _byPay = [..._payItems].sort((a, b) => (a.py !== b.py ? a.py - b.py : a.pm - b.pm));
                const beforeByKey: { [k: string]: number } = {};
                const afterByKey: { [k: string]: number } = {};
                const cross5kKey: { [py: number]: string } = {};
                const cross15kKey: { [py: number]: string } = {};
                const cumByPy: { [py: number]: number } = {};
                for (const it of _byPay) {
                  if (cumByPy[it.py] === undefined) cumByPy[it.py] = (it.py === contractYear ? (priorComp || 0) : 0);
                  const amt = it.receipt ? (it.receipt.amount_gross || it.receipt.amount || 0) : monthlyComp;
                  const key = `${it.year}-${it.month}`;
                  beforeByKey[key] = cumByPy[it.py];
                  cumByPy[it.py] += amt;
                  afterByKey[key] = cumByPy[it.py];
                  if (cumByPy[it.py] > 5000 && cross5kKey[it.py] === undefined) cross5kKey[it.py] = key;
                  if (cumByPy[it.py] > 15000 && cross15kKey[it.py] === undefined) cross15kKey[it.py] = key;
                }
                const payYearOf = (y: number, m: number) => (paymentShift === 1 && m === 12) ? y + 1 : y;
                const netForMonth = (y: number, m: number, gross: number, signedNet: any): number => {
                  if (typeof signedNet === 'number') return signedNet;
                  const bd = computeInpsWithholding(beforeByKey[`${y}-${m}`] || 0, gross, _insuredElse);
                  return bd.applies ? bd.amount_net : gross;
                };

                return sortedAllMonths.map(({ year, month, receipt }, index: number) => {
                  const _key = `${year}-${month}`;
                  const _py = payYearOf(year, month);
                  const isThreshold5kMonth = cross5kKey[_py] === _key;
                  const isThreshold15kMonth = cross15kKey[_py] === _key;
                  const isAfter5k = (afterByKey[_key] || 0) > 5000.005;
                  const isAfter15k = (afterByKey[_key] || 0) > 15000.005;
                  // Mese NON firmato → riga grigia placeholder
                  if (!receipt) {
                    const _projNet = netForMonth(year, month, monthlyComp, null);
                    const _projShowNet = _projNet < monthlyComp - 0.005;
                    return (
                      <View
                        key={`empty-${year}-${month}`}
                        style={{
                          backgroundColor: '#F5F5F5',
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          marginBottom: 6,
                          borderLeftWidth: 3,
                          borderLeftColor: isThreshold15kMonth ? '#8E44AD' : isThreshold5kMonth ? '#FF9800' : '#BDBDBD',
                          borderRadius: 6,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 14, fontWeight: '500', color: '#9E9E9E' }}>
                            {MONTH_NAMES[month]} {year}
                          </Text>
                          <Text style={{ fontSize: 12, color: '#9E9E9E', fontStyle: 'italic' }}>
                            Non firmata
                          </Text>
                        </View>
                        {_projShowNet && (
                          <View style={{ marginTop: 4, backgroundColor: '#E8F5E9', borderRadius: 6, paddingVertical: 3, paddingHorizontal: 6, alignSelf: 'flex-start' }}>
                            <Text style={{ fontSize: 8, fontWeight: '700', color: '#1B5E20' }}>DA PAGARE (NETTO)</Text>
                            <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#2E7D32' }}>{formatCurrency(_projNet)}</Text>
                          </View>
                        )}
                      </View>
                    );
                  }

                  // Mese FIRMATO → riga colorata (criterio di cassa)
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
                        <TouchableOpacity
                          onPress={() => handleRequestDeleteReceipt(receipt)}
                          style={{ marginLeft: 8, padding: 4 }}
                          testID={`request-delete-receipt-${receipt.month}-${receipt.year}`}
                          accessibilityLabel="Richiedi cancellazione"
                        >
                          <Ionicons name="trash-outline" size={18} color="#C62828" />
                        </TouchableOpacity>
                      </View>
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
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'column',
    backgroundColor: '#FF5722',
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    paddingBottom: 16,
    paddingHorizontal: 15,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center' },
  headerName: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginTop: 12, textAlign: 'left' },
  backButton: { padding: 5 },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  content: { flex: 1 },
  profileSection: { paddingVertical: 16, paddingHorizontal: 16 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profilePhoto: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#e0e0e0' },
  profilePhotoPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  profileName: { fontSize: 22, fontWeight: 'bold', marginTop: 12, color: '#333' },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginTop: 8 },
  statusBadgeText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  card: {
    backgroundColor: '#fff',
    margin: 15,
    marginTop: 0,
    borderRadius: 12,
    padding: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  infoLabel: { color: '#666', fontSize: 14 },
  infoValue: { color: '#333', fontSize: 14, fontWeight: '500', textAlign: 'right', flex: 1, marginLeft: 10 },
  inputLabel: { fontSize: 14, color: '#666', marginTop: 10, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
    color: '#333',
  },
  saveButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 15,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  checklistItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  checklistLabel: { marginLeft: 10, fontSize: 14, color: '#333' },
  checklistButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
  },
  checklistButtonComplete: {
    backgroundColor: '#4CAF50',
  },
  checklistButtonIncomplete: {
    backgroundColor: '#F44336',
  },
  checklistButtonTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  checklistButtonSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  onboardingModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    width: '90%',
    maxWidth: 400,
  },
  onboardingModalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  onboardingChecklistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#f8f8f8',
    borderRadius: 10,
    marginBottom: 10,
  },
  onboardingChecklistItemChecked: {
    backgroundColor: '#E8F5E9',
  },
  onboardingChecklistText: {
    marginLeft: 12,
    fontSize: 14,
    color: '#333',
    flex: 1,
  },
  onboardingStatus: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 8, marginTop: 10 },
  documentsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  documentThumb: { alignItems: 'center' },
  documentImage: { width: 100, height: 70, borderRadius: 8, backgroundColor: '#f0f0f0' },
  documentLabel: { fontSize: 12, color: '#666', marginTop: 5 },
  emptyText: { color: '#999', fontStyle: 'italic', textAlign: 'center', paddingVertical: 15 },
  receiptItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  imageViewerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center' },
  imageViewerHeader: { flexDirection: 'row', justifyContent: 'space-between', padding: 15, paddingTop: 50 },
  imageViewerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  imageViewerImage: { flex: 1, width: '100%' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '85%', maxWidth: 400 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
  modalSubtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 15 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  modalButton: { flex: 1, padding: 12, borderRadius: 8, alignItems: 'center', marginHorizontal: 5 },
  modalButtonCancel: { backgroundColor: '#f0f0f0' },
  modalButtonCancelText: { color: '#666', fontWeight: '600' },
  modalButtonConfirm: { backgroundColor: '#007AFF' },
  modalButtonConfirmText: { color: '#fff', fontWeight: '600' },
  // Enhanced compensation breakdown styles
  totalBox: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 14,
    marginBottom: 4,
  },
  totalValue: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 4,
  },
});
