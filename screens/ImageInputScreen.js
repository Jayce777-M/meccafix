
import React, { useState } from 'react';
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
import * as ImagePicker from 'expo-image-picker';

import { sendChat, sendImage } from '../services/api';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import {
  saveDiagnosisReport,
  updateDiagnosisReport,
} from '../services/diagnosisHistory';

export default function ImageInputScreen() {
  const [imageUri, setImageUri] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [responseText, setResponseText] = useState(null);
  const [reportId, setReportId] = useState(null);

  const handleImage = async (source) => {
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

        setImageUri(uri);
        setResponseText(null);
        setChatMessages([]);
        setUserMessage('');
        setReportId(null);

        await submitImageToGPT(uri);
      }
    } catch (error) {
      Alert.alert(
        'Unable to open image',
        error.message || 'Please try again.'
      );
    }
  };

  const submitImageToGPT = async (uri) => {
    setIsLoading(true);

    try {
      const extension = uri
        .split('.')
        .pop()
        ?.split('?')[0]
        .toLowerCase();

      const mimeType =
        extension === 'png' ? 'image/png' : 'image/jpeg';

      const reply = await sendImage(uri, mimeType);

      const completedMessages = [
        { role: 'assistant', content: reply },
      ];

      setResponseText(reply);
      setChatMessages(completedMessages);

      const savedReport = await saveDiagnosisReport({
        title: 'Image vehicle diagnosis',
        method: 'image',
        imageUri: uri,
        messages: completedMessages,
        reply,
        severity: 'Not assessed',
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

  const handleSendFollowUp = async () => {
    if (!userMessage.trim() || isLoading || !reportId) return;

    const updated = [
      ...chatMessages,
      { role: 'user', content: userMessage.trim() },
    ];

    setIsLoading(true);

    try {
      const reply = await sendChat(updated);

      const completedMessages = [
        ...updated,
        { role: 'assistant', content: reply },
      ];

      await updateDiagnosisReport(reportId, {
        messages: completedMessages,
        reply,
      });

      setChatMessages(completedMessages);
      setResponseText(reply);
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
                onPress={() => {
                  setImageUri(null);
                  setResponseText(null);
                  setChatMessages([]);
                  setReportId(null);
                  setUserMessage('');
                }}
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
