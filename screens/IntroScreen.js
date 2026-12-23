
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { supabase } from '../services/supabase';

export default function IntroScreen() {
  const [isSignUp, setIsSignUp] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAuth = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing information', 'Enter your email and password.');
      return;
    }

    if (isSignUp && !name.trim()) {
      Alert.alert('Name required', 'Please enter your name.');
      return;
    }

    if (password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }

    setLoading(true);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { full_name: name.trim() },
          },
        });

        if (error) throw error;

        if (data.session) {
          Alert.alert('Welcome to MeccaFix', 'Your account has been created.');
        } else {
          Alert.alert(
            'Check your email',
            'We sent you a confirmation link. Confirm your email, then return here to sign in.'
          );
          setIsSignUp(false);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) throw error;
      }
    } catch (error) {
      Alert.alert('Authentication error', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      Alert.alert(
        'Email required',
        'Enter your account email address first.'
      );
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
         normalizedEmail,
        {
          redirectTo: 'https://meccafix-api.onrender.com/reset-password',
        }
      );

      if (error) throw error;

      Alert.alert(
        'Check your email',
        'If an account exists for this email, you will receive a password reset link. Follow the instructions to reset your password.'
      );
    } catch (error) {
      Alert.alert('Password reset error', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.logo}>
        <Ionicons name="car-sport" size={36} color={colors.cyan} />
      </View>

      <Text style={styles.brand}>MeccaFix</Text>
      <Text style={styles.eyebrow}>YOUR AI-POWERED CAR ASSISTANT</Text>

      <Text style={styles.title}>
        {isSignUp ? 'Create your account.' : 'Welcome back.'}
      </Text>

      <Text style={styles.subtitle}>
        {isSignUp
          ? 'Create an account to access your personal vehicle support.'
          : 'Sign in to continue diagnosing and managing your vehicles.'}
      </Text>

      {isSignUp && (
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Your name"
          placeholderTextColor="#71869B"
          style={styles.input}
          autoCapitalize="words"
        />
      )}

      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email address"
        placeholderTextColor="#71869B"
        style={styles.input}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />

      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Password (at least 8 characters)"
        placeholderTextColor="#71869B"
        style={styles.input}
        secureTextEntry
        autoCapitalize="none"
      />

      {!isSignUp && (
        <Pressable
          onPress={handleForgotPassword}
          disabled={loading}
          style={styles.forgotButton}
        >
          <Text style={styles.forgotText}>Forgot password?</Text>
        </Pressable>
      )}

      <Pressable
        onPress={handleAuth}
        disabled={loading}
        style={({ pressed }) => [
          styles.button,
          pressed && { opacity: 0.8 },
          loading && { opacity: 0.7 },
        ]}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={styles.buttonText}>
              {isSignUp ? 'Create account' : 'Sign in'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </>
        )}
      </Pressable>

      <Pressable
        style={styles.switchButton}
        onPress={() => setIsSignUp(!isSignUp)}
      >
        <Text style={styles.switchText}>
          {isSignUp
            ? 'Already have an account? Sign in'
            : "Don't have an account? Create one"}
        </Text>
      </Pressable>

      <Text style={styles.footer}>
        Understand the symptoms. Explore the possibilities. Drive informed.
      </Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: 26,
    justifyContent: 'center',
  },
  logo: {
    width: 76,
    height: 76,
    borderRadius: 24,
    backgroundColor: '#123653',
    borderWidth: 1,
    borderColor: '#28618A',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 16,
  },
  brand: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
  },
  eyebrow: {
    color: colors.cyan,
    fontSize: 9,
    letterSpacing: 1.5,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 42,
  },
  title: {
    color: colors.text,
    fontSize: 25,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 24,
  },
  input: {
    minHeight: 54,
    borderRadius: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    marginBottom: 14,
  },
  forgotButton: {
    alignSelf: 'flex-end',
    paddingVertical: 8,
    marginTop: -6,
    marginBottom: 10,
  },
  forgotText: {
    color: colors.cyan,
    fontSize: 13,
    fontWeight: '700',
  },
  button: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: colors.blue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 4,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  switchButton: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  switchText: {
    color: colors.cyan,
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    color: '#71869B',
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 20,
  },
});
