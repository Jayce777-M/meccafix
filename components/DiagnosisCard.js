import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme';

const asText = value => typeof value === 'string' ? value.trim() : '';
const asList = value => Array.isArray(value) ? value : [];

export default function DiagnosisCard({ diagnosis }) {
  if (!diagnosis || typeof diagnosis !== 'object') return null;

  const summary = asText(diagnosis.problemSummary);
  const severity = (asText(diagnosis.severity) || 'UNKNOWN').toUpperCase();
  const severityLabel = ({ LOW: 'LOW', MODERATE: 'MODERATE', URGENT: 'URGENT', UNKNOWN: 'NOT ASSESSED' })[severity] || 'NOT ASSESSED';
  const causes = asList(diagnosis.possibleCauses);
  const steps = asList(diagnosis.recommendedNextSteps);
  const questions = asList(diagnosis.followUpQuestions);
  const professionalHelp = asText(diagnosis.professionalHelp);
  const safetyWarning = asText(diagnosis.safetyWarning);
  const severityReason = asText(diagnosis.severityReason);
  const hasContent = summary || causes.length || steps.length || questions.length || professionalHelp || safetyWarning || severityReason;
  if (!hasContent) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.heading}>STRUCTURED ASSESSMENT</Text>
        <View style={[styles.severity, severity === 'URGENT' ? styles.urgent : severity === 'MODERATE' ? styles.moderate : severity === 'LOW' ? styles.low : styles.unknown]}>
          <Text style={styles.severityText}>{severityLabel}</Text>
        </View>
      </View>
      {!!summary && <Text style={styles.summary}>{summary}</Text>}
      {!!severityReason && <Text style={styles.reason}>{severityReason}</Text>}
      {causes.length > 0 && <>
        <Text style={styles.section}>POSSIBLE CAUSES</Text>
        {causes.map((item, index) => {
          const cause = typeof item === 'string' ? item : asText(item?.cause);
          const reason = typeof item === 'object' ? asText(item?.reason) : '';
          if (!cause && !reason) return null;
          return <View key={`cause-${index}`} style={styles.listItem}><Text style={styles.bullet}>{index + 1}.</Text><View style={styles.listContent}>{!!cause && <Text style={styles.itemTitle}>{cause}</Text>}{!!reason && <Text style={styles.itemText}>{reason}</Text>}</View></View>;
        })}
      </>}
      {steps.length > 0 && <>
        <Text style={styles.section}>RECOMMENDED NEXT STEPS</Text>
        {steps.map((item, index) => <View key={`step-${index}`} style={styles.listItem}><Text style={styles.bullet}>{index + 1}.</Text><Text style={styles.itemText}>{typeof item === 'string' ? item : asText(item?.step || item?.description)}</Text></View>)}
      </>}
      {!!safetyWarning && <View style={styles.warning}><Text style={styles.warningTitle}>SAFETY WARNING</Text><Text style={styles.warningText}>{safetyWarning}</Text></View>}
      {!!professionalHelp && <><Text style={styles.section}>WHEN TO SEEK PROFESSIONAL HELP</Text><Text style={styles.itemText}>{professionalHelp}</Text></>}
      {questions.length > 0 && <>
        <Text style={styles.section}>FOLLOW-UP QUESTIONS</Text>
        {questions.map((item, index) => <View key={`question-${index}`} style={styles.listItem}><Text style={styles.bullet}>•</Text><Text style={styles.itemText}>{typeof item === 'string' ? item : asText(item?.question)}</Text></View>)}
      </>}
      <Text style={styles.note}>AI assessment only. Confirm safety-critical issues with a qualified mechanic.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 17, padding: 16, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  heading: { color: colors.cyan, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  severity: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  urgent: { backgroundColor: '#6B2432' }, moderate: { backgroundColor: '#60451C' }, low: { backgroundColor: '#174C42' }, unknown: { backgroundColor: '#29415A' },
  severityText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  summary: { color: colors.text, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  reason: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 7 },
  section: { color: colors.cyan, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  bullet: { color: colors.cyan, fontSize: 12, fontWeight: '800', minWidth: 16 },
  listContent: { flex: 1 },
  itemTitle: { color: colors.text, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  itemText: { color: colors.text, fontSize: 12, lineHeight: 19, flex: 1 },
  warning: { backgroundColor: '#48232C', borderWidth: 1, borderColor: '#8C3D4D', borderRadius: 12, padding: 12, marginTop: 15 },
  warningTitle: { color: '#FF9AAA', fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 5 },
  warningText: { color: '#FFE8EC', fontSize: 12, lineHeight: 18 },
  note: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 16 },
});
