import React, { useState } from 'react';
import { Alert, View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { sendChat } from '../services/api';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';

export default function TextInputScreen() {
  const [description, setDescription] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [userMessage, setUserMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async () => {
    if (!description.trim() || isLoading) return;
    const question = description.trim();
    setChatMessages([{ role: 'user', content: question }]);
    setIsLoading(true);
    try {
      const reply = await sendChat([{ role: 'user', content: question }]);
      setChatMessages([{ role: 'user', content: question }, { role: 'assistant', content: reply }]);
      setDescription('');
    } catch (err) {
      Alert.alert('Diagnosis failed', err.message || 'Please check your connection and try again.');
    } finally { setIsLoading(false); }
  };

  const handleFollowUp = async () => {
    if (!userMessage.trim() || isLoading) return;
    const updated = [...chatMessages, { role: 'user', content: userMessage.trim() }];
    setChatMessages(updated); setUserMessage(''); setIsLoading(true);
    try {
      const reply = await sendChat(updated);
      setChatMessages([...updated, { role: 'assistant', content: reply }]);
    } catch (err) {
      Alert.alert('Follow-up failed', err.message || 'Please try again.');
    } finally { setIsLoading(false); }
  };

  return (
    <BackgroundWrapper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topIcon}><Ionicons name="chatbox-ellipses-outline" size={25} color={colors.cyan} /></View>
          <Text style={styles.title}>Describe the issue</Text>
          <Text style={styles.subtitle}>Tell us what your vehicle is doing, when it happens, and any warning lights you notice.</Text>
          <View style={styles.inputCard}>
            <Text style={styles.label}>WHAT'S GOING ON?</Text>
            <TextInput multiline textAlignVertical="top" placeholder="Example: My car makes a clicking sound when I turn the key, but the engine won't start..." placeholderTextColor="#71869B" style={styles.input} value={description} onChangeText={setDescription} />
            <Text style={styles.helper}>{description.length} characters</Text>
          </View>
          <Pressable style={({ pressed }) => [styles.primaryButton, (!description.trim() || isLoading) && styles.disabled, pressed && styles.pressed]} onPress={handleSubmit} disabled={!description.trim() || isLoading}>
            {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="sparkles" size={19} color="#FFFFFF" /><Text style={styles.primaryText}>Analyze car issue</Text></>}
          </Pressable>
          {chatMessages.length > 0 && <View style={styles.results}>
            <Text style={styles.resultHeading}>DIAGNOSIS</Text>
            {chatMessages.map((msg, index) => <View key={index} style={[styles.message, msg.role === 'assistant' ? styles.assistant : styles.user]}>
              <Text style={styles.messageLabel}>{msg.role === 'assistant' ? 'MECCAFIX AI' : 'YOU'}</Text>
              <Text style={styles.messageText}>{msg.content}</Text>
            </View>)}
            <View style={styles.followRow}>
              <TextInput value={userMessage} onChangeText={setUserMessage} placeholder="Ask a follow-up..." placeholderTextColor="#71869B" style={styles.followInput} editable={!isLoading} />
              <Pressable onPress={handleFollowUp} disabled={!userMessage.trim() || isLoading} style={styles.sendButton}><Ionicons name="arrow-up" size={20} color="#FFFFFF" /></Pressable>
            </View>
          </View>}
          <Text style={styles.disclaimer}>For guidance only. Have urgent or safety-critical issues inspected by a qualified mechanic.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: { padding: 22, paddingBottom: 38 },
  topIcon: { width: 54, height: 54, borderRadius: 17, backgroundColor: '#153B58', borderWidth: 1, borderColor: '#28618A', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  title: { color: colors.text, fontSize: 27, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 25 },
  inputCard: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 16 },
  label: { color: colors.cyan, fontSize: 10, fontWeight: '800', letterSpacing: 1.1, marginBottom: 12 },
  input: { minHeight: 155, color: colors.text, fontSize: 15, lineHeight: 22 },
  helper: { color: colors.muted, fontSize: 11, textAlign: 'right', marginTop: 8 },
  primaryButton: { minHeight: 54, borderRadius: 16, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, marginTop: 16 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  results: { marginTop: 28 },
  resultHeading: { color: colors.cyan, fontSize: 10, letterSpacing: 1.3, fontWeight: '800', marginBottom: 12 },
  message: { borderRadius: 16, padding: 15, marginBottom: 10 },
  assistant: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  user: { backgroundColor: '#12395B', borderWidth: 1, borderColor: '#245B88' },
  messageLabel: { color: colors.cyan, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 8 },
  messageText: { color: colors.text, fontSize: 14, lineHeight: 21 },
  followRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  followInput: { flex: 1, minHeight: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.text, marginRight: 8 },
  sendButton: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 24 },
});
