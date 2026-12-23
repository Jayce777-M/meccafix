
import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar, Platform } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

import IntroScreen from './screens/IntroScreen';
import HomeScreen from './screens/HomeScreen';
import TextInputScreen from './screens/TextInputScreen';
import ImageInputScreen from './screens/ImageInputScreen';
import VoiceInputScreen from './screens/VoiceInputScreen';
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
      <HomeStack.Screen name="Text" component={TextInputScreen} />
      <HomeStack.Screen name="Image" component={ImageInputScreen} />
      <HomeStack.Screen name="Voice" component={VoiceInputScreen} />
    </HomeStack.Navigator>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,

        tabBarIcon: ({ color, size }) => {
          const iconName =
            route.name === 'Home' ? 'home' : 'settings';

          return (
            <Ionicons
              name={iconName}
              size={size}
              color={color}
            />
          );
        },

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
  const [initialRoute, setInitialRoute] = useState(null);

  useEffect(() => {
    const checkUserName = async () => {
      try {
        const name = await AsyncStorage.getItem('userName');
        setInitialRoute(name ? 'Main' : 'Intro');
      } catch (error) {
        console.error('Could not load user profile:', error);
        setInitialRoute('Intro');
      }
    };

    checkUserName();
  }, []);

  if (!initialRoute) return null;

  return (
    <>
      <StatusBar
        barStyle="light-content"
        backgroundColor={NAVY}
      />

      <NavigationContainer>
        <RootStack.Navigator
          initialRouteName={initialRoute}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <RootStack.Screen name="Intro" component={IntroScreen} />
          <RootStack.Screen name="Main" component={MainTabs} />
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
