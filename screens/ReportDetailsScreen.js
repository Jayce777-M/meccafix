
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
import * as Print from 'expo-print';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import { getReportById } from '../services/diagnosisHistory';

const escapeHtml = (value) => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const formatHtmlText = (value) => {
  return escapeHtml(value).replace(/\n/g, '<br>');
};


// Older reports may store the complete vehicle profile object instead of a
// display-name string. Convert either format to readable text before rendering.
const getVehicleDisplayName = (vehicle) => {
  if (!vehicle) return 'Not specified';

  if (typeof vehicle === 'string' || typeof vehicle === 'number') {
    return String(vehicle);
  }

  if (typeof vehicle === 'object' && !Array.isArray(vehicle)) {
    const nickname =
      typeof vehicle.nickname === 'string' ? vehicle.nickname.trim() : '';

    const vehicleName = [
      vehicle.year,
      vehicle.make,
      vehicle.model,
    ]
      .filter(value => value !== null && value !== undefined && String(value).trim())
      .map(value => String(value).trim())
      .join(' ');

    return nickname || vehicleName || 'Not specified';
  }

  return 'Not specified';
};

// Keep severity labels supplied by the saved report; do not infer a diagnosis.
const getSeverityConfig = (value) => {
  const severity = String(value || '').trim();
  const normalized = severity.toLowerCase();

  if (!severity) {
    return {
      label: 'Not assessed',
      color: colors.muted,
      background: '#1B2D40',
      icon: 'help-circle-outline',
      urgent: false,
    };
  }

  if (/critical|emergency|urgent|high|severe/.test(normalized)) {
    return {
      label: severity,
      color: '#FF647C',
      background: '#3B2030',
      icon: 'alert-circle',
      urgent: true,
    };
  }

  if (/moderate|medium/.test(normalized)) {
    return {
      label: severity,
      color: '#F4B95F',
      background: '#3A3021',
      icon: 'warning',
      urgent: false,
    };
  }

  if (/low|minor|routine/.test(normalized)) {
    return {
      label: severity,
      color: colors.success,
      background: '#17352F',
      icon: 'checkmark-circle',
      urgent: false,
    };
  }

  return {
    label: severity,
    color: colors.cyan,
    background: '#153B58',
    icon: 'information-circle-outline',
    urgent: false,
  };
};

