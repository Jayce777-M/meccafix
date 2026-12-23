import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';

const methods = [
  { title: 'Text diagnosis', detail: 'Describe symptoms in your own words.', icon: 'chatbox-ellipses-outline', route: 'Text' },
  { title: 'Voice diagnosis', detail: 'Tell MeccaFix what your car is doing.', icon: 'mic-outline', route: 'Voice' },
  { title: 'Image diagnosis', detail: 'Share a photo of the issue or component.', icon: 'camera-outline', route: 'Image' },
];

export default function HomeScreen({ navigation }) {
  return (
    <BackgroundWrapper>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.brandRow}>
          <View style={styles.logo}><Ionicons name="car-sport" size={25} color={colors.cyan} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>MeccaFix</Text>
            <Text style={styles.tagline}>YOUR AI-POWERED CAR ASSISTANT</Text>
          </View>
          <Pressable onPress={() => navigation.getParent()?.navigate('Settings')} style={styles.settingsButton} accessibilityLabel="Open settings">
            <Ionicons name="settings-outline" size={22} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.hero}>
          <View style={styles.eyebrow}><View style={styles.dot} /><Text style={styles.eyebrowText}>SMARTER VEHICLE SUPPORT</Text></View>
          <Text style={styles.heading}>What's happening{"\n"}with your car?</Text>
          <Text style={styles.description}>Choose how you'd like to explain the problem. MeccaFix will help you explore possible causes and next steps.</Text>
          <View style={styles.heroLine} />
        </View>

        <Text style={styles.sectionLabel}>CHOOSE A DIAGNOSIS METHOD</Text>
        {methods.map((method, index) => (
          <Pressable key={method.route} onPress={() => navigation.navigate(method.route)} style={({ pressed }) => [styles.methodCard, pressed && styles.pressed]}>
            <View style={styles.methodIcon}><Ionicons name={method.icon} size={25} color={colors.cyan} /></View>
            <View style={styles.methodCopy}>
              <Text style={styles.methodTitle}>{method.title}</Text>
              <Text style={styles.methodDetail}>{method.detail}</Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color={colors.blue} />
          </Pressable>
        ))}
        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={18} color={colors.muted} />
          <Text style={styles.disclaimerText}>AI guidance is informational and does not replace a qualified mechanic's inspection.</Text>
        </View>
      </ScrollView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: { padding: 22, paddingBottom: 34 },
  brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 36 },
  logo: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#123653', alignItems: 'center', justifyContent: 'center', marginRight: 12, borderWidth: 1, borderColor: '#23618A' },
  brand: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: 0.2 },
  tagline: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 1.1, marginTop: 3 },
  settingsButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  hero: { padding: 22, borderRadius: 24, backgroundColor: '#102943', borderWidth: 1, borderColor: '#214967', marginBottom: 30 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.cyan, marginRight: 8 },
  eyebrowText: { color: colors.cyan, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  heading: { color: colors.text, fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.7 },
  description: { color: '#B5C6D8', fontSize: 14, lineHeight: 22, marginTop: 12 },
  heroLine: { width: 52, height: 4, borderRadius: 2, backgroundColor: colors.blue, marginTop: 22 },
  sectionLabel: { color: colors.muted, fontSize: 10, letterSpacing: 1.2, fontWeight: '800', marginBottom: 13 },
  methodCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: 12 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  methodIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#153B58', alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  methodCopy: { flex: 1 },
  methodTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  methodDetail: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4, paddingRight: 8 },
  disclaimer: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 16, paddingHorizontal: 3 },
  disclaimerText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginLeft: 8, flex: 1 },
});
