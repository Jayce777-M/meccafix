
import React, { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Alert,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  useAudioRecorder,
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorderState,
} from 'expo-audio';

import { sendChat, sendVoice } from '../services/api';
import BackgroundWrapper from '../components/BackgroundWrapper';
import DiagnosisCard from '../components/DiagnosisCard';
import { colors } from '../theme';
import {
  saveDiagnosisReport,
  updateDiagnosisReport,
} from '../services/diagnosisHistory';
import { getAllVehicles } from '../services/vehicleProfiles';
import { getUserScopedStorageKey } from '../services/userStorage';

const SELECTED_VEHICLE_KEY = '@meccafix_home_selected_vehicle';

export default function VoiceInputScreen() {
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  const [transcript, setTranscript] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [reportId, setReportId] = useState(null);
  const [diagnosisVehicle, setDiagnosisVehicle] = useState(null);
  const [diagnosis, setDiagnosis] = useState(null);

  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [showVehiclePicker, setShowVehiclePicker] = useState(false);
  const [vehiclesLoading, setVehiclesLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      loadVehicles();
    }, [])
  );

  const loadVehicles = async () => {
    try {
      const savedVehicles = await getAllVehicles();
      const safeVehicles = Array.isArray(savedVehicles) ? savedVehicles : [];
      setVehicles(safeVehicles);

      // Use the Home dashboard's selected vehicle as the diagnosis default.
      const selectionKey = await getUserScopedStorageKey(SELECTED_VEHICLE_KEY);
      const homeVehicleId = await AsyncStorage.getItem(selectionKey);
      const homeVehicleExists = safeVehicles.some(
        vehicle => vehicle.id === homeVehicleId
      );
      setSelectedVehicleId(homeVehicleExists ? homeVehicleId : (safeVehicles[0]?.id || null));
    } catch (error) {
      console.error('Failed to load vehicles:', error);
      Alert.alert('Garage error', 'Could not load your saved vehicles.');
    } finally {
      setVehiclesLoading(false);
    }
  };

  const selectedVehicle = vehicles.find(
    (vehicle) => vehicle.id === selectedVehicleId
  );

  const getVehicleName = (vehicle) => {
    if (!vehicle) return '';

    return `${vehicle.year} ${vehicle.make} ${vehicle.model}`;
  };

  const startRecording = async () => {
    if (isStarting || isLoading || recorderState.isRecording) return;

    setIsStarting(true);

    try {
      const permission =
        await AudioModule.requestRecordingPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Microphone permission needed',
          'Please allow MeccaFix to access your microphone.'
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
    } catch (error) {
      console.error('Recording initialization failed:', error);

      Alert.alert(
        'Recording error',
        error?.message ||
          'Could not start recording. Close any active call or app using the microphone and try again.'
      );
    } finally {
      setIsStarting(false);
    }
  };

  const stopRecording = async () => {
    if (!recorderState.isRecording || isLoading) return;

    setIsLoading(true);

    try {
      await audioRecorder.stop();

      const uri = audioRecorder.uri;

      if (!uri) {
        throw new Error('Recording file was not created.');
      }

      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });

      const vehicleForDiagnosis = selectedVehicle ? { ...selectedVehicle } : null;
      setDiagnosisVehicle(vehicleForDiagnosis);
      const result = await sendVoice(uri, vehicleForDiagnosis);

      const text = result.transcript || '';
      const reply = result.reply || '';
      const structuredDiagnosis = result.diagnosis || null;

      if (!reply) {
        throw new Error('The AI did not return a diagnosis.');
      }

      const completedMessages = [
        { role: 'user', content: text },
        { role: 'assistant', content: reply },
      ];

      setTranscript(text);
      setChatMessages(completedMessages);
      setDiagnosis(structuredDiagnosis);

      const vehicleDetails = vehicleForDiagnosis
        ? {
            vehicleId: vehicleForDiagnosis.id,
            vehicleName: getVehicleName(vehicleForDiagnosis),
            vehicleNickname: vehicleForDiagnosis.nickname || '',
            vehicleMileage: vehicleForDiagnosis.mileage || '',
          }
        : {
            vehicleId: null,
            vehicleName: '',
            vehicleNickname: '',
            vehicleMileage: '',
          };

      const savedReport = await saveDiagnosisReport({
        title: text
          ? text.length > 55
            ? `${text.slice(0, 55)}...`
            : text
          : 'Voice vehicle diagnosis',
        method: 'voice',
        transcript: text,
        messages: completedMessages,
        reply,
        diagnosis: structuredDiagnosis,
        severity: structuredDiagnosis?.severity || 'Not assessed',
        ...vehicleDetails,
      });

      setReportId(savedReport.id);
    } catch (error) {
      console.error('Voice processing failed:', error);

      Alert.alert(
        'Voice diagnosis error',
        error?.message ||
          'Something went wrong during voice analysis.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUp = async () => {
    if (!userMessage.trim() || isLoading || !reportId) return;

    const updatedMessages = [
      ...chatMessages,
      {
        role: 'user',
        content: userMessage.trim(),
      },
    ];

    setIsLoading(true);

    try {
      const result = await sendChat(updatedMessages, diagnosisVehicle);
      const reply = result.reply;
      const structuredDiagnosis = result.diagnosis;

      const completedMessages = [
        ...updatedMessages,
        {
          role: 'assistant',
          content: reply,
        },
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
      console.error('Voice follow-up failed:', error);

      Alert.alert(
        'Follow-up failed',
        error.message || 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const recording = recorderState.isRecording;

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
              name="mic-outline"
              size={26}
              color={colors.cyan}
            />
          </View>

          <Text style={styles.title}>Talk us through it</Text>

          <Text style={styles.subtitle}>
            Describe the symptoms, or record the sound your vehicle
            is making. Speak clearly and include when the issue happens.
          </Text>

          <View style={styles.vehicleSection}>
            <View style={styles.vehicleHeading}>
              <Ionicons
                name="car-sport-outline"
                size={19}
                color={colors.cyan}
              />
              <Text style={styles.vehicleHeadingText}>YOUR VEHICLE</Text>
            </View>

            <Pressable
              style={[
                styles.vehicleSelector,
                (recording || isLoading || isStarting) &&
                  styles.disabled,
              ]}
              onPress={() => setShowVehiclePicker(!showVehiclePicker)}
              disabled={recording || isLoading || isStarting}
            >
              <View style={styles.vehicleSelectorInfo}>
                <Text style={styles.vehicleSelectorTitle}>
                  {selectedVehicle
                    ? getVehicleName(selectedVehicle)
                    : 'No vehicle selected'}
                </Text>

                <Text style={styles.vehicleSelectorSubtitle}>
                  {selectedVehicle?.nickname
                    ? selectedVehicle.nickname
                    : selectedVehicle
                      ? 'Selected from My Garage'
                      : 'Choose a vehicle from My Garage'}
                </Text>
              </View>

              {vehiclesLoading ? (
                <ActivityIndicator color={colors.cyan} />
              ) : (
                <Ionicons
                  name={showVehiclePicker ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={colors.cyan}
                />
              )}
            </Pressable>

            {showVehiclePicker && !vehiclesLoading && (
              <View style={styles.vehicleOptions}>
                <Pressable
                  style={styles.vehicleOption}
                  onPress={() => {
                    setSelectedVehicleId(null);
                    setShowVehiclePicker(false);
                  }}
                >
                  <View style={styles.vehicleOptionInfo}>
                    <Text style={styles.vehicleOptionTitle}>
                      No vehicle
                    </Text>
                    <Text style={styles.vehicleOptionSubtitle}>
                      Continue without linking a vehicle
                    </Text>
                  </View>

                  {!selectedVehicleId && (
                    <Ionicons
                      name="checkmark-circle"
                      size={19}
                      color={colors.cyan}
                    />
                  )}
                </Pressable>

                {vehicles.map((vehicle) => {
                  const isSelected =
                    selectedVehicleId === vehicle.id;

                  return (
                    <Pressable
                      key={vehicle.id}
                      style={styles.vehicleOption}
                      onPress={() => {
                        setSelectedVehicleId(vehicle.id);
                        setShowVehiclePicker(false);
                      }}
                    >
                      <View style={styles.vehicleOptionInfo}>
                        <Text style={styles.vehicleOptionTitle}>
                          {getVehicleName(vehicle)}
                        </Text>

                        <Text style={styles.vehicleOptionSubtitle}>
                          {vehicle.nickname
                            ? vehicle.nickname
                            : 'My Garage'}
                          {vehicle.mileage
                            ? ` • ${vehicle.mileage} miles`
                            : ''}
                        </Text>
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
              </View>
            )}

            {!vehiclesLoading && vehicles.length === 0 && (
              <Text style={styles.garageHint}>
                No vehicles saved yet. You can add one in Settings
                under My Garage, or continue without selecting one.
              </Text>
            )}
          </View>

          <View style={styles.recorderCard}>
            <View
              style={[
                styles.micCircle,
                recording && styles.micActive,
              ]}
            >
              <Ionicons
                name={recording ? 'radio' : 'mic'}
                size={38}
                color={recording ? '#FFFFFF' : colors.cyan}
              />
            </View>

            <Text style={styles.recorderTitle}>
              {recording
                ? 'Recording in progress'
                : isStarting
                  ? 'Preparing microphone...'
                  : 'Ready when you are'}
            </Text>

            <Text style={styles.recorderHint}>
              {recording
                ? 'Describe the issue, then stop when finished.'
                : 'Tap below to record your car issue.'}
            </Text>

            <Pressable
              onPress={recording ? stopRecording : startRecording}
              disabled={isLoading || isStarting}
              style={({ pressed }) => [
                styles.recordButton,
                recording && styles.stopButton,
                (isLoading || isStarting) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {isLoading || isStarting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons
                    name={recording ? 'stop' : 'mic'}
                    size={19}
                    color="#FFFFFF"
                  />
                  <Text style={styles.recordText}>
                    {recording ? 'Stop & analyze' : 'Start recording'}
                  </Text>
                </>
              )}
            </Pressable>

            <Text style={styles.smallNote}>
              Avoid recording while you're on a phone call or using
              another app's microphone.
            </Text>
          </View>

          {isLoading && (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.cyan} />
              <Text style={styles.loadingText}>
                Transcribing and analyzing your recording...
              </Text>
            </View>
          )}

          {transcript ? (
            <View style={styles.transcriptCard}>
              <Text style={styles.label}>TRANSCRIPTION</Text>
              <Text style={styles.transcriptText}>
                {transcript}
              </Text>
            </View>
          ) : null}

          {chatMessages.length > 0 && (
            <View style={styles.results}>
              <View style={styles.resultHeader}>
                <Text style={styles.label}>MECCAFIX DIAGNOSIS</Text>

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

              {selectedVehicle && (
                <View style={styles.linkedVehicle}>
                  <Ionicons
                    name="car-sport-outline"
                    size={16}
                    color={colors.cyan}
                  />
                  <Text style={styles.linkedVehicleText}>
                    {getVehicleName(selectedVehicle)} linked to this report
                  </Text>
                </View>
              )}

              <DiagnosisCard diagnosis={diagnosis} />

              {chatMessages.map((message, index) => (
                <View
                  key={index}
                  style={[
                    styles.responseBox,
                    message.role === 'user' && styles.userMessage,
                  ]}
                >
                  <Text style={styles.messageLabel}>
                    {message.role === 'user' ? 'YOU' : 'MECCAFIX AI'}
                  </Text>

                  <Text style={styles.responseText}>
                    {message.content}
                  </Text>
                </View>
              ))}

              <View style={styles.followRow}>
                <TextInput
                  value={userMessage}
                  onChangeText={setUserMessage}
                  placeholder="Ask a follow-up..."
                  placeholderTextColor="#71869B"
                  style={styles.followInput}
                  editable={!isLoading && !!reportId}
                />

                <Pressable
                  onPress={handleFollowUp}
                  disabled={
                    !userMessage.trim() || isLoading || !reportId
                  }
                  style={[
                    styles.sendButton,
                    (!userMessage.trim() || isLoading || !reportId) &&
                      styles.disabled,
                  ]}
                >
                  <Ionicons
                    name="arrow-up"
                    size={20}
                    color="#FFFFFF"
                  />
                </Pressable>
              </View>
            </View>
          )}

          <Text style={styles.disclaimer}>
            AI guidance is informational. Seek professional help for
            safety-critical vehicle problems.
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
    marginBottom: 24,
  },
  vehicleSection: {
    marginBottom: 20,
  },
  vehicleHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  vehicleHeadingText: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  vehicleSelector: {
    minHeight: 66,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vehicleSelectorInfo: {
    flex: 1,
    marginRight: 10,
  },
  vehicleSelectorTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  vehicleSelectorSubtitle: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  vehicleOptions: {
    marginTop: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    overflow: 'hidden',
  },
  vehicleOption: {
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  vehicleOptionInfo: {
    flex: 1,
    marginRight: 10,
  },
  vehicleOptionTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  vehicleOptionSubtitle: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 4,
  },
  garageHint: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 9,
  },
  linkedVehicle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 12,
  },
  linkedVehicleText: {
    color: colors.muted,
    fontSize: 11,
    flex: 1,
  },
  recorderCard: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  micCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#153B58',
    borderWidth: 1,
    borderColor: '#28618A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  micActive: {
    backgroundColor: colors.blue,
    borderColor: '#70B1FF',
  },
  recorderTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  recorderHint: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 7,
  },
  recordButton: {
    width: '100%',
    minHeight: 52,
    borderRadius: 15,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
    marginTop: 22,
  },
  stopButton: {
    backgroundColor: '#D94E67',
  },
  recordText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  smallNote: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 15,
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginTop: 20,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 12,
  },
  transcriptCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginTop: 22,
  },
  label: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 10,
  },
  transcriptText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
  },
  results: {
    marginTop: 22,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  responseBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  userMessage: {
    backgroundColor: '#12395B',
    borderColor: '#245B88',
  },
  messageLabel: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  responseText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 22,
  },
  followRow: {
    flexDirection: 'row',
    marginTop: 12,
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
  disclaimer: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 24,
  },
});
