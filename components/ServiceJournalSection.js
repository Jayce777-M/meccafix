
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';

import { colors } from '../theme';
import {
  getServiceEntriesForVehicle,
  saveServiceEntry,
  updateServiceEntry,
  deleteServiceEntry,
} from '../services/serviceJournal';

const SERVICE_CATEGORIES = ['Oil Change', 'Brakes', 'Tires', 'Repairs', 'Other'];
const FILTER_CATEGORIES = ['All', ...SERVICE_CATEGORIES];

const getEntryCategory = entry => {
  if (entry.category && SERVICE_CATEGORIES.includes(entry.category)) return entry.category;

  // Keep older entries filterable even if they were saved before categories existed.
  const name = String(entry.serviceName || '').toLowerCase();
  if (/oil|filter|fluid/.test(name)) return 'Oil Change';
  if (/brake|rotor|caliper|pad/.test(name)) return 'Brakes';
  if (/tire|tyre|wheel|alignment|rotation/.test(name)) return 'Tires';
  if (/repair|engine|battery|alternator|transmission|belt|hose|suspension/.test(name)) return 'Repairs';
  return 'Other';
};

const EMPTY_FORM = {
  serviceName: '',
  category: 'Other',
  serviceDate: new Date().toISOString().slice(0, 10),
  mileage: '',
  parts: '',
  partsCost: '',
  laborCost: '',
  shopName: '',
  notes: '',
};

