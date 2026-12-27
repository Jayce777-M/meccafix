
import React, { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Alert,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import { sendChat } from '../services/api';
import BackgroundWrapper from '../components/BackgroundWrapper';
import DiagnosisCard from '../components/DiagnosisCard';
import { colors } from '../theme';
import {
  saveDiagnosisReport,
  updateDiagnosisReport,
  getReportById,
} from '../services/diagnosisHistory';
import { getAllVehicles } from '../services/vehicleProfiles';
import { getUserScopedStorageKey } from '../services/userStorage';

const SELECTED_VEHICLE_KEY = '@meccafix_home_selected_vehicle';

export default function TextInputScreen({ route }) {
  const resumeReportId = route?.params?.resumeReportId;

  const [description, setDescription] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [reportId, setReportId] = useState(null);
  const [isResuming, setIsResuming] = useState(false);
  const [reportTitle, setReportTitle] = useState('');
  const [diagnosis, setDiagnosis] = useState(null);

  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [showVehicles, setShowVehicles] = useState(false);
  const [vehiclesLoading, setVehiclesLoading] = useState(true);

  const selectedVehicle =
    vehicles.find(vehicle => vehicle.id === selectedVehicleId) || null;

  const vehicleLabel = vehicle =>
    [vehicle.year, vehicle.make, vehicle.model]
      .filter(Boolean)
      .join(' ');

  const loadVehicles = useCallback(async () => {
    try {
      setVehiclesLoading(true);
      const savedVehicles = await getAllVehicles();
      const safeVehicles = Array.isArray(savedVehicles) ? savedVehicles : [];
      setVehicles(safeVehicles);

      // Start new diagnoses with the vehicle selected on the Home dashboard.
      // Resuming a saved report still restores that report's original vehicle.
      const selectionKey = await getUserScopedStorageKey(SELECTED_VEHICLE_KEY);
      const homeVehicleId = await AsyncStorage.getItem(selectionKey);
      const homeVehicleExists = safeVehicles.some(
        vehicle => vehicle.id === homeVehicleId
      );
      if (!resumeReportId) {
        setSelectedVehicleId(homeVehicleExists ? homeVehicleId : (safeVehicles[0]?.id || null));
      }
    } catch (error) {
      console.error('Could not load vehicles:', error);
    } finally {
      setVehiclesLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadVehicles();
    }, [loadVehicles])
  );

  const loadSavedConversation = useCallback(async id => {
    if (!id) return;

    try {
      setIsResuming(true);
      setIsLoading(true);

      const savedReport = await getReportById(id);

      if (!savedReport) {
        Alert.alert(
          'Report not found',
          'This diagnosis may have been deleted.'
        );
        return;
      }

      const savedMessages = Array.isArray(savedReport.messages)
        ? savedReport.messages
        : [];

      setReportId(savedReport.id);
      setReportTitle(savedReport.title || 'Vehicle diagnosis');
      setChatMessages(savedMessages);
      setDiagnosis(savedReport.diagnosis || null);
      setDescription('');
      setUserMessage('');

      const savedVehicleId =
        savedReport.vehicleId ||
        (typeof savedReport.vehicle === 'object'
          ? savedReport.vehicle?.id
          : null);

      setSelectedVehicleId(savedVehicleId || null);
    } catch (error) {
      console.error('Resume diagnosis error:', error);

      Alert.alert(
        'Unable to resume diagnosis',
        error.message || 'Please try again.'
      );
    } finally {
      setIsResuming(false);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (resumeReportId) {
      loadSavedConversation(resumeReportId);
    }
  }, [resumeReportId, loadSavedConversation]);

  const handleSubmit = async () => {
    if (!description.trim() || isLoading) return;

    const question = description.trim();
    const messages = [{ role: 'user', content: question }];

    setChatMessages(messages);
    setReportId(null);
    setReportTitle('');
    setIsLoading(true);

    try {
      const result = await sendChat(messages, selectedVehicle);
      const reply = result.reply;
      const structuredDiagnosis = result.diagnosis;

      const completedMessages = [
        ...messages,
        { role: 'assistant', content: reply },
      ];

      setChatMessages(completedMessages);
      setDiagnosis(structuredDiagnosis);
      setDescription('');

      const savedReport = await saveDiagnosisReport({
        title: question.length > 55
          ? `${question.slice(0, 55)}...`
          : question,
        method: 'text',
        input: question,
        messages: completedMessages,
        reply,
        diagnosis: structuredDiagnosis,
        severity: structuredDiagnosis?.severity || 'Not assessed',

        vehicleId: selectedVehicle?.id || null,
        vehicleName: selectedVehicle
          ? vehicleLabel(selectedVehicle)
          : '',
        vehicleNickname: selectedVehicle?.nickname || '',
        vehicleMileage: selectedVehicle?.mileage || '',
      });

      setReportId(savedReport.id);
      setReportTitle(savedReport.title || question);
    } catch (error) {
      console.error('Text diagnosis error:', error);

      setChatMessages([]);

      Alert.alert(
        'Diagnosis failed',
        error.message || 'Please check your connection and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUp = async () => {
    if (!userMessage.trim() || isLoading || !reportId) return;

    const question = userMessage.trim();

    const updatedMessages = [
      ...chatMessages,
      { role: 'user', content: question },
    ];

    setIsLoading(true);

    try {
      const result = await sendChat(updatedMessages, selectedVehicle);
      const reply = result.reply;
      const structuredDiagnosis = result.diagnosis;

      const completedMessages = [
        ...updatedMessages,
        { role: 'assistant', content: reply },
      ];

      await updateDiagnosisReport(reportId, {
        messages: completedMessages,
        reply,
        diagnosis: structuredDiagnosis,
        severity: structuredDiagnosis?.severity || 'Not assessed',
      });

      setChatMessages(completedMessages);
      setDiagnosis(structuredDiagnosis);
      setUserMessage('');
    } catch (error) {
      console.error('Text follow-up error:', error);

      Alert.alert(
        'Follow-up failed',
        error.message || 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <BackgroundWrapper>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topIcon}>
            <Ionicons
              name="chatbox-ellipses-outline"
              size={25}
              color={colors.cyan}
            />
          </View>

          <Text style={styles.title}>
            {isResuming ? 'Resuming diagnosis...' : 'Describe the issue'}
          </Text>

          <Text style={styles.subtitle}>
            {reportId
              ? `Continuing: ${reportTitle || 'Saved vehicle diagnosis'}`
              : 'Tell us what your vehicle is doing, when it happens, and any warning lights you notice.'}
          </Text>

          {!reportId && (
            <>
              <View style={styles.vehicleCard}>
                <View style={styles.vehicleHeader}>
                  <Ionicons
                    name="car-sport-outline"
                    size={21}
                    color={colors.cyan}
                  />
                  <Text style={styles.vehicleHeading}>
                    WHICH VEHICLE?
                  </Text>
                </View>

                <Text style={styles.vehicleHint}>
                  Select the vehicle you want MeccaFix to diagnose.
                </Text>

                {vehiclesLoading ? (
                  <View style={styles.vehicleLoading}>
                    <ActivityIndicator color={colors.cyan} />
                    <Text style={styles.vehicleHint}>
                      Loading your garage...
                    </Text>
                  </View>
                ) : vehicles.length === 0 ? (
                  <View style={styles.noVehicles}>
                    <Ionicons
                      name="information-circle-outline"
                      size={18}
                      color={colors.muted}
                    />
                    <Text style={styles.noVehiclesText}>
                      You haven't added a vehicle yet. You can still continue
                      without selecting one.
                    </Text>
                  </View>
                ) : (
                  <>
                    <Pressable
                      onPress={() => setShowVehicles(!showVehicles)}
                      style={styles.vehiclePicker}
                    >
                      <View style={styles.selectedVehicleInfo}>
                        <Ionicons
                          name="car-outline"
                          size={20}
                          color={colors.cyan}
                        />

                        <View style={{ flex: 1 }}>
                          <Text style={styles.selectedVehicleText}>
                            {selectedVehicle
                              ? vehicleLabel(selectedVehicle)
                              : 'Select a saved vehicle'}
                          </Text>

                          {!!selectedVehicle?.nickname && (
                            <Text style={styles.vehicleNickname}>
                              {selectedVehicle.nickname}
                            </Text>
                          )}
                        </View>
                      </View>

                      <Ionicons
                        name={showVehicles ? 'chevron-up' : 'chevron-down'}
                        size={19}
                        color={colors.muted}
                      />
                    </Pressable>

                    {showVehicles && (
                      <View style={styles.vehicleOptions}>
                        {vehicles.map(vehicle => {
                          const isSelected =
                            vehicle.id === selectedVehicleId;

                          return (
                            <Pressable
                              key={vehicle.id}
                              onPress={() => {
                                setSelectedVehicleId(vehicle.id);
                                setShowVehicles(false);
                              }}
                              style={[
                                styles.vehicleOption,
                                isSelected && styles.vehicleOptionSelected,
                              ]}
                            >
                              <View style={styles.vehicleOptionInfo}>
                                <Ionicons
                                  name="car-outline"
                                  size={19}
                                  color={colors.cyan}
                                />

                                <View style={{ flex: 1 }}>
                                  <Text style={styles.vehicleOptionText}>
                                    {vehicleLabel(vehicle)}
                                  </Text>

                                  {!!vehicle.nickname && (
                                    <Text style={styles.vehicleNickname}>
                                      {vehicle.nickname}
                                    </Text>
                                  )}
                                </View>
                              </View>

                              {isSelected && (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={19}
                                  color={colors.cyan}
                                />
                              )}
                            </Pressable>
                          );
                        })}

                        <Pressable
                          onPress={() => {
                            setSelectedVehicleId(null);
                            setShowVehicles(false);
                          }}
                          style={styles.noVehicleOption}
                        >
                          <Text style={styles.noVehicleOptionText}>
                            Continue without a vehicle
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </>
                )}

                {!!selectedVehicle && (
                  <View style={styles.vehicleSelectedBadge}>
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color={colors.cyan}
                    />
                    <Text style={styles.vehicleSelectedText}>
                      Vehicle selected for this diagnosis
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.inputCard}>
                <Text style={styles.label}>WHAT'S GOING ON?</Text>

                <TextInput
                  multiline
                  textAlignVertical="top"
                  placeholder="Example: My car makes a clicking sound when I turn the key, but the engine won't start..."
                  placeholderTextColor="#71869B"
                  style={styles.input}
                  value={description}
                  onChangeText={setDescription}
                  editable={!isLoading}
                />

                <Text style={styles.helper}>
                  {description.length} characters
                </Text>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  (!description.trim() || isLoading) && styles.disabled,
                  pressed && styles.pressed,
                ]}
                onPress={handleSubmit}
                disabled={!description.trim() || isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="sparkles" size={19} color="#FFFFFF" />
                    <Text style={styles.primaryText}>
                      Analyze car issue
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          )}

          {isLoading && chatMessages.length === 0 && (
            <View style={styles.loadingCard}>
              <ActivityIndicator color={colors.cyan} />
              <Text style={styles.savingText}>
                {isResuming
                  ? 'Loading saved conversation...'
                  : 'Analyzing your vehicle...'}
              </Text>
            </View>
          )}

          {chatMessages.length > 0 && (
            <View style={styles.results}>
              <View style={styles.resultHeader}>
                <Text style={styles.resultHeading}>
                  DIAGNOSIS CONVERSATION
                </Text>

                {reportId ? (
                  <View style={styles.savedBadge}>
                    <Ionicons
                      name="checkmark-circle"
                      size={13}
                      color={colors.cyan}
                    />
                    <Text style={styles.savedText}>SAVED</Text>
                  </View>
                ) : null}
              </View>

              {!!selectedVehicle && (
                <View style={styles.conversationVehicle}>
                  <Ionicons
                    name="car-outline"
                    size={17}
                    color={colors.cyan}
                  />
                  <Text style={styles.conversationVehicleText}>
                    {vehicleLabel(selectedVehicle)}
                  </Text>
                </View>
              )}

              <DiagnosisCard diagnosis={diagnosis} />

              {chatMessages.map((msg, index) => (
                <View
                  key={`${index}-${msg.role}`}
                  style={[
                    styles.message,
                    msg.role === 'assistant'
                      ? styles.assistant
                      : styles.user,
                  ]}
                >
                  <Text style={styles.messageLabel}>
                    {msg.role === 'assistant' ? 'MECCAFIX AI' : 'YOU'}
                  </Text>

                  <Text style={styles.messageText}>
                    {msg.content}
                  </Text>
                </View>
              ))}

              <View style={styles.followRow}>
                <TextInput
                  value={userMessage}
                  onChangeText={setUserMessage}
                  placeholder="Continue asking about this issue..."
                  placeholderTextColor="#71869B"
                  style={styles.followInput}
                  editable={!isLoading}
                />

                <Pressable
                  onPress={handleFollowUp}
                  disabled={!userMessage.trim() || isLoading || !reportId}
                  style={[
                    styles.sendButton,
                    (!userMessage.trim() || isLoading || !reportId) &&
                      styles.disabled,
                  ]}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Ionicons
                      name="arrow-up"
                      size={20}
                      color="#FFFFFF"
                    />
                  )}
                </Pressable>
              </View>

              {isLoading && (
                <Text style={styles.savingText}>
                  Processing your request...
                </Text>
              )}
            </View>
          )}

          <Text style={styles.disclaimer}>
            For guidance only. Have urgent or safety-critical issues
            inspected by a qualified mechanic.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 22,
    paddingBottom: 38,
  },
  topIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: '#153B58',
    borderWidth: 1,
    borderColor: '#28618A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    color: colors.text,
    fontSize: 27,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 25,
  },
  vehicleCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 15,
  },
  vehicleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 7,
  },
  vehicleHeading: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  vehicleHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  vehicleLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  noVehicles: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingVertical: 8,
  },
  noVehiclesText: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  vehiclePicker: {
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 13,
    backgroundColor: '#0A1929',
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectedVehicleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  selectedVehicleText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  vehicleNickname: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  vehicleOptions: {
    marginTop: 8,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  vehicleOption: {
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#0A1929',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  vehicleOptionSelected: {
    backgroundColor: '#123653',
  },
  vehicleOptionInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  vehicleOptionText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  noVehicleOption: {
    padding: 13,
    backgroundColor: '#0A1929',
  },
  noVehicleOptionText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
  },
  vehicleSelectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  vehicleSelectedText: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '700',
  },
  inputCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  label: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 12,
  },
  input: {
    minHeight: 155,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
  },
  helper: {
    color: colors.muted,
    fontSize: 11,
    textAlign: 'right',
    marginTop: 8,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.8,
  },
  loadingCard: {
    alignItems: 'center',
    padding: 25,
  },
  results: {
    marginTop: 28,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  resultHeading: {
    color: colors.cyan,
    fontSize: 10,
    letterSpacing: 1.3,
    fontWeight: '800',
  },
  savedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  savedText: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
  },
  conversationVehicle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#123653',
    borderRadius: 10,
    padding: 11,
    marginBottom: 12,
  },
  conversationVehicleText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  message: {
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
  },
  assistant: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  user: {
    backgroundColor: '#12395B',
    borderWidth: 1,
    borderColor: '#245B88',
  },
  messageLabel: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  messageText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
  },
  followRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  followInput: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    marginRight: 8,
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savingText: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 10,
  },
  disclaimer: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 24,
  },
});
