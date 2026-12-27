import React, { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getAllReports } from '../services/diagnosisHistory';
import { getAllVehicles } from '../services/vehicleProfiles';
import { getUserScopedStorageKey } from '../services/userStorage';

const SELECTED_VEHICLE_KEY = '@meccafix_home_selected_vehicle';

const diagnosisMethods = [
  {
    title: 'Text',
    detail: 'Describe the symptoms',
    icon: 'chatbubble-ellipses-outline',
    route: 'Text',
  },
  {
    title: 'Voice',
    detail: 'Explain what you hear',
    icon: 'mic-outline',
    route: 'Voice',
  },
  {
    title: 'Photo',
    detail: 'Show the problem',
    icon: 'camera-outline',
    route: 'Image',
  },
];

const vehicleName = vehicle =>
  [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(' ') ||
  vehicle?.nickname ||
  'Your vehicle';

const formatDate = value => {
  if (!value) return 'Recently saved';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently saved';
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const reportIcon = method => {
  if (method === 'image') return 'camera-outline';
  if (method === 'voice') return 'mic-outline';
  return 'chatbubble-ellipses-outline';
};

export default function HomeScreen({ navigation }) {
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [vehiclePickerVisible, setVehiclePickerVisible] = useState(false);
  const [recentReports, setRecentReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [vehicleList, reports] = await Promise.all([
        getAllVehicles(),
        getAllReports(),
      ]);

      const safeVehicles = Array.isArray(vehicleList) ? vehicleList : [];
      setVehicles(safeVehicles);

      const selectionKey = await getUserScopedStorageKey(SELECTED_VEHICLE_KEY);
      const savedVehicleId = await AsyncStorage.getItem(selectionKey);
      const savedVehicleStillExists = safeVehicles.some(
        vehicle => vehicle.id === savedVehicleId
      );
      const nextVehicleId = savedVehicleStillExists
        ? savedVehicleId
        : (safeVehicles[0]?.id || null);
      setSelectedVehicleId(nextVehicleId);

      if (savedVehicleId && !savedVehicleStillExists) {
        await AsyncStorage.removeItem(selectionKey);
      }
      const sortedReports = (Array.isArray(reports) ? reports : [])
        .slice()
        .sort((a, b) =>
          new Date(b.updatedAt || b.createdAt || 0) -
          new Date(a.updatedAt || a.createdAt || 0)
        );
      setRecentReports(sortedReports.slice(0, 3));
    } catch (error) {
      console.error('Could not load MeccaFix dashboard:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  const openGarage = () => navigation.getParent()?.navigate('Settings');

  const openVehicle = vehicle => {
    if (!vehicle?.id) return;
    navigation.navigate('VehicleDetails', { vehicleId: vehicle.id });
  };

  const primaryVehicle =
    vehicles.find(vehicle => vehicle.id === selectedVehicleId) || vehicles[0] || null;

  const selectVehicle = async vehicle => {
    if (!vehicle?.id) return;
    try {
      const selectionKey = await getUserScopedStorageKey(SELECTED_VEHICLE_KEY);
      await AsyncStorage.setItem(selectionKey, vehicle.id);
      setSelectedVehicleId(vehicle.id);
      setVehiclePickerVisible(false);
    } catch (error) {
      console.error('Could not save selected vehicle:', error);
    }
  };

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadDashboard();
            }}
            tintColor={colors.cyan}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.brandGroup}>
            <View style={styles.logo}>
              <Ionicons name="car-sport" size={25} color={colors.cyan} />
            </View>
            <View>
              <Text style={styles.brand}>MeccaFix</Text>
              <Text style={styles.tagline}>YOUR VEHICLE, UNDERSTOOD.</Text>
            </View>
          </View>
          <Pressable
            onPress={openGarage}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            accessibilityLabel="Open garage and settings"
          >
            <Ionicons name="settings-outline" size={21} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.welcomeBlock}>
          <Text style={styles.overline}>YOUR AUTOMOTIVE COMPANION</Text>
          <Text style={styles.heading}>Good to see you.</Text>
          <Text style={styles.subheading}>
            Get to know your vehicle, understand an issue, and plan your next move.
          </Text>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>YOUR GARAGE</Text>
          <Pressable onPress={openGarage} hitSlop={8} style={styles.inlineAction}>
            <Text style={styles.inlineActionText}>Manage garage</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.cyan} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={colors.cyan} />
            <Text style={styles.loadingText}>Loading your garage…</Text>
          </View>
        ) : primaryVehicle ? (
          <Pressable
            onPress={() => openVehicle(primaryVehicle)}
            style={({ pressed }) => [styles.vehicleCard, pressed && styles.pressed]}
          >
            <View style={styles.vehicleCardTop}>
              <View style={styles.vehicleGlyph}>
                <Ionicons name="car-sport" size={31} color={colors.cyan} />
              </View>
              <View style={styles.vehiclePill}>
                <View style={styles.statusDot} />
                <Text style={styles.vehiclePillText}>SAVED VEHICLE</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </View>

            <Text style={styles.vehicleTitle} numberOfLines={1}>
              {primaryVehicle.nickname || vehicleName(primaryVehicle)}
            </Text>
            {!!primaryVehicle.nickname && (
              <Text style={styles.vehicleSubtitle}>{vehicleName(primaryVehicle)}</Text>
            )}

            <View style={styles.vehicleDivider} />
            <View style={styles.vehicleMetaRow}>
              <View style={styles.vehicleMeta}>
                <Ionicons name="speedometer-outline" size={17} color={colors.cyan} />
                <View>
                  <Text style={styles.metaLabel}>CURRENT MILEAGE</Text>
                  <Text style={styles.metaValue}>
                    {primaryVehicle.mileage !== undefined &&
                    primaryVehicle.mileage !== null &&
                    primaryVehicle.mileage !== ''
                      ? `${Number(primaryVehicle.mileage).toLocaleString()} mi`
                      : 'Not added'}
                  </Text>
                </View>
              </View>
              <View style={styles.vehicleMeta}>
                <Ionicons name="albums-outline" size={17} color={colors.cyan} />
                <View>
                  <Text style={styles.metaLabel}>IN YOUR GARAGE</Text>
                  <Text style={styles.metaValue}>
                    {vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'}
                  </Text>
                </View>
              </View>
            </View>
            <View style={styles.vehicleFooter}>
              <Text style={styles.vehicleFooterText}>Open vehicle dashboard</Text>
              <Ionicons name="arrow-up-right" size={17} color={colors.cyan} />
            </View>
          </Pressable>
        ) : (
          <Pressable
            onPress={openGarage}
            style={({ pressed }) => [styles.emptyGarage, pressed && styles.pressed]}
          >
            <View style={styles.emptyGarageIcon}>
              <Ionicons name="car-outline" size={27} color={colors.cyan} />
            </View>
            <View style={styles.emptyGarageCopy}>
              <Text style={styles.emptyGarageTitle}>Add your first vehicle</Text>
              <Text style={styles.emptyGarageText}>
                Save your car to personalize diagnoses and keep its records together.
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={19} color={colors.cyan} />
          </Pressable>
        )}

        {vehicles.length > 1 && (
          <Pressable
            onPress={() => setVehiclePickerVisible(true)}
            style={({ pressed }) => [styles.switchVehicleButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Switch the vehicle shown on the home screen"
          >
            <Ionicons name="swap-horizontal-outline" size={17} color={colors.cyan} />
            <Text style={styles.switchVehicleText}>Switch vehicle</Text>
            <Ionicons name="chevron-down" size={15} color={colors.cyan} />
          </Pressable>
        )}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>HOW CAN WE HELP?</Text>
        </View>

        <View style={styles.actionGrid}>
          {diagnosisMethods.map(method => (
            <Pressable
              key={method.route}
              onPress={() => navigation.navigate(method.route)}
              style={({ pressed }) => [styles.actionCard, pressed && styles.pressed]}
            >
              <View style={styles.actionIcon}>
                <Ionicons name={method.icon} size={23} color={colors.cyan} />
              </View>
              <Text style={styles.actionTitle}>{method.title} diagnosis</Text>
              <Text style={styles.actionDetail}>{method.detail}</Text>
              <View style={styles.actionArrow}>
                <Ionicons name="arrow-up-right" size={17} color={colors.cyan} />
              </View>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => navigation.navigate('RepairEstimate')}
          style={({ pressed }) => [styles.estimateCard, pressed && styles.pressed]}
        >
          <View style={styles.estimateIcon}>
            <Ionicons name="calculator-outline" size={24} color={colors.cyan} />
          </View>
          <View style={styles.estimateCopy}>
            <Text style={styles.estimateTitle}>Repair cost estimator</Text>
            <Text style={styles.estimateDetail}>
              Get an approximate parts and labour breakdown for a repair.
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={19} color={colors.cyan} />
        </Pressable>

        <View style={[styles.sectionHeading, styles.historyHeading]}>
          <View>
            <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
            <Text style={styles.sectionCaption}>Your latest saved diagnoses</Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate('DiagnosisHistory')}
            hitSlop={8}
            style={styles.inlineAction}
          >
            <Text style={styles.inlineActionText}>View all</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.cyan} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.cyan} style={{ marginVertical: 18 }} />
        ) : recentReports.length ? (
          recentReports.map(report => (
            <Pressable
              key={report.id}
              onPress={() => navigation.navigate('ReportDetails', { reportId: report.id })}
              style={({ pressed }) => [styles.reportCard, pressed && styles.pressed]}
            >
              <View style={styles.reportIcon}>
                <Ionicons name={reportIcon(report.method)} size={19} color={colors.cyan} />
              </View>
              <View style={styles.reportCopy}>
                <Text style={styles.reportTitle} numberOfLines={1}>
                  {report.title || report.issue || 'Vehicle diagnosis'}
                </Text>
                <Text style={styles.reportDate}>
                  {formatDate(report.updatedAt || report.createdAt)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))
        ) : (
          <View style={styles.emptyHistory}>
            <Ionicons name="document-text-outline" size={24} color={colors.muted} />
            <Text style={styles.emptyHistoryTitle}>Nothing here yet</Text>
            <Text style={styles.emptyHistoryText}>
              Your completed diagnoses will show up here.
            </Text>
          </View>
        )}

        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={17} color={colors.muted} />
          <Text style={styles.disclaimerText}>
            MeccaFix provides AI-assisted information, not a confirmed mechanical diagnosis.
            Have safety-critical concerns inspected by a qualified technician.
          </Text>
        </View>

        <Modal
          visible={vehiclePickerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setVehiclePickerVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setVehiclePickerVisible(false)}
              accessibilityLabel="Close vehicle selector"
            />
            <View style={styles.pickerCard}>
              <View style={styles.pickerHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerTitle}>Choose a vehicle</Text>
                  <Text style={styles.pickerSubtitle}>Select the car shown on your home screen.</Text>
                </View>
                <Pressable
                  onPress={() => setVehiclePickerVisible(false)}
                  style={styles.pickerClose}
                  accessibilityLabel="Close vehicle selector"
                >
                  <Ionicons name="close" size={20} color={colors.text} />
                </Pressable>
              </View>

              {vehicles.map(vehicle => {
                const isSelected = vehicle.id === primaryVehicle?.id;
                return (
                  <Pressable
                    key={vehicle.id}
                    onPress={() => selectVehicle(vehicle)}
                    style={({ pressed }) => [
                      styles.vehicleOption,
                      isSelected && styles.vehicleOptionSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.optionIcon}>
                      <Ionicons name="car-sport-outline" size={21} color={colors.cyan} />
                    </View>
                    <View style={styles.optionCopy}>
                      <Text style={styles.optionTitle} numberOfLines={1}>
                        {vehicle.nickname || vehicleName(vehicle)}
                      </Text>
                      {!!vehicle.nickname && (
                        <Text style={styles.optionSubtitle} numberOfLines={1}>
                          {vehicleName(vehicle)}
                        </Text>
                      )}
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={21} color={colors.cyan} />
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Modal>
      </ScrollView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 36,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 29,
  },
  brandGroup: { flexDirection: 'row', alignItems: 'center' },
  logo: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: '#123653',
    borderWidth: 1,
    borderColor: '#23618A',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  brand: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: 0.2 },
  tagline: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.15,
    marginTop: 4,
  },
  headerButton: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeBlock: { marginBottom: 25 },
  overline: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.45,
    marginBottom: 9,
  },
  heading: {
    color: colors.text,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  subheading: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 330,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  inlineAction: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  inlineActionText: { color: colors.cyan, fontSize: 11, fontWeight: '700' },
  loadingCard: {
    minHeight: 145,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginBottom: 26,
  },
  loadingText: { color: colors.muted, fontSize: 12 },
  vehicleCard: {
    padding: 17,
    borderRadius: 22,
    backgroundColor: '#102943',
    borderWidth: 1,
    borderColor: '#285477',
    marginBottom: 25,
  },
  vehicleCardTop: { flexDirection: 'row', alignItems: 'center' },
  vehicleGlyph: {
    width: 49,
    height: 45,
    borderRadius: 14,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  vehiclePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#173A4B',
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginRight: 'auto',
  },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  vehiclePillText: { color: '#A8E9DB', fontSize: 8, fontWeight: '800', letterSpacing: 0.7 },
  vehicleTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 17,
  },
  vehicleSubtitle: { color: colors.muted, fontSize: 12, marginTop: 4 },
  vehicleDivider: { height: 1, backgroundColor: '#294963', marginVertical: 16 },
  vehicleMetaRow: { flexDirection: 'row', gap: 12 },
  vehicleMeta: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaLabel: { color: colors.muted, fontSize: 8, fontWeight: '700', letterSpacing: 0.55 },
  metaValue: { color: colors.text, fontSize: 12, fontWeight: '700', marginTop: 4 },
  vehicleFooter: {
    borderTopWidth: 1,
    borderTopColor: '#294963',
    marginTop: 16,
    paddingTop: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vehicleFooterText: { color: colors.cyan, fontSize: 11, fontWeight: '700' },
  emptyGarage: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 25,
  },
  emptyGarageIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  emptyGarageCopy: { flex: 1, paddingRight: 8 },
  emptyGarageTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  emptyGarageText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  switchVehicleButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: -14,
    marginBottom: 24,
  },
  switchVehicleText: { color: colors.cyan, fontSize: 11, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 9, 18, 0.78)',
    justifyContent: 'center',
    padding: 22,
  },
  pickerCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    padding: 17,
  },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  pickerTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  pickerSubtitle: { color: colors.muted, fontSize: 11, marginTop: 5 },
  pickerClose: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  vehicleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 8,
  },
  vehicleOptionSelected: { backgroundColor: '#153B58', borderColor: colors.cyan },
  optionIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  optionCopy: { flex: 1, paddingRight: 8 },
  optionTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  optionSubtitle: { color: colors.muted, fontSize: 10, marginTop: 3 },
  actionGrid: { flexDirection: 'row', gap: 9, marginBottom: 12 },
  actionCard: {
    flex: 1,
    minHeight: 137,
    padding: 11,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  actionTitle: { color: colors.text, fontSize: 11, fontWeight: '800' },
  actionDetail: { color: colors.muted, fontSize: 9, lineHeight: 13, marginTop: 4 },
  actionArrow: { position: 'absolute', top: 13, right: 10 },
  estimateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderRadius: 18,
    backgroundColor: '#102943',
    borderWidth: 1,
    borderColor: '#285477',
    marginTop: 2,
  },
  estimateIcon: {
    width: 45,
    height: 45,
    borderRadius: 14,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  estimateCopy: { flex: 1, paddingRight: 8 },
  estimateTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  estimateDetail: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  historyHeading: { marginTop: 29, marginBottom: 12 },
  sectionCaption: { color: colors.muted, fontSize: 10, marginTop: 5 },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  reportIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  reportCopy: { flex: 1, paddingRight: 8 },
  reportTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  reportDate: { color: colors.muted, fontSize: 10, marginTop: 5 },
  emptyHistory: {
    padding: 20,
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyHistoryTitle: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 8 },
  emptyHistoryText: { color: colors.muted, fontSize: 11, marginTop: 4, textAlign: 'center' },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 22,
    paddingHorizontal: 2,
  },
  disclaimerText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 7,
    flex: 1,
  },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
});