export default function ReportDetailsScreen({ route, navigation }) {
  const { reportId } = route.params || {};

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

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

  const handleExportPDF = async () => {
    if (!report || exporting) return;

    try {
      setExporting(true);

      const messages = Array.isArray(report.messages)
        ? report.messages
        : [];

      const conversationHtml = messages.length > 0
        ? messages.map(message => `
            <div class="message ${message.role === 'user' ? 'user' : 'assistant'}">
              <div class="message-label">
                ${message.role === 'user' ? 'YOU' : 'MECCAFIX AI'}
              </div>
              <div class="message-content">
                ${formatHtmlText(message.content || '')}
              </div>
            </div>
          `).join('')
        : `
            <div class="message assistant">
              ${formatHtmlText(
                report.reply || 'No diagnosis conversation was saved.'
              )}
            </div>
          `;

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />

          <style>
            * { box-sizing: border-box; }

            body {
              font-family: Arial, Helvetica, sans-serif;
              color: #172536;
              padding: 30px;
              line-height: 1.6;
              font-size: 12px;
            }

            .brand {
              color: #087EAA;
              font-size: 27px;
              font-weight: 800;
              letter-spacing: 1px;
            }

            .brand-subtitle {
              color: #64748b;
              font-size: 10px;
              letter-spacing: 2px;
              text-transform: uppercase;
            }

            .divider {
              height: 3px;
              background: #087EAA;
              margin: 20px 0;
            }

            h1 {
              font-size: 23px;
              color: #14263A;
            }

            .date {
              color: #64748b;
              font-size: 10px;
              margin-bottom: 24px;
            }

            h2 {
              font-size: 13px;
              color: #087EAA;
              text-transform: uppercase;
              letter-spacing: 1px;
              margin-top: 27px;
              border-bottom: 1px solid #dce5ed;
              padding-bottom: 7px;
            }

            .metadata {
              background: #f2f6fa;
              border: 1px solid #dce5ed;
              border-radius: 8px;
              padding: 15px;
            }

            .metadata-row { margin-bottom: 10px; }

            .label {
              color: #64748b;
              font-size: 9px;
              font-weight: bold;
            }

            .value {
              color: #172536;
              font-weight: bold;
            }

            .message {
              border: 1px solid #dce5ed;
              border-radius: 8px;
              padding: 13px;
              margin-bottom: 10px;
              page-break-inside: avoid;
            }

            .message.user {
              background: #edf6fc;
              border-color: #c5dceb;
            }

            .message.assistant { background: #f7f9fb; }

            .message-label {
              font-size: 9px;
              font-weight: bold;
              color: #087EAA;
              margin-bottom: 7px;
            }

            .message-content { overflow-wrap: break-word; }

            .disclaimer {
              background: #fff8e9;
              border-left: 3px solid #d99a24;
              padding: 12px;
              margin-top: 25px;
              font-size: 10px;
              color: #684c17;
            }

            .footer {
              margin-top: 30px;
              border-top: 1px solid #dce5ed;
              padding-top: 10px;
              text-align: center;
              color: #8492a3;
              font-size: 9px;
            }
          </style>
        </head>

        <body>
          <div class="brand">MECCAFIX</div>
          <div class="brand-subtitle">Vehicle Diagnostic Report</div>

          <div class="divider"></div>

          <h1>${escapeHtml(report.title || 'Vehicle diagnosis')}</h1>

          <div class="date">
            Generated ${escapeHtml(formatDate(new Date().toISOString()))}
          </div>

          <h2>Report Information</h2>

          <div class="metadata">
            <div class="metadata-row">
              <div class="label">Vehicle</div>
              <div class="value">
                ${escapeHtml(getVehicleDisplayName(report.vehicle))}
              </div>
            </div>

            <div class="metadata-row">
              <div class="label">Diagnosis Method</div>
              <div class="value">
                ${escapeHtml((report.method || 'text').toUpperCase())}
              </div>
            </div>

            <div class="metadata-row">
              <div class="label">Severity</div>
              <div class="value">
                ${escapeHtml(report.severity || 'Not assessed')}
              </div>
            </div>

            <div class="metadata-row">
              <div class="label">Original Report Date</div>
              <div class="value">
                ${escapeHtml(formatDate(report.createdAt))}
              </div>
            </div>
          </div>

          ${report.transcript ? `
            <h2>Voice Transcription</h2>
            <div class="message">
              ${formatHtmlText(report.transcript)}
            </div>
          ` : ''}

          ${report.input ? `
            <h2>Original Description</h2>
            <div class="message">
              ${formatHtmlText(report.input)}
            </div>
          ` : ''}

          <h2>Diagnosis Conversation</h2>

          ${conversationHtml}

          <div class="disclaimer">
            <strong>Important Safety Notice</strong><br />
            This report contains AI-generated guidance. It is not a substitute
            for an inspection by a qualified mechanic. Always have safety-critical
            vehicle issues inspected by a qualified professional.
          </div>

          <div class="footer">
            Generated by MeccaFix | Vehicle Diagnostic Assistant
          </div>
        </body>
        </html>
      `;

      // Open the native print dialog.
      // Android users can select Save as PDF.
      await Print.printAsync({
        html,
      });

    } catch (error) {
      console.error('PDF export failed:', error);

      Alert.alert(
        'Export failed',
        error.message || 'Unable to generate your PDF report.'
      );
    } finally {
      setExporting(false);
    }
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
  const severity = getSeverityConfig(report.severity);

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

        <View style={styles.severityHero}>
          <View style={[styles.severityIconWrap, { backgroundColor: severity.background }]}>
            <Ionicons name={severity.icon} size={21} color={severity.color} />
          </View>
          <View style={styles.severityCopy}>
            <Text style={styles.severityEyebrow}>AI SEVERITY ASSESSMENT</Text>
            <Text style={[styles.severityValue, { color: severity.color }]}>
              {severity.label}
            </Text>
          </View>
          <View style={[styles.severityPill, { backgroundColor: severity.background }]}>
            <View style={[styles.severityDot, { backgroundColor: severity.color }]} />
            <Text style={[styles.severityPillText, { color: severity.color }]}>STATUS</Text>
          </View>
        </View>

        {severity.urgent ? (
          <View style={styles.urgentNotice}>
            <Ionicons name="warning" size={19} color="#FF8798" />
            <Text style={styles.urgentNoticeText}>
              This report is marked as {severity.label.toLowerCase()}. Avoid driving
              if the vehicle may be unsafe, and arrange a prompt inspection by a
              qualified mechanic.
            </Text>
          </View>
        ) : null}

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

        <Pressable
          style={({ pressed }) => [
            styles.exportButton,
            pressed && styles.pressed,
            exporting && styles.disabledButton,
          ]}
          onPress={handleExportPDF}
          disabled={exporting}
        >
          {exporting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Ionicons
              name="document-text-outline"
              size={20}
              color="#FFFFFF"
            />
          )}

          <Text style={styles.exportButtonText}>
            {exporting ? 'Opening PDF...' : 'Export Diagnosis as PDF'}
          </Text>

          {!exporting && (
            <Ionicons
              name="download-outline"
              size={19}
              color="#FFFFFF"
            />
          )}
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
                {getVehicleDisplayName(report.vehicle)}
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
              name={severity.icon}
              size={19}
              color={severity.color}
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
              <Text style={styles.messageText}>
                {report.input}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>DIAGNOSIS & AI FINDINGS</Text>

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
  severityHero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    padding: 14,
    marginTop: 18,
  },
  severityIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  severityCopy: {
    flex: 1,
    marginLeft: 12,
  },
  severityEyebrow: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },
  severityValue: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  severityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  severityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  severityPillText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  urgentNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#351F2A',
    borderWidth: 1,
    borderColor: '#713447',
    borderRadius: 14,
    padding: 13,
    marginTop: 11,
    gap: 9,
  },
  urgentNoticeText: {
    color: '#FFD9DF',
    fontSize: 11,
    lineHeight: 17,
    flex: 1,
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
  exportButton: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: '#087EAA',
    paddingHorizontal: 16,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  exportButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    flex: 1,
  },
  disabledButton: {
    opacity: 0.65,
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
