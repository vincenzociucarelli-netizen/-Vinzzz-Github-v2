import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Alert,
  Modal,
  RefreshControl,
  Platform,
  TextInput,
  ScrollView,
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import api from '../../src/services/api';
import { sharedGet } from '../../src/services/sharedGet';
import { Ionicons } from '../../src/components/Icon';

interface Athlete {
  id: string;
  full_name: string;
  team_name?: string;
  status: string;
}

interface Parent {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  athletes_count: number;
  athletes?: Athlete[];
  created_at: string;
  approved_at?: string;
  phone?: string;
  linked_dirigente_user_id?: string;
  pending_dirigente_user_id?: string;
  titolo_studio?: string;
  titolo_studio_dettaglio?: string;
}

export default function ParentsScreen() {
  const router = useRouter();
  const [parents, setParents] = useState<Parent[]>([]);
  const [pendingParents, setPendingParents] = useState<Parent[]>([]);
  const [allAthletes, setAllAthletes] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedParent, setSelectedParent] = useState<Parent | null>(null);
  const [actionModalVisible, setActionModalVisible] = useState(false);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  
  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{parents: Parent[], athletes: any[]}>({parents: [], athletes: []});
  const [isSearching, setIsSearching] = useState(false);
  
  // Reset password
  const [resetPwModalVisible, setResetPwModalVisible] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  // 🆕 03/12/2026 — Filtro per titolo di studio (genitori)
  const [titoloFilter, setTitoloFilter] = useState('');
  // 🆕 03/12/2026 — Mostra anche genitori di stagioni passate (per ritrovare vecchi account)
  const [showPastSeasons, setShowPastSeasons] = useState(false);

  const titoloChips = useMemo(() => {
    const set = new Set<string>();
    parents.forEach(p => { const t = (p.titolo_studio || '').trim(); if (t) set.add(t); });
    // Ordine: prima le voci chiave (ISEF / Scienze Motorie), poi le altre in ordine alfabetico
    const key = ['Laurea in Scienze Motorie', 'Diploma ISEF'].filter(k => set.has(k));
    const rest = Array.from(set).filter(t => !key.includes(t)).sort((a, b) => a.localeCompare(b, 'it'));
    return [...key, ...rest];
  }, [parents]);

  const displayedParents = useMemo(() => {
    if (!titoloFilter) return parents;
    return parents.filter(p => (p.titolo_studio || '').trim() === titoloFilter);
  }, [parents, titoloFilter]);

  const loadData = async () => {
    try {
      const [parentsRes, pendingRes, athletesRes] = await Promise.all([
        sharedGet(showPastSeasons ? '/users/parents?include_all=true' : '/users/parents'),
        api.get('/users/pending'),
        sharedGet('/athletes?light=true'),
      ]);
      
      // All parents with their athletes
      const allParents = parentsRes.data;
      
      // Get all athletes and map them to parents
      const athletes = athletesRes.data;
      setAllAthletes(athletes);
      
      // Enrich parents with their athletes (include both primary and second parent)
      const enrichedParents = allParents.map((p: Parent) => ({
        ...p,
        athletes: athletes.filter((a: any) => a.parent_id === p.id || a.second_parent_id === p.id).map((a: any) => ({
          id: a.id,
          full_name: a.full_name,
          team_name: a.team_name,
          status: a.status,
        })),
      }));
      
      // Sort by name
      enrichedParents.sort((a: Parent, b: Parent) => 
        a.full_name.localeCompare(b.full_name)
      );
      
      // Filter approved parents
      const approvedParents = enrichedParents.filter((p: Parent) => p.status === 'approved');
      setParents(approvedParents);
      
      // Filter pending parents and enrich them too (include both primary and second parent)
      const pending = pendingRes.data.filter((u: Parent) => u.role === 'parent');
      const enrichedPending = pending.map((p: Parent) => ({
        ...p,
        athletes: athletes.filter((a: any) => a.parent_id === p.id || a.second_parent_id === p.id).map((a: any) => ({
          id: a.id,
          full_name: a.full_name,
          team_name: a.team_name,
          status: a.status,
        })),
      }));
      setPendingParents(enrichedPending);
    } catch (error) {
      console.error('Error loading parents:', error);
    }
  };

  useEffect(() => {
    loadData();
  }, [showPastSeasons]);

  // Search functionality
  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      setIsSearching(true);
      const query = searchQuery.toLowerCase();
      const digitsQuery = searchQuery.replace(/\D/g, '');
      
      // Search parents (nome, email e — 🆕 14/08/2026 — numero di telefono)
      const matchingParents = parents.filter(p => 
        p.full_name.toLowerCase().includes(query) ||
        p.email.toLowerCase().includes(query) ||
        (query.length >= 3 && (
          (p.titolo_studio || '').toLowerCase().includes(query) ||
          (p.titolo_studio_dettaglio || '').toLowerCase().includes(query)
        )) ||
        (digitsQuery.length >= 3 && (p.phone || '').replace(/\D/g, '').includes(digitsQuery))
      );
      
      // Search athletes and find their parents
      const matchingAthletes = allAthletes.filter(a =>
        a.full_name.toLowerCase().includes(query)
      ).map(a => ({
        ...a,
        parent: parents.find(p => p.id === a.parent_id),
      }));
      
      setSearchResults({ parents: matchingParents, athletes: matchingAthletes });
    } else {
      setIsSearching(false);
      setSearchResults({ parents: [], athletes: [] });
    }
  }, [searchQuery, parents, allAthletes]);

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

  const handleApprove = async (parent: Parent) => {
    try {
      await api.patch(`/users/${parent.id}/status`, { status: 'approved' });
      showAlert('Successo', `${parent.full_name} è stato approvato`);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante l\'approvazione');
    }
    setActionModalVisible(false);
  };

  const handleReject = async (parent: Parent) => {
    try {
      await api.patch(`/users/${parent.id}/status`, { status: 'rejected' });
      showAlert('Successo', `${parent.full_name} è stato rifiutato`);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il rifiuto');
    }
    setActionModalVisible(false);
  };

  const handleSuspend = async (parent: Parent) => {
    try {
      await api.patch(`/users/${parent.id}/status`, { status: 'suspended' });
      showAlert('Successo', `${parent.full_name} è stato sospeso`);
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante la sospensione');
    }
    setActionModalVisible(false);
  };

  const handleResetPassword = async () => {
    if (!selectedParent || !newPassword) return;
    if (newPassword.length < 6) {
      showAlert('Errore', 'La password deve avere almeno 6 caratteri');
      return;
    }
    try {
      await api.patch(`/users/${selectedParent.id}/reset-password`, { new_password: newPassword });
      showAlert('Successo', `Password reimpostata per ${selectedParent.full_name}`);
      setResetPwModalVisible(false);
      setNewPassword('');
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Errore durante il reset');
    }
  };

  const handleDelete = async (parent: Parent) => {
    const childInfo = (parent.athletes && parent.athletes.length > 0)
      ? `\n\nVerranno eliminati anche ${parent.athletes.length} atleta/i associato/i e tutti i loro dati (certificati, pagamenti, presenze).`
      : '';
    const confirmed = Platform.OS === 'web' 
      ? window.confirm(`Eliminare DEFINITIVAMENTE ${parent.full_name} (${parent.email})?${childInfo}\n\nL'account verrà rimosso dal database e non potrà più accedere. Operazione irreversibile.`)
      : await new Promise((resolve) => {
          Alert.alert(
            'Conferma Eliminazione',
            `Eliminare DEFINITIVAMENTE ${parent.full_name}?${childInfo}\n\nOperazione irreversibile.`,
            [
              { text: 'Annulla', onPress: () => resolve(false), style: 'cancel' },
              { text: 'Elimina', onPress: () => resolve(true), style: 'destructive' },
            ]
          );
        });
    
    if (confirmed) {
      try {
        const res = await api.delete(`/admin/parents/${parent.id}`);
        showAlert('Eliminazione completata', res.data?.message || 'Genitore e atleti associati eliminati.');
        await loadData();
      } catch (error: any) {
        showAlert('Errore', error.response?.data?.detail || 'Errore durante l\'eliminazione');
      }
    }
    setActionModalVisible(false);
  };

  const handlePromoteToDirigente = async (parent: Parent) => {
    setActionModalVisible(false);
    const confirmed = Platform.OS === 'web'
      ? window.confirm(`Proporre a ${parent.full_name} l'incarico di Dirigente?\n\nIl genitore riceverà una proposta e dovrà ACCETTARLA dalla propria dashboard. Solo dopo l'accettazione potrà passare alla Modalità Dirigente con lo stesso login.`)
      : await new Promise((resolve) => {
          Alert.alert(
            'Promuovi a Dirigente',
            `Proporre a ${parent.full_name} l'incarico di Dirigente? Il genitore dovrà accettarlo dalla propria dashboard.`,
            [
              { text: 'Annulla', onPress: () => resolve(false), style: 'cancel' },
              { text: 'Proponi', onPress: () => resolve(true) },
            ]
          );
        });
    if (!confirmed) return;
    try {
      const res = await api.post(`/admin/parents/${parent.id}/promote-to-dirigente`);
      showAlert('Proposta inviata', res.data?.message || 'Proposta di incarico Dirigente inviata al genitore.');
      await loadData();
    } catch (error: any) {
      showAlert('Errore', error.response?.data?.detail || 'Promozione fallita');
    }
  };

  const openActionModal = (parent: Parent) => {
    setSelectedParent(parent);
    setActionModalVisible(true);
  };

  const openDetailModal = (parent: Parent) => {
    setSelectedParent(parent);
    setDetailModalVisible(true);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': case 'active': return '#34C759';
      case 'pending': return '#FF9500';
      case 'rejected': case 'blocked': return '#FF3B30';
      case 'suspended': return '#8E8E93';
      case 'trial': return '#007AFF';
      default: return '#666';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'approved': return 'Attivo';
      case 'active': return 'Attivo';
      case 'pending': return 'In attesa';
      case 'rejected': return 'Rifiutato';
      case 'suspended': return 'Sospeso';
      case 'trial': return 'Prova';
      case 'blocked': return 'Bloccato';
      default: return status;
    }
  };

  const renderPendingItem = ({ item }: { item: Parent }) => (
    <View style={styles.pendingCard}>
      <TouchableOpacity style={styles.pendingInfo} onPress={() => openDetailModal(item)}>
        <Text style={styles.pendingName}>{item.full_name}</Text>
        <Text style={styles.pendingEmail}>{item.email}</Text>
        {item.athletes && item.athletes.length > 0 && (
          <View style={styles.athletesList}>
            <Text style={styles.athletesLabel}>👶 Figli registrati:</Text>
            {item.athletes.map((a, idx) => (
              <Text key={idx} style={styles.athleteName}>
                • {a.full_name}{a.team_name ? ` - ${a.team_name}` : ''}
              </Text>
            ))}
          </View>
        )}
      </TouchableOpacity>
      <View style={styles.pendingActions}>
        <TouchableOpacity
          style={[styles.actionBtn, styles.approveBtn]}
          onPress={() => handleApprove(item)}
        >
          <Ionicons name="checkmark" size={20} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionBtn, styles.rejectBtn]}
          onPress={() => handleReject(item)}
        >
          <Ionicons name="close" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderParentItem = ({ item }: { item: Parent }) => (
    <TouchableOpacity style={styles.userCard} onPress={() => openDetailModal(item)}>
      <View style={styles.userAvatar}>
        <Ionicons name="people" size={24} color="#E91E63" />
      </View>
      <View style={styles.userInfo}>
        <Text style={styles.userName}>{item.full_name}</Text>
        <Text style={styles.userEmail}>{item.email}</Text>
        {/* Show athletes inline with team name */}
        {item.athletes && item.athletes.length > 0 && (
          <View style={styles.inlineAthletes}>
            <Ionicons name="person" size={12} color="#666" />
            <Text style={styles.inlineAthletesText}>
              {item.athletes.map(a => `${a.full_name}${a.team_name ? ` (${a.team_name})` : ''}`).join(', ')}
            </Text>
          </View>
        )}
        <View style={styles.userMeta}>
          <View style={styles.athletesBadge}>
            <Ionicons name="person" size={12} color="#666" />
            <Text style={styles.athletesText}>{item.athletes?.length || 0} atleti</Text>
          </View>
          <View style={[styles.statusDot, { backgroundColor: getStatusColor(item.status) }]} />
          <Text style={styles.statusText}>{getStatusLabel(item.status)}</Text>
        </View>
      </View>
      <TouchableOpacity onPress={() => openActionModal(item)} testID={`parent-actions-${item.id}`}>
        <Ionicons name="ellipsis-vertical" size={20} color="#999" />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  // Search result item for athletes
  const renderSearchAthleteItem = ({ item }: { item: any }) => (
    <TouchableOpacity 
      style={styles.searchResultCard}
      onPress={() => router.push(`/admin/athlete/${item.id}`)}
    >
      <View style={styles.searchResultIcon}>
        <Ionicons name="person" size={20} color="#9C27B0" />
      </View>
      <View style={styles.searchResultInfo}>
        <Text style={styles.searchResultName}>{item.full_name}</Text>
        <Text style={styles.searchResultType}>Atleta</Text>
        {item.team_name && (
          <Text style={styles.searchResultTeam}>Squadra: {item.team_name}</Text>
        )}
        {item.parent && (
          <View style={styles.searchResultParent}>
            <Ionicons name="people" size={12} color="#E91E63" />
            <Text style={styles.searchResultParentText}>Genitore: {item.parent.full_name}</Text>
          </View>
        )}
      </View>
      <Ionicons name="chevron-forward" size={20} color="#999" />
    </TouchableOpacity>
  );

  // Search result item for parents
  const renderSearchParentItem = ({ item }: { item: Parent }) => (
    <TouchableOpacity 
      style={styles.searchResultCard}
      onPress={() => openDetailModal(item)}
    >
      <View style={[styles.searchResultIcon, { backgroundColor: '#FCE4EC' }]}>
        <Ionicons name="people" size={20} color="#E91E63" />
      </View>
      <View style={styles.searchResultInfo}>
        <Text style={styles.searchResultName}>{item.full_name}</Text>
        <Text style={styles.searchResultType}>Genitore</Text>
        {item.athletes && item.athletes.length > 0 && (
          <Text style={styles.searchResultChildren}>
            Figli: {item.athletes.map(a => `${a.full_name}${a.team_name ? ` (${a.team_name})` : ''}`).join(', ')}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={20} color="#999" />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="chevron-back" size={24} color="#007AFF" /></View>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.replace('/admin')} data-testid="header-home-btn" style={{ marginLeft: 8 }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}><Ionicons name="home" size={20} color="#007AFF" /></View>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Genitori</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#666" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cerca: nome, telefono, atleta, titolo..."
          placeholderTextColor="#999"
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          testID="parents-search-input"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={20} color="#999" />
          </TouchableOpacity>
        )}
      </View>

      {/* 🆕 03/12/2026 — Interruttore: mostra anche genitori di stagioni passate */}
      {!isSearching && (
        <TouchableOpacity
          style={styles.pastToggle}
          onPress={() => setShowPastSeasons(v => !v)}
          testID="toggle-past-seasons"
        >
          <Ionicons
            name={showPastSeasons ? 'checkbox' : 'square-outline'}
            size={20}
            color={showPastSeasons ? '#1E3A8A' : '#9CA3AF'}
          />
          <Text style={styles.pastToggleText}>Mostra anche genitori di stagioni passate</Text>
        </TouchableOpacity>
      )}

      {/* 🆕 03/12/2026 — Filtro per Titolo di studio (solo in vista normale) */}
      {!isSearching && titoloChips.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.titoloFilterBar}
          contentContainerStyle={{ paddingHorizontal: 12, alignItems: 'center' }}
        >
          <TouchableOpacity
            style={[styles.titoloChip, !titoloFilter && styles.titoloChipActive]}
            onPress={() => setTitoloFilter('')}
            testID="titolo-chip-all"
          >
            <Text style={[styles.titoloChipText, !titoloFilter && styles.titoloChipTextActive]}>Tutti</Text>
          </TouchableOpacity>
          {titoloChips.map(t => {
            const active = titoloFilter === t;
            const hi = t === 'Diploma ISEF' || t === 'Laurea in Scienze Motorie';
            const n = parents.filter(p => (p.titolo_studio || '').trim() === t).length;
            const short = t === 'Laurea in Scienze Motorie' ? 'Scienze Motorie' : t === 'Diploma ISEF' ? 'ISEF' : t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.titoloChip, active && styles.titoloChipActive, hi && !active && styles.titoloChipHi]}
                onPress={() => setTitoloFilter(active ? '' : t)}
                testID={`titolo-chip-${t.replace(/\s+/g, '-').toLowerCase()}`}
              >
                <Text style={[styles.titoloChipText, active && styles.titoloChipTextActive]}>
                  {hi ? '⭐ ' : ''}{short} ({n})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {isSearching ? (
        /* Search Results View */
        <ScrollView style={styles.content}>
          {searchResults.parents.length > 0 && (
            <View style={styles.searchSection}>
              <Text style={styles.searchSectionTitle}>👨‍👩‍👧 Genitori trovati ({searchResults.parents.length})</Text>
              {searchResults.parents.map((item, index) => (
                <View key={item.id}>{renderSearchParentItem({ item })}</View>
              ))}
            </View>
          )}
          
          {searchResults.athletes.length > 0 && (
            <View style={styles.searchSection}>
              <Text style={styles.searchSectionTitle}>🏃 Atleti trovati ({searchResults.athletes.length})</Text>
              {searchResults.athletes.map((item, index) => (
                <View key={item.id}>{renderSearchAthleteItem({ item })}</View>
              ))}
            </View>
          )}
          
          {searchResults.parents.length === 0 && searchResults.athletes.length === 0 && (
            <View style={styles.noResults}>
              <Ionicons name="search" size={48} color="#ccc" />
              <Text style={styles.noResultsText}>Nessun risultato per "{searchQuery}"</Text>
            </View>
          )}
        </ScrollView>
      ) : (
        /* Normal List View */
        <ScrollView
          style={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {/* Pending Section */}
          {pendingParents.length > 0 && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>⏳ Richieste in attesa</Text>
                <View style={styles.pendingBadge}>
                  <Text style={styles.pendingBadgeText}>{pendingParents.length}</Text>
                </View>
              </View>
              {pendingParents.map((item) => (
                <View key={item.id}>{renderPendingItem({ item })}</View>
              ))}
            </View>
          )}

          {/* Approved Parents Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              ✅ Genitori approvati ({displayedParents.length}{titoloFilter ? ` / ${parents.length}` : ''})
            </Text>
            {displayedParents.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyText}>
                  {titoloFilter ? 'Nessun genitore con questo titolo di studio' : 'Nessun genitore approvato'}
                </Text>
              </View>
            ) : (
              displayedParents.map((item) => (
                <View key={item.id}>{renderParentItem({ item })}</View>
              ))
            )}
          </View>
        </ScrollView>
      )}

      {/* Detail Modal */}
      <Modal
        visible={detailModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setDetailModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.detailModalContent}>
            <View style={styles.detailHeader}>
              <Text style={styles.detailTitle}>👨‍👩‍👧 Dettaglio Genitore</Text>
              <TouchableOpacity onPress={() => setDetailModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            
            {selectedParent && (
              <ScrollView style={styles.detailBody}>
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Nome</Text>
                  <Text style={styles.detailValue}>{selectedParent.full_name}</Text>
                </View>
                
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Email</Text>
                  <Text style={styles.detailValue}>{selectedParent.email}</Text>
                </View>

                {selectedParent.fiscal_code && (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailLabel}>Codice Fiscale</Text>
                    <Text style={styles.detailValue}>{selectedParent.fiscal_code}</Text>
                  </View>
                )}

                {!!selectedParent.titolo_studio && (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailLabel}>Titolo di studio</Text>
                    <Text style={styles.detailValue}>
                      {selectedParent.titolo_studio}
                      {selectedParent.titolo_studio_dettaglio ? `: ${selectedParent.titolo_studio_dettaglio}` : ''}
                    </Text>
                  </View>
                )}
                
                {/* Phone and WhatsApp */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Telefono</Text>
                  {selectedParent.phone ? (
                    <View style={styles.phoneRow}>
                      <Text style={styles.detailValue}>{selectedParent.phone}</Text>
                      <TouchableOpacity
                        style={styles.whatsappBtn}
                        onPress={() => {
                          const phone = selectedParent.phone!.replace(/\D/g, '');
                          const phoneWithCountry = phone.startsWith('39') ? phone : `39${phone}`;
                          Linking.openURL(`https://wa.me/${phoneWithCountry}`);
                        }}
                      >
                        <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                        <Text style={styles.whatsappBtnText}>WhatsApp</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={styles.noPhoneText}>Non disponibile</Text>
                  )}
                </View>
                
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Stato</Text>
                  <View style={styles.statusRow}>
                    <View style={[styles.statusDotLarge, { backgroundColor: getStatusColor(selectedParent.status) }]} />
                    <Text style={[styles.detailValue, { color: getStatusColor(selectedParent.status) }]}>
                      {getStatusLabel(selectedParent.status)}
                    </Text>
                  </View>
                </View>
                
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>👶 Figli Registrati ({selectedParent.athletes?.length || 0})</Text>
                  {selectedParent.athletes && selectedParent.athletes.length > 0 ? (
                    selectedParent.athletes.map((athlete, idx) => (
                      <TouchableOpacity 
                        key={idx} 
                        style={styles.athleteCard}
                        onPress={() => {
                          setDetailModalVisible(false);
                          router.push(`/admin/athlete/${athlete.id}`);
                        }}
                      >
                        <View style={styles.athleteIcon}>
                          <Ionicons name="person" size={20} color="#9C27B0" />
                        </View>
                        <View style={styles.athleteInfo}>
                          <Text style={styles.athleteCardName}>{athlete.full_name}</Text>
                          {athlete.team_name && (
                            <Text style={styles.athleteTeam}>{athlete.team_name}</Text>
                          )}
                        </View>
                        <View style={[styles.athleteStatus, { backgroundColor: getStatusColor(athlete.status) }]}>
                          <Text style={styles.athleteStatusText}>{getStatusLabel(athlete.status)}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color="#999" />
                      </TouchableOpacity>
                    ))
                  ) : (
                    <Text style={styles.noAthletesText}>Nessun atleta registrato</Text>
                  )}
                </View>
              </ScrollView>
            )}
            
            <TouchableOpacity
              style={{ backgroundColor: '#EDE7F6', borderRadius: 10, padding: 14, marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#CE93D8' }}
              onPress={() => {
                setDetailModalVisible(false);
                setNewPassword('');
                setResetPwModalVisible(true);
              }}
              data-testid="reset-password-detail-btn"
            >
              <Ionicons name="key" size={18} color="#7B1FA2" />
              <Text style={{ fontSize: 14, fontWeight: '600', color: '#7B1FA2' }}>Reset Password Accesso</Text>
            </TouchableOpacity>
            
            {/* Reset Password Dati per ogni figlio minore */}
            {selectedParent?.athletes && selectedParent.athletes.length > 0 && (
              <TouchableOpacity
                style={{ backgroundColor: '#FFF3E0', borderRadius: 10, padding: 14, marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#FFB74D' }}
                onPress={async () => {
                  if (!selectedParent) return;
                  const parentId = selectedParent.id;
                  try {
                    // Reset data password for each minor child of this parent
                    let resetCount = 0;
                    for (const ath of selectedParent.athletes || []) {
                      // Determine if primary or second parent
                      const parentType = ath.parent_id === parentId ? 'primary' : 'second';
                      try {
                        await api.patch(`/athletes/${ath.id}/reset-data-password`, { parent_type: parentType });
                        resetCount++;
                      } catch (e) { /* skip if no password set */ }
                    }
                    showAlert('Successo', `Password dati resettata per ${resetCount} atleti. Il genitore dovrà impostarne una nuova al prossimo accesso.`);
                  } catch (error: any) {
                    showAlert('Errore', error.response?.data?.detail || 'Errore durante il reset');
                  }
                }}
                data-testid="reset-data-password-btn"
              >
                <Ionicons name="lock-open" size={18} color="#E65100" />
                <Text style={{ fontSize: 14, fontWeight: '600', color: '#E65100' }}>Reset Password Dati (sensibili)</Text>
              </TouchableOpacity>
            )}
            
            <TouchableOpacity
              style={{ backgroundColor: '#FFEBEE', borderRadius: 10, padding: 14, marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#EF9A9A' }}
              onPress={() => {
                if (!selectedParent) return;
                const p = selectedParent;
                setDetailModalVisible(false);
                handleDelete(p);
              }}
              testID="delete-parent-detail-btn"
            >
              <Ionicons name="trash" size={18} color="#C62828" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62828' }}>Elimina genitore</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeDetailBtn}
              onPress={() => setDetailModalVisible(false)}
            >
              <Text style={styles.closeDetailBtnText}>Chiudi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Action Modal */}
      <Modal
        visible={actionModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setActionModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{selectedParent?.full_name}</Text>
            <Text style={styles.modalSubtitle}>{selectedParent?.email}</Text>
            
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: '#007AFF' }]}
              onPress={() => {
                setActionModalVisible(false);
                openDetailModal(selectedParent!);
              }}
            >
              <Ionicons name="eye" size={20} color="#fff" />
              <Text style={styles.modalBtnText}>Visualizza Dettagli</Text>
            </TouchableOpacity>
            
            {selectedParent?.status === 'approved' && (
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#FF9500' }]}
                onPress={() => selectedParent && handleSuspend(selectedParent)}
              >
                <Ionicons name="pause-circle" size={20} color="#fff" />
                <Text style={styles.modalBtnText}>Sospendi</Text>
              </TouchableOpacity>
            )}
            
            {selectedParent?.status === 'suspended' && (
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#34C759' }]}
                onPress={() => selectedParent && handleApprove(selectedParent)}
              >
                <Ionicons name="checkmark-circle" size={20} color="#fff" />
                <Text style={styles.modalBtnText}>Riattiva</Text>
              </TouchableOpacity>
            )}
            
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: '#FF3B30' }]}
              onPress={() => selectedParent && handleDelete(selectedParent)}
            >
              <Ionicons name="trash" size={20} color="#fff" />
              <Text style={styles.modalBtnText}>Elimina</Text>
            </TouchableOpacity>

            {/* 🆕 Promozione Genitore → Dirigente (con accettazione dell'interessato) */}
            {selectedParent?.linked_dirigente_user_id ? (
              <View style={[styles.modalBtn, { backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: '#2E7D32' }]}>
                <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
                <Text style={[styles.modalBtnText, { color: '#2E7D32' }]}>Già Dirigente</Text>
              </View>
            ) : selectedParent?.pending_dirigente_user_id ? (
              <View style={[styles.modalBtn, { backgroundColor: '#FFF3E0', borderWidth: 1, borderColor: '#E65100' }]}>
                <Ionicons name="hourglass" size={20} color="#E65100" />
                <Text style={[styles.modalBtnText, { color: '#E65100' }]}>In attesa di accettazione</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#00838F' }]}
                onPress={() => selectedParent && handlePromoteToDirigente(selectedParent)}
                testID="promote-to-dirigente-btn"
              >
                <Ionicons name="briefcase" size={20} color="#fff" />
                <Text style={styles.modalBtnText}>Promuovi a Dirigente</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: '#9C27B0' }]}
              onPress={() => {
                setActionModalVisible(false);
                setNewPassword('');
                setResetPwModalVisible(true);
              }}
              data-testid="reset-password-parent-btn"
            >
              <Ionicons name="key" size={20} color="#fff" />
              <Text style={styles.modalBtnText}>Reset Password</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setActionModalVisible(false)}
            >
              <Text style={styles.cancelBtnText}>Annulla</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        visible={resetPwModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setResetPwModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Reset Password</Text>
            <Text style={styles.modalSubtitle}>{selectedParent?.full_name} ({selectedParent?.email})</Text>
            
            <TextInput
              style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, fontSize: 15, marginTop: 16, marginBottom: 8, backgroundColor: '#f9f9f9' }}
              placeholder="Nuova password (min 6 caratteri)"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={false}
              autoCapitalize="none"
              data-testid="reset-password-input"
            />
            
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: '#9C27B0', opacity: newPassword.length < 6 ? 0.5 : 1 }]}
              onPress={handleResetPassword}
              disabled={newPassword.length < 6}
            >
              <Ionicons name="key" size={20} color="#fff" />
              <Text style={styles.modalBtnText}>Conferma Reset</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => { setResetPwModalVisible(false); setNewPassword(''); }}
            >
              <Text style={styles.cancelBtnText}>Annulla</Text>
            </TouchableOpacity>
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
    backgroundColor: '#E91E63',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    margin: 16,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  searchIcon: {
    marginRight: 8,
  },
  titoloFilterBar: {
    maxHeight: 48,
    marginBottom: 8,
  },
  pastToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  pastToggleText: { fontSize: 13, color: '#374151', fontWeight: '600', marginLeft: 8 },
  titoloChip: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#fff',
    borderRadius: 18,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginRight: 8,
  },
  titoloChipActive: { backgroundColor: '#1E3A8A', borderColor: '#1E3A8A' },
  titoloChipHi: { borderColor: '#2E7D32', backgroundColor: '#E8F5E9' },
  titoloChipText: { fontSize: 13, color: '#374151', fontWeight: '600' },
  titoloChipTextActive: { color: '#fff' },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  pendingBadge: {
    backgroundColor: '#FF9500',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  pendingBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  pendingCard: {
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
  },
  pendingInfo: {
    flex: 1,
  },
  pendingName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  pendingEmail: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  pendingRole: {
    fontSize: 12,
    color: '#FF9500',
    marginTop: 4,
    fontStyle: 'italic',
  },
  athletesList: {
    marginTop: 8,
    backgroundColor: '#fff',
    padding: 8,
    borderRadius: 8,
  },
  athletesLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  athleteName: {
    fontSize: 13,
    color: '#666',
    marginLeft: 8,
  },
  pendingActions: {
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  approveBtn: {
    backgroundColor: '#34C759',
  },
  rejectBtn: {
    backgroundColor: '#FF3B30',
  },
  userCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  userAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FCE4EC',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  userEmail: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  inlineAthletes: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  inlineAthletesText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 4,
    flex: 1,
  },
  userMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  athletesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f0f0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 8,
  },
  athletesText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 4,
  },
  statusText: {
    fontSize: 12,
    color: '#666',
  },
  // Search styles
  searchSection: {
    marginBottom: 20,
  },
  searchSectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
  },
  searchResultCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchResultIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3E5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  searchResultInfo: {
    flex: 1,
  },
  searchResultName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  searchResultType: {
    fontSize: 12,
    color: '#999',
  },
  searchResultTeam: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  searchResultParent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  searchResultParentText: {
    fontSize: 12,
    color: '#E91E63',
    marginLeft: 4,
  },
  searchResultChildren: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  noResults: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  noResultsText: {
    fontSize: 14,
    color: '#999',
    marginTop: 12,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  emptyText: {
    color: '#999',
  },
  // Detail Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  detailModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  detailBody: {
    padding: 20,
  },
  detailSection: {
    marginBottom: 16,
  },
  detailLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 16,
    color: '#333',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDotLarge: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  athleteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f9f9f9',
    padding: 12,
    borderRadius: 10,
    marginTop: 8,
  },
  athleteIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3E5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  athleteInfo: {
    flex: 1,
  },
  athleteCardName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  athleteTeam: {
    fontSize: 12,
    color: '#666',
  },
  athleteStatus: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    marginRight: 8,
  },
  athleteStatusText: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '600',
  },
  noAthletesText: {
    color: '#999',
    fontStyle: 'italic',
    marginTop: 8,
  },
  closeDetailBtn: {
    backgroundColor: '#E91E63',
    margin: 20,
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  closeDetailBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Action Modal
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
  },
  modalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  modalBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  cancelBtn: {
    alignItems: 'center',
    padding: 14,
  },
  cancelBtnText: {
    color: '#666',
    fontSize: 16,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#25D366',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  whatsappBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  noPhoneText: {
    fontSize: 16,
    color: '#999',
    fontStyle: 'italic',
  },
});
