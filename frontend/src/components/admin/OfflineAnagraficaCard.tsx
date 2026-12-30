/**
 * 🆕 28/12/2026 — Anagrafica di un lavoratore sportivo creato dall'admin (senza app).
 * L'admin inserisce i dati fiscali che il lavoratore ha fornito e firmato su carta.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import api from '../../services/api';
import OfflineContractSection from './OfflineContractSection';

const FIELDS: [string, string][] = [
  ['last_name', 'Cognome'],
  ['first_name', 'Nome'],
  ['fiscal_code', 'Codice fiscale'],
  ['date_of_birth', 'Data di nascita (AAAA-MM-GG)'],
  ['place_of_birth', 'Comune di nascita'],
  ['province_of_birth', 'Provincia di nascita (sigla, EE se estero)'],
  ['country_of_birth', 'Stato di nascita'],
  ['nationality', 'Cittadinanza'],
  ['address', 'Indirizzo di residenza'],
  ['city', 'Comune di residenza'],
  ['postal_code', 'CAP'],
  ['province', 'Provincia di residenza'],
  ['phone', 'Telefono'],
  ['iban', 'IBAN'],
  ['account_holder', 'Intestatario conto'],
];

const toForm = (u: any) => {
  const f: Record<string, string> = {};
  FIELDS.forEach(([k]) => {
    const v = u?.[k];
    f[k] = v ? (k === 'date_of_birth' ? String(v).slice(0, 10) : String(v)) : '';
  });
  if (!f.country_of_birth) f.country_of_birth = 'Italia';
  if (!f.nationality) f.nationality = 'Italiana';
  return f;
};

export default function OfflineAnagraficaCard({ user, onSaved }: { user: any; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => toForm(user));
  const [saving, setSaving] = useState(false);
  if (!user?.offline_account) return null;

  const save = async () => {
    if (form.date_of_birth && !/^\d{4}-\d{2}-\d{2}$/.test(form.date_of_birth)) {
      Alert.alert('Data non valida', 'Usa il formato AAAA-MM-GG');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      Object.entries(form).forEach(([k, v]) => { payload[k] = ['fiscal_code', 'iban', 'province', 'province_of_birth', 'first_name', 'last_name'].includes(k) ? v.trim().toUpperCase() : v.trim(); });
      payload.full_name = `${payload.last_name} ${payload.first_name}`.trim();
      if (!payload.date_of_birth) delete payload.date_of_birth;
      await api.patch(`/users/${user.id}`, payload);
      const msg = 'Anagrafica salvata';
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Salvato', msg);
      onSaved();
    } catch (e: any) {
      Alert.alert('Errore', e?.response?.data?.detail || 'Salvataggio non riuscito');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.card} testID="offline-anagrafica-card">
      <Text style={styles.title}>📝 Anagrafica fornita dal lavoratore (senza app)</Text>
      <Text style={styles.hint}>
        Inserisci i dati che il lavoratore ti ha fornito e firmato. Il compenso impostato in questa scheda vale come accettato. Le quietanze si stampano e si registrano su carta da Gestione Quietanze.
      </Text>
      {FIELDS.map(([k, label]) => (
        <View key={k} style={{ marginBottom: 8 }}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            testID={`offline-ana-${k}`}
            value={form[k]}
            onChangeText={(t) => setForm(f => ({ ...f, [k]: t }))}
            autoCapitalize={['iban', 'fiscal_code', 'province', 'province_of_birth'].includes(k) ? 'characters' : 'words'}
            style={styles.input}
          />
        </View>
      ))}
      <TouchableOpacity testID="offline-ana-save" onPress={save} disabled={saving} style={[styles.btn, saving && { opacity: 0.6 }]}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Salva anagrafica</Text>}
      </TouchableOpacity>
      <OfflineContractSection user={user} onSaved={onSaved} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#F5F7FF', borderRadius: 12, borderWidth: 1, borderColor: '#C5CAE9', padding: 16, marginHorizontal: 16, marginTop: 16 },
  title: { fontSize: 16, fontWeight: '700', color: '#1E3A8A', marginBottom: 4 },
  hint: { fontSize: 12, color: '#555', marginBottom: 12, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '600', color: '#555', marginBottom: 3 },
  input: { borderWidth: 1, borderColor: '#D0D5E8', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333' },
  btn: { backgroundColor: '#1E3A8A', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
