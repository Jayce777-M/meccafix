import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../theme';

export default function IntroScreen({ navigation }) {
  const [name, setName] = useState('');
  const handleContinue = async () => {
    if (!name.trim()) { Alert.alert('Name required', 'Please enter your name to continue.'); return; }
    await AsyncStorage.setItem('userName', name.trim());
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.logo}><Ionicons name="car-sport" size={36} color={colors.cyan} /></View>
      <Text style={styles.brand}>MeccaFix</Text>
      <Text style={styles.eyebrow}>YOUR AI-POWERED CAR ASSISTANT</Text>
      <Text style={styles.title}>Let's get to know you.</Text>
      <Text style={styles.subtitle}>Enter a name to personalize your vehicle support experience.</Text>
      <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor="#71869B" style={styles.input} returnKeyType="done" onSubmitEditing={handleContinue} />
      <Pressable onPress={handleContinue} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}><Text style={styles.buttonText}>Get started</Text><Ionicons name="arrow-forward" size={18} color="#FFFFFF" /></Pressable>
      <Text style={styles.footer}>Understand the symptoms. Explore the possibilities. Drive informed.</Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 26, justifyContent: 'center' },
  logo: { width: 76, height: 76, borderRadius: 24, backgroundColor: '#123653', borderWidth: 1, borderColor: '#28618A', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
  brand: { color: colors.text, fontSize: 30, fontWeight: '900', textAlign: 'center' },
  eyebrow: { color: colors.cyan, fontSize: 9, letterSpacing: 1.5, fontWeight: '800', textAlign: 'center', marginTop: 6, marginBottom: 58 },
  title: { color: colors.text, fontSize: 25, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 24 },
  input: { minHeight: 54, borderRadius: 15, paddingHorizontal: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.text, marginBottom: 14 },
  button: { minHeight: 54, borderRadius: 15, backgroundColor: colors.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  footer: { color: '#71869B', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 38 },
});
