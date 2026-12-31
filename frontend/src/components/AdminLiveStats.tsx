/**
 * 🆕 03/07/2026 — Widget dashboard admin: utenti online + privacy pending + ritiri reversibili.
 * Refresh automatico ogni 30s.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import api from '../services/api';
import { isTabActive } from '../services/pollGate';

interface Stats {
  online_users: number;
  privacy_pending_count: number;
  withdrawn_reversible_count: number;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Amministratore', parent: 'Genitore', athlete: 'Atleta', coach: 'Coach',
  dirigente: 'Dirigente', collaboratore: 'Collaboratore', coordinatore: 'Coordinatore', commercialista: 'Commercialista',
};

export const AdminLiveStats: React.FC = () => {
  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  // 🆕 31/12/2026 — Elenco di chi è collegato (tocca il numero)
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [onlineList, setOnlineList] = useState<any[] | null>(null);
  const openOnline = () => {
    setOnlineOpen(true);
    setOnlineList(null);
    api.get('/admin/online-users').then(r => setOnlineList(r.data?.users || [])).catch(() => setOnlineList([]));
  };

  useEffect(() => {
    const load = () => {
      if (!isTabActive()) return;
      api.get('/admin/dashboard-live-stats')
        .then(r => setStats(r.data))
        .catch(() => {});
    };
    load();
    const iv = setInterval(load, 30000);
    return () => clearInterval(iv);
  }, []);

  if (!stats) return null;

  const Item = ({ icon, color, count, label, testId, onPress, dotColor }: any) => (
    <TouchableOpacity
      onPress={onPress}
      style={{ flex: 1, backgroundColor: '#fff', borderRadius: 10, padding: 6, alignItems: 'center', borderWidth: 1, borderColor: '#EEE' }}
      data-testid={testId}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 }}>
        {dotColor && (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dotColor }} />
        )}
        <Ionicons name={icon} size={13} color={color} />
      </View>
      <Text style={{ fontSize: 16, fontWeight: '800', color, marginTop: 1 }}>{count}</Text>
      <Text style={{ fontSize: 9, color: '#666', textAlign: 'center', marginTop: 1 }}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 10 }}>
      <Item
        icon="pulse"
        color="#2E7D32"
        dotColor="#2E7D32"
        count={stats.online_users}
        label={stats.online_users === 1 ? 'Utente online' : 'Utenti online'}
        testId="live-stat-online"
        onPress={openOnline}
      />
      <Item
        icon="shield-checkmark"
        color={stats.privacy_pending_count > 0 ? '#C62828' : '#666'}
        count={stats.privacy_pending_count}
        label="Privacy da firmare"
        testId="live-stat-privacy"
        onPress={() => router.push('/admin/parents' as any)}
      />
      <Item
        icon="undo"
        color={stats.withdrawn_reversible_count > 0 ? '#EF6C00' : '#666'}
        count={stats.withdrawn_reversible_count}
        label="Ritiri reversibili"
        testId="live-stat-withdrawn"
        onPress={() => router.push('/admin/athletes?filter=withdrawn' as any)}
      />

      <Modal visible={onlineOpen} transparent animationType="fade" onRequestClose={() => setOnlineOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setOnlineOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
          <TouchableOpacity activeOpacity={1} data-testid="online-users-modal"
            style={{ backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '80%', width: '100%', maxWidth: 480, alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#2E7D32', marginRight: 8 }} />
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: '#333' }}>Collegati adesso</Text>
              <TouchableOpacity onPress={() => setOnlineOpen(false)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={22} color="#666" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: '#777', marginBottom: 8 }}>Utenti attivi negli ultimi 5 minuti</Text>
            {onlineList === null ? <ActivityIndicator color="#2E7D32" style={{ marginVertical: 20 }} /> : onlineList.length === 0 ? (
              <Text style={{ color: '#666', paddingVertical: 16, textAlign: 'center' }}>Nessun utente collegato in questo momento</Text>
            ) : (
              <ScrollView>
                {onlineList.map(u => {
                  const mins = Math.max(0, Math.round((Date.now() - new Date(String(u.last_active_at).endsWith('Z') ? u.last_active_at : u.last_active_at + 'Z').getTime()) / 60000));
                  return (
                    <View key={u.id} data-testid={`online-user-${u.id}`}
                      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15, fontWeight: '600', color: '#222' }}>{u.full_name || u.email}</Text>
                        <Text style={{ fontSize: 12, color: '#777' }}>{ROLE_LABELS[u.role] || u.role}</Text>
                      </View>
                      <Text style={{ fontSize: 12, color: '#2E7D32', fontWeight: '600' }}>{mins < 1 ? 'adesso' : `${mins} min fa`}</Text>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

export default AdminLiveStats;
