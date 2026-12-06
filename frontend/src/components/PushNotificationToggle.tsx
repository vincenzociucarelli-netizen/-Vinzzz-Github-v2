// 🆕 03/12/2026 — Interruttore per attivare/disattivare le notifiche web.
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from './Icon';
import {
  isWebPushSupported,
  getPushState,
  enableWebPush,
  disableWebPush,
  sendTestPush,
  PushState,
} from '../utils/webpush';
import { webSafeAlert } from '../utils/webSafeAlert';

export default function PushNotificationToggle() {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    getPushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  // Su app native (Expo Go / build) il web push non si applica: non mostrare nulla.
  if (Platform.OS !== 'web') return null;

  const onEnable = async () => {
    setBusy(true);
    const res = await enableWebPush();
    setBusy(false);
    if (res.ok) {
      setState('subscribed');
      webSafeAlert('Notifiche attive', 'Riceverai gli avvisi importanti direttamente su questo dispositivo.');
    } else {
      webSafeAlert('Notifiche non attivate', res.error || 'Riprova.');
      setState(await getPushState());
    }
  };

  const onDisable = async () => {
    setBusy(true);
    await disableWebPush();
    setBusy(false);
    setState('off');
  };

  const onTest = async () => {
    try {
      setBusy(true);
      await sendTestPush();
      webSafeAlert('Inviata', 'Dovresti ricevere una notifica di prova tra pochi secondi.');
    } catch {
      webSafeAlert('Errore', 'Impossibile inviare la notifica di prova.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="notifications" size={20} color="#1E3A8A" />
        <Text style={styles.title}>Notifiche web</Text>
      </View>

      {state === 'loading' && <ActivityIndicator color="#1E3A8A" style={{ marginTop: 8 }} />}

      {state === 'unsupported' && (
        <Text style={styles.info}>
          Questo browser non supporta le notifiche web. Su iPhone, aggiungi prima il sito alla
          schermata Home (Condividi → Aggiungi a Home).
        </Text>
      )}

      {state === 'denied' && (
        <Text style={styles.info}>
          Hai bloccato le notifiche per questo sito. Per riattivarle, consenti le notifiche dalle
          impostazioni del browser e ricarica la pagina.
        </Text>
      )}

      {state === 'off' && (
        <>
          <Text style={styles.info}>
            Attiva per ricevere gli avvisi di gara (giorno prima), rate in scadenza e certificati
            medici in scadenza su questo dispositivo.
          </Text>
          <TouchableOpacity style={styles.btnPrimary} onPress={onEnable} disabled={busy} testID="push-enable">
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnPrimaryText}>Attiva notifiche</Text>}
          </TouchableOpacity>
        </>
      )}

      {state === 'subscribed' && (
        <>
          <View style={styles.activeRow}>
            <Ionicons name="checkmark-circle" size={18} color="#2E7D32" />
            <Text style={styles.activeText}>Notifiche attive su questo dispositivo</Text>
          </View>
          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.btnGhost} onPress={onTest} disabled={busy} testID="push-test">
              <Text style={styles.btnGhostText}>Invia prova</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnDanger} onPress={onDisable} disabled={busy} testID="push-disable">
              <Text style={styles.btnDangerText}>Disattiva</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: '#1E3A8A', marginLeft: 8 },
  info: { fontSize: 13, color: '#4B5563', marginTop: 8, lineHeight: 18 },
  btnPrimary: {
    backgroundColor: '#1E3A8A',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  btnPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  activeText: { color: '#2E7D32', fontWeight: '600', fontSize: 13, marginLeft: 6 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btnGhost: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#1E3A8A',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnGhostText: { color: '#1E3A8A', fontWeight: '700', fontSize: 13 },
  btnDanger: {
    flex: 1,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnDangerText: { color: '#B91C1C', fontWeight: '700', fontSize: 13 },
});
