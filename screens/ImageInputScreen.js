
import React, { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  Text,
  Pressable,
  Image,
  StyleSheet,
  Alert,
  ActivityIndicator,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';

import { sendChat, sendImage } from '../services/api';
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

export default function ImageInputScreen() {
  const [imageUri, setImageUri] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [responseText, setResponseText] = useState(null);
  const [reportId, setReportId] = useState(null);
  const [diagnosisVehicle, setDiagnosisVehicle] = useState(null);
  const [diagnosis, setDiagnosis] = useState(null);

  // Vehicle profile state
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

      // Use the Home dashboard's selected vehicle as the diagnosis default.
      const selectionKey = await getUserScopedStorageKey(SELECTED_VEHICLE_KEY);
      const homeVehicleId = await AsyncStorage.getItem(selectionKey);
      const homeVehicleExists = safeVehicles.some(
        vehicle => vehicle.id === homeVehicleId
      );
      setSelectedVehicleId(homeVehicleExists ? homeVehicleId : (safeVehicles[0]?.id || null));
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

  const submitImageToGPT = async (uri, vehicle) => {
    setDiagnosisVehicle(vehicle ? { ...vehicle } : null);
    setIsLoading(true);

    try {
      const extension = uri
        .split('.')
        .pop()
        ?.split('?')[0]
        .toLowerCase();

      const mimeType =
        extension === 'png' ? 'image/png' : 'image/jpeg';

      const result = await sendImage(uri, mimeType, vehicle);
      const reply = result.reply;
      const structuredDiagnosis = result.diagnosis;

      const completedMessages = [
        { role: 'assistant', content: reply },
      ];

      setResponseText(reply);
      setChatMessages(completedMessages);
      setDiagnosis(structuredDiagnosis);

      const savedReport = await saveDiagnosisReport({
        title: vehicle
          ? `${vehicleLabel(vehicle)} image diagnosis`
          : 'Image vehicle diagnosis',
        method: 'image',
        imageUri: uri,
        messages: completedMessages,
        reply,
        diagnosis: structuredDiagnosis,
        severity: structuredDiagnosis?.severity || 'Not assessed',

        // Save vehicle details as individual fields
        vehicleId: vehicle?.id || null,
        vehicleName: vehicle ? vehicleLabel(vehicle) : '',
        vehicleNickname: vehicle?.nickname || '',
        vehicleMileage: vehicle?.mileage || '',
      });

      setReportId(savedReport.id);
    } catch (error) {
      console.error('Image diagnosis error:', error.message);

      Alert.alert(
        'Image diagnosis failed',
        error.message ||
          'Something went wrong while analyzing the image.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleImage = async source => {
    if (isLoading) return;

    try {
      const permissionMethod =
        source === 'camera'
          ? ImagePicker.requestCameraPermissionsAsync
          : ImagePicker.requestMediaLibraryPermissionsAsync;

      const { status } = await permissionMethod();

      if (status !== 'granted') {
        Alert.alert(
          'Permission needed',
          'Please allow camera or photo library access in your device settings.'
        );
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              allowsEditing: true,
              quality: 0.8,
            })
          : await ImagePicker.launchImageLibraryAsync({
              allowsEditing: true,
              quality: 0.8,
            });

      if (!result.canceled && result.assets?.[0]?.uri) {
        const uri = result.assets[0].uri;
        const vehicleForReport = selectedVehicle
          ? { ...selectedVehicle }
          : null;

        setImageUri(uri);
        setResponseText(null);
        setChatMessages([]);
        setUserMessage('');
        setReportId(null);

        await submitImageToGPT(uri, vehicleForReport);
      }
    } catch (error) {
      Alert.alert(
        'Unable to open image',
        error.message || 'Please try again.'
      );
    }
  };

  const handleSendFollowUp = async () => {
    if (!userMessage.trim() || isLoading || !reportId) return;

    const updated = [
      ...chatMessages,
      { role: 'user', content: userMessage.trim() },
    ];

    setIsLoading(true);

    try {
      const result = await sendChat(updated, diagnosisVehicle);
      const reply = result.reply;
      const structuredDiagnosis = result.diagnosis;

      const completedMessages = [
        ...updated,
        { role: 'assistant', content: reply },
      ];

      await updateDiagnosisReport(reportId, {
        messages: completedMessages,
        reply,
        diagnosis: structuredDiagnosis,
        severity: structuredDiagnosis?.severity || 'Not assessed',
      });

      setChatMessages(completedMessages);
      setResponseText(reply);
      setDiagnosis(structuredDiagnosis);
      setUserMessage('');
    } catch (error) {
      Alert.alert(
        'Follow-up failed',
        error.message || 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const resetImage = () => {
    setImageUri(null);
    setResponseText(null);
    setDiagnosis(null);
    setChatMessages([]);
    setReportId(null);
    setDiagnosisVehicle(null);
    setUserMessage('');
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
              name="scan-outline"
              size={26}
              color={colors.cyan}
            />
          </View>

          <Text style={styles.title}>Show us the problem</Text>

          <Text style={styles.subtitle}>
            Take a photo or choose an image of the dashboard warning,
            damaged part, leak, or other visible issue.
          </Text>

          {/* VEHICLE SELECTION */}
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
              Select the vehicle you're taking a photo of.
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

          {/* IMAGE ACTIONS */}
          <View style={styles.actions}>
            <Pressable
              onPress={() => handleImage('camera')}
              style={styles.actionCard}
              disabled={isLoading}
            >
              <Ionicons
                name="camera-outline"
                size={25}
                color={colors.cyan}
              />
              <Text style={styles.actionTitle}>Take photo</Text>
              <Text style={styles.actionDetail}>Use your camera</Text>
            </Pressable>

            <Pressable
              onPress={() => handleImage('gallery')}
              style={styles.actionCard}
              disabled={isLoading}
            >
              <Ionicons
                name="images-outline"
                size={25}
                color={colors.cyan}
              />
              <Text style={styles.actionTitle}>Choose photo</Text>
              <Text style={styles.actionDetail}>
                Select from gallery
              </Text>
            </Pressable>
          </View>

          {imageUri && (
            <View style={styles.previewCard}>
              <Text style={styles.label}>SELECTED IMAGE</Text>

              <Image
                source={{ uri: imageUri }}
                style={styles.preview}
                resizeMode="cover"
              />

              <Pressable
                style={styles.changeButton}
                disabled={isLoading}
                onPress={resetImage}
              >
                <Ionicons
                  name="refresh-outline"
                  size={16}
                  color={colors.cyan}
                />
                <Text style={styles.changeText}>
                  Choose another image
                </Text>
              </Pressable>
            </View>
          )}

          {isLoading && (
            <View style={styles.loading}>
              <ActivityIndicator
                size="small"
                color={colors.cyan}
              />
              <Text style={styles.loadingText}>
                Analyzing your image...
              </Text>
            </View>
          )}

          {responseText && (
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
                  onPress={handleSendFollowUp}
                  disabled={
                    !userMessage.trim() || isLoading || !reportId
                  }
                  style={[
                    styles.sendButton,
                    (!userMessage.trim() || isLoading || !reportId) &&
                      styles.disabled,
                  ]}
                >
                  {isLoading ? (
                    <ActivityIndicator
                      size="small"
                      color="#FFFFFF"
                    />
                  ) : (
                    <Ionicons
                      name="arrow-up"
                      size={20}
                      color="#FFFFFF"
                    />
                  )}
                </Pressable>
              </View>
            </View>
          )}

          <Text style={styles.disclaimer}>
            AI image analysis may miss details. Never rely on a photo
            alone for safety-critical decisions.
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
    marginBottom: 23,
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
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionCard: {
    flex: 1,
    minHeight: 125,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    padding: 15,
    justifyContent: 'center',
  },
  actionTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
  },
  actionDetail: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  previewCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginTop: 22,
  },
  label: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 12,
  },
  preview: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },
  changeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 13,
    gap: 7,
  },
  changeText: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '700',
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    gap: 10,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 13,
  },
  results: {
    marginTop: 24,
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
  disabled: {
    opacity: 0.45,
  },
  disclaimer: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 24,
  },
});
