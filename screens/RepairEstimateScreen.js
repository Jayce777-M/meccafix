
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getUserScopedStorageKey } from '../services/userStorage';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getAllVehicles } from '../services/vehicleProfiles';
import { getRepairEstimate } from '../services/api';

const ESTIMATES_KEY = '@meccafix_saved_repair_estimates';

const money = value =>
  Number(value || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

const vehicleLabel = vehicle =>
  [
    vehicle.year,
    vehicle.make,
    vehicle.model,
  ].filter(Boolean).join(' ') || vehicle.nickname || 'Vehicle';

export default function RepairEstimateScreen() {
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [vehiclePickerVisible, setVehiclePickerVisible] = useState(false);
  const [description, setDescription] = useState('');
  const [estimate, setEstimate] = useState(null);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [estimating, setEstimating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const loadVehicles = useCallback(async () => {
    try {
      const list = await getAllVehicles();
      const safeList = Array.isArray(list) ? list : [];

      setVehicles(safeList);

      setSelectedVehicle(current =>
        current
          ? safeList.find(vehicle => vehicle.id === current.id) ||
            safeList[0] ||
            null
          : safeList[0] || null
      );
    } catch (error) {
      Alert.alert(
        'Garage unavailable',
        'Could not load your saved vehicles. Please try again.'
      );
    } finally {
      setLoadingVehicles(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadVehicles();
    }, [loadVehicles])
  );

  const handleEstimate = async () => {
    if (!selectedVehicle) {
      Alert.alert(
        'Vehicle required',
        'Add a vehicle in Settings → My Garage before requesting an estimate.'
      );
      return;
    }

    if (description.trim().length < 8) {
      Alert.alert(
        'More detail needed',
        'Describe the repair or problem in a little more detail.'
      );
      return;
    }

    setEstimating(true);
    setEstimate(null);
    setSaved(false);

    try {
      const result = await getRepairEstimate({
        vehicle: {
          year: selectedVehicle.year || '',
          make: selectedVehicle.make || '',
          model: selectedVehicle.model || '',
          nickname: selectedVehicle.nickname || '',
          mileage: selectedVehicle.mileage || '',
        },
        repairDescription: description.trim(),
      });

      setEstimate(result);
    } catch (error) {
      Alert.alert(
        'Estimate unavailable',
        error.message || 'Please try again.'
      );
    } finally {
      setEstimating(false);
    }
  };

  const handleSaveEstimate = async () => {
    if (!estimate || !selectedVehicle || saving || saved) {
      return;
    }

    setSaving(true);

    try {
      const stored = await AsyncStorage.getItem(await getUserScopedStorageKey(ESTIMATES_KEY));
      const existingEstimates = stored ? JSON.parse(stored) : [];

      if (!Array.isArray(existingEstimates)) {
        throw new Error('Saved estimates could not be read.');
      }

      const newEstimate = {
        id: `estimate_${Date.now()}`,
        vehicleId: selectedVehicle.id,
        vehicle: {
          year: selectedVehicle.year || '',
          make: selectedVehicle.make || '',
          model: selectedVehicle.model || '',
          nickname: selectedVehicle.nickname || '',
          mileage: selectedVehicle.mileage || '',
        },
        repairDescription: description.trim(),
        estimate: estimate,
        currency: 'USD',
        createdAt: new Date().toISOString(),
        status: 'saved',
      };

      await AsyncStorage.setItem(
        await getUserScopedStorageKey(ESTIMATES_KEY),
        JSON.stringify([newEstimate, ...existingEstimates])
      );

      setSaved(true);

      Alert.alert(
        'Estimate saved!',
        `Your repair estimate for ${vehicleLabel(selectedVehicle)} has been saved to the vehicle's records.`
      );
    } catch (error) {
      Alert.alert(
        'Could not save estimate',
        error.message || 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.introIcon}>
          <Ionicons
            name="calculator-outline"
            size={28}
            color={colors.cyan}
          />
        </View>

        <Text style={styles.heading}>
          What might the repair cost?
        </Text>

        <Text style={styles.subheading}>
          Get an approximate US parts and labor estimate based on your
          vehicle and the repair you describe.
        </Text>

        <Text style={styles.label}>YOUR VEHICLE</Text>

        {loadingVehicles ? (
          <ActivityIndicator color={colors.cyan} />
        ) : vehicles.length ? (
          <Pressable
            style={styles.selector}
            onPress={() => setVehiclePickerVisible(true)}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.selectorTitle}>
                {selectedVehicle
                  ? vehicleLabel(selectedVehicle)
                  : 'Select a vehicle'}
              </Text>

              <Text style={styles.selectorSub}>
                {selectedVehicle?.mileage
                  ? `${Number(selectedVehicle.mileage).toLocaleString()} miles`
                  : 'Saved in My Garage'}
              </Text>
            </View>

            <Ionicons
              name="chevron-down"
              size={20}
              color={colors.cyan}
            />
          </Pressable>
        ) : (
          <View style={styles.emptyVehicle}>
            <Text style={styles.bodyText}>
              No vehicle saved yet. Add one in Settings → My Garage.
            </Text>
          </View>
        )}

        <Text style={styles.label}>REPAIR OR PROBLEM</Text>

        <TextInput
          value={description}
          onChangeText={value => {
            setDescription(value);
            setSaved(false);
          }}
          multiline
          placeholder="Example: Replace front brake pads and rotors. The brakes squeal when stopping."
          placeholderTextColor={colors.muted}
          style={styles.input}
          textAlignVertical="top"
        />

        <Pressable
          disabled={
            estimating ||
            loadingVehicles ||
            !selectedVehicle
          }
          onPress={handleEstimate}
          style={({ pressed }) => [
            styles.button,
            (estimating || loadingVehicles || !selectedVehicle) &&
              styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {estimating ? (
            <ActivityIndicator color="#071827" />
          ) : (
            <>
              <Ionicons
                name="sparkles"
                size={18}
                color="#071827"
              />
              <Text style={styles.buttonText}>
                Calculate repair estimate
              </Text>
            </>
          )}
        </Pressable>

        <Text style={styles.disclaimer}>
          Estimates are AI-generated planning ranges, not live shop
          quotes. Actual prices vary by location, parts brand, labor
          rate, and vehicle condition.
        </Text>

        {estimate && (
          <View style={styles.resultCard}>
            <Text style={styles.resultEyebrow}>
              ESTIMATED TOTAL
            </Text>

            <Text style={styles.total}>
              {money(estimate.totalLow)} – {money(estimate.totalHigh)}
            </Text>

            <Text style={styles.typical}>
              Typical estimate: {money(estimate.totalTypical)}
            </Text>

            <View style={styles.rule} />

            <Text style={styles.resultHeading}>
              Cost breakdown
            </Text>

            {[
              [
                'Parts',
                estimate.partsLow,
                estimate.partsTypical,
                estimate.partsHigh,
              ],
              [
                'Labor',
                estimate.laborLow,
                estimate.laborTypical,
                estimate.laborHigh,
              ],
            ].map(([name, low, typical, high]) => (
              <View key={name} style={styles.costRow}>
                <Text style={styles.costName}>{name}</Text>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.costValue}>
                    {money(low)} – {money(high)}
                  </Text>

                  <Text style={styles.costSub}>
                    Typical: {money(typical)}
                  </Text>
                </View>
              </View>
            ))}

            {estimate.laborHours && (
              <Text style={styles.bodyText}>
                Estimated labor time: {estimate.laborHours}
              </Text>
            )}

            {estimate.assumptions?.length > 0 && (
              <>
                <Text style={styles.resultHeading}>
                  Assumptions
                </Text>

                {estimate.assumptions.map((item, index) => (
                  <Text key={index} style={styles.bullet}>
                    • {item}
                  </Text>
                ))}
              </>
            )}

            {estimate.priceFactors?.length > 0 && (
              <>
                <Text style={styles.resultHeading}>
                  What can change the price
                </Text>

                {estimate.priceFactors.map((item, index) => (
                  <Text key={index} style={styles.bullet}>
                    • {item}
                  </Text>
                ))}
              </>
            )}

            {estimate.notes && (
              <Text style={styles.note}>{estimate.notes}</Text>
            )}

            <Pressable
              disabled={saving || saved}
              onPress={handleSaveEstimate}
              style={({ pressed }) => [
                styles.saveButton,
                saved && styles.savedButton,
                pressed && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator color="#071827" />
              ) : (
                <>
                  <Ionicons
                    name={saved ? 'checkmark-circle' : 'bookmark'}
                    size={19}
                    color="#071827"
                  />

                  <Text style={styles.saveButtonText}>
                    {saved ? 'Estimate Saved' : 'Save Estimate'}
                  </Text>
                </>
              )}
            </Pressable>

            <Text style={styles.saveHint}>
              Save this estimate to your selected vehicle's records.
            </Text>
          </View>
        )}
      </ScrollView>

      <Modal
        visible={vehiclePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setVehiclePickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setVehiclePickerVisible(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Choose a vehicle
            </Text>

            {vehicles.map(vehicle => (
              <Pressable
                key={vehicle.id}
                style={styles.vehicleOption}
                onPress={() => {
                  setSelectedVehicle(vehicle);
                  setEstimate(null);
                  setSaved(false);
                  setVehiclePickerVisible(false);
                }}
              >
                <Text style={styles.vehicleOptionText}>
                  {vehicleLabel(vehicle)}
                </Text>

                <Ionicons
                  name={
                    selectedVehicle?.id === vehicle.id
                      ? 'checkmark-circle'
                      : 'chevron-forward'
                  }
                  color={colors.cyan}
                  size={19}
                />
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 22,
    paddingBottom: 40,
  },
  introIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  heading: {
    color: colors.text,
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '800',
  },
  subheading: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 9,
    marginBottom: 27,
  },
  label: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 10,
    marginTop: 15,
  },
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 15,
  },
  selectorTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  selectorSub: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  emptyVehicle: {
    padding: 15,
    backgroundColor: colors.surface,
    borderRadius: 13,
  },
  bodyText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
  },
  input: {
    minHeight: 130,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    padding: 15,
    fontSize: 14,
    lineHeight: 21,
  },
  button: {
    marginTop: 18,
    backgroundColor: colors.cyan,
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  buttonText: {
    color: '#071827',
    fontWeight: '800',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.75,
  },
  disclaimer: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 13,
  },
  resultCard: {
    marginTop: 25,
    padding: 18,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultEyebrow: {
    color: colors.cyan,
    fontSize: 10,
    letterSpacing: 1.1,
    fontWeight: '800',
  },
  total: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 8,
  },
  typical: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 5,
  },
  rule: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 18,
  },
  resultHeading: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 15,
    marginBottom: 9,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  costName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  costValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  costSub: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 3,
  },
  bullet: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 5,
  },
  note: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 14,
  },
  saveButton: {
    marginTop: 22,
    backgroundColor: colors.cyan,
    borderRadius: 14,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  savedButton: {
    backgroundColor: '#78D6A5',
  },
  saveButtonText: {
    color: '#071827',
    fontWeight: '800',
    fontSize: 14,
  },
  saveHint: {
    color: colors.muted,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 9,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 25,
  },
  modalCard: {
    backgroundColor: colors.background,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  vehicleOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  vehicleOptionText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
});
