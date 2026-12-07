// 🆕 03/12/2026 — Campo "Titolo di studio" per genitori e atleti maggiorenni.
// Menù a voci fisse; su "Altra laurea"/"Altro" compare un campo per specificare.
// Le voci utili alla società (ISEF / Scienze Motorie) sono evidenziate con ⭐.
import React from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet } from 'react-native';

export const TITOLO_OPTIONS = [
  'Licenza media',
  'Diploma superiore',
  'Diploma ISEF',
  'Laurea in Scienze Motorie',
  'Altra laurea',
  'Altro',
];
export const TITOLO_NEEDS_DETAIL = ['Altra laurea', 'Altro'];
export const TITOLO_HIGHLIGHT = ['Diploma ISEF', 'Laurea in Scienze Motorie'];

type Props = {
  value?: string;
  detail?: string;
  editing: boolean;
  onChange: (value: string, detail: string) => void;
};

export default function TitoloStudioField({ value, detail, editing, onChange }: Props) {
  const needsDetail = !!value && TITOLO_NEEDS_DETAIL.includes(value);

  if (!editing) {
    let display = value || '-';
    if (needsDetail && detail) display = `${value}: ${detail}`;
    return (
      <View style={styles.container}>
        <Text style={styles.label}>Titolo di studio</Text>
        <Text style={styles.value} testID="titolo-studio-value">{display}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Titolo di studio</Text>
      <View style={styles.chips}>
        {TITOLO_OPTIONS.map((opt) => {
          const selected = value === opt;
          const hi = TITOLO_HIGHLIGHT.includes(opt);
          return (
            <TouchableOpacity
              key={opt}
              testID={`titolo-chip-${opt.replace(/\s+/g, '-').toLowerCase()}`}
              style={[styles.chip, selected && styles.chipSelected, hi && !selected && styles.chipHi]}
              onPress={() => onChange(opt, TITOLO_NEEDS_DETAIL.includes(opt) ? (detail || '') : '')}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {hi ? '⭐ ' : ''}{opt}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {needsDetail && (
        <TextInput
          testID="titolo-dettaglio-input"
          style={styles.input}
          value={detail || ''}
          onChangeText={(t) => onChange(value as string, t)}
          placeholder="Specifica (es. Giurisprudenza, Economia...)"
          placeholderTextColor="#999"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 16 },
  label: { fontSize: 13, color: '#6B7280', fontWeight: '600', marginBottom: 8 },
  value: { fontSize: 15, color: '#111827' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 22,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 16,
    backgroundColor: '#F9FAFB',
    marginRight: 8,
    marginBottom: 8,
  },
  chipSelected: { backgroundColor: '#1E3A8A', borderColor: '#1E3A8A' },
  chipHi: { borderColor: '#2E7D32', backgroundColor: '#E8F5E9' },
  chipText: { fontSize: 13, color: '#374151', fontWeight: '600' },
  chipTextSelected: { color: '#fff' },
  input: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#111827',
    backgroundColor: '#fff',
  },
});