const formatMoney = value => {
  const amount = Number(value || 0);
  return amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatDate = value => {
  if (!value) return 'Date unavailable';

  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export default function ServiceJournalSection({ vehicleId, vehicle, onEntriesChanged }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const loadEntries = useCallback(async () => {
    try {
      const data = await getServiceEntriesForVehicle(vehicleId);
      const normalizedEntries = Array.isArray(data) ? data : [];
      setEntries(normalizedEntries);
      if (typeof onEntriesChanged === 'function') {
        onEntriesChanged(normalizedEntries);
      }
    } catch (error) {
      console.error('Service journal loading error:', error);
      Alert.alert('Unable to load', 'Could not load service history.');
    } finally {
      setLoading(false);
    }
  }, [vehicleId, onEntriesChanged]);

  useFocusEffect(
    useCallback(() => {
      loadEntries();
    }, [loadEntries])
  );

  const updateField = (field, value) => {
    setForm(previous => ({
      ...previous,
      [field]: value,
    }));
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalVisible(true);
  };

  const openEdit = entry => {
    setEditingId(entry.id);

    setForm({
      serviceName: entry.serviceName || '',
      category: getEntryCategory(entry),
      serviceDate: entry.serviceDate || '',
      mileage: entry.mileage !== null && entry.mileage !== undefined
        ? String(entry.mileage)
        : '',
      parts: entry.parts || '',
      partsCost: String(entry.partsCost ?? ''),
      laborCost: String(entry.laborCost ?? ''),
      shopName: entry.shopName || '',
      notes: entry.notes || '',
    });

    setModalVisible(true);
  };

  const closeModal = () => {
    if (saving) return;

    setModalVisible(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleSave = async () => {
    if (!form.serviceName.trim()) {
      Alert.alert('Service required', 'Enter the service or repair performed.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.serviceDate.trim())) {
      Alert.alert('Invalid date', 'Enter the date in YYYY-MM-DD format.');
      return;
    }

    const parsedDate = new Date(`${form.serviceDate.trim()}T12:00:00`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== form.serviceDate.trim()
    ) {
      Alert.alert('Invalid date', 'Please enter a valid service date.');
      return;
    }

    const numericFields = [
      ['mileage', 'Mileage'],
      ['partsCost', 'Parts cost'],
      ['laborCost', 'Labour cost'],
    ];

    for (const [field, label] of numericFields) {
      const value = form[field].trim();

      if (
        value &&
        (!Number.isFinite(Number(value)) || Number(value) < 0)
      ) {
        Alert.alert('Invalid value', `${label} must be a valid positive number.`);
        return;
      }
    }

    const entry = {
      vehicleId,
      serviceName: form.serviceName.trim(),
      category: form.category,
      serviceDate: form.serviceDate.trim(),
      mileage: form.mileage.trim() ? Number(form.mileage) : null,
      parts: form.parts.trim(),
      partsCost: form.partsCost.trim() ? Number(form.partsCost) : 0,
      laborCost: form.laborCost.trim() ? Number(form.laborCost) : 0,
      shopName: form.shopName.trim(),
      notes: form.notes.trim(),
    };

    try {
      setSaving(true);

      if (editingId) {
        await updateServiceEntry(editingId, entry);
      } else {
        await saveServiceEntry(entry);
      }

      setModalVisible(false);
      setEditingId(null);
      setForm(EMPTY_FORM);

      await loadEntries();
    } catch (error) {
      console.error('Service journal save error:', error);
      Alert.alert('Could not save', 'Your service entry could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = entry => {
    Alert.alert(
      'Delete service entry?',
      `Delete "${entry.serviceName}" from your service history?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteServiceEntry(entry.id);
              await loadEntries();
            } catch (error) {
              console.error('Service journal delete error:', error);
              Alert.alert('Could not delete', 'Please try again.');
            }
          },
        },
      ]
    );
  };

  const filteredEntries = selectedCategory === 'All'
    ? entries
    : entries.filter(entry => getEntryCategory(entry) === selectedCategory);

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentYear = String(now.getFullYear());

  const costSummary = entries.reduce((summary, entry) => {
    const parts = Number(entry.partsCost || 0);
    const labor = Number(entry.laborCost || 0);
    const total = parts + labor;
    const serviceDate = String(entry.serviceDate || '');

    summary.total += total;
    summary.parts += parts;
    summary.labor += labor;

    if (serviceDate.startsWith(currentMonth)) {
      summary.month += total;
    }

    if (serviceDate.startsWith(currentYear)) {
      summary.year += total;
    }

    return summary;
  }, { total: 0, parts: 0, labor: 0, month: 0, year: 0 });


  const handleExportPDF = async () => {
    if (entries.length === 0) {
      Alert.alert('No service history', 'Add a service entry before exporting a PDF.');
      return;
    }

    const escapeHtml = value =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const vehicleName = [
      vehicle?.year,
      vehicle?.make,
      vehicle?.model,
    ].filter(Boolean).join(' ') || vehicle?.nickname || 'Vehicle';

    const vehicleMileage =
      vehicle?.mileage !== undefined &&
      vehicle?.mileage !== null &&
      vehicle?.mileage !== ''
        ? `${Number(vehicle.mileage).toLocaleString()} mi`
        : 'Not provided';

    const rows = entries.map(entry => {
      const total = Number(entry.partsCost || 0) + Number(entry.laborCost || 0);
      return `
        <tr>
          <td>${escapeHtml(formatDate(entry.serviceDate))}</td>
          <td>${escapeHtml(entry.serviceName || 'Service')}</td>
          <td>${escapeHtml(getEntryCategory(entry))}</td>
          <td>${entry.mileage !== null && entry.mileage !== undefined
            ? `${Number(entry.mileage).toLocaleString()} mi`
            : '—'}</td>
          <td>${escapeHtml(entry.shopName || '—')}</td>
          <td>${escapeHtml(entry.parts || '—')}</td>
          <td class="money">$${formatMoney(entry.partsCost)}</td>
          <td class="money">$${formatMoney(entry.laborCost)}</td>
          <td class="money">$${formatMoney(total)}</td>
        </tr>
        ${entry.notes ? `<tr class="notes-row"><td colspan="9"><strong>Notes:</strong> ${escapeHtml(entry.notes)}</td></tr>` : ''}
      `;
    }).join('');

    const generatedDate = new Date().toLocaleDateString([], {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    const htmlDocument = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>
          * { box-sizing: border-box; }
          body { font-family: Arial, sans-serif; color: #1b2733; padding: 24px; font-size: 10px; }
          h1 { color: #153b58; font-size: 22px; margin: 0 0 5px; }
          .subtitle { color: #607487; margin-bottom: 22px; }
          h2 { color: #153b58; font-size: 13px; margin: 22px 0 8px; }
          .vehicle { border: 1px solid #d6e0e8; border-radius: 8px; padding: 12px; line-height: 1.7; }
          .summary { display: flex; gap: 10px; margin-top: 10px; }
          .metric { flex: 1; background: #edf4f8; border-radius: 7px; padding: 10px; }
          .metric span { display: block; color: #607487; font-size: 9px; }
          .metric strong { display: block; color: #153b58; font-size: 14px; margin-top: 5px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background: #153b58; color: white; text-align: left; padding: 7px 5px; font-size: 8px; }
          td { border-bottom: 1px solid #dce4ea; padding: 7px 5px; vertical-align: top; }
          .money { text-align: right; white-space: nowrap; }
          .notes-row td { background: #f7f9fb; color: #526577; padding-top: 4px; }
          .footer { margin-top: 20px; color: #718292; font-size: 8px; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <h1>MeccaFix Service History</h1>
        <div class="subtitle">Generated ${escapeHtml(generatedDate)}</div>
        <h2>Vehicle information</h2>
        <div class="vehicle">
          <strong>${escapeHtml(vehicleName)}</strong><br />
          Nickname: ${escapeHtml(vehicle?.nickname || 'Not provided')}<br />
          Current mileage: ${escapeHtml(vehicleMileage)}
        </div>
        <h2>Maintenance spending summary</h2>
        <div class="summary">
          <div class="metric"><span>Lifetime total</span><strong>$${formatMoney(costSummary.total)}</strong></div>
          <div class="metric"><span>Parts</span><strong>$${formatMoney(costSummary.parts)}</strong></div>
          <div class="metric"><span>Labour</span><strong>$${formatMoney(costSummary.labor)}</strong></div>
        </div>
        <h2>Service records (${entries.length})</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th><th>Service</th><th>Category</th><th>Mileage</th>
              <th>Shop</th><th>Parts / materials</th><th>Parts cost</th><th>Labour</th><th>Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="footer">This report is based on service records entered by the vehicle owner in MeccaFix.</div>
      </body>
      </html>
    `;

    try {
      await Print.printAsync({ html: htmlDocument });
    } catch (error) {
      console.error('Service history PDF export error:', error);
      Alert.alert('Export unavailable', 'MeccaFix could not open the PDF print screen. Please try again.');
    }
  };

  const renderEntry = entry => {
    const total = Number(entry.partsCost || 0) +
      Number(entry.laborCost || 0);

    return (
      <View key={entry.id} style={styles.entryCard}>
        <View style={styles.entryHeader}>
          <View style={styles.entryIcon}>
            <Ionicons
              name="construct-outline"
              size={22}
              color={colors.primary}
            />
          </View>

          <View style={styles.entryHeading}>
            <Text style={styles.entryTitle}>{entry.serviceName}</Text>
            <Text style={styles.entryDate}>
              {formatDate(entry.serviceDate)}
            </Text>
            <Text style={styles.categoryBadge}>{getEntryCategory(entry)}</Text>
          </View>
        </View>

        {entry.mileage !== null && entry.mileage !== undefined ? (
          <Text style={styles.detailText}>
            <Ionicons name="speedometer-outline" size={13} />
            {'  '}{Number(entry.mileage).toLocaleString()} mi
          </Text>
        ) : null}

        {entry.shopName ? (
          <Text style={styles.detailText}>
            <Ionicons name="business-outline" size={13} />
            {'  '}{entry.shopName}
          </Text>
        ) : null}

        {entry.parts ? (
          <View style={styles.detailBlock}>
            <Text style={styles.detailLabel}>Parts and materials</Text>
            <Text style={styles.detailText}>{entry.parts}</Text>
          </View>
        ) : null}

        <View style={styles.costContainer}>
          <View style={styles.costItem}>
            <Text style={styles.costLabel}>Parts</Text>
            <Text style={styles.costValue}>
              ${formatMoney(entry.partsCost)}
            </Text>
          </View>

          <View style={styles.costItem}>
            <Text style={styles.costLabel}>Labour</Text>
            <Text style={styles.costValue}>
              ${formatMoney(entry.laborCost)}
            </Text>
          </View>

          <View style={styles.costItem}>
            <Text style={styles.costLabel}>Total</Text>
            <Text style={styles.totalValue}>
              ${formatMoney(total)}
            </Text>
          </View>
        </View>

        {entry.notes ? (
          <View style={styles.detailBlock}>
            <Text style={styles.detailLabel}>Notes</Text>
            <Text style={styles.notesText}>{entry.notes}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => openEdit(entry)}
          >
            <Ionicons name="create-outline" size={17} color={colors.primary} />
            <Text style={styles.editText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => confirmDelete(entry)}
          >
            <Ionicons name="trash-outline" size={17} color="#FF8888" />
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.titleContainer}>
          <Ionicons name="book-outline" size={21} color={colors.primary} />
          <Text style={styles.sectionTitle}>Service Journal</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.exportButton}
            onPress={handleExportPDF}
            disabled={loading || entries.length === 0}
            accessibilityLabel="Export service history as PDF"
          >
            <Ionicons name="document-text-outline" size={17} color="#FFFFFF" />
            <Text style={styles.addButtonText}>PDF</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addButton} onPress={openAdd}>
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.addButtonText}>Add entry</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.subtitle}>
        Keep track of repairs, parts, service costs and completed work.
      </Text>

      {!loading && entries.length > 0 ? (
        <View style={styles.costSummaryCard}>
          <View style={styles.costSummaryHeader}>
            <View>
              <Text style={styles.costSummaryTitle}>Maintenance spending</Text>
              <Text style={styles.costSummarySubtitle}>Based on recorded service entries</Text>
            </View>
            <Ionicons name="wallet-outline" size={22} color={colors.primary} />
          </View>

          <View style={styles.costSummaryGrid}>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryLabel}>Lifetime total</Text>
              <Text style={styles.summaryValue}>${formatMoney(costSummary.total)}</Text>
            </View>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryLabel}>This month</Text>
              <Text style={styles.summaryValue}>${formatMoney(costSummary.month)}</Text>
            </View>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryLabel}>This year</Text>
              <Text style={styles.summaryValue}>${formatMoney(costSummary.year)}</Text>
            </View>
          </View>

          <View style={styles.costBreakdown}>
            <View style={styles.breakdownItem}>
              <Text style={styles.breakdownLabel}>Parts</Text>
              <Text style={styles.breakdownValue}>${formatMoney(costSummary.parts)}</Text>
            </View>
            <View style={styles.breakdownDivider} />
            <View style={styles.breakdownItem}>
              <Text style={styles.breakdownLabel}>Labour</Text>
              <Text style={styles.breakdownValue}>${formatMoney(costSummary.labor)}</Text>
            </View>
          </View>
        </View>
      ) : null}

      {!loading && entries.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_CATEGORIES.map(category => {
            const active = selectedCategory === category;
            return (
              <TouchableOpacity
                key={category}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedCategory(category)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {category}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {loading ? (
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.loader}
        />
      ) : entries.length > 0 ? (
        filteredEntries.length > 0 ? (
          filteredEntries.map(renderEntry)
        ) : (
          <View style={styles.filteredEmptyCard}>
            <Text style={styles.filteredEmptyText}>No {selectedCategory.toLowerCase()} entries yet.</Text>
          </View>
        )
      ) : (
        <View style={styles.emptyCard}>
          <Ionicons
            name="document-text-outline"
            size={35}
            color={colors.primary}
          />
          <Text style={styles.emptyTitle}>No service history yet</Text>
          <Text style={styles.emptyDescription}>
            Record your first repair or maintenance job to build this vehicle's
            service history.
          </Text>
          <TouchableOpacity style={styles.emptyButton} onPress={openAdd}>
            <Text style={styles.emptyButtonText}>Add first service entry</Text>
          </TouchableOpacity>
        </View>
      )}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Edit service entry' : 'New service entry'}
              </Text>

              <TouchableOpacity onPress={closeModal} disabled={saving}>
                <Ionicons
                  name="close-circle-outline"
                  size={27}
                  color="#C2D4E5"
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.inputLabel}>Service or repair performed *</Text>
              <TextInput
                style={styles.input}
                value={form.serviceName}
                onChangeText={value => updateField('serviceName', value)}
                placeholder="e.g. Brake pad replacement"
                placeholderTextColor="#8298AA"
              />

              <Text style={styles.inputLabel}>Category *</Text>
              <View style={styles.categoryOptions}>
                {SERVICE_CATEGORIES.map(category => {
                  const active = form.category === category;
                  return (
                    <TouchableOpacity
                      key={category}
                      style={[styles.categoryOption, active && styles.categoryOptionActive]}
                      onPress={() => updateField('category', category)}
                    >
                      <Text style={[styles.categoryOptionText, active && styles.categoryOptionTextActive]}>
                        {category}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Service date (YYYY-MM-DD) *</Text>
              <TextInput
                style={styles.input}
                value={form.serviceDate}
                onChangeText={value => updateField('serviceDate', value)}
                placeholder="2026-12-25"
                placeholderTextColor="#8298AA"
              />

              <Text style={styles.inputLabel}>Vehicle mileage</Text>
              <TextInput
                style={styles.input}
                value={form.mileage}
                onChangeText={value => updateField('mileage', value)}
                placeholder="e.g. 85000"
                placeholderTextColor="#8298AA"
                keyboardType="numeric"
              />

              <Text style={styles.inputLabel}>Parts replaced or materials used</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={form.parts}
                onChangeText={value => updateField('parts', value)}
                placeholder="List parts and quantities..."
                placeholderTextColor="#8298AA"
                multiline
              />

              <Text style={styles.inputLabel}>Parts cost ($)</Text>
              <TextInput
                style={styles.input}
                value={form.partsCost}
                onChangeText={value => updateField('partsCost', value)}
                placeholder="0.00"
                placeholderTextColor="#8298AA"
                keyboardType="decimal-pad"
              />

              <Text style={styles.inputLabel}>Labour cost ($)</Text>
              <TextInput
                style={styles.input}
                value={form.laborCost}
                onChangeText={value => updateField('laborCost', value)}
                placeholder="0.00"
                placeholderTextColor="#8298AA"
                keyboardType="decimal-pad"
              />

              <Text style={styles.inputLabel}>Mechanic or repair shop</Text>
              <TextInput
                style={styles.input}
                value={form.shopName}
                onChangeText={value => updateField('shopName', value)}
                placeholder="Shop or mechanic name"
                placeholderTextColor="#8298AA"
              />

              <Text style={styles.inputLabel}>Additional notes</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={form.notes}
                onChangeText={value => updateField('notes', value)}
                placeholder="Describe the work completed..."
                placeholderTextColor="#8298AA"
                multiline
                textAlignVertical="top"
              />

              <TouchableOpacity
                style={[styles.saveButton, saving && styles.disabledButton]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>
                    {editingId ? 'Save changes' : 'Save service entry'}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={closeModal}
                disabled={saving}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 25,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: '#AFC2D5',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 7,
    marginBottom: 13,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#36536D',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  loader: {
    marginVertical: 25,
  },
  costSummaryCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 14,
    marginBottom: 14,
    gap: 12,
  },
  costSummaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  costSummaryTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  costSummarySubtitle: {
    color: '#AFC2D5',
    fontSize: 10,
    marginTop: 3,
  },
  costSummaryGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryMetric: {
    flex: 1,
    backgroundColor: '#14283A',
    borderRadius: 10,
    padding: 10,
    minWidth: 0,
  },
  summaryLabel: {
    color: '#AFC2D5',
    fontSize: 9,
    fontWeight: '600',
  },
  summaryValue: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 5,
  },
  costBreakdown: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#36536D',
    paddingTop: 10,
  },
  breakdownItem: {
    flex: 1,
    gap: 4,
  },
  breakdownLabel: {
    color: '#AFC2D5',
    fontSize: 10,
  },
  breakdownValue: {
    color: '#91D6B0',
    fontSize: 12,
    fontWeight: '700',
  },
  breakdownDivider: {
    width: 1,
    backgroundColor: '#36536D',
    marginHorizontal: 12,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 12,
  },
  filterChip: {
    borderWidth: 1,
    borderColor: '#45617A',
    backgroundColor: '#1B3045',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    color: '#C2D4E5',
    fontSize: 11,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  categoryBadge: {
    color: '#91D6B0',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 5,
  },
  filteredEmptyCard: {
    backgroundColor: '#1B3045',
    borderRadius: 12,
    padding: 15,
    marginBottom: 11,
  },
  filteredEmptyText: {
    color: '#AFC2D5',
    fontSize: 12,
    textAlign: 'center',
  },
  entryCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 14,
    marginBottom: 11,
    gap: 9,
  },
  entryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 3,
  },
  entryIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#294967',
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryHeading: {
    flex: 1,
  },
  entryTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  entryDate: {
    color: '#AFC2D5',
    fontSize: 11,
    marginTop: 4,
  },
  detailText: {
    color: '#C2D4E5',
    fontSize: 11,
    lineHeight: 17,
  },
  detailBlock: {
    gap: 4,
  },
  detailLabel: {
    color: '#8FB9D8',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  notesText: {
    color: '#C2D4E5',
    fontSize: 11,
    lineHeight: 17,
  },
  costContainer: {
    flexDirection: 'row',
    backgroundColor: '#14283A',
    borderRadius: 10,
    padding: 11,
    gap: 8,
  },
  costItem: {
    flex: 1,
  },
  costLabel: {
    color: '#AFC2D5',
    fontSize: 10,
  },
  costValue: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  totalValue: {
    color: '#91D6B0',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 20,
    borderTopWidth: 1,
    borderTopColor: '#36536D',
    paddingTop: 10,
    marginTop: 2,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  editText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  deleteText: {
    color: '#FF8888',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 22,
    alignItems: 'center',
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptyDescription: {
    color: '#C2D4E5',
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 7,
  },
  emptyButton: {
    backgroundColor: colors.primary,
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#14283A',
    borderTopLeftRadius: 23,
    borderTopRightRadius: 23,
    borderWidth: 1,
    borderColor: '#36536D',
    padding: 20,
    paddingBottom: 30,
    maxHeight: '92%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  inputLabel: {
    color: '#D7E8F7',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
    marginTop: 14,
  },
  categoryOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryOption: {
    borderWidth: 1,
    borderColor: '#45617A',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: '#1B3045',
  },
  categoryOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryOptionText: {
    color: '#C2D4E5',
    fontSize: 11,
    fontWeight: '600',
  },
  categoryOptionTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#45617A',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 13,
  },
  multiline: {
    minHeight: 75,
    textAlignVertical: 'top',
  },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: 11,
    padding: 14,
    alignItems: 'center',
    marginTop: 22,
  },
  disabledButton: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  cancelButton: {
    padding: 13,
    alignItems: 'center',
  },
  cancelText: {
    color: '#C2D4E5',
    fontSize: 12,
    fontWeight: '600',
  },
});
