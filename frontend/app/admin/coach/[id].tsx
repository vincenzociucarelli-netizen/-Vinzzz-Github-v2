import React, { useState, useEffect, useMemo } from 'react';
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
  Dimensions,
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
import { Ionicons } from '../../../src/components/Icon';
import ChangeEmailButton from '../../../src/components/admin/ChangeEmailButton';
import DualRoleHubBanner from '../../../src/components/admin/DualRoleHubBanner';
import AdminPersonTabs, { TabSection, type AdminPersonTab } from '../../../src/components/admin/AdminPersonTabs';
import AdminMonthsSemaforo from '../../../src/components/admin/AdminMonthsSemaforo';
import AdminCoachCommitments from '../../../src/components/admin/AdminCoachCommitments';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { SportIcon } from '../../../src/components/SportIcon';

import { formatCurrency, formatAmount } from '../../../src/utils/formatCurrency';
import { computeInpsWithholding } from '../../../src/utils/inpsWithholding';
interface Coach {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  assigned_teams: string[];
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
  coach_license_number?: string;
  monthly_compensation?: number;
  other_annual_compensation?: number;  // Da altre ASD/SSD
  prior_compensation?: number;  // Compensi pregressi alla data di assunzione
  contract_start_date?: string;  // Data inizio contratto
  contract_end_date?: string;  // Data fine contratto
  compensation_accepted?: boolean;
  compensation_history?: { [key: string]: boolean };
  over_5000_limit?: { [key: string]: boolean };
  // Photo fields
  profile_photo?: string;
  profile_photo_artistic?: string;
  // Document fields
  document_type?: string;
  document_front?: string;
  document_back?: string;
  iban?: string;
  iban_holder?: string;
  bank_name?: string;
  // Onboarding fields
  onboarding_checklist?: {
    contract_signed?: boolean;
    ras_registered?: boolean;
    id_acquired?: boolean;
    fiscal_code_acquired?: boolean;
    criminal_record?: boolean;
  };
  onboarding_completed?: boolean;
  onboarding_date?: string;
}

interface Team {
  id: string;
  name: string;
}


