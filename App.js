
import React, { useEffect, useState } from 'react';
import { Linking, StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors } from './theme';
import { supabase } from './services/supabase';

import IntroScreen from './screens/IntroScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import HomeScreen from './screens/HomeScreen';
import TextInputScreen from './screens/TextInputScreen';
import ImageInputScreen from './screens/ImageInputScreen';
import VoiceInputScreen from './screens/VoiceInputScreen';
import DiagnosisHistoryScreen from './screens/DiagnosisHistoryScreen';
import ReportDetailsScreen from './screens/ReportDetailsScreen';
import SettingsScreen from './screens/SettingsScreen';

const RootStack = createNativeStackNavigator();
const HomeStack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const NAVY = '#0B1A2A';

function HomeStackScreen() {
  return (
    <HomeStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <HomeStack.Screen
        name="HomeMain"
        component={HomeScreen}
        options={{ title: 'Home' }}
      />

      <HomeStack.Screen
        name="Text"
        component={TextInputScreen}
        options={{ title: 'Text Diagnosis' }}
      />

      <HomeStack.Screen
        name="Image"
        component={ImageInputScreen}
        options={{ title: 'Image Diagnosis' }}
      />

      <HomeStack.Screen
        name="Voice"
        component={VoiceInputScreen}
        options={{ title: 'Voice Diagnosis' }}
      />

      <HomeStack.Screen
        name="DiagnosisHistory"
        component={DiagnosisHistoryScreen}
        options={{ title: 'Diagnosis History' }}
      />

      <HomeStack.Screen
        name="ReportDetails"
        component={ReportDetailsScreen}
        options={{ title: 'Saved Report' }}
      />
    </HomeStack.Navigator>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ color, size }) => (
          <Ionicons
            name={route.name === 'Home' ? 'home' : 'settings'}
            size={size}
            color={color}
          />
        ),
        tabBarActiveTintColor: colors.cyan,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: NAVY,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 62 + insets.bottom,
          paddingTop: 7,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 1,
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeStackScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

function AppContent() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    let mounted = true;

    const handleDeepLink = async (url) => {
      if (!url) return;

      try {
        const parsedUrl = new URL(url);
        const queryParams = parsedUrl.searchParams;
        const hashParams = new URLSearchParams(
          parsedUrl.hash.replace(/^#/, '')
        );

        const type =
          queryParams.get('type') || hashParams.get('type');

        const code = queryParams.get('code');

        const accessToken =
          hashParams.get('access_token') ||
          queryParams.get('access_token');

        const refreshToken =
          hashParams.get('refresh_token') ||
          queryParams.get('refresh_token');

        if (type === 'recovery' && mounted) {
          setRecoveryMode(true);
        }

        if (code) {
          const { error } =
            await supabase.auth.exchangeCodeForSession(code);

          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (error) throw error;
        }
      } catch (error) {
        console.error(
          'Could not process authentication link:',
          error.message
        );
      }
    };

    const initializeAuth = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (error) {
        console.error('Could not restore session:', error.message);
      }

      if (mounted) {
        setSession(data?.session ?? null);
        setLoading(false);
      }

      const initialUrl = await Linking.getInitialURL();

      if (initialUrl) {
        await handleDeepLink(initialUrl);
      }
    };

    initializeAuth();

    const linkSubscription = Linking.addEventListener(
      'url',
      ({ url }) => {
        handleDeepLink(url);
      }
    );

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return;

      setSession(newSession);

      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }

      if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
      }
    });

    return () => {
      mounted = false;
      linkSubscription.remove();
      subscription.unsubscribe();
    };
  }, []);

  if (loading) return null;

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={NAVY} />

      <NavigationContainer>
        <RootStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          {recoveryMode && session ? (
            <RootStack.Screen name="ResetPassword">
              {(props) => (
                <ResetPasswordScreen
                  {...props}
                  onPasswordUpdated={() => setRecoveryMode(false)}
                />
              )}
            </RootStack.Screen>
          ) : session ? (
            <RootStack.Screen
              name="Main"
              component={MainTabs}
            />
          ) : (
            <RootStack.Screen
              name="Intro"
              component={IntroScreen}
            />
          )}
        </RootStack.Navigator>
      </NavigationContainer>
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}
