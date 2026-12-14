import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Platform, Alert, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '../../src/components/Icon';
import api from '../../src/services/api';
import { exportToExcel } from '../../src/utils/excelExport';

interface RosterAthlete {
  id: string;
  full_name: string;
  last_name: string;
  first_name: string;
  birth_place: string;
  date_of_birth: string;
  age: number | null;
  tesserato: boolean;
  status: string;
  cert_label: string;
  cert_expiry: string;
  cert_valid: boolean;
  gender: string;
  fiscal_code: string;
  category: string;
  address: string;
  city: string;
  cap: string;
  parent_name: string;
  phone_athlete: string;
  phone_mother: string;
  phone_father: string;
  email_athlete: string;
  email_parent: string;
  titolo_studio: string;
  titolo_studio_dettaglio: string;
}

interface ColumnDef {
  key: string;
  label: string;
  width: number;
  always?: boolean;
}

const COLUMNS: ColumnDef[] = [
  { key: 'full_name', label: 'Atleta', width: 170, always: true },
  { key: 'birth_place', label: 'Comune di nascita', width: 160 },
  { key: 'date_of_birth', label: 'Data di nascita', width: 120 },
  { key: 'age', label: 'Età', width: 55 },
  { key: 'tesserato', label: 'Tesserato', width: 90 },
  { key: 'cert', label: 'Certificato Medico', width: 170 },
  { key: 'category', label: 'Categoria', width: 130 },
  { key: 'address', label: 'Indirizzo', width: 190 },
  { key: 'city', label: 'Città', width: 130 },
  { key: 'cap', label: 'CAP', width: 75 },
  { key: 'gender', label: 'Genere', width: 80 },
  { key: 'fiscal_code', label: 'Codice Fiscale', width: 160 },
  { key: 'status', label: 'Stato', width: 110 },
  { key: 'parent_name', label: 'Genitore', width: 160 },
  { key: 'phone_athlete', label: 'Tel. Atleta', width: 130 },
  { key: 'phone_mother', label: 'Tel. Madre', width: 130 },
  { key: 'phone_father', label: 'Tel. Padre', width: 130 },
  { key: 'email_athlete', label: 'Email Atleta', width: 200 },
  { key: 'email_parent', label: 'Email Genitore', width: 200 },
  { key: 'titolo_studio', label: 'Titolo di studio', width: 200 },
];

const DEFAULT_SELECTED = ['full_name', 'date_of_birth', 'tesserato', 'cert'];

const STATUS_LABELS: { [k: string]: string } = {
  active: 'Attivo',
  trial: 'In prova',
  pending: 'In attesa',
  pending_trial: 'In prova',
  pending_certificate: 'Attesa certificato',
  pending_approval: 'Da approvare',
  blocked: 'Bloccato',
  withdrawn: 'Ritirato',
};
const statusLabel = (s: string) => STATUS_LABELS[s] || s || '—';
const genderLabel = (g: string) => (g === 'F' ? 'F' : g === 'M' ? 'M' : g || '—');

