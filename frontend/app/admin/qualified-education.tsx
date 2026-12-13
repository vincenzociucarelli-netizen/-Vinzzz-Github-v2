// 🆕 03/12/2026 — Elenco qualificati: genitori e atleti maggiorenni con
// Laurea in Scienze Motorie o Diploma ISEF (utili come allenatori/istruttori).
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '../../src/components/Icon';
import api from '../../src/services/api';

export default function QualifiedEducationScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/qualified-education');
      setItems(res.data?.items || []);
    } catch (e) {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const badgeStyle = (t: string) =>
    t === 'Diploma ISEF' ? styles.badgeIsef : styles.badgeSm;

  const badgeLabel = (t: string) =>
    t === 'Diploma ISEF' ? 'ISEF' : t === 'Studente Scienze Motorie' ? 'Studente SM' : 'Laureato SM';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}>
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Qualificati Scienze Motorie / ISEF</Text>
        <View style={{ width: 26 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1E3A8A" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Text style={styles.subtitle}>
            {items.length} tra laureati Scienze Motorie, studenti SM e diplomati ISEF
          </Text>

          {items.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="school-outline" size={40} color="#9CA3AF" />
              <Text style={styles.emptyText}>
                Nessuno ha ancora indicato Scienze Motorie o ISEF nel titolo di studio.
              </Text>
              <Text style={styles.emptyHint}>
                Il dato si compila nell&apos;anagrafica dei genitori (dal loro profilo) e degli
                atleti maggiorenni (scheda atleta).
              </Text>
            </View>
          ) : (
            items.map((it, i) => (
              <View key={`${it.type}-${it.id}-${i}`} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{(it.name || '-').toUpperCase()}</Text>
                  <View style={styles.metaRow}>
                    <View style={styles.typeTag}>
                      <Text style={styles.typeTagText}>{it.type}</Text>
                    </View>
                    <View style={badgeStyle(it.titolo_studio)}>
                      <Text style={styles.badgeText}>
                        {badgeLabel(it.titolo_studio)}
                      </Text>
                    </View>
                  </View>
                  {it.titolo_studio === 'Studente Scienze Motorie' && !!it.titolo_studio_dettaglio && (
                    <Text style={styles.yearLine}>🎓 {it.titolo_studio_dettaglio}</Text>
                  )}
                  {!!it.email && <Text style={styles.contact}>✉️ {it.email}</Text>}
                  {!!it.phone && <Text style={styles.contact}>📞 {it.phone}</Text>}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  subtitle: { fontSize: 13, color: '#6B7280', marginBottom: 12, fontWeight: '600' },
  row: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  name: { fontSize: 15, fontWeight: '700', color: '#111827' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  typeTag: { backgroundColor: '#EEF2FF', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginRight: 8 },
  typeTagText: { color: '#1E3A8A', fontSize: 11, fontWeight: '700' },
  badgeSm: { backgroundColor: '#E8F5E9', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeIsef: { backgroundColor: '#FFF3E0', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#2E7D32', fontSize: 11, fontWeight: '700' },
  contact: { fontSize: 12, color: '#4B5563', marginTop: 4 },
  yearLine: { fontSize: 12, color: '#1E3A8A', fontWeight: '700', marginTop: 4 },
  emptyBox: { alignItems: 'center', padding: 30 },
  emptyText: { fontSize: 14, color: '#6B7280', textAlign: 'center', marginTop: 12 },
  emptyHint: { fontSize: 12, color: '#9CA3AF', textAlign: 'center', marginTop: 8, lineHeight: 17 },
});
