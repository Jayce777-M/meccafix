
import React, { useState } from 'react';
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
import {
  useAudioRecorder,
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorderState,
} from 'expo-audio';

import { sendChat, sendVoice } from '../services/api';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import {
  saveDiagnosisReport,
  updateDiagnosisReport,
} from '../services/diagnosisHistory';

export default function VoiceInputScreen() {
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  const [transcript, setTranscript] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [reportId, setReportId] = useState(null);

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

      const result = await sendVoice(uri);

      const text = result.transcript || '';
      const reply = result.reply || '';

      if (!reply) {
        throw new Error('The AI did not return a diagnosis.');
      }

      const completedMessages = [
        { role: 'user', content: text },
        { role: 'assistant', content: reply },
      ];

      setTranscript(text);
      setChatMessages(completedMessages);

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
        severity: 'Not assessed',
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
      const reply = await sendChat(updatedMessages);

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
      });

      setChatMessages(completedMessages);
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
