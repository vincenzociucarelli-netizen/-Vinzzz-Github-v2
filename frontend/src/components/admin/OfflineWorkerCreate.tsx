/**
 * 🆕 29/12/2026 — Pulsante "+ Nuovo … senza app" e modal di creazione del
 * lavoratore sportivo creato dall'admin (nessun accesso a RegistraTEAM).
 * Usato nelle liste Collaboratori, Coach e Dirigenti.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert, Platform, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '../Icon';
import api from '../../services/api';

type Role = 'collaboratore' | 'coach' | 'dirigente';
const ROLES: [Role, string][] = [['collaboratore', 'Collaboratore'], ['coach', 'Coach'], ['dirigente', 'Dirigente']];
const FIELDS = [
  ['last_name', 'Cognome *', 'characters'],
  ['first_name', 'Nome *', 'characters'],
  ['fiscal_code', 'Codice fiscale', 'characters'],
  ['phone', 'Telefono (facoltativo)', 'none'],
  ['email', 'Email (facoltativa, per inviargli copia dei documenti)', 'none'],
] as const;
const empty = (role: Role) => ({ role, first_name: '', last_name: '', fiscal_code: '', email: '', phone: '' });
const notify = (t: string, m: string) => (Platform.OS === 'web' ? window.alert(m) : Alert.alert(t, m));

export default function OfflineWorkerCreate({ defaultRole }: { defaultRole: Role }) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(empty(defaultRole));
  const label = ROLES.find(([v]) => v === defaultRole)?.[1] || 'Lavoratore';

  const create = async () => {
    if (!form.first_name.trim() || !form.last_name.trim()) return notify('Dati mancanti', 'Nome e cognome sono obbligatori');
    setSaving(true);
    try {
      const r = await api.post('/admin/offline-workers', form);
      setVisible(false);
      setForm(empty(defaultRole));
      router.push(`/admin/${r.data.role}/${r.data.id}` as any);
    } catch (e: any) {
      notify('Errore', e?.response?.data?.detail || 'Creazione non riuscita');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <TouchableOpacity testID="offline-worker-add-btn" onPress={() => { setForm(empty(defaultRole)); setVisible(true); }} style={styles.addBtn}>
        <Ionicons name="add-circle" size={24} color="#fff" />
        <View style={{ flex: 1 }}>
          <Text style={styles.addTitle}>Nuovo {label.toLowerCase()} senza app</Text>
          <Text style={styles.addSub}>Lo crei tu con i suoi dati: accordo e quietanze da stampare, firmare e ricaricare</Text>
        </View>
      </TouchableOpacity>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet} testID="offline-worker-modal">
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>➕ Nuovo lavoratore sportivo</Text>
              <Text style={styles.hint}>
                Per chi non si registra e non usa l&apos;app: non riceve inviti né credenziali. Dopo la creazione completi anagrafica, IBAN e compenso nella sua scheda, stampi l&apos;accordo e le quietanze da firmare a penna e ricarichi le scansioni firmate.
              </Text>
              <Text style={styles.label}>Ruolo</Text>
              <View style={styles.roles}>
                {ROLES.map(([v, l]) => (
                  <TouchableOpacity key={v} testID={`offline-role-${v}`} onPress={() => setForm(f => ({ ...f, role: v }))}
                    style={[styles.chip, form.role === v && styles.chipOn]}>
                    <Text style={[styles.chipText, form.role === v && styles.chipTextOn]}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {FIELDS.map(([k, l, cap]) => (
                <View key={k} style={{ marginBottom: 10 }}>
                  <Text style={styles.label}>{l}</Text>
                  <TextInput
                    testID={`offline-${k}`}
                    value={form[k]}
                    onChangeText={(t) => setForm(f => ({ ...f, [k]: t }))}
                    autoCapitalize={cap}
                    keyboardType={k === 'email' ? 'email-address' : k === 'phone' ? 'phone-pad' : 'default'}
                    style={styles.input}
                  />
                </View>
              ))}
              <View style={styles.row}>
                <TouchableOpacity onPress={() => setVisible(false)} style={[styles.btn, styles.btnGrey]}>
                  <Text style={styles.btnGreyText}>Annulla</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="offline-worker-save" onPress={create} disabled={saving} style={[styles.btn, saving && { opacity: 0.6 }]}>
                  {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Crea e completa scheda</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1E3A8A', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, marginHorizontal: 16, marginTop: 16 },
  addTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  addSub: { color: '#DCE3F7', fontSize: 12, marginTop: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxHeight: '90%', width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 6 },
  hint: { fontSize: 12, color: '#666', marginBottom: 12, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '600', color: '#555', marginBottom: 4 },
  roles: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: '#DDD', backgroundColor: '#fff' },
  chipOn: { borderColor: '#007AFF', backgroundColor: '#E3F2FD' },
  chipText: { color: '#555', fontWeight: '600' },
  chipTextOn: { color: '#007AFF' },
  input: { borderWidth: 1, borderColor: '#DDD', borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 15, color: '#333' },
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
  btn: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: '#007AFF', alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700' },
  btnGrey: { backgroundColor: '#EEE' },
  btnGreyText: { color: '#555', fontWeight: '600' },
});