export default function AdminCoachDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const [coach, setCoach] = useState<Coach | null>(null);
  // 🆕 26/02/2026 — Dual-role flag (Coach + Atleta PRO): se true, il pregresso viene
  // mostrato sull'anagrafica Atleta per evitare doppio conteggio nelle soglie €5K/€15K.
  const [isDualRole, setIsDualRole] = useState(false);
  // 🆕 19/06/2026 — Tab attivo (Da fare / Anagrafica / Compensi)
  // 🔧 22/06/2026 — Default: 'impegni' (Da fare) come da richiesta utente.
  const [activeTab, setActiveTab] = useState<AdminPersonTab>('impegni');
  // Last reset audit info (admin info banner near reset button)
  const [lastReset, setLastReset] = useState<any | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingTeams, setEditingTeams] = useState(false);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [canManualAttendance, setCanManualAttendance] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [savingTeams, setSavingTeams] = useState(false);

  // 🆕 22/06/2026 — Multi-select Livello/Grado coach (replica della logica user-side)
  const [editingLevel, setEditingLevel] = useState(false);
  const [coachLicenseLevels, setCoachLicenseLevels] = useState<string[]>([]);
  const [editLevelValue, setEditLevelValue] = useState('');
  const [savingLevel, setSavingLevel] = useState(false);

  // 🆕 22/06/2026 — Edit N° Tesserino lato admin
  const [editingLicenseNumber, setEditingLicenseNumber] = useState(false);
  const [editLicenseNumberValue, setEditLicenseNumberValue] = useState('');
  const [savingLicenseNumber, setSavingLicenseNumber] = useState(false);
  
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
  const [priorCompensation, setPriorCompensation] = useState('0');
  
  // Quietanze firmate reali dal database
  const [signedReceipts, setSignedReceipts] = useState<any[]>([]);
  // 🆕 Compensi esterni dichiarati dal coach (per calcolo soglie con esterni)
  const [externalDeclarations, setExternalDeclarations] = useState<any[]>([]);
  
  // Modal per visualizzare le quietanze firmate
  const [receiptsModalVisible, setReceiptsModalVisible] = useState(false);
  
  // Modal per creare quietanza (Admin)
  const [createReceiptModalVisible, setCreateReceiptModalVisible] = useState(false);
  const [newReceiptMonth, setNewReceiptMonth] = useState(new Date().getMonth() + 1);
  const [newReceiptYear, setNewReceiptYear] = useState(new Date().getFullYear());
  const [newReceiptAmount, setNewReceiptAmount] = useState('');
  const [creatingReceipt, setCreatingReceipt] = useState(false);
  
  // Documenti firmati
  const [userDocuments, setUserDocuments] = useState<any[]>([]);
  const [thresholdStatus, setThresholdStatus] = useState<any>(null);
  const [thresholdStatus2, setThresholdStatus2] = useState<any>(null);
  const [documentsModalVisible, setDocumentsModalVisible] = useState(false);
  
  // Edit state
  const [monthlyCompensation, setMonthlyCompensation] = useState('');
  const [otherAnnualCompensation, setOtherAnnualCompensation] = useState('0');
  const [contractStartDate, setContractStartDate] = useState('');
  const [contractEndDate, setContractEndDate] = useState('');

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
      showAlert('Successo', `Password resettata per ${coach?.full_name}`);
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
      const [coachRes, teamsRes] = await Promise.all([
        api.get(`/users/${id}`),
        api.get('/teams'),
      ]);
      setCoach(coachRes.data);
      setTeams(teamsRes.data);
      // 🆕 26/02/2026 — Check dual-role (Coach + Atleta PRO collegato via stesso CF)
      try {
        const profRes = await api.get(`/admin/persons/${id}/profile`);
        setIsDualRole(!!profRes.data?.is_dual_role);
      } catch {
        setIsDualRole(false);
      }
      // Fetch last reset audit info (silent fail if user is not admin)
      try {
        const lr = await api.get(`/admin/audit/last-reset/${id}`);
        setLastReset(lr.data || null);
      } catch {}
      setMonthlyCompensation(coachRes.data.monthly_compensation?.toString() || '0');
      setOtherAnnualCompensation(coachRes.data.other_annual_compensation?.toString() || '0');
      setSelectedTeams(coachRes.data.assigned_teams || []);
      setCanManualAttendance(!!coachRes.data.can_manual_attendance);
      
      // Load contract start date
      if (coachRes.data.contract_start_date) {
        const date = new Date(coachRes.data.contract_start_date);
        setContractStartDate(date.toISOString().split('T')[0]); // YYYY-MM-DD
      }
      
      // Load contract end date
      if (coachRes.data.contract_end_date) {
        const date = new Date(coachRes.data.contract_end_date);
        setContractEndDate(date.toISOString().split('T')[0]); // YYYY-MM-DD
      }
      
      // Initialize onboarding checklist state
      const checklist = coachRes.data.onboarding_checklist || {};
      setChecklistItems({
        contract_signed: checklist.contract_signed || false,
        ras_registered: checklist.ras_registered || false,
        id_acquired: checklist.id_acquired || false,
        fiscal_code_acquired: checklist.fiscal_code_acquired || false,
        criminal_record: checklist.criminal_record || false,
      });
      setPriorCompensation(coachRes.data.prior_compensation?.toString() || '0');
      
      // Load actual signed receipts from compensation endpoint
      try {
        const compensationRes = await api.get(`/coach/${id}/compensation`);
        // The endpoint returns an array directly, not { records: [...] }
        if (Array.isArray(compensationRes.data)) {
          setSignedReceipts(compensationRes.data);
        } else if (compensationRes.data?.records) {
          setSignedReceipts(compensationRes.data.records);
        } else {
          setSignedReceipts([]);
        }
      } catch (compError) {
        console.log('No compensation data available');
        setSignedReceipts([]);
      }
      
      // 🆕 Carica anche i compensi esterni dichiarati dal coach (per soglie cumulative cronologiche)
      try {
        const extRes = await api.get(`/admin/users/${id}/external-compensations`);
        setExternalDeclarations(Array.isArray(extRes.data?.items) ? extRes.data.items : []);
      } catch (extError) {
        console.log('No external declarations available');
        setExternalDeclarations([]);
      }
      
      // Load user's signed documents
      try {
        const docsRes = await api.get(`/documents/my-documents?signer_id=${id}`);
        // Filter only signed documents (with signed_at date)
        const signedDocs = (docsRes.data?.documents || []).filter((doc: any) => doc.signed_at);
        setUserDocuments(signedDocs);
      } catch (docError) {
        console.log('No documents found for user');
        setUserDocuments([]);
      }

      // Load threshold status for both contract years
      try {
        // Derive contract years from dates if dedicated year fields are missing
        let startYear: number | undefined = coachRes.data.contract_start_year;
        if (!startYear && coachRes.data.contract_start_date) {
          try { startYear = parseInt(String(coachRes.data.contract_start_date).split('-')[0]); } catch {}
        }
        if (!startYear) startYear = new Date().getFullYear();
        
        let endYear: number | undefined = coachRes.data.contract_end_year;
        if (!endYear && coachRes.data.contract_end_date) {
          try { endYear = parseInt(String(coachRes.data.contract_end_date).split('-')[0]); } catch {}
        }
        if (!endYear) endYear = startYear;
        
        // Save derived years on coach object for banner labels
        (coachRes.data as any)._derivedStartYear = startYear;
        (coachRes.data as any)._derivedEndYear = endYear;
        // Update coach state so banners can read the derived years
        setCoach((prev: any) => prev ? { ...prev, _derivedStartYear: startYear, _derivedEndYear: endYear } : prev);
        
        const ts1 = await api.get(`/coach/${id}/threshold-status/${startYear}`);
        setThresholdStatus(ts1.data);
        if (endYear > startYear) {
          const ts2 = await api.get(`/coach/${id}/threshold-status/${endYear}`);
          setThresholdStatus2(ts2.data);
        }
      } catch (tsErr) {
        console.log('Threshold status not available');
      }
    } catch (error) {
      console.error('Error loading coach data:', error);
    } finally {
      setLoading(false);
    }
  };

  // 🆕 22/06/2026 — Carica i livelli/gradi della società per il picker Livello/Grado
  const [paymentShift, setPaymentShift] = useState(0);
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/settings/society');
        setCoachLicenseLevels(res.data?.coach_license_levels || []);
        setPaymentShift(res.data?.compensation_payment_timing === 'next_month' ? 1 : 0);
      } catch {}
    })();
  }, []);

  const handleSaveLevel = async () => {
    setSavingLevel(true);
    try {
      await api.patch(`/users/${id}`, { coach_license_level: editLevelValue });
      setCoach((prev: any) => prev ? { ...prev, coach_license_level: editLevelValue } : prev);
      setEditingLevel(false);
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile salvare il livello/grado');
    } finally {
      setSavingLevel(false);
    }
  };

  const handleSaveLicenseNumber = async () => {
    setSavingLicenseNumber(true);
    try {
      await api.patch(`/users/${id}`, { coach_license_number: editLicenseNumberValue });
      setCoach((prev: any) => prev ? { ...prev, coach_license_number: editLicenseNumberValue } : prev);
      setEditingLicenseNumber(false);
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Impossibile salvare il numero tesserino');
    } finally {
      setSavingLicenseNumber(false);
    }
  };

  const handleSaveOnboarding = async () => {
    setSavingOnboarding(true);
    try {
      await api.patch(`/users/${id}/onboarding`, {
        onboarding_checklist: checklistItems,
        prior_compensation: parseFloat(priorCompensation) || 0,
        onboarding_completed: true,
      });
      showAlert('Successo', 'Checklist onboarding aggiornata');
      setEditingOnboarding(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
    } finally {
      setSavingOnboarding(false);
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

  // Admin: REQUEST deletion of a single signed receipt (per-mese).
  // Uses the existing DELETE /api/documents/{id} workflow which creates a
  // deletion_request pending → the signer (coach) must approve from his
  // dashboard before the PDF + compensation are actually removed.
  const handleRequestDeleteReceipt = async (receipt: any) => {
    const docId = receipt.receipt_document_id;
    if (!docId) {
      showAlert('Errore', 'Documento firmato non trovato per questa quietanza');
      return;
    }
    const MONTH_NAMES = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
    const fullName = (coach?.full_name || `${(coach as any)?.last_name || ''} ${(coach as any)?.first_name || ''}`).trim();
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

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return '-';
    try {
      return format(new Date(dateStr), 'dd/MM/yyyy', { locale: it });
    } catch {
      return dateStr;
    }
  };

  const getTeamNames = (teamIds: string[]) => {
    if (!teamIds || teamIds.length === 0) return 'Nessuna squadra';
    return teamIds
      .map(tid => teams.find(t => t.id === tid)?.name)
      .filter(Boolean)
      .join(', ');
  };

  const handleSaveTeams = async () => {
    setSavingTeams(true);
    try {
      await api.patch(`/users/${id}/assigned-teams`, {
        assigned_teams: selectedTeams
      });
      setCoach({ ...coach!, assigned_teams: selectedTeams });
      setEditingTeams(false);
      showAlert('Salvato', 'Squadre assegnate con successo');
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore nel salvataggio');
    } finally {
      setSavingTeams(false);
    }
  };

  // 🆕 Permesso registrazione presenze manuale (per allenatori senza QR/telefono)
  const toggleManualAttendance = async () => {
    const next = !canManualAttendance;
    setSavingManual(true);
    try {
      await api.patch(`/users/${id}`, { can_manual_attendance: next });
      setCanManualAttendance(next);
      setCoach({ ...coach!, can_manual_attendance: next } as any);
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore nel salvataggio');
    } finally {
      setSavingManual(false);
    }
  };


  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return '#34C759';
      case 'pending': return '#FF9500';
      case 'rejected': return '#FF3B30';
      case 'suspended': return '#8E8E93';
      default: return '#666';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'approved': return 'Attivo';
      case 'pending': return 'In attesa';
      case 'rejected': return 'Rifiutato';
      case 'suspended': return 'Sospeso';
      default: return status;
    }
  };

  const handleSaveCompensation = async () => {
    setSaving(true);
    try {
      await api.patch(`/users/${id}/compensation`, {
        monthly_compensation: parseFloat(monthlyCompensation.replace(',', '.')) || 0,
        contract_start_date: contractStartDate || null,
        contract_end_date: contractEndDate || null,
      });
      showAlert('Successo', 'Compensi aggiornati con successo');
      setEditing(false);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il salvataggio');
    } finally {
      setSaving(false);
    }
  };

  // Calculate total annual compensation - considera data inizio e fine contratto
  const getTotalAnnualCompensation = () => {
    const monthly = parseFloat(monthlyCompensation.replace(',', '.')) || 0;
    const prior = coach?.prior_compensation || 0;  // Compensi pregressi (prima del contratto)
    
    // Calcola mesi del contratto
    let monthsInContract = 12;
    if (contractStartDate && contractEndDate) {
      const start = new Date(contractStartDate);
      const end = new Date(contractEndDate);
      // Calcola differenza in mesi
      monthsInContract = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
      if (monthsInContract < 1) monthsInContract = 1;
    } else if (contractStartDate) {
      // Solo data inizio: calcola fino a dicembre stesso anno
      const start = new Date(contractStartDate);
      monthsInContract = 12 - start.getMonth();
    }
    
    // Totale = compensi pregressi + (compenso mensile × mesi contratto)
    const thisClubTotal = monthly * monthsInContract;
    return prior + thisClubTotal;
  };
  
  // Calcola breakdown per ANNO SOLARE (per soglie €5k e €15k)
  const getYearlyBreakdown = () => {
    const monthly = parseFloat(monthlyCompensation.replace(',', '.')) || 0;
    const prior = parseFloat(otherAnnualCompensation.replace(',', '.')) || 0;  // Compensi pregressi dichiarati
    const monthNames = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    
    const years: { [year: number]: { months: number, startMonth: string, endMonth: string, total: number, baseAmount: number, supplementary: number, prior: number, grandTotal: number, exceedsThreshold5k: boolean, exceedsThreshold15k: boolean } } = {};
    
    // Debug: check signedReceipts data
    console.log('getYearlyBreakdown called - signedReceipts:', signedReceipts?.length, 'monthly:', monthly);
    
    if (contractStartDate && contractEndDate) {
      const start = new Date(contractStartDate);
      const end = new Date(contractEndDate);
      const startYear = start.getFullYear();
      const endYear = end.getFullYear();
      
      const sMonth1 = start.getMonth() + 1; // 1-12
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
        
        // Supplementary dai ricevimenti effettivi (per mese di competenza)
        let supplementaryThisYear = 0;
        comp.forEach(({ cy, cm }) => {
          const receipt = (signedReceipts || []).find((r: any) => r.year === cy && r.month === cm);
          const receiptAmount = receipt ? (receipt.amount_gross || receipt.amount || 0) : 0;
          if (receiptAmount > monthly) supplementaryThisYear += receiptAmount - monthly;
        });
        
        // Simple calculation: base amount + supplementary from receipts
        const baseAmountThisYear = monthly * monthsThisYear;
        
        // Total = base + supplementary
        const totalThisYear = baseAmountThisYear + supplementaryThisYear;
        
        // I pregressi si applicano SOLO al primo anno (anno di assunzione)
        const priorThisYear = (year === startYear) ? prior : 0;
        const grandTotalThisYear = priorThisYear + totalThisYear;
        const cms = comp.map(c => c.cm);
        
        years[year] = {
          months: monthsThisYear,
          startMonth: monthNames[cms[0] - 1],
          endMonth: monthNames[cms[cms.length - 1] - 1],
          total: totalThisYear,  // Actual total (base + supplementary)
          baseAmount: baseAmountThisYear,  // Base amount (monthly × months)
          supplementary: supplementaryThisYear,  // Supplementary amounts for this year
          prior: priorThisYear,
          grandTotal: grandTotalThisYear,
          exceedsThreshold5k: grandTotalThisYear > 5000,
          exceedsThreshold15k: grandTotalThisYear > 15000
        };
      }
    } else if (contractStartDate) {
      const start = new Date(contractStartDate);
      const year = start.getFullYear();
      const startMonth = start.getMonth();
      const monthsThisYear = (12 - startMonth) - paymentShift;
      
      // Calculate from actual receipts
      const yearReceipts = (signedReceipts || []).filter((r: any) => r.year === year);
      
      // Base amount
      const baseAmountThisYear = monthly * monthsThisYear;
      
      // Supplementary from receipts
      let supplementaryThisYear = 0;
      yearReceipts.forEach((receipt: any) => {
        const receiptAmount = receipt.amount_gross || receipt.amount || 0;
        if (receiptAmount > monthly) {
          supplementaryThisYear += (receiptAmount - monthly);
        }
      });
      
      const totalThisYear = baseAmountThisYear + supplementaryThisYear;
      const grandTotalThisYear = prior + totalThisYear;
      
      years[year] = {
        months: monthsThisYear,
        startMonth: monthNames[startMonth],
        endMonth: paymentShift === 1 ? 'Nov' : 'Dic',
        total: totalThisYear,
        baseAmount: baseAmountThisYear,
        supplementary: supplementaryThisYear,
        prior: prior,
        grandTotal: grandTotalThisYear,
        exceedsThreshold5k: grandTotalThisYear > 5000,
        exceedsThreshold15k: grandTotalThisYear > 15000
      };
    }
    
    return years;
  };
  
  // Memoize yearlyBreakdown to recalculate when data changes
  const yearlyBreakdownMemo = useMemo(() => {
    return getYearlyBreakdown();
  }, [signedReceipts, monthlyCompensation, otherAnnualCompensation, contractStartDate, contractEndDate]);
  
  // Calcola dettaglio compensi per display (totale contratto)
  const getCompensationBreakdown = () => {
    const monthly = parseFloat(monthlyCompensation.replace(',', '.')) || 0;
    const prior = parseFloat(otherAnnualCompensation.replace(',', '.')) || 0;  // Compensi pregressi dichiarati
    const monthNames = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
                        'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
    
    let monthsInContract = 12;
    let startMonthName = 'Gennaio';
    let endMonthName = 'Dicembre';
    let startYear = new Date().getFullYear();
    let endYear = startYear;
    let contractStartMonth = 0;
    let contractEndMonth = 11;
    
    if (contractStartDate && contractEndDate) {
      const start = new Date(contractStartDate);
      const end = new Date(contractEndDate);
      monthsInContract = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
      if (monthsInContract < 1) monthsInContract = 1;
      startMonthName = monthNames[start.getMonth()];
      endMonthName = monthNames[end.getMonth()];
      startYear = start.getFullYear();
      endYear = end.getFullYear();
      contractStartMonth = start.getMonth();
      contractEndMonth = end.getMonth();
    } else if (contractStartDate) {
      const start = new Date(contractStartDate);
      monthsInContract = 12 - start.getMonth();
      startMonthName = monthNames[start.getMonth()];
      startYear = start.getFullYear();
      contractStartMonth = start.getMonth();
    }
    
    // Calculate base total (monthly × months)
    const thisClubTotal = monthly * monthsInContract;
    
    // Calculate supplementary amounts ONLY for months within contract period
    let supplementaryTotal = 0;
    if (signedReceipts && signedReceipts.length > 0) {
      signedReceipts.forEach((receipt: any) => {
        const receiptAmount = receipt.amount_gross || receipt.amount || 0;
        const receiptYear = receipt.year;
        const receiptMonth = receipt.month - 1; // Convert to 0-indexed
        
        // Check if this receipt is within the contract period
        let isInContract = false;
        if (startYear === endYear) {
          // Same year contract
          isInContract = receiptYear === startYear && receiptMonth >= contractStartMonth && receiptMonth <= contractEndMonth;
        } else {
          // Multi-year contract
          if (receiptYear === startYear) {
            isInContract = receiptMonth >= contractStartMonth;
          } else if (receiptYear === endYear) {
            isInContract = receiptMonth <= contractEndMonth;
          } else if (receiptYear > startYear && receiptYear < endYear) {
            isInContract = true;
          }
        }
        
        // Only count supplementary if within contract and amount > standard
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
      supplementaryTotal,  // Somme supplementari (solo differenza sopra standard)
      // grandTotal for RAS = ONLY thisClubTotal + supplementary (NO prior - prior is reported by other clubs)
      grandTotal: thisClubTotal + supplementaryTotal
    };
  };

  const getCompensationBadge = () => {
    const total = getTotalAnnualCompensation();
    if (total <= 0) return null;
    if (total < 5000) return { text: '<5K', color: '#34C759', bg: '#E8F5E9' };
    if (total < 15000) return { text: '<15K', color: '#FF9500', bg: '#FFF3E0' };
    return { text: '>15K', color: '#FF3B30', bg: '#FFEBEE' };
  };

  // Generate season months (July to June)
  const getSeasonMonths = () => {
    const now = new Date();
    const currentYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    const months = [];
    for (let i = 0; i < 12; i++) {
      const monthIndex = (6 + i) % 12;
      const year = monthIndex >= 6 ? currentYear : currentYear + 1;
      const monthNames = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
                          'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
      months.push({
        key: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
        label: `${monthNames[monthIndex]} ${year}`,
      });
    }
    return months;
  };

  const seasonMonths = getSeasonMonths();

  // Check if any month has exceeded €5000
  const hasExceeded5000 = coach?.over_5000_limit && 
    Object.values(coach.over_5000_limit).some(v => v === true);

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
          <ActivityIndicator size="large" color="#FF9500" />
        </View>
      </View>
    );
  }

  if (!coach) {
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
          <Text>Coach non trovato</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))} style={styles.backButton}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#007AFF" /></View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.replace('/admin')} testID="header-home-btn" style={{ marginLeft: 8 }}>
            <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
        </View>
        <Text style={styles.headerName} numberOfLines={2}>{coach.full_name}</Text>
        {(() => {
          const names = teams.filter((t) => (coach.assigned_teams || []).includes(t.id)).map((t) => t.name);
          return names.length > 0 ? <Text style={styles.headerTeams} numberOfLines={2}>{names.join('  ·  ')}</Text> : null;
        })()}
      </View>

      {/* 🆕 23/02/2026 — Tab Navigator STICKY fuori dalla ScrollView */}
      <AdminPersonTabs activeTab={activeTab} onChange={setActiveTab} />

      {/* 🆕 26/06/2026 — Banner unificazione dual-role (informativo, non bloccante).
          🐛 01/07/2026 — Ex early-return che nascondeva la scheda compensi/date incarico.
          Ora mostrato come INFO-BOX in cima, la scheda coach resta editabile perché le
          date d'inizio/fine incarico Coach sono un dato specifico del ruolo coach. */}
      <ScrollView
        style={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {coach && (<OfflineAnagraficaCard key={coach.id + String((coach as any).fiscal_code || '')} user={coach} onSaved={loadData} />)}
        {(isDualRole || (coach as any)?.linked_athlete_id) && (coach as any)?.linked_athlete_id && (
          <View style={{ margin: 12, backgroundColor: '#E3F2FD', borderRadius: 12, padding: 12, borderLeftWidth: 4, borderLeftColor: '#1565C0' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Ionicons name="information-circle" size={20} color="#1565C0" />
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#0D47A1', flex: 1 }}>
                👤 Doppio Ruolo — Anche Atleta
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: '#1565C0', lineHeight: 17, marginBottom: 10 }}>
              <Text style={{ fontWeight: '700' }}>{coach.full_name}</Text> è anche Atleta. Dati atleta e quietanze si gestiscono dalla scheda Atleta. Qui puoi comunque modificare le <Text style={{ fontWeight: '700' }}>date d&apos;incarico Coach</Text> e il <Text style={{ fontWeight: '700' }}>compenso Coach</Text>.
            </Text>
            <TouchableOpacity
              onPress={() => router.replace(`/admin/athlete/${(coach as any).linked_athlete_id}` as any)}
              testID="admin-coach-go-to-athlete-btn"
              style={{ backgroundColor: '#1565C0', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <Ionicons name="person" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Apri Scheda Atleta</Text>
              <Ionicons name="chevron-forward" size={14} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        {/* Status Banner */}
        <View style={[styles.statusBanner, { backgroundColor: getStatusColor(coach.status) + '20' }]}>
          <View style={[styles.statusDot, { backgroundColor: getStatusColor(coach.status) }]} />
          <Text style={[styles.statusText, { color: getStatusColor(coach.status) }]}>
            {getStatusLabel(coach.status)}
          </Text>
        </View>

        {/* €5000 Alert */}
        {hasExceeded5000 && (
          <View style={styles.alertBanner}>
            <Ionicons name="warning" size={24} color="#FF3B30" />
            <View style={styles.alertContent}>
              <Text style={styles.alertTitle}>⚠️ SUPERAMENTO € 5.000,00</Text>
              <Text style={styles.alertText}>
                Il coach ha dichiarato di aver superato il limite di € 5.000,00 annui.
              </Text>
              {/* Mostra la data di dichiarazione */}
              {(() => {
                if (!coach.over_5000_limit) return null;
                // Cerca la data più recente di dichiarazione
                const dateKeys = Object.keys(coach.over_5000_limit).filter(k => k.endsWith('_date'));
                if (dateKeys.length === 0) return null;
                const latestDateKey = dateKeys.sort().reverse()[0];
                const declarationDate = coach.over_5000_limit[latestDateKey];
                if (!declarationDate) return null;
                const d = new Date(declarationDate);
                const formattedDate = `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()} alle ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
                return (
                  <Text style={styles.declarationDateAdmin}>
                    📅 Dichiarato il: {formattedDate}
                  </Text>
                );
              })()}
            </View>
          </View>
        )}

        {/* 🆕 01/07/2026 — Banner "Compenso da riconfermare" (post-import stagionale) */}
        {(coach as any)?.pro_data_pending_review && (
          <View style={{ margin: 12, padding: 12, backgroundColor: '#FFEBEE', borderLeftWidth: 4, borderLeftColor: '#C62828', borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="warning" size={22} color="#C62828" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: '#C62828', fontSize: 14 }}>
                Compenso da riconfermare per stagione {(coach as any).pro_data_pending_review_season || ''}
              </Text>
              <Text style={{ color: '#B71C1C', fontSize: 12, marginTop: 2 }}>
                I valori riportati (compenso mensile, pregresso annuale) sono default della stagione precedente. Verificali/aggiornali col nuovo contratto o lettera d&apos;incarico, poi conferma.
              </Text>
              {typeof (coach as any).monthly_compensation_previous_season === 'number' && (
                <Text style={{ color: '#666', fontSize: 11, marginTop: 4 }}>
                  Vecchia stagione: compenso mensile €{Number((coach as any).monthly_compensation_previous_season || 0).toFixed(2)}
                  {typeof (coach as any).other_annual_compensation_previous_season === 'number' ? ` • pregresso €${Number((coach as any).other_annual_compensation_previous_season || 0).toFixed(2)}` : ''}
                </Text>
              )}
            </View>
            <TouchableOpacity
              onPress={async () => {
                try {
                  await api.post(`/seasons/users/${coach.id}/confirm-pro-data`);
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
        {(coach?.compensation_accepted || coach?.contract_start_date || (coach?.monthly_compensation || 0) > 0 || (coach?.other_annual_compensation || 0) > 0 || (coach?.prior_compensation || 0) > 0) && (
          <TouchableOpacity
            onPress={async () => {
              const msg = `Azzerare compenso, contratto, pregresso e onboarding di ${coach?.full_name || 'questo coach'}?\n\nGli attuali valori verranno salvati come snapshot "*_previous_season".\nProcedere?`;
              const ok = Platform.OS === 'web' ? window.confirm(msg) : await new Promise<boolean>(res => {
                Alert.alert('Reset dati stagione', msg, [
                  { text: 'Annulla', style: 'cancel', onPress: () => res(false) },
                  { text: 'Reset', style: 'destructive', onPress: () => res(true) },
                ]);
              });
              if (!ok) return;
              try {
                await api.post(`/seasons/users/${coach.id}/reset-compensation`);
                Alert.alert('Fatto', 'Compenso e contratto azzerati.');
                await loadData();
              } catch (e: any) {
                Alert.alert('Errore', e?.response?.data?.detail || 'Reset non riuscito');
              }
            }}
            style={{ marginHorizontal: 12, marginBottom: 4, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F57C00', borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            testID="reset-coach-compensation-btn"
          >
            <Ionicons name="refresh-circle" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🔄 Reset dati compenso/contratto stagione</Text>
          </TouchableOpacity>
        )}


        {/* 🆕 22/06/2026 — Checklist Onboarding + Documenti Firmati su UNA SOLA RIGA (compatti) */}
        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 12 }}>
          {/* Onboarding Checklist Button - Always visible when approved */}
          {coach.status === 'approved' && (() => {
            const checklist = coach.onboarding_checklist || {};
            const totalItems = 4; // contract, ras, fiscal_code, criminal_record
            const completedItems = [
              checklist.contract_signed,
              checklist.ras_registered,
              checklist.fiscal_code_acquired,
              checklist.criminal_record
            ].filter(Boolean).length;
            
            const isComplete = completedItems === totalItems;
            
            return (
              <TouchableOpacity 
                style={[
                  { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 10, marginHorizontal: 0, marginTop: 0 },
                  isComplete ? styles.checklistButtonComplete : styles.checklistButtonIncomplete
                ]}
                onPress={() => setEditingOnboarding(true)}
              >
                <Ionicons 
                  name={isComplete ? "checkmark-circle" : "alert-circle"} 
                  size={20} 
                  color="#fff" 
                />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#fff' }}>
                    Checklist
                  </Text>
                  <Text style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', marginTop: 1 }}>
                    {completedItems}/{totalItems} completati
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })()}

          {/* Documenti Firmati Button */}
          <TouchableOpacity 
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: '#3498DB' }}
            onPress={() => setDocumentsModalVisible(true)}
          >
            <Ionicons name="folder-open" size={20} color="#fff" />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#fff' }}>
                Documenti
              </Text>
              <Text style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', marginTop: 1 }}>
                {userDocuments.length} firmati
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Header con nome e contatti */}
        <View style={styles.photoSection}>
          <Text style={styles.photoName}>{coach.full_name}</Text>
          <Text style={styles.photoRole}>🏃 Coach</Text>
          
          {/* Contact Buttons */}
          <View style={styles.contactButtons}>
            <TouchableOpacity
              style={[styles.whatsappBtn, !coach.phone && styles.disabledBtn]}
              onPress={() => {
                if (!coach.phone) {
                  Alert.alert('Telefono non disponibile', 'Questo coach non ha un numero di telefono registrato');
                  return;
                }
                const phone = coach.phone?.replace(/\D/g, '');
                const phoneWithCountry = phone?.startsWith('39') ? phone : `39${phone}`;
                Linking.openURL(`https://wa.me/${phoneWithCountry}`);
              }}
            >
              <Ionicons name="logo-whatsapp" size={20} color="#fff" />
              <Text style={styles.whatsappBtnText}>WhatsApp</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.resetPasswordBtn}
              onPress={() => setResetPasswordVisible(true)}
            >
              <Ionicons name="key-outline" size={20} color="#fff" />
              <Text style={styles.resetPasswordBtnText}>Reset Password</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 🆕 19/06/2026 — Tab Navigator: Impegni / Anagrafica / Compensi (ora sticky FUORI ScrollView) */}

        {/* 🗓️ TAB DA FARE OGGI — Impegni reali del coach (con merge atleta se dual-role) */}
        <TabSection tab="impegni" activeTab={activeTab}>
          <AdminCoachCommitments
            userId={coach.id}
            athleteId={(coach as any)?.linked_athlete_id || undefined}
            roleLabel={(coach as any)?.linked_athlete_id ? 'coach + atleta' : 'coach'}
          />

          {/* 🆕 22/02/2026 — "🏆 Stagione" card (allineato a vista Admin Dirigente) */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { marginTop: 0 }]}>🏆 Stagione</Text>
              <TouchableOpacity onPress={() => setEditingTeams(!editingTeams)} testID="admin-coach-teams-edit-btn">
                <Ionicons name={editingTeams ? "close" : "create"} size={22} color="#007AFF" />
              </TouchableOpacity>
            </View>

            {editingTeams ? (
              <>
                <Text style={styles.hintText}>Seleziona le squadre da assegnare al coach:</Text>
                {teams.map((team) => {
                  const isAssigned = selectedTeams.includes(team.id);
                  return (
                    <TouchableOpacity
                      key={team.id}
                      style={[styles.teamCheckbox, isAssigned && styles.teamCheckboxSelected]}
                      onPress={() => {
                        if (isAssigned) {
                          setSelectedTeams(selectedTeams.filter(t => t !== team.id));
                        } else {
                          setSelectedTeams([...selectedTeams, team.id]);
                        }
                      }}
                    >
                      <Ionicons
                        name={isAssigned ? "checkbox" : "square-outline"}
                        size={22}
                        color={isAssigned ? "#007AFF" : "#999"}
                      />
                      <Text style={[styles.teamCheckboxText, isAssigned && styles.teamCheckboxTextSelected]}>
                        {team.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={[styles.saveTeamsBtn, savingTeams && styles.saveBtnDisabled]}
                  onPress={handleSaveTeams}
                  disabled={savingTeams}
                >
                  <Text style={styles.saveTeamsBtnText}>
                    {savingTeams ? 'Salvataggio...' : 'Salva Squadre'}
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                {selectedTeams.length > 0 ? (
                  <View style={{ marginTop: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                      <Ionicons name="people" size={16} color="#007AFF" />
                      <Text style={{ marginLeft: 6, fontSize: 13, fontWeight: '600', color: '#333' }}>Squadre Assegnate</Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {teams.filter(t => selectedTeams.includes(t.id)).map(t => (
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
              </>
            )}
          </View>

          {/* 🆕 Permesso presenze manuali */}
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: canManualAttendance ? '#2E7D32' : '#E0E0E0', backgroundColor: canManualAttendance ? '#F1F8E9' : '#FAFAFA' }}
            onPress={toggleManualAttendance}
            disabled={savingManual}
            testID="coach-can-manual-attendance"
          >
            <Ionicons name={canManualAttendance ? 'checkbox' : 'square-outline'} size={24} color={canManualAttendance ? '#2E7D32' : '#9E9E9E'} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#263238' }}>Consenti registrazione presenze manuale</Text>
              <Text style={{ fontSize: 12, color: '#607D8B', marginTop: 2, lineHeight: 17 }}>
                L'allenatore potrà registrare le presenze selezionando gli atleti e la data (utile per chi non usa il QR, es. minivolley). Senza spunta deve usare la scansione QR.
              </Text>
            </View>
            {savingManual && <ActivityIndicator size="small" color="#2E7D32" />}
          </TouchableOpacity>

        </TabSection>

        {/* 📋 TAB ANAGRAFICA — parte 1 (Dati Personali / Indirizzo / Dati Fiscali) */}
        <TabSection tab="anagrafica" activeTab={activeTab}>

        {/* Dati Personali */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>👤 Dati Personali</Text>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Nome</Text>
            <Text style={styles.value}>{coach.first_name || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Cognome</Text>
            <Text style={styles.value}>{coach.last_name || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Data di nascita</Text>
            <Text style={styles.value}>{formatDate(coach.date_of_birth)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Stato di nascita</Text>
            <Text style={styles.value}>{coach.country_of_birth || 'Italia'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Luogo di nascita</Text>
            <Text style={styles.value}>{coach.place_of_birth || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Email</Text>
            <Text style={styles.value}>{coach.email}</Text>
          </View>
          <View style={{ marginTop: 4, marginBottom: 4 }}>
            <ChangeEmailButton
              userId={coach.id}
              userName={coach.full_name}
              currentEmail={coach.email}
              onSuccess={(newEmail) => setCoach({ ...coach, email: newEmail })}
            />
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Telefono</Text>
            <Text style={styles.value}>{coach.phone || '-'}</Text>
          </View>
        </View>

        {/* Indirizzo */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🏠 Indirizzo</Text>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Via</Text>
            <Text style={styles.value}>{coach.address || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>CAP</Text>
            <Text style={styles.value}>{coach.postal_code || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Città</Text>
            <Text style={styles.value}>{coach.city || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Provincia</Text>
            <Text style={styles.value}>{coach.province || '-'}</Text>
          </View>
        </View>

        {/* Dati Fiscali */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>💼 Dati Fiscali</Text>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Codice Fiscale</Text>
            <Text style={[styles.value, styles.valueCode]}>{coach.fiscal_code || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.label}>N. Tesserino</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
              {!editingLicenseNumber && (
                <Text style={[styles.value, styles.valueCode, { marginRight: 8 }]}>{coach.coach_license_number || '-'}</Text>
              )}
              <TouchableOpacity
                onPress={() => {
                  if (editingLicenseNumber) {
                    setEditingLicenseNumber(false);
                  } else {
                    setEditLicenseNumberValue(coach.coach_license_number || '');
                    setEditingLicenseNumber(true);
                  }
                }}
                testID="admin-coach-license-number-edit-btn"
              >
                <Ionicons name={editingLicenseNumber ? 'close' : 'create'} size={20} color="#007AFF" />
              </TouchableOpacity>
            </View>
          </View>
          {editingLicenseNumber && (
            <View style={{ marginTop: 4, marginBottom: 4 }}>
              <TextInput
                style={styles.input}
                value={editLicenseNumberValue}
                onChangeText={setEditLicenseNumberValue}
                placeholder="Es. 887765"
                placeholderTextColor="#999"
                keyboardType="numeric"
              />
              <TouchableOpacity
                style={[styles.saveTeamsBtn, savingLicenseNumber && styles.saveBtnDisabled, { marginTop: 8 }]}
                onPress={handleSaveLicenseNumber}
                disabled={savingLicenseNumber}
                testID="admin-coach-license-number-save-btn"
              >
                <Text style={styles.saveTeamsBtnText}>
                  {savingLicenseNumber ? 'Salvataggio...' : 'Salva N° Tesserino'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.label}>Livello / Grado</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
              {!editingLevel && (
                <Text style={[styles.value, { marginRight: 8 }]}>{coach.coach_license_level || '-'}</Text>
              )}
              <TouchableOpacity
                onPress={() => {
                  if (editingLevel) {
                    setEditingLevel(false);
                  } else {
                    setEditLevelValue(coach.coach_license_level || '');
                    setEditingLevel(true);
                  }
                }}
                testID="admin-coach-level-edit-btn"
              >
                <Ionicons name={editingLevel ? 'close' : 'create'} size={20} color="#007AFF" />
              </TouchableOpacity>
            </View>
          </View>
          {editingLevel && (
            <View style={{ marginTop: 4, marginBottom: 4 }}>
              {coachLicenseLevels.length > 0 ? (
                (() => {
                  const selectedLevels = (editLevelValue || '').split(',').map(s => s.trim()).filter(Boolean);
                  const isSmartCoach = (lvl: string) => lvl.toLowerCase().includes('smart');
                  // 🆕 27/02/2026 — Smart Coach abbinabile a TUTTI i gradi base
                  // (Allievo / 1° / 2° / 3°). I gradi base restano mutuamente esclusivi tra loro.
                  const toggleLevel = (lvl: string) => {
                    const already = selectedLevels.includes(lvl);
                    let next: string[];
                    if (already) {
                      next = selectedLevels.filter(x => x !== lvl);
                    } else if (isSmartCoach(lvl)) {
                      next = [...selectedLevels, lvl];
                    } else {
                      next = [...selectedLevels.filter(x => isSmartCoach(x)), lvl];
                    }
                    next.sort((a, b) => (isSmartCoach(a) ? -1 : isSmartCoach(b) ? 1 : 0));
                    setEditLevelValue(next.join(', '));
                  };
                  return (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 4 }}>
                      {coachLicenseLevels.map((lvl) => {
                        const selected = selectedLevels.includes(lvl);
                        return (
                          <TouchableOpacity
                            key={lvl}
                            onPress={() => toggleLevel(lvl)}
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 8,
                              borderRadius: 18,
                              borderWidth: 1,
                              borderColor: selected ? '#1E88E5' : '#CBD5E1',
                              backgroundColor: selected ? '#1E88E5' : '#fff',
                            }}
                            testID={`admin-coach-level-pill-${lvl}`}
                          >
                            <Text style={{ color: selected ? '#fff' : '#1F2937', fontWeight: selected ? '700' : '500', fontSize: 13 }}>
                              {lvl}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })()
              ) : (
                <TextInput
                  style={styles.input}
                  value={editLevelValue}
                  onChangeText={setEditLevelValue}
                  placeholder="Es. 1° Grado"
                  placeholderTextColor="#999"
                />
              )}
              <TouchableOpacity
                style={[styles.saveTeamsBtn, savingLevel && styles.saveBtnDisabled, { marginTop: 8 }]}
                onPress={handleSaveLevel}
                disabled={savingLevel}
                testID="admin-coach-level-save-btn"
              >
                <Text style={styles.saveTeamsBtnText}>
                  {savingLevel ? 'Salvataggio...' : 'Salva Livello/Grado'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        </TabSection>
        {/* End of TAB ANAGRAFICA parte 1 */}

        {/* 💰 TAB COMPENSI — DualRoleHubBanner + Compenso card + Quietanze */}
        <TabSection tab="compensi" activeTab={activeTab}>

        {/* 🆕 14/06/2026 — Hub Doppio Ruolo (link al riepilogo compensi unificato)
            ❌ 13/06/2026 — Riepilogo Compensi rimosso da qui per evitare duplicazione:
            è ora accessibile UNICAMENTE dal Hub Persona (/admin/persona/[id]/compensi) */}
        {coach?.id && <DualRoleHubBanner personId={coach.id} currentRole="coach" />}

        {/* Compenso */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>💰 Compensi</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {(() => {
                const badge = getCompensationBadge();
                return badge ? (
                  <View style={[styles.compBadgeLarge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.compBadgeLargeText, { color: badge.color }]}>{badge.text}</Text>
                  </View>
                ) : null;
              })()}
              <TouchableOpacity onPress={() => setEditing(!editing)} testID="admin-coach-compensi-edit-btn">
                <Text style={{ fontSize: 22 }}>{editing ? '✕' : '✏️'}</Text>
              </TouchableOpacity>
            </View>
          </View>
          
          {editing ? (
            <>
            <View>
              <Text style={styles.inputLabel}>📅 Data Inizio Contratto (GG/MM/AAAA)</Text>
              <TextInput
                style={styles.input}
                value={contractStartDate ? (() => {
                  const parts = contractStartDate.split('-');
                  if (parts.length === 3) {
                    return `${parts[2]}/${parts[1]}/${parts[0]}`;
                  }
                  return contractStartDate;
                })() : ''}
                onChangeText={(text) => {
                  // Permetti solo numeri e /
                  const cleaned = text.replace(/[^\d\/]/g, '');
                  // Auto-formatta come DD/MM/YYYY
                  let formatted = cleaned;
                  if (cleaned.length === 2 && !cleaned.includes('/')) {
                    formatted = cleaned + '/';
                  } else if (cleaned.length === 5 && cleaned.split('/').length === 2) {
                    formatted = cleaned + '/';
                  }
                  // Converti in YYYY-MM-DD per lo state
                  const parts = formatted.split('/');
                  if (parts.length === 3 && parts[0].length === 2 && parts[1].length === 2 && parts[2].length === 4) {
                    setContractStartDate(`${parts[2]}-${parts[1]}-${parts[0]}`);
                  } else {
                    // Salva il testo formattato temporaneamente
                    setContractStartDate(formatted);
                  }
                }}
                placeholder="GG/MM/AAAA"
                placeholderTextColor="#999"
                maxLength={10}
              />
              
              <Text style={[styles.inputLabel, { marginTop: 16 }]}>📅 Data Fine Contratto (GG/MM/AAAA)</Text>
              <TextInput
                style={styles.input}
                value={contractEndDate ? (() => {
                  const parts = contractEndDate.split('-');
                  if (parts.length === 3) {
                    return `${parts[2]}/${parts[1]}/${parts[0]}`;
                  }
                  return contractEndDate;
                })() : ''}
                onChangeText={(text) => {
                  // Permetti solo numeri e /
                  const cleaned = text.replace(/[^\d\/]/g, '');
                  // Auto-formatta come DD/MM/YYYY
                  let formatted = cleaned;
                  if (cleaned.length === 2 && !cleaned.includes('/')) {
                    formatted = cleaned + '/';
                  } else if (cleaned.length === 5 && cleaned.split('/').length === 2) {
                    formatted = cleaned + '/';
                  }
                  // Converti in YYYY-MM-DD per lo state
                  const parts = formatted.split('/');
                  if (parts.length === 3 && parts[0].length === 2 && parts[1].length === 2 && parts[2].length === 4) {
                    setContractEndDate(`${parts[2]}-${parts[1]}-${parts[0]}`);
                  } else {
                    // Salva il testo formattato temporaneamente
                    setContractEndDate(formatted);
                  }
                }}
                placeholder="GG/MM/AAAA"
                placeholderTextColor="#999"
                maxLength={10}
              />
              
              <Text style={[styles.inputLabel, { marginTop: 16 }]}>💰 Compenso Mensile (€)</Text>
              <TextInput
                style={styles.input}
                value={monthlyCompensation}
                onChangeText={(text) => {
                  // Allow numbers and comma for decimals (Italian format)
                  const cleaned = text.replace(/[^0-9,]/g, '');
                  const parts = cleaned.split(',');
                  const formatted = parts.length > 2 ? parts[0] + ',' + parts.slice(1).join('') : cleaned;
                  setMonthlyCompensation(formatted);
                }}
                onFocus={() => { if (monthlyCompensation === '0' || monthlyCompensation === '') setMonthlyCompensation(''); }}
                keyboardType="decimal-pad"
                placeholder="€ 0,00"
                placeholderTextColor="#999"
                selectTextOnFocus={true}
              />
              
              {/* 🆕 02/07/2026 — Nascondi Compensi Pregressi per coach dual-role
                  (già dichiarato lato Atleta, evita doppioni conflittuali) */}
              {!(coach as any)?.linked_athlete_id && (
                <>
              <Text style={[styles.inputLabel, { marginTop: 16 }]}>📋 Compensi Pregressi Dichiarati (€)</Text>
              <View style={{ backgroundColor: '#F3F4F6', borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', paddingHorizontal: 12, paddingVertical: 12 }} testID="coach-prior-comp-readonly">
                <Text style={{ fontSize: 16, color: '#111827', fontWeight: '600' }}>
                  {`€ ${((parseFloat((otherAnnualCompensation || '0').replace(',', '.')) || 0)).toFixed(2).replace('.', ',')}`}
                </Text>
              </View>
              <Text style={styles.inputHint}>
                🔒 Dichiarato e firmato dal coach nel proprio profilo. L&apos;admin può solo visualizzarlo, non inserirlo.
              </Text>
                </>
              )}

              {/* 🆕 30/06/2026 — Periodo contratto coach (modificabile direttamente
                  dalla scheda, prima si poteva impostare solo dal modal di
                  promozione). Formato visualizzazione gg/mm/aaaa, storage ISO yyyy-mm-dd. */}
              <Text style={[styles.inputLabel, { marginTop: 16 }]}>📅 Periodo contratto coach</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 2 }}>Dal</Text>
                  <TextInput
                    style={styles.input}
                    value={(() => {
                      const m = (contractStartDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
                      return m ? `${m[3]}/${m[2]}/${m[1]}` : (contractStartDate || '');
                    })()}
                    onChangeText={(text) => {
                      // Auto-format gg/mm/aaaa
                      const nums = text.replace(/\D/g, '').slice(0, 8);
                      let out = '';
                      if (nums.length > 0) out = nums.substring(0, 2);
                      if (nums.length > 2) out += '/' + nums.substring(2, 4);
                      if (nums.length > 4) out += '/' + nums.substring(4, 8);
                      const m = out.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                      // Memorizza ISO solo se data completa, altrimenti tieni il raw
                      setContractStartDate(m ? `${m[3]}-${m[2]}-${m[1]}` : out);
                    }}
                    placeholder="gg/mm/aaaa"
                    placeholderTextColor="#999"
                    keyboardType="numeric"
                    testID="coach-contract-start-input"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 2 }}>Al</Text>
                  <TextInput
                    style={styles.input}
                    value={(() => {
                      const m = (contractEndDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
                      return m ? `${m[3]}/${m[2]}/${m[1]}` : (contractEndDate || '');
                    })()}
                    onChangeText={(text) => {
                      const nums = text.replace(/\D/g, '').slice(0, 8);
                      let out = '';
                      if (nums.length > 0) out = nums.substring(0, 2);
                      if (nums.length > 2) out += '/' + nums.substring(2, 4);
                      if (nums.length > 4) out += '/' + nums.substring(4, 8);
                      const m = out.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
                      setContractEndDate(m ? `${m[3]}-${m[2]}-${m[1]}` : out);
                    }}
                    placeholder="gg/mm/aaaa"
                    placeholderTextColor="#999"
                    keyboardType="numeric"
                    testID="coach-contract-end-input"
                  />
                </View>
              </View>
              <Text style={styles.inputHint}>
                Default stagione sportiva (1° ottobre → 30 giugno). Modifica liberamente — verrà salvato col bottone &quot;Salva&quot; in fondo.
              </Text>
              
              {/* Preview calcoli — 🚫 14/06/2026: nascosto, sostituito dal Riepilogo Compensi Doppio Ruolo */}
              {false && contractStartDate && contractEndDate && (
                <View style={{ marginTop: 20 }}>
                  {(() => {
                    const breakdown = getCompensationBreakdown();
                    const yearlyBreakdown = yearlyBreakdownMemo;
                    const years = Object.keys(yearlyBreakdown).map(Number).sort();
                    const prior = parseFloat(otherAnnualCompensation.replace(',', '.')) || 0;
                    
                    return (
                      <>
                        {/* Box RAS - Totale Contratto */}
                        <View style={[styles.totalBox, { backgroundColor: '#E3F2FD', marginBottom: 12 }]}>
                          <Text style={[styles.totalLabel, { color: '#1565C0', fontWeight: 'bold' }]}>
                            📄 Comunicazione RAS - Totale Contratto
                          </Text>
                          <Text style={{ color: '#1565C0', fontSize: 12, marginTop: 4 }}>
                            Dal {contractStartDate.split('-').reverse().join('/')} al {contractEndDate.split('-').reverse().join('/')} = {breakdown.monthsInContract} mesi
                          </Text>
                          
                          {/* Linear layout */}
                          <View style={{ marginTop: 8 }}>
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.thisClubTotal)}</Text></Text>
                            <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({breakdown.monthsInContract} mesi × {formatCurrency(parseFloat(monthlyCompensation.replace(',', '.')) || 0)})</Text>
                            {(breakdown.supplementaryTotal || 0) > 0 && (
                              <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.supplementaryTotal || 0)}</Text></Text>
                            )}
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
                            {/* Linear layout like user view */}
                            <View style={{ marginTop: 8 }}>
                              <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].baseAmount || yearlyBreakdown[years[0]].total)}</Text> <Text style={{ fontSize: 11, color: '#666' }}>({yearlyBreakdown[years[0]].months} mesi × {formatCurrency(coach?.monthly_compensation || 0)})</Text></Text>
                              {(yearlyBreakdown[years[0]].supplementary || 0) > 0 && (
                                <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].supplementary || 0)}</Text></Text>
                              )}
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
                              <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].baseAmount || yearlyBreakdown[years[1]].total)}</Text> <Text style={{ fontSize: 11, color: '#666' }}>({yearlyBreakdown[years[1]].months} mesi × {formatCurrency(coach?.monthly_compensation || 0)})</Text></Text>
                              {(yearlyBreakdown[years[1]].supplementary || 0) > 0 && (
                                <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].supplementary || 0)}</Text></Text>
                              )}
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
            </View>

            {/* 🆕 22/06/2026 — Threshold Warnings/Signed Banners riattivati per parità con vista Collaboratore */}
            {(thresholdStatus || thresholdStatus2) && (
              <View style={{ marginTop: 8, gap: 10 }}>
                {/* Warning: approaching €5.000 - YEAR 1 */}
                {thresholdStatus?.thresholds?.['5000']?.needs_warning && !thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Soglia dei €5.000</Text>
                    <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                      Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                    </Text>
                    <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                  </View>
                )}
                {/* Warning: approaching €15.000 - YEAR 1 */}
                {thresholdStatus?.thresholds?.['15000']?.needs_warning && !thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Soglia dei €15.000</Text>
                    <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                      Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                    </Text>
                    <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                  </View>
                )}
                {/* Warning: approaching €5.000 - YEAR 2 */}
                {thresholdStatus2?.thresholds?.['5000']?.needs_warning && !thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Soglia dei €5.000</Text>
                    <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                      Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                    </Text>
                    <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                  </View>
                )}
                {/* Warning: approaching €15.000 - YEAR 2 */}
                {thresholdStatus2?.thresholds?.['15000']?.needs_warning && !thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Soglia dei €15.000</Text>
                    <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                      Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                    </Text>
                    <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                  </View>
                )}
                {/* Signed: declarations firmate - YEAR 1 */}
                {thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Dichiarazione €5.000 firmata</Text>
                    <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus?.thresholds?.['5000']?.threshold_month) && (thresholdStatus?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                  </View>
                )}
                {thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Dichiarazione €15.000 firmata</Text>
                    <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus?.thresholds?.['15000']?.threshold_month) && (thresholdStatus?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                  </View>
                )}
                {/* Signed: declarations firmate - YEAR 2 */}
                {thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#E3F2FD', borderWidth: 2, borderColor: '#2196F3', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#1565C0', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Dichiarazione €5.000 firmata</Text>
                    <Text style={{ fontSize: 13, color: '#1565C0', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus2?.thresholds?.['5000']?.threshold_month) && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                  </View>
                )}
                {thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                  <View style={{ backgroundColor: '#E3F2FD', borderWidth: 2, borderColor: '#2196F3', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#1565C0', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Dichiarazione €15.000 firmata</Text>
                    <Text style={{ fontSize: 13, color: '#1565C0', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus2?.thresholds?.['15000']?.threshold_month) && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                  </View>
                )}
                {/* Blocked: needs declaration */}
                {thresholdStatus?.thresholds?.['5000']?.needs_declaration && (
                  <View style={{ backgroundColor: '#E65100', borderRadius: 10, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="lock-closed" size={18} color="#fff" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#fff' }}>Dichiarazione €5.000 richiesta</Text>
                      <Text style={{ fontSize: 11, color: '#fff' }}>Il coach deve firmare la dichiarazione per sbloccare le quietanze.</Text>
                    </View>
                  </View>
                )}
                {thresholdStatus?.thresholds?.['15000']?.needs_declaration && (
                  <View style={{ backgroundColor: '#6C3483', borderRadius: 10, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="lock-closed" size={18} color="#fff" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#fff' }}>URGENTE: Dichiarazione €15.000 richiesta</Text>
                      <Text style={{ fontSize: 11, color: '#fff' }}>Il coach deve firmare la dichiarazione fiscale.</Text>
                    </View>
                  </View>
                )}
              </View>
            )}
            
            {/* Pulsante SALVA Fluttuante */}
            <TouchableOpacity
              style={[styles.floatingSaveBtn, saving && styles.saveBtnDisabled]}
              onPress={handleSaveCompensation}
              disabled={saving}
            >
              <Text style={styles.floatingSaveBtnText}>
                {saving ? 'Salvataggio...' : '💾 SALVA COMPENSI'}
              </Text>
            </TouchableOpacity>
            </>
          ) : (
            <>
              {/* 🆕 24/02/2026 — CompensationSummaryCard riusabile (replica grafica user Dirigente) */}
              {/* 🐛 08/07/2026 — FIX: leggeva `prior_compensation` (campo athlete) ma
                  il form di modifica salva in `other_annual_compensation` (campo user coach).
                  Il pregresso €4500 dichiarato dal coach ora è visibile anche in view mode. */}
              <CompensationSummaryCard
                fullName={coach?.full_name || 'Coach'}
                monthlyCompensation={coach?.monthly_compensation || 0}
                compensationAccepted={!!coach?.compensation_accepted}
                contractStartDate={coach?.contract_start_date}
                contractEndDate={coach?.contract_end_date}
                priorCompensation={Number(coach?.other_annual_compensation || coach?.prior_compensation || 0)}
                formatCurrency={formatCurrency}
                readOnly
                pregressoNotice={isDualRole ? "Conteggiato sull'anagrafica Atleta (evita doppio conteggio)" : undefined}
                adminUserId={coach?.id}
              />

              {/* 🆕 09/08/2026 — Proposta cambio ruolo (admin propone, persona accetta) */}
              <AdminRoleChange userId={String(id)} currentRole="coach" userName={coach?.full_name} />

              {/* 🆕 09/08/2026 — Consensi Privacy (sola lettura) */}
              <AdminConsentView entityType="user" entityId={String(id)} entityName={coach?.full_name} />
              
              {/* 🔧 22/06/2026 — Calcolo per Anno Solare RIATTIVATO: l'utente ha bisogno del breakdown
                  (RAS totale, dichiarazioni soglie €5k/€15k) anche per i coach single-role.
                  Per i dual-role rimane il Compensi Doppio Ruolo in aggiunta. */}
              {(coach.contract_start_date || coach.contract_end_date) && (() => {
                const breakdown = getCompensationBreakdown();
                const yearlyBreakdown = getYearlyBreakdown();
                const years = Object.keys(yearlyBreakdown).map(Number).sort();
                const prior = breakdown.prior || 0;
                
                return (
                  <View style={{ marginTop: 16 }}>
                    {/* Box RAS - Totale Contratto */}
                    <View style={[styles.totalBox, { backgroundColor: '#E3F2FD', marginBottom: 12 }]}>
                      <Text style={[styles.totalLabel, { color: '#1565C0', fontWeight: 'bold' }]}>
                        📄 Comunicazione RAS - Totale Contratto
                      </Text>
                      <Text style={{ color: '#1565C0', fontSize: 12, marginTop: 4 }}>
                        Dal {coach.contract_start_date ? (() => {
                          const parts = coach.contract_start_date.split('-');
                          return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : coach.contract_start_date;
                        })() : 'N/D'} al {coach.contract_end_date ? (() => {
                          const parts = coach.contract_end_date.split('-');
                          return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : coach.contract_end_date;
                        })() : 'N/D'} = {breakdown.monthsInContract} mesi
                      </Text>
                      <View style={{ marginTop: 8 }}>
                        <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.thisClubTotal)}</Text></Text>
                        <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({breakdown.monthsInContract} mesi × {formatCurrency(coach.monthly_compensation || 0)})</Text>
                        {(breakdown.supplementaryTotal || 0) > 0 && (
                          <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(breakdown.supplementaryTotal || 0)}</Text></Text>
                        )}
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
                        backgroundColor: yearlyBreakdown[years[0]].exceedsThreshold15k ? '#F3E5F5' : yearlyBreakdown[years[0]].exceedsThreshold5k ? '#FFF8E1' : '#E8F5E9',
                        marginBottom: 12 
                      }]}>
                        <Text style={[styles.totalLabel, { 
                          color: yearlyBreakdown[years[0]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[0]].exceedsThreshold5k ? '#F57F17' : '#2E7D32',
                          fontWeight: 'bold' 
                        }]}>
                          {yearlyBreakdown[years[0]].exceedsThreshold15k ? '🚨' : yearlyBreakdown[years[0]].exceedsThreshold5k ? '⚠️' : '✅'} Anno {years[0]} ({yearlyBreakdown[years[0]].startMonth}-{yearlyBreakdown[years[0]].endMonth}: {yearlyBreakdown[years[0]].months} mesi)
                        </Text>
                        <View style={{ marginTop: 8 }}>
                          <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].baseAmount || 0)}</Text></Text>
                          <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({yearlyBreakdown[years[0]].months} mesi × {formatCurrency(coach.monthly_compensation || 0)})</Text>
                          {(yearlyBreakdown[years[0]].supplementary || 0) > 0 && (
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[0]].supplementary || 0)}</Text></Text>
                          )}
                          {prior > 0 && (
                            <Text style={{ fontSize: 13, color: '#E65100', marginBottom: 4 }}>• Pregressi: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(prior)}</Text></Text>
                          )}
                          <Text style={{ fontSize: 15, color: yearlyBreakdown[years[0]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[0]].exceedsThreshold5k ? '#F57F17' : '#2E7D32', fontWeight: 'bold', marginTop: 4 }}>• Totale Anno: {formatCurrency(yearlyBreakdown[years[0]].grandTotal)}</Text>
                        </View>
                      </View>
                    )}
                    
                    {/* Box Anno Fine (se diverso) */}
                    {years.length > 1 && years[1] && yearlyBreakdown[years[1]] && (
                      <View style={[styles.totalBox, { 
                        backgroundColor: yearlyBreakdown[years[1]].exceedsThreshold15k ? '#F3E5F5' : yearlyBreakdown[years[1]].exceedsThreshold5k ? '#FFF8E1' : '#E8F5E9',
                        marginBottom: 12 
                      }]}>
                        <Text style={[styles.totalLabel, { 
                          color: yearlyBreakdown[years[1]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[1]].exceedsThreshold5k ? '#F57F17' : '#2E7D32',
                          fontWeight: 'bold' 
                        }]}>
                          {yearlyBreakdown[years[1]].exceedsThreshold15k ? '🚨' : yearlyBreakdown[years[1]].exceedsThreshold5k ? '⚠️' : '✅'} Anno {years[1]} ({yearlyBreakdown[years[1]].startMonth}-{yearlyBreakdown[years[1]].endMonth}: {yearlyBreakdown[years[1]].months} mesi)
                        </Text>
                        <View style={{ marginTop: 8 }}>
                          <Text style={{ fontSize: 13, color: '#333', marginBottom: 4 }}>• Compenso base: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].baseAmount || 0)}</Text></Text>
                          <Text style={{ fontSize: 11, color: '#1565C0', marginBottom: 4 }}>  ({yearlyBreakdown[years[1]].months} mesi × {formatCurrency(coach.monthly_compensation || 0)})</Text>
                          {(yearlyBreakdown[years[1]].supplementary || 0) > 0 && (
                            <Text style={{ fontSize: 13, color: '#1565C0', marginBottom: 4 }}>• Somma supplementare: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].supplementary || 0)}</Text></Text>
                          )}
                          <Text style={{ fontSize: 15, color: yearlyBreakdown[years[1]].exceedsThreshold15k ? '#8E44AD' : yearlyBreakdown[years[1]].exceedsThreshold5k ? '#F57F17' : '#2E7D32', fontWeight: 'bold', marginTop: 4 }}>• Totale Anno: <Text style={{ fontWeight: 'bold' }}>{formatCurrency(yearlyBreakdown[years[1]].grandTotal)}</Text></Text>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })()}

              {/* 🗑️ 22/06/2026 — Semaforo mesi rimosso (ridondante con "Già Percepito" / Gestione Quietanze) */}
            </>
          )}

          {/* Threshold Warnings — 🚫 14/06/2026: nascosto, sostituito dal Riepilogo Compensi Doppio Ruolo */}
          {/* 🆕 22/06/2026 — Threshold Status section (view mode) riattivato per parità con vista Collaboratore */}
          {!editing && (thresholdStatus || thresholdStatus2) && (
            <View style={{ marginTop: 12, gap: 10 }}>
              {/* Warning: approaching €5.000 - YEAR 1 */}
              {thresholdStatus?.thresholds?.['5000']?.needs_warning && !thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Soglia dei €5.000</Text>
                  <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                    Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                  </Text>
                  <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                </View>
              )}
              {/* Warning: approaching €15.000 - YEAR 1 */}
              {thresholdStatus?.thresholds?.['15000']?.needs_warning && !thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Soglia dei €15.000</Text>
                  <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                    Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                  </Text>
                  <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                </View>
              )}
              {/* Warning: approaching €5.000 - YEAR 2 */}
              {thresholdStatus2?.thresholds?.['5000']?.needs_warning && !thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                <View style={{ backgroundColor: '#FFF3E0', borderWidth: 2, borderColor: '#FF9800', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#E65100', textAlign: 'center', marginBottom: 6 }}>⚠️ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Soglia dei €5.000</Text>
                  <Text style={{ fontSize: 13, color: '#E65100', textAlign: 'center', lineHeight: 18 }}>
                    Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month || 0]}</Text> supererà la soglia previdenziale di €5.000.
                  </Text>
                  <Text style={{ fontSize: 12, color: '#E65100', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Contributi previdenziali INPS</Text>
                </View>
              )}
              {/* Warning: approaching €15.000 - YEAR 2 */}
              {thresholdStatus2?.thresholds?.['15000']?.needs_warning && !thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                <View style={{ backgroundColor: '#F3E5F5', borderWidth: 2, borderColor: '#9C27B0', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#6A1B9A', textAlign: 'center', marginBottom: 6 }}>🚨 Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Soglia dei €15.000</Text>
                  <Text style={{ fontSize: 13, color: '#6A1B9A', textAlign: 'center', lineHeight: 18 }}>
                    Con la quietanza del mese di <Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month || 0]}</Text> supererà la soglia fiscale di €15.000.
                  </Text>
                  <Text style={{ fontSize: 12, color: '#6A1B9A', textAlign: 'center', fontStyle: 'italic', marginTop: 4 }}>Tassazione IRPEF obbligatoria</Text>
                </View>
              )}
              {/* Signed: declarations firmate - YEAR 1 */}
              {thresholdStatus?.thresholds?.['5000']?.declaration_signed && (
                <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Dichiarazione €5.000 firmata</Text>
                  <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus?.thresholds?.['5000']?.threshold_month) && (thresholdStatus?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                </View>
              )}
              {thresholdStatus?.thresholds?.['15000']?.declaration_signed && (
                <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedStartYear ?? coach?.contract_start_year)}: Dichiarazione €15.000 firmata</Text>
                  <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus?.thresholds?.['15000']?.threshold_month) && (thresholdStatus?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                </View>
              )}
              {thresholdStatus2?.thresholds?.['5000']?.declaration_signed && (
                <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Dichiarazione €5.000 firmata</Text>
                  <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia previdenziale comunicata{((thresholdStatus2?.thresholds?.['5000']?.threshold_month) && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['5000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['5000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                </View>
              )}
              {thresholdStatus2?.thresholds?.['15000']?.declaration_signed && (
                <View style={{ backgroundColor: '#D4EDDA', borderWidth: 2, borderColor: '#28A745', borderRadius: 10, padding: 14, alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#155724', textAlign: 'center', marginBottom: 6 }}>✅ Anno {((coach as any)?._derivedEndYear ?? coach?.contract_end_year)}: Dichiarazione €15.000 firmata</Text>
                  <Text style={{ fontSize: 13, color: '#155724', textAlign: 'center', fontStyle: 'italic' }}>Soglia fiscale comunicata{((thresholdStatus2?.thresholds?.['15000']?.threshold_month) && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) >= 1 && (thresholdStatus2?.thresholds?.['15000']?.threshold_month) <= 12) ? <>{' (superata nel mese di '}<Text style={{ fontWeight: 'bold' }}>{['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'][thresholdStatus2?.thresholds?.['15000']?.threshold_month]}</Text>{')'}</> : null}</Text>
                </View>
              )}
            </View>
          )}

          
          {/* 🆕 22/06/2026 — "Già Percepito" sempre visibile se contratto definito (apre modal con mesi grigi+colorati) */}
          {coach?.contract_start_date && coach?.contract_end_date && (
            <TouchableOpacity 
              style={{ marginTop: 12, padding: 12, backgroundColor: '#E3F2FD', borderRadius: 8, borderWidth: 1, borderColor: '#90CAF9' }}
              onPress={() => setReceiptsModalVisible(true)}
              activeOpacity={0.7}
              testID="admin-coach-gia-percepito-btn"
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ color: '#1565C0', fontWeight: '500' }}>💰 Già Percepito:</Text>
                  <Ionicons name="chevron-forward" size={16} color="#1565C0" style={{ marginLeft: 4 }} />
                </View>
                <Text style={{ fontWeight: 'bold', color: '#1565C0', fontSize: 16 }}>
                  {formatCurrency(signedReceipts
                    .filter((r: any) => r.receipt_signed)
                    .reduce((sum: number, r: any) => sum + (r.amount_gross || r.amount || 0), 0)
                    )}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                {signedReceipts.filter((r: any) => r.receipt_signed).length} quietanze firmate - Tocca per vedere
              </Text>
            </TouchableOpacity>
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
              setNewReceiptAmount(coach.monthly_compensation?.toString() || '0');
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
                const diag = await api.get(`/admin/coach/${id}/compensation/diagnostic`);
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
                const r = await api.post(`/admin/coach/${id}/compensation/normalize-legacy`);
                const msg = `✅ Normalizzati ${r.data.records_updated} record.`;
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
                await loadCoachData?.();
              } catch (e: any) {
                const msg = e?.response?.data?.detail || 'Errore diagnostica';
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
              }
            }}
            testID="admin-coach-normalize-receipts-btn"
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
              value={!!coach?.is_test_user}
              onValueChange={async (v) => {
                try {
                  await api.patch(`/admin/users/${id}/test-flag`, { is_test_user: v });
                  await loadCoachData?.();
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
              const mode = await chooseResetMode(coach?.full_name);
              if (!mode) return;
              try {
                const r = await api.delete(`/admin/coach/${id}/compensation/reset-all?mode=${mode}`);
                const msg = `✅ Eliminati i compensi di ${r.data.deleted_months || 0} mesi (${r.data.mode}).`;
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Fatto', msg);
                await loadCoachData?.();
              } catch (e: any) {
                const msg = e?.response?.data?.detail || 'Errore durante l\'azzeramento';
                if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Errore', msg);
              }
            }}
            testID="admin-coach-reset-all-btn"
          >
            <Ionicons name="trash-outline" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>🗑️ Azzera compensi</Text>
          </TouchableOpacity>
        </View>

        </TabSection>
        {/* End of TAB COMPENSI */}

        {/* 📋 TAB ANAGRAFICA — parte 2 (Dati Bancari + Informazioni Account) */}
        <TabSection tab="anagrafica" activeTab={activeTab}>

        {/* Dati Bancari - Solo visualizzazione per Admin */}
        {coach.status === 'approved' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🏦 Dati Bancari</Text>
            <Text style={styles.readOnlyNote}>* Dati inseriti dal coach nel proprio profilo</Text>
            {(coach.iban || coach.account_holder || coach.bank_name) ? (
              <>
                <View style={styles.readOnlyField}>
                  <Text style={styles.readOnlyLabel}>IBAN</Text>
                  <Text style={styles.readOnlyValue}>{coach.iban || '-'}</Text>
                </View>

                <View style={styles.readOnlyField}>
                  <Text style={styles.readOnlyLabel}>Intestatario Conto</Text>
                  <Text style={styles.readOnlyValue}>{coach.account_holder || '-'}</Text>
                </View>

                <View style={styles.readOnlyField}>
                  <Text style={styles.readOnlyLabel}>Banca</Text>
                  <Text style={styles.readOnlyValue}>{coach.bank_name || '-'}</Text>
                </View>
              </>
            ) : (
              <Text style={{ color: '#E65100', fontSize: 13, backgroundColor: '#FFF3E0', padding: 10, borderRadius: 8 }}>
                ⚠️ Dati bancari non ancora inseriti dal coach
              </Text>
            )}
          </View>
        )}

        {/* Date Registrazione */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📋 Informazioni Account</Text>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Registrato il</Text>
            <Text style={styles.value}>{formatDate(coach.created_at)}</Text>
          </View>
          {coach.approved_at && (
            <View style={styles.infoRow}>
              <Text style={styles.label}>Approvato il</Text>
              <Text style={styles.value}>{formatDate(coach.approved_at)}</Text>
            </View>
          )}
        </View>

        </TabSection>
        {/* End of TAB ANAGRAFICA parte 2 */}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Image Viewer Modal */}
      <Modal
        visible={imageViewerVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setImageViewerVisible(false)}
      >
        <View style={styles.imageViewerOverlay}>
          <View style={styles.imageViewerHeader}>
            <Text style={styles.imageViewerTitle}>{viewingImageTitle}</Text>
            <TouchableOpacity 
              style={styles.imageViewerClose}
              onPress={() => setImageViewerVisible(false)}
            >
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          {viewingImage && (
            <Image 
              source={{ uri: `data:image/jpeg;base64,${viewingImage}` }} 
              style={styles.imageViewerImage}
              resizeMode="contain"
            />
          )}
          <TouchableOpacity 
            style={styles.imageViewerCloseBtn}
            onPress={() => setImageViewerVisible(false)}
          >
            <Text style={styles.imageViewerCloseBtnText}>Chiudi</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        visible={resetPasswordVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setResetPasswordVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>🔑 Reset Password</Text>
            <Text style={styles.modalSubtitle}>
              Imposta una nuova password per {coach?.full_name}
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Nuova password (min 6 caratteri)"
              placeholderTextColor="#999"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={false}
              autoCapitalize="none"
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setResetPasswordVisible(false);
                  setNewPassword('');
                }}
              >
                <Text style={styles.modalCancelBtnText}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, resettingPassword && styles.disabledBtn]}
                onPress={handleResetPassword}
                disabled={resettingPassword}
              >
                {resettingPassword ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmBtnText}>Conferma</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
              Crea una quietanza con importo personalizzato per questo mese. Il coach dovrà poi firmarla.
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
                Compenso base: {formatCurrency(coach?.monthly_compensation || 0)}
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
                    const response = await api.post(`/admin/coach/${id}/compensation/create-receipt`, {
                      month: newReceiptMonth,
                      year: newReceiptYear,
                      amount_gross: parseFloat(newReceiptAmount)
                    });
                    showAlert('Successo', response.data.message);
                    setCreateReceiptModalVisible(false);
                    loadData(); // Reload data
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

      {/* Onboarding Checklist Edit Modal */}
      <Modal
        visible={editingOnboarding}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditingOnboarding(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.onboardingModalContent}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>📋 Checklist Onboarding</Text>
              <Text style={styles.modalSubtitle}>{coach?.full_name}</Text>
              
              <Text style={styles.onboardingChecklistHeader}>Spunta le voci completate:</Text>
              
              <TouchableOpacity
                style={[styles.onboardingChecklistItem, checklistItems.contract_signed && styles.onboardingChecklistItemChecked]}
                onPress={() => setChecklistItems({...checklistItems, contract_signed: !checklistItems.contract_signed})}
              >
                <Text style={{ fontSize: 22 }}>{checklistItems.contract_signed ? '☑️' : '⬜'}</Text>
                <Text style={styles.onboardingChecklistText}>Contratto/Lettera d'incarico firmata</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.onboardingChecklistItem, checklistItems.ras_registered && styles.onboardingChecklistItemChecked]}
                onPress={() => setChecklistItems({...checklistItems, ras_registered: !checklistItems.ras_registered})}
              >
                <Text style={{ fontSize: 22 }}>{checklistItems.ras_registered ? '☑️' : '⬜'}</Text>
                <Text style={styles.onboardingChecklistText}>Iscrizione RAS (Registro Attività Sportive)</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.onboardingChecklistItem, checklistItems.fiscal_code_acquired && styles.onboardingChecklistItemChecked]}
                onPress={() => setChecklistItems({...checklistItems, fiscal_code_acquired: !checklistItems.fiscal_code_acquired})}
              >
                <Text style={{ fontSize: 22 }}>{checklistItems.fiscal_code_acquired ? '☑️' : '⬜'}</Text>
                <Text style={styles.onboardingChecklistText}>Codice fiscale acquisito</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.onboardingChecklistItem, checklistItems.criminal_record && styles.onboardingChecklistItemChecked]}
                onPress={() => setChecklistItems({...checklistItems, criminal_record: !checklistItems.criminal_record})}
              >
                <Text style={{ fontSize: 22 }}>{checklistItems.criminal_record ? '☑️' : '⬜'}</Text>
                <Text style={styles.onboardingChecklistText}>Certificato casellario giudiziale (se richiesto)</Text>
              </TouchableOpacity>
              
              <View style={styles.onboardingModalButtons}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setEditingOnboarding(false)}
                >
                  <Text style={styles.modalCancelBtnText}>Annulla</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.onboardingSaveBtn, savingOnboarding && styles.disabledBtn]}
                  onPress={handleSaveOnboarding}
                  disabled={savingOnboarding}
                >
                  {savingOnboarding ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.onboardingSaveBtnText}>Salva</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      
      {/* Modal Quietanze Firmate */}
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
              <TouchableOpacity onPress={() => setReceiptsModalVisible(false)}>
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
                      const MONTH_NAMES_SHORT = ['', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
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
                              {MONTH_NAMES_SHORT[receipt.month]} {receipt.year}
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
                                setReceiptsModalVisible(false);
                                setCreateReceiptModalVisible(true);
                              }}
                            >
                              <Text style={{ color: '#fff', fontWeight: '500', fontSize: 12 }}>Modifica</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={{ backgroundColor: '#F44336', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 }}
                              onPress={async () => {
                                const msg = `Eliminare la quietanza di ${MONTH_NAMES_SHORT[receipt.month]} ${receipt.year}?`;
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
                                  await api.delete(`/admin/coach/${id}/compensation/${receipt.year}/${receipt.month}`);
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

              {/* Lista quietanze compatta - con calcolo soglie dinamico */}
              {(() => {
                const signedOnly = signedReceipts.filter((r: any) => r.receipt_signed);

                // Sort chronologically to calculate thresholds
                const sortedForCalc = [...signedOnly].sort((a: any, b: any) => {
                  if (a.year !== b.year) return a.year - b.year;
                  return a.month - b.month;
                });

                // 🆕 08/07/2026 — Calcolo soglie PROIETTATO sui mesi ancora non percepiti,
                // usando il monthly_compensation del coach come importo di default.
                // Segna il mese esatto (per anno) in cui il totale cumulato supera €5k/€15k.
                const thresholdsByYear: { [year: number]: { first5k: { year: number, month: number } | null, first15k: { year: number, month: number } | null } } = {};
                const priorComp = coach?.other_annual_compensation || 0;
                const monthlyComp = coach?.monthly_compensation || 0;
                const contractYear = coach?.contract_start_date ? parseInt(coach.contract_start_date.split('-')[0]) : new Date().getFullYear();

                // Mappa external compensations per (year, month) — imputati al mese in cui sono stati dichiarati
                const externalByYearMonth: { [key: string]: number } = {};
                for (const ext of (externalDeclarations || [])) {
                  const y = Number(ext.year);
                  const m = Number(ext.related_receipt_month || ext.month);
                  if (!y || !m) continue;
                  const k = `${y}-${m}`;
                  externalByYearMonth[k] = (externalByYearMonth[k] || 0) + (Number(ext.amount) || 0);
                }

                // Genera TUTTI i mesi del contratto (firmati e non) per il calcolo cumulativo
                const MONTH_NAMES = ['', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
                const allMonths: Array<{ year: number; month: number; receipt: any | null }> = [];
                const cStart = coach?.contract_start_date;
                const cEnd = coach?.contract_end_date;
                if (cStart && cEnd) {
                  const [sy, sm] = cStart.split('-').map(Number);
                  const [ey, em] = cEnd.split('-').map(Number);
                  let y = sy, m = sm;
                  while (y < ey || (y === ey && m <= em)) {
                    const r = signedOnly.find((x: any) => x.year === y && x.month === m) || null;
                    allMonths.push({ year: y, month: m, receipt: r });
                    m++;
                    if (m > 12) { m = 1; y++; }
                  }
                }

                // 🆕 Criterio di CASSA: dicembre (pagato a gennaio) conta nell'anno di
                // PAGAMENTO successivo; in quell'anno il pregresso non si riporta.
                const _insuredElse = !!(coach as any)?.inps_insured_elsewhere;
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
                  const internalAmt = it.receipt ? (it.receipt.amount_gross || it.receipt.amount || 0) : monthlyComp;
                  const externalAmt = externalByYearMonth[`${it.year}-${it.month}`] || 0;
                  const key = `${it.year}-${it.month}`;
                  beforeByKey[key] = cumByPy[it.py];
                  cumByPy[it.py] += internalAmt + externalAmt;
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
                void thresholdsByYear;

                // Most recent first
                const sortedAllMonths = [...allMonths].sort((a, b) => {
                  if (a.year !== b.year) return b.year - a.year;
                  return b.month - a.month;
                });

                return sortedAllMonths.map(({ year, month, receipt }, index: number) => {
                  const _key = `${year}-${month}`;
                  const _py = payYearOf(year, month);
                  const isThreshold5kMonth = cross5kKey[_py] === _key;
                  const isThreshold15kMonth = cross15kKey[_py] === _key;
                  const isAfter5k = (afterByKey[_key] || 0) > 5000.005;
                  const isAfter15k = (afterByKey[_key] || 0) > 15000.005;

                  // Mese NON firmato → riga grigia placeholder (con badge di proiezione se supera soglia)
                  if (!receipt) {
                    const _projGross = monthlyComp + (externalByYearMonth[_key] || 0);
                    const _projNet = netForMonth(year, month, _projGross, null);
                    const _projShowNet = _projNet < _projGross - 0.005;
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
                          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                            <Text style={{ fontSize: 14, fontWeight: '500', color: '#9E9E9E' }}>
                              {MONTH_NAMES[month]} {year}
                            </Text>
                            {isThreshold5kMonth && !isThreshold15kMonth && (
                              <View style={{ backgroundColor: '#FF9800', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, marginLeft: 6, opacity: 0.85 }}>
                                <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>&gt;5K (prev.)</Text>
                              </View>
                            )}
                            {isThreshold15kMonth && (
                              <View style={{ backgroundColor: '#8E44AD', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, marginLeft: 6, opacity: 0.85 }}>
                                <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>&gt;15K (prev.)</Text>
                              </View>
                            )}
                          </View>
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

                  // Mese FIRMATO → riga colorata in base alle soglie (criterio di cassa)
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
  header: {
    backgroundColor: '#FF9500',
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
  content: { flex: 1 },
  statusBanner: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center',
    marginHorizontal: 16, 
    marginTop: 16, 
    padding: 12, 
    borderRadius: 10 
  },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  statusText: { fontSize: 14, fontWeight: '600' },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF0F0',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  alertContent: { flex: 1, marginLeft: 12 },
  alertTitle: { fontSize: 14, fontWeight: 'bold', color: '#FF3B30' },
  alertText: { fontSize: 12, color: '#666', marginTop: 4 },
  declarationDateAdmin: { fontSize: 13, color: '#FF3B30', fontWeight: 'bold', marginTop: 8 },
  // Photo section styles
  photoSection: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
  },
  photoContainer: {
    position: 'relative',
  },
  profilePhoto: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: '#FF9500',
  },
  photoPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#FFF3E0',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFE0B2',
    borderStyle: 'dashed',
  },
  photoZoomHint: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 12,
    padding: 6,
  },
  photoName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 12,
  },
  photoRole: {
    fontSize: 14,
    color: '#FF9500',
    marginTop: 4,
  },
  contactButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#25D366',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  whatsappBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  resetPasswordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  resetPasswordBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalCancelBtnText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '600',
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: '#007AFF',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalConfirmBtnText: {
    fontSize: 16,
    color: '#fff',
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  card: { 
    backgroundColor: '#fff', 
    margin: 16, 
    marginBottom: 8, 
    padding: 16, 
    borderRadius: 12, 
    shadowColor: '#000', 
    shadowOffset: { width: 0, height: 2 }, 
    shadowOpacity: 0.1, 
    shadowRadius: 4, 
    elevation: 3 
  },
  cardHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginBottom: 12 
  },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 12 },
  infoRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingVertical: 10, 
    borderBottomWidth: 1, 
    borderBottomColor: '#f0f0f0' 
  },
  label: { fontSize: 14, color: '#6c757d', flex: 1 },
  value: { fontSize: 14, fontWeight: '500', color: '#000', flex: 1, textAlign: 'right' },
  valueCode: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: '#FF9500' },
  teamsText: { fontSize: 14, color: '#007AFF', lineHeight: 22 },
  hintText: { fontSize: 13, color: '#666', marginBottom: 12 },
  teamCheckbox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  teamCheckboxSelected: {
    backgroundColor: '#E3F2FD',
    borderColor: '#007AFF',
  },
  teamCheckboxText: {
    marginLeft: 10,
    fontSize: 14,
    color: '#333',
  },
  teamCheckboxTextSelected: {
    fontWeight: '600',
    color: '#007AFF',
  },
  saveTeamsBtn: {
    backgroundColor: '#007AFF',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  saveTeamsBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  inputLabel: { fontSize: 13, color: '#6c757d', marginBottom: 4, marginTop: 8 },
  input: { 
    backgroundColor: '#f5f5f5', 
    borderRadius: 8, 
    padding: 14, 
    fontSize: 16, 
    borderWidth: 1, 
    borderColor: '#e0e0e0',
    color: '#333',
  },
  saveBtn: { 
    backgroundColor: '#FF9500', 
    padding: 14, 
    borderRadius: 10, 
    alignItems: 'center', 
    marginTop: 16 
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  compensationDisplay: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', paddingVertical: 8 },
  compensationAmount: { fontSize: 36, fontWeight: 'bold', color: '#FF9500' },
  compensationPeriod: { fontSize: 14, color: '#666', marginLeft: 4 },
  inputHint: { fontSize: 12, color: '#999', marginTop: 4, fontStyle: 'italic' },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateInput: {
    width: 50,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  yearInput: {
    width: 70,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  dateSeparator: {
    fontSize: 18,
    color: '#666',
    fontWeight: 'bold',
  },
  floatingSaveBtn: {
    marginTop: 20,
    backgroundColor: '#FF9500',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  floatingSaveBtnText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  backButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  totalBox: { 
    backgroundColor: '#F5F5F5', 
    padding: 12, 
    borderRadius: 8, 
    marginTop: 16, 
    alignItems: 'center' 
  },
  totalLabel: { fontSize: 12, color: '#666', marginBottom: 4 },
  totalValue: { fontSize: 24, fontWeight: 'bold', color: '#333' },
  compBadgeLarge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  compBadgeLargeText: { fontSize: 14, fontWeight: 'bold' },
  acceptedBadge: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginTop: 12, 
    paddingTop: 12, 
    borderTopWidth: 1, 
    borderTopColor: '#f0f0f0' 
  },
  acceptedText: { fontSize: 13, color: '#34C759', marginLeft: 6 },
  historySubtitle: { fontSize: 12, color: '#999', marginBottom: 16, marginTop: -8 },
  monthRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingVertical: 10, 
    borderBottomWidth: 1, 
    borderBottomColor: '#f0f0f0' 
  },
  monthLabel: { fontSize: 14, color: '#333' },
  monthStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exceededBadge: { 
    backgroundColor: '#FFEBEE', 
    paddingHorizontal: 8, 
    paddingVertical: 4, 
    borderRadius: 4 
  },
  exceededText: { fontSize: 10, fontWeight: 'bold', color: '#FF3B30' },
  paidBadge: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    borderRadius: 12 
  },
  paidBadgeActive: { backgroundColor: '#34C759' },
  paidBadgeInactive: { backgroundColor: '#f0f0f0' },
  paidText: { fontSize: 11, fontWeight: '600', marginLeft: 4 },
  paidTextActive: { color: '#fff' },
  paidTextInactive: { color: '#999' },
  readOnlyNote: { 
    fontSize: 12, 
    color: '#999', 
    fontStyle: 'italic', 
    marginBottom: 16, 
    marginTop: -8 
  },
  readOnlyField: { 
    paddingVertical: 12, 
    borderBottomWidth: 1, 
    borderBottomColor: '#f0f0f0' 
  },
  readOnlyLabel: { 
    fontSize: 13, 
    color: '#6c757d', 
    marginBottom: 4 
  },
  readOnlyNote: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
    marginBottom: 16,
  },
  readOnlyField: {
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  readOnlyLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  readOnlyValue: {
    fontSize: 15,
    color: '#333',
    fontWeight: '500',
  },
  docImagePreview: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    resizeMode: 'cover',
    marginTop: 8,
  },
  docImagesRowAdmin: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  docImageContainerAdmin: {
    alignItems: 'center',
  },
  docImageLabelAdmin: {
    fontSize: 11,
    color: '#666',
    marginBottom: 4,
  },
  docImagePreviewSmall: {
    width: 100,
    height: 70,
    borderRadius: 6,
  },
  tapToEnlarge: {
    fontSize: 10,
    color: '#007AFF',
    textAlign: 'center',
    marginTop: 4,
  },
  // Image Viewer Modal styles
  imageViewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageViewerHeader: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  imageViewerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  imageViewerClose: {
    padding: 8,
  },
  imageViewerImage: {
    width: Dimensions.get('window').width - 40,
    height: Dimensions.get('window').height - 200,
  },
  imageViewerCloseBtn: {
    position: 'absolute',
    bottom: 50,
    backgroundColor: '#007AFF',
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 25,
  },
  imageViewerCloseBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Onboarding banner styles (legacy)
  onboardingBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF9E6',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FFE0B2',
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
  },
  // NEW Checklist button styles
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
  onboardingBannerContent: {
    flex: 1,
    marginLeft: 10,
  },
  onboardingBannerTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FF9500',
    marginBottom: 4,
  },
  onboardingBannerText: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
  },
  onboardingBannerAction: {
    fontSize: 12,
    color: '#FF9500',
    marginTop: 6,
    fontWeight: '600',
  },
  // Prior compensation styles
  priorCompensationBox: {
    backgroundColor: '#F0F8FF',
    padding: 12,
    borderRadius: 8,
    marginTop: 16,
    borderLeftWidth: 3,
    borderLeftColor: '#007AFF',
  },
  priorCompensationLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  priorCompensationValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  // Onboarding edit modal styles
  onboardingModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '92%',
    maxWidth: 500,
    maxHeight: '90%',
  },
  onboardingChecklistHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginTop: 16,
    marginBottom: 12,
  },
  onboardingChecklistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#f8f8f8',
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  onboardingChecklistItemChecked: {
    backgroundColor: '#E8F5E9',
    borderColor: '#34C759',
  },
  onboardingChecklistText: {
    fontSize: 14,
    color: '#333',
    marginLeft: 12,
    flex: 1,
  },
  onboardingCompensationSection: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  onboardingCompensationLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  onboardingCompensationHint: {
    fontSize: 12,
    color: '#666',
    marginBottom: 10,
    lineHeight: 18,
  },
  onboardingCompensationInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    backgroundColor: '#fafafa',
  },
  onboardingModalButtons: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 12,
  },
  onboardingSaveBtn: {
    flex: 1.5,
    padding: 14,
    backgroundColor: '#34C759',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onboardingSaveBtnText: {
    fontSize: 16,
    color: '#fff',
    fontWeight: '600',
  },
  // New styles for signed receipts display
  signedDateText: {
    fontSize: 11,
    color: '#999',
    marginTop: 2,
  },
  emptyState: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#999',
    fontStyle: 'italic',
  },
});
