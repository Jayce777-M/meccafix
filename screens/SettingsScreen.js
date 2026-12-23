import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';

export default function SettingsScreen() {
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [vehicleList, setVehicleList] = useState([]);
  const [selectedStore, setSelectedStore] = useState('');
  const [showStores, setShowStores] = useState(false);
  const navigation = useNavigation();
  const partStores = ['AutoZone', 'O’Reilly Auto Parts', 'Advance Auto Parts', 'NAPA Auto Parts', 'Pep Boys'];

  useEffect(() => {
    const loadData = async () => {
      try {
        const storedName = await AsyncStorage.getItem('userName');
        const storedVehicles = await AsyncStorage.getItem('vehicleList');
        if (storedName) { setName(storedName); setSavedName(storedName); }
        if (storedVehicles) setVehicleList(JSON.parse(storedVehicles));
      } catch (error) { console.warn('Could not load saved settings:', error); }
    };
    loadData();
  }, []);

  const updateName = async () => {
    if (!name.trim()) { Alert.alert('Name required', 'Please enter a name.'); return; }
    const value = name.trim();
    await AsyncStorage.setItem('userName', value);
    setName(value); setSavedName(value);
    Alert.alert('Saved', 'Your name has been updated.');
  };

  const addVehicle = async () => {
    const value = vehicle.trim();
    if (!value) return;
    if (vehicleList.some(item => item.toLowerCase() === value.toLowerCase())) {
      Alert.alert('Already added', 'That vehicle is already in your garage.'); return;
    }
    const updated = [...vehicleList, value];
    setVehicleList(updated); setVehicle('');
    await AsyncStorage.setItem('vehicleList', JSON.stringify(updated));
  };

  const removeVehicle = async (value) => {
    const updated = vehicleList.filter(item => item !== value);
    setVehicleList(updated);
    await AsyncStorage.setItem('vehicleList', JSON.stringify(updated));
  };

  const resetVehicles = () => Alert.alert('Clear garage?', 'This will remove all saved vehicles from this device.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear vehicles', style: 'destructive', onPress: async () => { await AsyncStorage.removeItem('vehicleList'); setVehicleList([]); } },
  ]);

  const handleLogout = () => Alert.alert('Reset local profile?', 'This clears your saved name and vehicles from this device.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reset profile', style: 'destructive', onPress: async () => {
      await AsyncStorage.removeItem('userName'); await AsyncStorage.removeItem('vehicleList');
      navigation.getParent()?.getParent()?.reset({ index: 0, routes: [{ name: 'Intro' }] });
    } },
  ]);

  return (
    <BackgroundWrapper>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.eyebrow}>PERSONALIZE YOUR EXPERIENCE</Text>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.subtitle}>{savedName ? `Good to see you, ${savedName}.` : 'Manage your profile and garage.'}</Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}><Ionicons name="person-circle-outline" size={21} color={colors.cyan} /><Text style={styles.sectionTitle}>Your profile</Text></View>
          <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Enter your name" placeholderTextColor="#71869B" style={styles.input} />
          <Pressable onPress={updateName} style={styles.primaryButton}><Text style={styles.primaryText}>Save name</Text></Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}><Ionicons name="car-sport-outline" size={21} color={colors.cyan} /><Text style={styles.sectionTitle}>My garage</Text></View>
          <Text style={styles.fieldLabel}>ADD A VEHICLE</Text>
          <TextInput value={vehicle} onChangeText={setVehicle} placeholder="e.g. Honda Civic 2009" placeholderTextColor="#71869B" style={styles.input} />
          <Pressable onPress={addVehicle} style={[styles.secondaryButton, !vehicle.trim() && { opacity: 0.45 }]} disabled={!vehicle.trim()}><Ionicons name="add" size={18} color={colors.cyan} /><Text style={styles.secondaryText}>Add vehicle</Text></Pressable>
          {vehicleList.length === 0 ? <Text style={styles.emptyText}>No vehicles added yet. Add one to start building your garage.</Text> :
            vehicleList.map((item, index) => <View key={`${item}-${index}`} style={styles.vehicleRow}>
              <View style={styles.vehicleIcon}><Ionicons name="car-outline" size={19} color={colors.cyan} /></View>
              <Text style={styles.vehicleText}>{item}</Text>
              <Pressable onPress={() => removeVehicle(item)} accessibilityLabel={`Remove ${item}`} style={styles.removeButton}><Ionicons name="close" size={18} color={colors.danger} /></Pressable>
            </View>)}
          {vehicleList.length > 0 && <Pressable onPress={resetVehicles} style={styles.clearButton}><Text style={styles.clearText}>Clear vehicle list</Text></Pressable>}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}><Ionicons name="storefront-outline" size={21} color={colors.cyan} /><Text style={styles.sectionTitle}>Parts stores</Text></View>
          <Text style={styles.fieldHint}>Choose a store you commonly use.</Text>
          <Pressable onPress={() => setShowStores(!showStores)} style={styles.storePicker}>
            <Text style={styles.storeText}>{selectedStore || 'Select a parts store'}</Text>
            <Ionicons name={showStores ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
          </Pressable>
          {showStores && partStores.map(store => <Pressable key={store} onPress={() => { setSelectedStore(store); setShowStores(false); }} style={styles.storeOption}><Text style={styles.storeOptionText}>{store}</Text></Pressable>)}
        </View>

        <Pressable onPress={handleLogout} style={styles.logout}><Ionicons name="log-out-outline" size={18} color={colors.danger} /><Text style={styles.logoutText}>Reset local profile</Text></Pressable>
        <Text style={styles.footer}>MECCAFIX • VEHICLE SUPPORT, MADE SIMPLER</Text>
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
  fieldHint: { color: colors.muted, fontSize: 12, marginBottom: 10 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 13, backgroundColor: '#0A1929', borderWidth: 1, borderColor: colors.border, color: colors.text, marginBottom: 12 },
  primaryButton: { minHeight: 45, borderRadius: 12, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryButton: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#28618A', backgroundColor: '#123653', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  secondaryText: { color: colors.cyan, fontSize: 13, fontWeight: '800' },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 14 },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border },
  vehicleIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#153B58', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  vehicleText: { color: colors.text, fontSize: 13, fontWeight: '600', flex: 1 },
  removeButton: { padding: 7 },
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
