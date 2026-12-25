
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getAllReports } from '../services/diagnosisHistory';

const methods = [
  {
    title: 'Text diagnosis',
    detail: 'Describe symptoms in your own words.',
    icon: 'chatbox-ellipses-outline',
    route: 'Text',
  },
  {
    title: 'Voice diagnosis',
    detail: 'Tell MeccaFix what your car is doing.',
    icon: 'mic-outline',
    route: 'Voice',
  },
  {
    title: 'Image diagnosis',
    detail: 'Share a photo of the issue or component.',
    icon: 'camera-outline',
    route: 'Image',
  },
];

export default function HomeScreen({ navigation }) {
  const [recentReports, setRecentReports] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadRecentReports = useCallback(async () => {
    try {
      const reports = await getAllReports();
      setRecentReports(reports.slice(0, 3));
    } catch (error) {
      console.error('Could not load recent diagnoses:', error);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRecentReports();
    }, [loadRecentReports])
  );

  const formatDate = (date) => {
    if (!date) return 'Recently saved';

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
      return 'Recently saved';
    }

    return parsed.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Ionicons
              name="car-sport"
              size={25}
              color={colors.cyan}
            />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>MeccaFix</Text>
            <Text style={styles.tagline}>
              YOUR AI-POWERED CAR ASSISTANT
            </Text>
          </View>

          <Pressable
            onPress={() => navigation.getParent()?.navigate('Settings')}
            style={styles.settingsButton}
            accessibilityLabel="Open settings"
          >
            <Ionicons
              name="settings-outline"
              size={22}
              color={colors.text}
            />
          </Pressable>
        </View>

        <View style={styles.hero}>
          <View style={styles.eyebrow}>
            <View style={styles.dot} />
            <Text style={styles.eyebrowText}>
              SMARTER VEHICLE SUPPORT
            </Text>
          </View>

          <Text style={styles.heading}>
            What's happening{"\n"}with your car?
          </Text>

          <Text style={styles.description}>
            Choose how you'd like to explain the problem. MeccaFix
            will help you explore possible causes and next steps.
          </Text>

          <View style={styles.heroLine} />
        </View>

        <Text style={styles.sectionLabel}>
          CHOOSE A DIAGNOSIS METHOD
        </Text>

        {methods.map((method) => (
          <Pressable
            key={method.route}
            onPress={() => navigation.navigate(method.route)}
            style={({ pressed }) => [
              styles.methodCard,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.methodIcon}>
              <Ionicons
                name={method.icon}
                size={25}
                color={colors.cyan}
              />
            </View>

            <View style={styles.methodCopy}>
              <Text style={styles.methodTitle}>
                {method.title}
              </Text>
              <Text style={styles.methodDetail}>
                {method.detail}
              </Text>
            </View>

            <Ionicons
              name="arrow-forward"
              size={20}
              color={colors.blue}
            />
          </Pressable>
        ))}

        <Pressable
          onPress={() => navigation.navigate('RepairEstimate')}
          style={({ pressed }) => [styles.estimateCard, pressed && styles.pressed]}
        >
          <View style={styles.estimateIcon}>
            <Ionicons name="calculator-outline" size={25} color={colors.cyan} />
          </View>
          <View style={styles.methodCopy}>
            <Text style={styles.methodTitle}>Repair Cost Estimator</Text>
            <Text style={styles.methodDetail}>
              Get an AI-powered estimate for parts, labor, and total repair costs.
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={20} color={colors.blue} />
        </Pressable>

        <View style={styles.historyHeader}>
          <View>
            <Text style={styles.sectionLabel}>
              YOUR DIAGNOSIS HISTORY
            </Text>
            <Text style={styles.historySubtitle}>
              Pick up where you left off.
            </Text>
          </View>

          <Pressable
            onPress={() => navigation.navigate('DiagnosisHistory')}
            style={styles.viewAllButton}
          >
            <Text style={styles.viewAllText}>View all</Text>
            <Ionicons
              name="arrow-forward"
              size={15}
              color={colors.cyan}
            />
          </Pressable>
        </View>

        {historyLoading ? (
          <ActivityIndicator
            color={colors.cyan}
            style={{ marginVertical: 20 }}
          />
        ) : recentReports.length === 0 ? (
          <View style={styles.emptyHistory}>
            <Ionicons
              name="folder-open-outline"
              size={27}
              color={colors.muted}
            />
            <Text style={styles.emptyTitle}>
              No saved diagnoses yet
            </Text>
            <Text style={styles.emptyText}>
              Your completed diagnoses will appear here.
            </Text>
          </View>
        ) : (
          recentReports.map((report) => (
            <Pressable
              key={report.id}
              onPress={() =>
                navigation.navigate('ReportDetails', {
                  reportId: report.id,
                })
              }
              style={({ pressed }) => [
                styles.recentCard,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.recentIcon}>
                <Ionicons
                  name={
                    report.method === 'image'
                      ? 'camera-outline'
                      : report.method === 'voice'
                        ? 'mic-outline'
                        : 'chatbox-ellipses-outline'
                  }
                  size={20}
                  color={colors.cyan}
                />
              </View>

              <View style={styles.recentCopy}>
                <Text
                  style={styles.recentTitle}
                  numberOfLines={1}
                >
                  {report.title || 'Vehicle diagnosis'}
                </Text>

                <Text style={styles.recentDate}>
                  {formatDate(report.updatedAt || report.createdAt)}
                </Text>
              </View>

              <Ionicons
                name="chevron-forward"
                size={19}
                color={colors.muted}
              />
            </Pressable>
          ))
        )}

        <View style={styles.disclaimer}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={colors.muted}
          />
          <Text style={styles.disclaimerText}>
            AI guidance is informational and does not replace a
            qualified mechanic's inspection.
          </Text>
        </View>
      </ScrollView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: { padding: 22, paddingBottom: 34 },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 36,
  },
  logo: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: '#123653',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    borderWidth: 1,
    borderColor: '#23618A',
  },
  brand: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  tagline: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginTop: 3,
  },
  settingsButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    padding: 22,
    borderRadius: 24,
    backgroundColor: '#102943',
    borderWidth: 1,
    borderColor: '#214967',
    marginBottom: 30,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.cyan,
    marginRight: 8,
  },
  eyebrowText: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  heading: {
    color: colors.text,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  description: {
    color: '#B5C6D8',
    fontSize: 14,
    lineHeight: 22,
    marginTop: 12,
  },
  heroLine: {
    width: 52,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.blue,
    marginTop: 22,
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 1.2,
    fontWeight: '800',
    marginBottom: 13,
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  estimateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#102943',
    borderWidth: 1,
    borderColor: '#23618A',
    marginTop: 12,
  },
  estimateIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  methodIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  methodCopy: { flex: 1 },
  methodTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  methodDetail: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
    paddingRight: 8,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  historySubtitle: {
    color: colors.muted,
    fontSize: 11,
    marginTop: -5,
    marginBottom: 13,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 13,
  },
  viewAllText: {
    color: colors.cyan,
    fontSize: 11,
    fontWeight: '700',
  },
  emptyHistory: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    padding: 20,
    alignItems: 'center',
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 10,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 5,
  },
  recentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    padding: 12,
    marginBottom: 9,
  },
  recentIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  recentCopy: { flex: 1 },
  recentTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  recentDate: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 5,
  },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 23,
    paddingHorizontal: 3,
  },
  disclaimerText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginLeft: 8,
    flex: 1,
  },
});
