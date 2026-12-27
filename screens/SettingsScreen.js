
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getUserScopedStorageKey } from '../services/userStorage';
import { deleteDiagnosisReportsForVehicle } from '../services/diagnosisHistory';
import { deleteMaintenanceRecordsForVehicle, getMaintenanceRecordsForVehicle } from '../services/maintenanceRecords';
import { clearServiceJournalForVehicle } from '../services/serviceJournal';
import { cancelMaintenanceNotifications } from '../services/maintenanceNotifications';
import { supabase } from '../services/supabase';
import {
  getAllVehicles,
  saveVehicle,
  updateVehicle,
  deleteVehicle,
} from '../services/vehicleProfiles';

export default function SettingsScreen({ navigation }) {
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [email, setEmail] = useState('');

  const [vehicles, setVehicles] = useState([]);
  const [nickname, setNickname] = useState('');
  const [year, setYear] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [mileage, setMileage] = useState('');
  const [editingId, setEditingId] = useState(null);

  const [selectedStore, setSelectedStore] = useState('');
  const [showStores, setShowStores] = useState(false);
  const [saving, setSaving] = useState(false);

  const partStores = [
    'AutoZone',
    'O’Reilly Auto Parts',
    'Advance Auto Parts',
    'NAPA Auto Parts',
    'Pep Boys',
  ];

  const loadVehicles = useCallback(async () => {
    try {
      let storedVehicles = await getAllVehicles();

      // Migrate vehicles saved by the previous basic garage.
      const legacyVehicleKey = await getUserScopedStorageKey('vehicleList');
      const legacyVehicles = await AsyncStorage.getItem(legacyVehicleKey);

      if (legacyVehicles) {
        const oldList = JSON.parse(legacyVehicles);

        if (Array.isArray(oldList) && oldList.length > 0) {
          const migrated = [];

          for (const oldVehicle of oldList) {
            const exists = storedVehicles.some(
              item =>
                `${item.year} ${item.make} ${item.model}`.toLowerCase() ===
                String(oldVehicle).toLowerCase()
            );

            if (!exists && typeof oldVehicle === 'string') {
              const match = oldVehicle.match(
                /^(?:(\d{4})\s+)?(.+)$/
              );

              migrated.push({
                year: match?.[1] || '',
                make: '',
                model: match?.[2] || oldVehicle,
                nickname: '',
                mileage: '',
              });
            }
          }

          // Keep old entries with incomplete details visible for now.
          for (const item of migrated) {
            storedVehicles.push({
              id: `legacy-${Date.now()}-${Math.random()}`,
              ...item,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          }

          await AsyncStorage.setItem(
            await getUserScopedStorageKey('@meccafix/vehicle_profiles'),
            JSON.stringify(storedVehicles)
          );
          await AsyncStorage.removeItem(legacyVehicleKey);
        }
      }

      setVehicles(storedVehicles);
    } catch (error) {
      console.warn('Could not load vehicles:', error.message);
    }
  }, []);

  useEffect(() => {
    const loadData = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error) throw error;

        if (user) {
          const profileName = user.user_metadata?.full_name || '';
          setName(profileName);
          setSavedName(profileName);
          setEmail(user.email || '');
        }

        const storedStore = await AsyncStorage.getItem('selectedStore');

        if (storedStore) {
          setSelectedStore(storedStore);
        }

        await loadVehicles();
      } catch (error) {
        console.warn('Could not load settings:', error.message);
      }
    };

    loadData();
  }, [loadVehicles]);

  const updateName = async () => {
    if (!name.trim()) {
      Alert.alert('Name required', 'Please enter a name.');
      return;
    }

    setSaving(true);

    try {
      const value = name.trim();

      const { error } = await supabase.auth.updateUser({
        data: { full_name: value },
      });

      if (error) throw error;

      setName(value);
      setSavedName(value);

      Alert.alert('Saved', 'Your profile name has been updated.');
    } catch (error) {
      Alert.alert('Update failed', error.message);
    } finally {
      setSaving(false);
    }
  };

  const resetVehicleForm = () => {
    setNickname('');
    setYear('');
    setMake('');
    setModel('');
    setMileage('');
    setEditingId(null);
  };

  const handleSaveVehicle = async () => {
    if (!year.trim() || !make.trim() || !model.trim()) {
      Alert.alert(
        'Missing information',
        'Please enter the vehicle year, make, and model.'
      );
      return;
    }

    if (!/^\d{4}$/.test(year.trim())) {
      Alert.alert('Invalid year', 'Please enter a four-digit vehicle year.');
      return;
    }

    setSaving(true);

    try {
      const vehicleData = {
        nickname,
        year,
        make,
        model,
        mileage,
      };

      if (editingId) {
        await updateVehicle(editingId, vehicleData);
        Alert.alert('Vehicle updated', 'Your vehicle details have been saved.');
      } else {
        await saveVehicle(vehicleData);
        Alert.alert('Vehicle added', 'Your vehicle has been added to your garage.');
      }

      resetVehicleForm();
      await loadVehicles();
    } catch (error) {
      Alert.alert('Could not save vehicle', error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEditVehicle = vehicle => {
    setEditingId(vehicle.id);
    setNickname(vehicle.nickname || '');
    setYear(vehicle.year || '');
    setMake(vehicle.make || '');
    setModel(vehicle.model || '');
    setMileage(vehicle.mileage || '');
  };

  const removeVehicleAndRelatedData = async vehicleId => {
    const maintenance = await getMaintenanceRecordsForVehicle(vehicleId);
    await Promise.all(maintenance.map(record => cancelMaintenanceNotifications(record.id)));
    await deleteDiagnosisReportsForVehicle(vehicleId);
    await deleteMaintenanceRecordsForVehicle(vehicleId);
    await clearServiceJournalForVehicle(vehicleId);

    const estimateKey = await getUserScopedStorageKey('@meccafix_saved_repair_estimates');
    const stored = await AsyncStorage.getItem(estimateKey);
    const estimates = stored ? JSON.parse(stored) : [];
    if (Array.isArray(estimates)) {
      await AsyncStorage.setItem(estimateKey, JSON.stringify(
        estimates.filter(item => item.vehicleId !== vehicleId)
      ));
    }
    await deleteVehicle(vehicleId);
  };

  const handleDeleteVehicle = vehicle => {
    Alert.alert(
      'Remove vehicle?',
      `Remove ${vehicle.year} ${vehicle.make} ${vehicle.model} from your garage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeVehicleAndRelatedData(vehicle.id);
              if (editingId === vehicle.id) resetVehicleForm();
              await loadVehicles();
            } catch (error) {
              Alert.alert('Delete failed', error.message);
            }
          },
        },
      ]
    );
  };

  const resetVehicles = () => {
    Alert.alert(
      'Clear garage?',
      'This will remove all saved vehicles from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear vehicles',
          style: 'destructive',
          onPress: async () => {
            try {
              for (const vehicle of vehicles) {
                await removeVehicleAndRelatedData(vehicle.id);
              }
              resetVehicleForm();
              await loadVehicles();
            } catch (error) {
              Alert.alert('Could not clear garage', error.message);
            }
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert(
      'Sign out?',
      'You will need to sign in again to access MeccaFix.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.auth.signOut();

            if (error) {
              Alert.alert('Sign out failed', error.message);
            }
          },
        },
      ]
    );
  };

  const openVehicleProfile = vehicle => {
    navigation.navigate('Home', {
      screen: 'VehicleDetails',
      params: { vehicleId: vehicle.id },
    });
  };

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>PERSONALIZE YOUR EXPERIENCE</Text>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.subtitle}>
            {savedName
              ? `Good to see you, ${savedName}.`
              : 'Manage your profile and garage.'}
          </Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Ionicons name="person-circle-outline" size={21} color={colors.cyan} />
            <Text style={styles.sectionTitle}>Your profile</Text>
          </View>

          <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
          <Text style={styles.email}>{email}</Text>

          <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Enter your name"
            placeholderTextColor="#71869B"
            style={styles.input}
          />

          <Pressable
            onPress={updateName}
            disabled={saving}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryText}>
              {saving ? 'Saving...' : 'Save name'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Ionicons name="car-sport-outline" size={21} color={colors.cyan} />
            <Text style={styles.sectionTitle}>My garage</Text>
          </View>

          <Text style={styles.fieldHint}>
            Save your vehicles so MeccaFix can keep their details organized.
          </Text>

          <Text style={styles.fieldLabel}>VEHICLE NICKNAME (OPTIONAL)</Text>
          <TextInput
            value={nickname}
            onChangeText={setNickname}
            placeholder="e.g. My daily driver"
            placeholderTextColor="#71869B"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>YEAR</Text>
          <TextInput
            value={year}
            onChangeText={setYear}
            placeholder="e.g. 2009"
            placeholderTextColor="#71869B"
            keyboardType="numeric"
            maxLength={4}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>MAKE</Text>
          <TextInput
            value={make}
            onChangeText={setMake}
            placeholder="e.g. Honda"
            placeholderTextColor="#71869B"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>MODEL</Text>
          <TextInput
            value={model}
            onChangeText={setModel}
            placeholder="e.g. Pilot"
            placeholderTextColor="#71869B"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>CURRENT MILEAGE (OPTIONAL)</Text>
          <TextInput
            value={mileage}
            onChangeText={setMileage}
            placeholder="e.g. 145000"
            placeholderTextColor="#71869B"
            keyboardType="numeric"
            style={styles.input}
          />

          <Pressable
            onPress={handleSaveVehicle}
            style={styles.secondaryButton}
            disabled={saving}
          >
            <Ionicons
              name={editingId ? 'save-outline' : 'add'}
              size={18}
              color={colors.cyan}
            />
            <Text style={styles.secondaryText}>
              {saving
                ? 'Saving...'
                : editingId
                  ? 'Update vehicle'
                  : 'Add vehicle'}
            </Text>
          </Pressable>

          {editingId && (
            <Pressable onPress={resetVehicleForm} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancel editing</Text>
            </Pressable>
          )}

          <View style={styles.garageDivider} />

          <Text style={styles.garageHeading}>
            SAVED VEHICLES ({vehicles.length})
          </Text>

          {vehicles.length === 0 ? (
            <Text style={styles.emptyText}>
              Your garage is empty. Add your first vehicle above.
            </Text>
          ) : (
            vehicles.map(item => (
              <View key={item.id} style={styles.vehicleRow}>
                <Pressable
                  onPress={() => openVehicleProfile(item)}
                  style={styles.vehicleIcon}
                  accessibilityLabel={`View ${item.make} ${item.model} profile`}
                >
                  <Ionicons name="car-outline" size={20} color={colors.cyan} />
                </Pressable>

                <Pressable
                  style={styles.vehicleInfo}
                  onPress={() => openVehicleProfile(item)}
                >
                  <Text style={styles.vehicleText}>
                    {[item.year, item.make, item.model].filter(Boolean).join(' ') ||
                      'Vehicle details incomplete'}
                  </Text>

                  {!!item.nickname && (
                    <Text style={styles.vehicleSubtext}>{item.nickname}</Text>
                  )}

                  {!!item.mileage && (
                    <Text style={styles.vehicleSubtext}>
                      {Number(item.mileage).toLocaleString()} miles
                    </Text>
                  )}

                  <Text style={styles.viewProfileText}>
                    View vehicle profile
                    <Ionicons name="chevron-forward" size={12} color={colors.cyan} />
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleEditVehicle(item)}
                  accessibilityLabel={`Edit ${item.make} ${item.model}`}
                  style={styles.actionButton}
                >
                  <Ionicons name="create-outline" size={19} color={colors.cyan} />
                </Pressable>

                <Pressable
                  onPress={() => handleDeleteVehicle(item)}
                  accessibilityLabel={`Remove ${item.make} ${item.model}`}
                  style={styles.actionButton}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>
            ))
          )}

          {vehicles.length > 0 && (
            <Pressable onPress={resetVehicles} style={styles.clearButton}>
              <Text style={styles.clearText}>Clear all vehicles</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Ionicons name="storefront-outline" size={21} color={colors.cyan} />
            <Text style={styles.sectionTitle}>Parts stores</Text>
          </View>

          <Text style={styles.fieldHint}>
            Choose a store you commonly use.
          </Text>

          <Pressable
            onPress={() => setShowStores(!showStores)}
            style={styles.storePicker}
          >
            <Text style={styles.storeText}>
              {selectedStore || 'Select a parts store'}
            </Text>
            <Ionicons
              name={showStores ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.muted}
            />
          </Pressable>

          {showStores &&
            partStores.map(store => (
              <Pressable
                key={store}
                onPress={async () => {
                  setSelectedStore(store);
                  setShowStores(false);
                  await AsyncStorage.setItem('selectedStore', store);
                }}
                style={styles.storeOption}
              >
                <Text style={styles.storeOptionText}>{store}</Text>
              </Pressable>
            ))}
        </View>

        <Pressable onPress={handleLogout} style={styles.logout}>
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={styles.logoutText}>Sign out</Text>
        </Pressable>

        <Text style={styles.footer}>
          MECCAFIX • VEHICLE SUPPORT, MADE SIMPLER
        </Text>
      </ScrollView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40 },
  header: { marginBottom: 22, paddingTop: 8 },
  eyebrow: { color: colors.cyan, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 6 },
  section: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 16, marginBottom: 14 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 18 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  fieldLabel: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 8 },
  fieldHint: { color: colors.muted, fontSize: 12, marginBottom: 12, lineHeight: 18 },
  email: { color: colors.text, fontSize: 13, marginBottom: 16 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 13, backgroundColor: '#0A1929', borderWidth: 1, borderColor: colors.border, color: colors.text, marginBottom: 12 },
  primaryButton: { minHeight: 45, borderRadius: 12, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryButton: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#28618A', backgroundColor: '#123653', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, marginTop: 4 },
  secondaryText: { color: colors.cyan, fontSize: 13, fontWeight: '800' },
  cancelButton: { alignSelf: 'center', padding: 12 },
  cancelText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  garageDivider: { height: 1, backgroundColor: colors.border, marginVertical: 18 },
  garageHeading: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border },
  vehicleIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#153B58', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  vehicleInfo: { flex: 1 },
  vehicleText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  vehicleSubtext: { color: colors.muted, fontSize: 11, marginTop: 3 },
  viewProfileText: { color: colors.cyan, fontSize: 11, fontWeight: '700', marginTop: 5 },
  actionButton: { padding: 8 },
  clearButton: { alignSelf: 'flex-start', paddingTop: 15 },
  clearText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  storePicker: { minHeight: 48, borderRadius: 12, paddingHorizontal: 13, backgroundColor: '#0A1929', borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  storeText: { color: colors.text, fontSize: 13 },
  storeOption: { padding: 13, borderBottomWidth: 1, borderBottomColor: colors.border },
  storeOptionText: { color: colors.text, fontSize: 13 },
  logout: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: '#653447', borderRadius: 13, marginTop: 4 },
  logoutText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  footer: { color: '#60758B', fontSize: 9, letterSpacing: 1, textAlign: 'center', marginTop: 24 },
});
