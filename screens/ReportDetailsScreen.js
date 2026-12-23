
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getReportById } from '../services/diagnosisHistory';

export default function ReportDetailsScreen({ route, navigation }) {
  const { reportId } = route.params || {};
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    try {
      setLoading(true);
      const savedReport = await getReportById(reportId);
      setReport(savedReport);
    } catch (error) {
      Alert.alert('Unable to load report', error.message);
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useFocusEffect(
    useCallback(() => {
      loadReport();
    }, [loadReport])
  );

  const formatDate = (date) => {
    if (!date) return 'Date unavailable';

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
      return 'Date unavailable';
    }

    return parsed.toLocaleString([], {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const handleContinueDiagnosis = () => {
    if (!report?.id) {
      Alert.alert('Unable to continue', 'The report ID is missing.');
      return;
    }

    navigation.navigate('Text', {
      resumeReportId: report.id,
    });
  };

  if (loading) {
    return (
      <BackgroundWrapper>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.cyan} />
          <Text style={styles.loadingText}>Loading report...</Text>
        </View>
      </BackgroundWrapper>
    );
  }

  if (!report) {
    return (
      <BackgroundWrapper>
        <View style={styles.center}>
          <Ionicons
            name="document-text-outline"
            size={45}
            color={colors.muted}
          />
          <Text style={styles.emptyTitle}>Report not found</Text>
          <Text style={styles.emptyText}>
            This report may have been deleted.
          </Text>
        </View>
      </BackgroundWrapper>
    );
  }

  const messages = Array.isArray(report.messages)
    ? report.messages
    : [];

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerIcon}>
          <Ionicons
            name="document-text-outline"
            size={27}
            color={colors.cyan}
          />
        </View>

        <Text style={styles.title}>
          {report.title || 'Vehicle diagnosis'}
        </Text>

        <Text style={styles.date}>
          Saved {formatDate(report.createdAt)}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.continueButton,
            pressed && styles.pressed,
          ]}
          onPress={handleContinueDiagnosis}
        >
          <Ionicons
            name="chatbubbles-outline"
            size={20}
            color="#FFFFFF"
          />
          <Text style={styles.continueButtonText}>
            Continue Diagnosis
          </Text>
          <Ionicons
            name="arrow-forward"
            size={18}
            color="#FFFFFF"
          />
        </Pressable>

        <View style={styles.metadataCard}>
          <View style={styles.metadataRow}>
            <Ionicons
              name="car-outline"
              size={19}
              color={colors.cyan}
            />
            <View style={styles.metadataCopy}>
              <Text style={styles.metadataLabel}>VEHICLE</Text>
              <Text style={styles.metadataValue}>
                {report.vehicle || 'Not specified'}
              </Text>
            </View>
          </View>

          <View style={styles.metadataDivider} />

          <View style={styles.metadataRow}>
            <Ionicons
              name="analytics-outline"
              size={19}
              color={colors.cyan}
            />
            <View style={styles.metadataCopy}>
              <Text style={styles.metadataLabel}>DIAGNOSIS METHOD</Text>
              <Text style={styles.metadataValue}>
                {(report.method || 'text').toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.metadataDivider} />

          <View style={styles.metadataRow}>
            <Ionicons
              name="alert-circle-outline"
              size={19}
              color={colors.cyan}
            />
            <View style={styles.metadataCopy}>
              <Text style={styles.metadataLabel}>SEVERITY</Text>
              <Text style={styles.metadataValue}>
                {report.severity || 'Not assessed'}
              </Text>
            </View>
          </View>
        </View>

        {report.transcript ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>VOICE TRANSCRIPTION</Text>
            <View style={styles.messageCard}>
              <Text style={styles.messageText}>
                {report.transcript}
              </Text>
            </View>
          </View>
        ) : null}

        {report.input ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>ORIGINAL DESCRIPTION</Text>
            <View style={styles.messageCard}>
              <Text style={styles.messageText}>{report.input}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>DIAGNOSIS CONVERSATION</Text>

          {messages.length > 0 ? (
            messages.map((message, index) => (
              <View
                key={`${index}-${message.role}`}
                style={[
                  styles.messageCard,
                  message.role === 'user'
                    ? styles.userMessage
                    : styles.assistantMessage,
                ]}
              >
                <Text style={styles.messageLabel}>
                  {message.role === 'user' ? 'YOU' : 'MECCAFIX AI'}
                </Text>

                <Text style={styles.messageText}>
                  {message.content}
                </Text>
              </View>
            ))
          ) : (
            <View style={styles.messageCard}>
              <Text style={styles.messageText}>
                {report.reply || 'No diagnosis conversation was saved.'}
              </Text>
            </View>
          )}
        </View>

        <Text style={styles.disclaimer}>
          This report contains AI-generated guidance. It is not a substitute
          for an inspection by a qualified mechanic.
        </Text>
      </ScrollView>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 22,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 25,
  },
  loadingText: {
    color: colors.muted,
    marginTop: 12,
    fontSize: 13,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 16,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 8,
  },
  headerIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: '#153B58',
    borderWidth: 1,
    borderColor: '#28618A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 19,
  },
  title: {
    color: colors.text,
    fontSize: 25,
    fontWeight: '800',
    lineHeight: 32,
  },
  date: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 8,
  },
  continueButton: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
  metadataCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginTop: 23,
  },
  metadataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
  },
  metadataCopy: {
    marginLeft: 12,
    flex: 1,
  },
  metadataLabel: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  metadataValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  metadataDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 12,
  },
  section: {
    marginTop: 27,
  },
  sectionTitle: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 12,
  },
  messageCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
  },
  userMessage: {
    backgroundColor: '#12395B',
    borderColor: '#245B88',
  },
  assistantMessage: {
    backgroundColor: colors.surface,
  },
  messageLabel: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  messageText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 21,
  },
  disclaimer: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 22,
  },
});