// Converte una data "gg/mm/aaaa" (anche con giorno/mese a 1 cifra) in numero aaaammgg
// confrontabile. Ritorna null se la stringa non è una data valida/completa.
const itDateToNum = (s: string): number | null => {
  const m = (s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = parseInt(m[1], 10), mo = parseInt(m[2], 10), y = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return y * 10000 + mo * 100 + d;
};

export default function TeamRoster() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [athletes, setAthletes] = useState<RosterAthlete[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedCols, setSelectedCols] = useState<string[]>(DEFAULT_SELECTED);
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [bornFrom, setBornFrom] = useState<string>('');
  const [bornTo, setBornTo] = useState<string>('');
  const [selectedTitolo, setSelectedTitolo] = useState<string>('');

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') { window.alert(`${title}\n${message}`); }
    else { Alert.alert(title, message); }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/teams');
        const list = (res.data || []).map((t: any) => ({ id: t.id, name: t.name }));
        setTeams(list);
        const initial = typeof params.team_id === 'string' && params.team_id ? params.team_id : (list[0]?.id || '');
        if (initial) setSelectedTeam(initial);
      } catch (e) {
        console.error('Errore caricamento squadre', e);
      } finally {
        setLoadingTeams(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedTeam) { setAthletes([]); return; }
    setSelectedCity('');
    setSelectedTitolo('');
    setLoading(true);
    api.get('/admin/team-roster', { params: { team_id: selectedTeam } })
      .then((res) => setAthletes(res.data?.athletes || []))
      .catch((e) => { console.error('Errore roster', e); setAthletes([]); })
      .finally(() => setLoading(false));
  }, [selectedTeam]);

  // Elenco città distinte (per il filtro), ordinate alfabeticamente
  const cityOptions = useMemo(() => {
    const set = new Set<string>();
    athletes.forEach(a => { const c = (a.city || '').trim(); if (c) set.add(c); });
    return Array.from(set).sort((x, y) => x.localeCompare(y, 'it'));
  }, [athletes]);

  // Elenco titoli di studio distinti (per il filtro)
  const titoloOptions = useMemo(() => {
    const set = new Set<string>();
    athletes.forEach(a => { const t = (a.titolo_studio || '').trim(); if (t) set.add(t); });
    return Array.from(set).sort((x, y) => x.localeCompare(y, 'it'));
  }, [athletes]);

  // Atleti filtrati per città (case-insensitive) e per periodo di nascita
  const filteredAthletes = useMemo(() => {
    const fromNum = itDateToNum(bornFrom);
    const toNum = itDateToNum(bornTo);
    return athletes.filter(a => {
      if (selectedCity && (a.city || '').trim().toLowerCase() !== selectedCity.toLowerCase()) return false;
      if (selectedTitolo && (a.titolo_studio || '').trim() !== selectedTitolo) return false;
      if (fromNum || toNum) {
        const bd = itDateToNum(a.date_of_birth);
        if (!bd) return false;
        if (fromNum && bd < fromNum) return false;
        if (toNum && bd > toNum) return false;
      }
      return true;
    });
  }, [athletes, selectedCity, selectedTitolo, bornFrom, bornTo]);

  // Quando si sceglie "Tutta la società", mostra automaticamente la colonna Categoria
  useEffect(() => {
    if (selectedTeam === 'ALL') {
      setSelectedCols(prev => (prev.includes('category') ? prev : [...prev, 'category']));
    }
  }, [selectedTeam]);

  // Quando si filtra per città, mostra automaticamente la colonna Città
  useEffect(() => {
    if (selectedCity) {
      setSelectedCols(prev => (prev.includes('city') ? prev : [...prev, 'city']));
    }
  }, [selectedCity]);

  // Quando si filtra per periodo di nascita, mostra automaticamente la colonna Data di nascita
  useEffect(() => {
    if (bornFrom || bornTo) {
      setSelectedCols(prev => (prev.includes('date_of_birth') ? prev : [...prev, 'date_of_birth']));
    }
  }, [bornFrom, bornTo]);

  // Quando si filtra per titolo di studio, mostra automaticamente la colonna
  useEffect(() => {
    if (selectedTitolo) {
      setSelectedCols(prev => (prev.includes('titolo_studio') ? prev : [...prev, 'titolo_studio']));
    }
  }, [selectedTitolo]);

  const toggleCol = (key: string) => {
    const col = COLUMNS.find(c => c.key === key);
    if (col?.always) return;
    setSelectedCols(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const visibleColumns = useMemo(
    () => COLUMNS.filter(c => c.always || selectedCols.includes(c.key)),
    [selectedCols]
  );

  const cellValue = (a: RosterAthlete, key: string): string => {
    switch (key) {
      case 'full_name': return a.full_name || '—';
      case 'birth_place': return a.birth_place || '—';
      case 'date_of_birth': return a.date_of_birth || '—';
      case 'age': return a.age != null ? String(a.age) : '—';
      case 'tesserato': return a.tesserato ? 'Sì' : 'No';
      case 'cert': return a.cert_expiry ? `${a.cert_label} · ${a.cert_expiry}` : a.cert_label;
      case 'category': return a.category || '—';
      case 'address': return a.address || '—';
      case 'city': return a.city || '—';
      case 'cap': return a.cap || '—';
      case 'gender': return genderLabel(a.gender);
      case 'fiscal_code': return a.fiscal_code || '—';
      case 'status': return statusLabel(a.status);
      case 'parent_name': return a.parent_name || '—';
      case 'phone_athlete': return a.phone_athlete || '—';
      case 'phone_mother': return a.phone_mother || '—';
      case 'phone_father': return a.phone_father || '—';
      case 'email_athlete': return a.email_athlete || '—';
      case 'email_parent': return a.email_parent || '—';
      case 'titolo_studio': return a.titolo_studio ? (a.titolo_studio_dettaglio ? `${a.titolo_studio}: ${a.titolo_studio_dettaglio}` : a.titolo_studio) : '—';
      default: return '';
    }
  };

  const handleExport = async () => {
    if (filteredAthletes.length === 0) { showAlert('Nessun dato', 'Non ci sono atleti da esportare.'); return; }
    setExporting(true);
    try {
      const rows = filteredAthletes.map(a => {
        const row: { [k: string]: any } = {};
        visibleColumns.forEach(col => {
          if (col.key === 'full_name') {
            // Nel file: Cognome e Nome in colonne separate + Comune di nascita
            row['Cognome'] = a.last_name || '';
            row['Nome'] = a.first_name || '';
            row['Comune di nascita'] = a.birth_place || '';
          } else {
            row[col.label] = cellValue(a, col.key);
          }
        });
        return row;
      });
      const teamName = teams.find(t => t.id === selectedTeam)?.name || 'Squadra';
      const citySuffix = selectedCity ? `_${selectedCity.replace(/\s+/g, '_')}` : '';
      await exportToExcel(rows, `Elenco_${teamName.replace(/\s+/g, '_')}${citySuffix}`);
      showAlert('Successo', 'Elenco esportato in Excel.');
    } catch (e: any) {
      showAlert('Errore', e?.message || 'Esportazione non riuscita.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} data-testid="roster-back-btn">
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Elenco per Squadra</Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Team selector */}
        <View style={styles.section}>
          <Text style={styles.label}>Squadra</Text>
          {loadingTeams ? (
            <ActivityIndicator color="#1565C0" style={{ marginTop: 8 }} />
          ) : (
            <View style={styles.pickerWrap}>
              <Picker selectedValue={selectedTeam} onValueChange={setSelectedTeam} style={styles.picker} testID="team-picker">
                {teams.length === 0 && <Picker.Item label="Nessuna squadra" value="" />}
                <Picker.Item label="🏢 Tutta la società" value="ALL" />
                {teams.map(t => <Picker.Item key={t.id} label={t.name} value={t.id} />)}
              </Picker>
            </View>
          )}
        </View>

        {/* City filter */}
        {athletes.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.label}>Filtra per Città</Text>
            <View style={styles.pickerWrap}>
              <Picker selectedValue={selectedCity} onValueChange={setSelectedCity} style={styles.picker} testID="city-filter-picker">
                <Picker.Item label={`📍 Tutte le città (${athletes.length})`} value="" />
                {cityOptions.map(c => {
                  const n = athletes.filter(a => (a.city || '').trim().toLowerCase() === c.toLowerCase()).length;
                  return <Picker.Item key={c} label={`${c} (${n})`} value={c} />;
                })}
              </Picker>
            </View>
          </View>
        )}

        {/* Titolo di studio filter */}
        {athletes.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.label}>Filtra per Titolo di studio</Text>
            <View style={styles.pickerWrap}>
              <Picker selectedValue={selectedTitolo} onValueChange={setSelectedTitolo} style={styles.picker} testID="titolo-filter-picker">
                <Picker.Item label={`🎓 Tutti i titoli (${athletes.length})`} value="" />
                {titoloOptions.map(t => {
                  const n = athletes.filter(a => (a.titolo_studio || '').trim() === t).length;
                  return <Picker.Item key={t} label={`${t} (${n})`} value={t} />;
                })}
              </Picker>
            </View>
          </View>
        )}

        {/* Birth date range filter */}
        {athletes.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.label}>Filtra per periodo di nascita</Text>
            <View style={styles.dateRow}>
              <View style={styles.dateCol}>
                <Text style={styles.dateHint}>Dal</Text>
                <TextInput
                  style={styles.dateInput}
                  placeholder="gg/mm/aaaa"
                  placeholderTextColor="#9AA0A6"
                  value={bornFrom}
                  onChangeText={setBornFrom}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                  data-testid="born-from-input"
                />
              </View>
              <View style={styles.dateCol}>
                <Text style={styles.dateHint}>Al</Text>
                <TextInput
                  style={styles.dateInput}
                  placeholder="gg/mm/aaaa"
                  placeholderTextColor="#9AA0A6"
                  value={bornTo}
                  onChangeText={setBornTo}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                  data-testid="born-to-input"
                />
              </View>
              {(bornFrom || bornTo) ? (
                <TouchableOpacity
                  style={styles.clearDateBtn}
                  onPress={() => { setBornFrom(''); setBornTo(''); }}
                  data-testid="born-clear-btn"
                >
                  <Ionicons name="close-circle" size={22} color="#C62828" />
                </TouchableOpacity>
              ) : null}
            </View>
            {(bornFrom || bornTo) ? (
              <Text style={styles.bornResult}>
                🎂 {filteredAthletes.length} atleti nati{bornFrom ? ` dal ${bornFrom}` : ''}{bornTo ? ` al ${bornTo}` : ''}
              </Text>
            ) : null}
          </View>
        )}

        {/* Column chooser */}
        <View style={styles.section}>
          <Text style={styles.label}>Colonne da mostrare</Text>
          <View style={styles.chipsWrap}>
            {COLUMNS.map(col => {
              const active = col.always || selectedCols.includes(col.key);
              return (
                <TouchableOpacity
                  key={col.key}
                  style={[styles.chip, active && styles.chipActive, col.always && styles.chipLocked]}
                  onPress={() => toggleCol(col.key)}
                  disabled={col.always}
                  data-testid={`col-chip-${col.key}`}
                >
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={15}
                    color={active ? '#fff' : '#888'}
                  />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{col.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Export */}
        <View style={{ paddingHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={styles.countText}>
            {filteredAthletes.length} atleti{selectedCity ? ` · ${selectedCity}` : ''}
          </Text>
          <TouchableOpacity
            style={[styles.exportBtn, (exporting || filteredAthletes.length === 0) && { opacity: 0.5 }]}
            onPress={handleExport}
            disabled={exporting || filteredAthletes.length === 0}
            data-testid="roster-export-btn"
          >
            {exporting ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="download-outline" size={18} color="#fff" />}
            <Text style={styles.exportBtnText}>Esporta Excel</Text>
          </TouchableOpacity>
        </View>

        {/* Table */}
        {loading ? (
          <ActivityIndicator color="#1565C0" style={{ marginTop: 30 }} />
        ) : filteredAthletes.length === 0 ? (
          <Text style={styles.emptyText}>
            {selectedCity ? `Nessun atleta a ${selectedCity}.` : 'Nessun atleta in questa squadra.'}
          </Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator style={{ marginTop: 4 }}>
            <View>
              {/* Header row */}
              <View style={[styles.row, styles.headerRow]}>
                {visibleColumns.map(col => (
                  <Text key={col.key} style={[styles.cell, styles.headerCell, { width: col.width }]} numberOfLines={2}>
                    {col.label}
                  </Text>
                ))}
              </View>
              {/* Data rows */}
              {filteredAthletes.map((a, idx) => (
                <View key={a.id} style={[styles.row, idx % 2 === 1 && styles.rowAlt]}>
                  {visibleColumns.map(col => {
                    let color = '#222';
                    if (col.key === 'tesserato') color = a.tesserato ? '#2E7D32' : '#C62828';
                    if (col.key === 'cert') color = a.cert_label === 'Valido' ? '#2E7D32' : (a.cert_label === 'Mancante' || a.cert_label === 'Scaduto' ? '#C62828' : '#E65100');
                    return (
                      <Text
                        key={col.key}
                        style={[styles.cell, { width: col.width, color, fontWeight: col.key === 'full_name' ? '700' : '400' }]}
                        numberOfLines={2}
                      >
                        {cellValue(a, col.key)}
                      </Text>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F4F7' },
  header: {
    backgroundColor: '#0D47A1',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingVertical: 14,
  },
  backBtn: { width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  section: { paddingHorizontal: 16, paddingTop: 16 },
  label: { fontSize: 13, fontWeight: '700', color: '#374151', marginBottom: 8 },
  pickerWrap: {
    backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#D0D5DD', overflow: 'hidden',
  },
  picker: { height: Platform.OS === 'ios' ? 180 : 52, width: '100%' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#D0D5DD',
  },
  chipActive: { backgroundColor: '#1565C0', borderColor: '#1565C0' },
  chipLocked: { backgroundColor: '#90A4AE', borderColor: '#90A4AE' },
  chipText: { fontSize: 12.5, color: '#555', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  countText: { fontSize: 13, fontWeight: '700', color: '#374151' },
  dateRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  dateCol: { flex: 1 },
  dateHint: { fontSize: 11, fontWeight: '600', color: '#6B7280', marginBottom: 4 },
  dateInput: {
    borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15,
    color: '#111827', backgroundColor: '#fff',
  },
  clearDateBtn: { paddingBottom: 8, paddingLeft: 2 },
  bornResult: { marginTop: 10, fontSize: 14, fontWeight: '700', color: '#1565C0' },
  exportBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#2E7D32', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10,
  },
  exportBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptyText: { textAlign: 'center', color: '#888', marginTop: 30, fontStyle: 'italic' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  headerRow: { backgroundColor: '#E3F2FD', borderTopWidth: 1, borderColor: '#CFE3F5' },
  rowAlt: { backgroundColor: '#FAFBFC' },
  cell: {
    fontSize: 12.5, color: '#222', paddingHorizontal: 10, paddingVertical: 10,
    borderRightWidth: 1, borderBottomWidth: 1, borderColor: '#ECEFF1',
  },
  headerCell: { fontWeight: '800', color: '#0D47A1', fontSize: 12 },
});
