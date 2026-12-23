
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import BackgroundWrapper from '../components/BackgroundWrapper';
import { colors } from '../theme';
import {
  getAllReports,
  deleteDiagnosisReport,
  updateDiagnosisReport,
} from '../services/diagnosisHistory';

export default function DiagnosisHistoryScreen({ navigation }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);

  const [renameVisible, setRenameVisible] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [renaming, setRenaming] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      setLoading(true);
      const savedReports = await getAllReports();
      setReports(savedReports);
    } catch (error) {
      Alert.alert('Unable to load history', error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadReports();
    }, [loadReports])
  );

  const handleDelete = (id) => {
    Alert.alert(
      'Delete diagnosis?',
      'This report will be permanently removed from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDiagnosisReport(id);
              setReports(current =>
                current.filter(report => report.id !== id)
              );
            } catch (error) {
              Alert.alert('Delete failed', error.message);
            }
          },
        },
      ]
    );
  };

  const openRename = (report) => {
    setSelectedReport(report);
    setNewTitle(report.title || 'Vehicle diagnosis');
    setRenameVisible(true);
  };

  const handleRename = async () => {
    const title = newTitle.trim();

    if (!title) {
      Alert.alert('Invalid title', 'Please enter a report title.');
      return;
    }

    if (!selectedReport || renaming) return;

    try {
      setRenaming(true);

      const updated = await updateDiagnosisReport(
        selectedReport.id,
        { title }
      );

      setReports(current =>
        current.map(report =>
          report.id === updated.id ? updated : report
        )
      );

      setRenameVisible(false);
      setSelectedReport(null);
    } catch (error) {
      Alert.alert('Rename failed', error.message);
    } finally {
      setRenaming(false);
    }
  };

  const formatDate = (date) => {
    if (!date) return 'Date unavailable';

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
      return 'Date unavailable';
    }

    return parsed.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const getMethodIcon = (method) => {
    switch (method) {
      case 'image':
        return 'camera-outline';
      case 'voice':
        return 'mic-outline';
      default:
        return 'chatbox-ellipses-outline';
    }
  };

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.iconBox}>
            <Ionicons
              name="time-outline"
              size={27}
              color={colors.cyan}
            />
          </View>

          <Text style={styles.title}>Diagnosis History</Text>

          <Text style={styles.subtitle}>
            Your previous vehicle diagnoses, all in one place.
          </Text>
        </View>

        <View style={styles.summaryCard}>
          <View>
            <Text style={styles.summaryLabel}>SAVED REPORTS</Text>
            <Text style={styles.summaryNumber}>{reports.length}</Text>
          </View>

          <Ionicons
            name="document-text-outline"
            size={36}
            color={colors.cyan}
          />
        </View>

        <Text style={styles.sectionLabel}>YOUR REPORTS</Text>

        {loading ? (
          <ActivityIndicator
            size="large"
            color={colors.cyan}
            style={styles.loader}
          />
        ) : reports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="folder-open-outline"
              size={43}
              color={colors.muted}
            />

            <Text style={styles.emptyTitle}>
              No diagnoses saved yet
            </Text>

            <Text style={styles.emptyText}>
              Your completed text, image, and voice diagnoses will appear here.
            </Text>

            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.navigate('HomeMain')}
            >
              <Text style={styles.primaryButtonText}>
                Start a diagnosis
              </Text>
            </Pressable>
          </View>
        ) : (
          reports.map((report) => (
            <View key={report.id} style={styles.reportCard}>
              <Pressable
                style={styles.reportContent}
                onPress={() =>
                  navigation.navigate('ReportDetails', {
                    reportId: report.id,
                  })
                }
              >
                <View style={styles.reportIcon}>
                  <Ionicons
                    name={getMethodIcon(report.method)}
                    size={23}
                    color={colors.cyan}
                  />
                </View>

                <View style={styles.reportInfo}>
                  <Text style={styles.reportTitle} numberOfLines={2}>
                    {report.title || 'Vehicle diagnosis'}
                  </Text>

                  <Text style={styles.reportDate}>
                    {formatDate(report.updatedAt || report.createdAt)}
                  </Text>

                  <Text style={styles.reportMethod}>
                    {(report.method || 'text').toUpperCase()} DIAGNOSIS
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.muted}
                />
              </Pressable>

              <Pressable
                style={styles.renameButton}
                onPress={() => openRename(report)}
                accessibilityLabel="Rename diagnosis report"
              >
                <Ionicons
                  name="pencil-outline"
                  size={18}
                  color={colors.cyan}
                />
              </Pressable>

              <Pressable
                style={styles.deleteButton}
                onPress={() => handleDelete(report.id)}
                accessibilityLabel="Delete diagnosis report"
              >
                <Ionicons
                  name="trash-outline"
                  size={18}
                  color="#E87583"
                />
              </Pressable>
            </View>
          ))
        )}

        <Text style={styles.footer}>
          Reports are stored locally on this device.
        </Text>
      </ScrollView>

      <Modal
        visible={renameVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!renaming) setRenameVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename report</Text>

            <Text style={styles.modalSubtitle}>
              Give this diagnosis a name you'll recognize.
            </Text>

            <TextInput
              style={styles.renameInput}
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="Enter report title"
              placeholderTextColor={colors.muted}
              maxLength={80}
              autoFocus
              editable={!renaming}
              selectTextOnFocus
            />

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelButton}
                onPress={() => setRenameVisible(false)}
                disabled={renaming}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>

              <Pressable
                style={styles.saveButton}
                onPress={handleRename}
                disabled={renaming}
              >
                {renaming ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 22,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 25,
  },
  iconBox: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: '#153B58',
    borderWidth: 1,
    borderColor: '#28618A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    color: colors.text,
    fontSize: 27,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },
  summaryCard: {
    backgroundColor: '#102943',
    borderWidth: 1,
    borderColor: '#214967',
    borderRadius: 18,
    padding: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  summaryLabel: {
    color: colors.cyan,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  summaryNumber: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '800',
    marginTop: 5,
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 13,
  },
  loader: {
    marginTop: 35,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 25,
    alignItems: 'center',
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 15,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
  primaryButton: {
    backgroundColor: colors.blue,
    borderRadius: 13,
    paddingHorizontal: 20,
    paddingVertical: 13,
    marginTop: 20,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    marginBottom: 11,
    padding: 13,
  },
  reportContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  reportIcon: {
    width: 45,
    height: 45,
    borderRadius: 14,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  reportInfo: {
    flex: 1,
    paddingRight: 8,
  },
  reportTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  reportDate: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 5,
  },
  reportMethod: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 6,
  },
  renameButton: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#153B58',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 5,
  },
  deleteButton: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#3A2530',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 5,
  },
  footer: {
    color: colors.muted,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 25,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 25,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 22,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  modalSubtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 7,
    marginBottom: 18,
  },
  renameInput: {
    backgroundColor: '#0B1A2A',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 13,
    color: colors.text,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 20,
    gap: 10,
  },
  cancelButton: {
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: '#26394B',
  },
  cancelText: {
    color: colors.text,
    fontWeight: '700',
  },
  saveButton: {
    minWidth: 85,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: colors.blue,
  },
  saveText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});
