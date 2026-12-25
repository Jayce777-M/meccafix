import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import BackgroundWrapper from '../components/BackgroundWrapper';
import ServiceJournalSection from '../components/ServiceJournalSection';
import { colors } from '../theme';
import { getVehicleById } from '../services/vehicleProfiles';
import { getAllReports } from '../services/diagnosisHistory';
import {
  getMaintenanceRecordsForVehicle,
  saveMaintenanceRecord,
  updateMaintenanceRecord,
  deleteMaintenanceRecord,
} from '../services/maintenanceRecords';
import {
  scheduleMaintenanceNotifications,
  cancelMaintenanceNotifications,
} from '../services/maintenanceNotifications';

const SERVICE_TYPES = [
  'Oil change',
  'Tire rotation',
  'Brake inspection',
  'Battery replacement',
  'Air filter replacement',
  'Coolant service',
  'Other',
];

const emptyForm = {
  serviceType: 'Oil change',
  customService: '',
  lastServiceDate: '',
  lastServiceMileage: '',
  intervalMonths: '',
  intervalMiles: '',
  notes: '',
};

const getReportTitle = report =>
  report.title ||
  report.issue ||
  report.summary ||
  report.diagnosis ||
  'Vehicle diagnosis';

const getReportSearchText = report =>
  [
    report.title,
    report.issue,
    report.summary,
    report.diagnosis,
    report.description,
    report.question,
    report.userMessage,
    report.prompt,
  ]
    .filter(value => typeof value === 'string')
    .join(' ')
    .toLowerCase();

const getReportSignals = report => {
  const text = getReportSearchText(report)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const signals = new Set();

  if (/\b(click|clicking|clunk|clunking|knock|knocking|rattle|rattling|grind|grinding|squeak|squeaking|squeal|squealing|whine|whining|buzz|buzzing|hum|humming|noise|noisy|sound|sounds|vibrat|shak|rumb|roar)\w*\b/.test(text)) {
    signals.add('unusual-noise');
  }

  if (/\b(overheat|overheating|hot|temperature|coolant|steam)\w*\b/.test(text)) {
    signals.add('overheating');
  }

  if (/\b(brake|brakes|braking|stop|stopping|pedal)\w*\b/.test(text)) {
    signals.add('braking');
  }

  if (/\b(steer|steering|wheel|turning|alignment|pulling)\w*\b/.test(text)) {
    signals.add('steering');
  }

  if (/\b(leak|leaking|drip|dripping|fluid|oil|coolant)\w*\b/.test(text)) {
    signals.add('fluid-leak');
  }

  if (/\b(tire|tyre|tread|puncture|flat)\w*\b/.test(text)) {
    signals.add('tires');
  }

  if (/\b(battery|electrical|alternator|voltage|charging|power|lights|light)\w*\b/.test(text)) {
    signals.add('electrical');
  }

  if (/\b(engine|motor|misfire|stall|stalls|rough-idle|acceleration|accelerate|power-loss)\w*\b/.test(text)) {
    signals.add('engine-performance');
  }

  if (/\b(start|starts|started|starting|restart|restarting|crank|cranking|ignition)\w*\b|turn over|turnover/.test(text)) {
    signals.add('starting');
  }

  if (/\b(idle|idling|parked|stationary)\w*\b/.test(text)) {
    signals.add('idling');
  }

  if (/\b(accelerat|speed|driv|driving|moving|highway|road)\w*\b/.test(text)) {
    signals.add('driving');
  }

  if (/\b(brak|stop|stopping)\w*\b/.test(text)) {
    signals.add('stopping-context');
  }

  if (/\b(turn|corner|steer)\w*\b/.test(text)) {
    signals.add('turning');
  }

  return signals;
};

const findRelatedReportGroups = reports => {
  const entries = reports.map(report => ({
    report,
    signals: getReportSignals(report),
  }));

  const groups = [];
  const used = new Set();

  for (let i = 0; i < entries.length; i += 1) {
    if (used.has(i)) continue;

    const groupIndexes = [i];
    const groupSignals = new Set(entries[i].signals);

    let expanded = true;

    while (expanded) {
      expanded = false;

      for (let j = 0; j < entries.length; j += 1) {
        if (used.has(j) || groupIndexes.includes(j)) continue;

        const shared = [...entries[j].signals].filter(signal =>
          groupSignals.has(signal)
        );

        const hasSymptom = shared.some(signal =>
          [
            'unusual-noise',
            'overheating',
            'braking',
            'steering',
            'fluid-leak',
            'tires',
            'electrical',
            'engine-performance',
          ].includes(signal)
        );

        const hasContext = shared.some(signal =>
          [
            'starting',
            'idling',
            'driving',
            'stopping-context',
            'turning',
          ].includes(signal)
        );

        if (hasSymptom && (hasContext || shared.length >= 2)) {
          groupIndexes.push(j);
          entries[j].signals.forEach(signal => groupSignals.add(signal));
          expanded = true;
        }
      }
    }

    if (groupIndexes.length > 1) {
      groupIndexes.forEach(index => used.add(index));

      const groupedReports = groupIndexes
        .map(index => entries[index].report)
        .sort((a, b) => {
          const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return dateB - dateA;
        });

      groups.push({
        id: String(groupedReports[0].id || groups.length),
        title: getReportTitle(groupedReports[0]),
        count: groupedReports.length,
        reports: groupedReports,
      });
    }
  }

  return groups.sort((a, b) => b.count - a.count);
};

const parseDateOnly = value => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  date.setHours(0, 0, 0, 0);
  return date;
};

const addMonths = (date, months) => {
  const result = new Date(date);
  const originalDay = result.getDate();

  result.setDate(1);
  result.setMonth(result.getMonth() + months);

  const lastDay = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0
  ).getDate();

  result.setDate(Math.min(originalDay, lastDay));
  return result;
};

const formatShortDate = date => {
  if (!date) return 'Not set';

  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const getMaintenanceStatus = (record, currentMileage) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const lastDate = parseDateOnly(record.lastServiceDate);
  const intervalMonths = Number(record.intervalMonths);
  const intervalMiles = Number(record.intervalMiles);
  const lastMileage = Number(record.lastServiceMileage);

  const hasDateSchedule =
    !!lastDate &&
    Number.isFinite(intervalMonths) &&
    intervalMonths > 0;

  const hasMileageSchedule =
    record.lastServiceMileage !== '' &&
    record.lastServiceMileage !== null &&
    record.lastServiceMileage !== undefined &&
    Number.isFinite(lastMileage) &&
    Number.isFinite(intervalMiles) &&
    intervalMiles > 0 &&
    Number.isFinite(currentMileage);

  const nextDate = hasDateSchedule
    ? addMonths(lastDate, intervalMonths)
    : null;

  const nextMileage = hasMileageSchedule
    ? lastMileage + intervalMiles
    : null;

  const dateOverdue = nextDate ? today > nextDate : false;
  const mileageOverdue = nextMileage !== null
    ? currentMileage >= nextMileage
    : false;

  const dateDueSoon = nextDate
    ? !dateOverdue &&
      nextDate.getTime() - today.getTime() <= 30 * 24 * 60 * 60 * 1000
    : false;

  const mileageDueSoon = nextMileage !== null
    ? !mileageOverdue && nextMileage - currentMileage <= 500
    : false;

  if (dateOverdue || mileageOverdue) {
    return {
      label: 'Overdue',
      color: '#FF7777',
      background: '#512F38',
      nextDate,
      nextMileage,
    };
  }

  if (dateDueSoon || mileageDueSoon) {
    return {
      label: 'Due soon',
      color: '#FFD28B',
      background: '#51432F',
      nextDate,
      nextMileage,
    };
  }

  if (hasDateSchedule || hasMileageSchedule) {
    return {
      label: 'On track',
      color: '#91D6B0',
      background: '#29483E',
      nextDate,
      nextMileage,
    };
  }

  return {
    label: 'No interval',
    color: '#B9C9D8',
    background: '#34495B',
    nextDate: null,
    nextMileage: null,
  };
};

export default function VehicleDetailsScreen({ route, navigation }) {
  const { vehicleId } = route.params || {};

  const [vehicle, setVehicle] = useState(null);
  const [reports, setReports] = useState([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [maintenanceModalVisible, setMaintenanceModalVisible] = useState(false);
  const [editingMaintenanceId, setEditingMaintenanceId] = useState(null);
  const [maintenanceForm, setMaintenanceForm] = useState(emptyForm);
  const [savingMaintenance, setSavingMaintenance] = useState(false);

  const loadVehicleData = useCallback(async () => {
    try {
      setError('');

      const [vehicleData, allReports, vehicleMaintenance] = await Promise.all([
        getVehicleById(vehicleId),
        getAllReports(),
        getMaintenanceRecordsForVehicle(vehicleId),
      ]);

      setVehicle(vehicleData || null);

      const linkedReports = (Array.isArray(allReports) ? allReports : [])
        .filter(report =>
          report.vehicleId === vehicleId ||
          report.vehicle?.id === vehicleId
        )
        .sort((a, b) => {
          const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return dateB - dateA;
        });

      setReports(linkedReports);
      setMaintenanceRecords(
        Array.isArray(vehicleMaintenance) ? vehicleMaintenance : []
      );
    } catch (err) {
      console.error('Vehicle details loading error:', err);
      setError('Unable to load this vehicle profile. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [vehicleId]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadVehicleData();
    }, [loadVehicleData])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadVehicleData();
  };

  const getVehicleName = () => {
    if (!vehicle) return 'Vehicle';

    return [vehicle.year, vehicle.make, vehicle.model]
      .filter(Boolean)
      .join(' ');
  };

  const getMethodIcon = method => {
    const value = String(method || '').toLowerCase();

    if (value.includes('image')) return 'camera-outline';
    if (value.includes('voice')) return 'mic-outline';

    return 'chatbox-ellipses-outline';
  };

  const formatDate = dateValue => {
    if (!dateValue) return 'Date unavailable';

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return 'Date unavailable';

    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const dashboard = useMemo(() => ({
    total: reports.length,
    latestReport: reports.length > 0 ? reports[0] : null,
    potentiallyRelatedIssues: findRelatedReportGroups(reports),
  }), [reports]);

  const currentMileage = Number(vehicle?.mileage);

  const maintenanceSummary = useMemo(() => {
    const statuses = maintenanceRecords.map(record =>
      getMaintenanceStatus(record, currentMileage)
    );

    return {
      total: maintenanceRecords.length,
      overdue: statuses.filter(status => status.label === 'Overdue').length,
      dueSoon: statuses.filter(status => status.label === 'Due soon').length,
    };
  }, [maintenanceRecords, currentMileage]);

  const openReport = report => {
    if (!report?.id) return;

    navigation.navigate('ReportDetails', {
      reportId: report.id,
    });
  };

  const updateFormField = (field, value) => {
    setMaintenanceForm(previous => ({
      ...previous,
      [field]: value,
    }));
  };

  const openAddMaintenance = () => {
    setEditingMaintenanceId(null);
    setMaintenanceForm({
      ...emptyForm,
      lastServiceMileage:
        vehicle?.mileage !== undefined && vehicle?.mileage !== null
          ? String(vehicle.mileage)
          : '',
    });
    setMaintenanceModalVisible(true);
  };

  const openEditMaintenance = record => {
    setEditingMaintenanceId(record.id);

    setMaintenanceForm({
      serviceType: SERVICE_TYPES.includes(record.serviceType)
        ? record.serviceType
        : 'Other',
      customService: SERVICE_TYPES.includes(record.serviceType)
        ? ''
        : record.serviceType || '',
      lastServiceDate: record.lastServiceDate || '',
      lastServiceMileage:
        record.lastServiceMileage === null ||
        record.lastServiceMileage === undefined
          ? ''
          : String(record.lastServiceMileage),
      intervalMonths:
        record.intervalMonths === null ||
        record.intervalMonths === undefined
          ? ''
          : String(record.intervalMonths),
      intervalMiles:
        record.intervalMiles === null ||
        record.intervalMiles === undefined
          ? ''
          : String(record.intervalMiles),
      notes: record.notes || '',
    });

    setMaintenanceModalVisible(true);
  };
    const closeMaintenanceModal = () => {
    if (savingMaintenance) return;

    setMaintenanceModalVisible(false);
    setEditingMaintenanceId(null);
    setMaintenanceForm(emptyForm);
  };

  const handleSaveMaintenance = async () => {
    const serviceName = maintenanceForm.serviceType === 'Other'
      ? maintenanceForm.customService.trim()
      : maintenanceForm.serviceType;

    if (!serviceName) {
      Alert.alert('Service required', 'Please enter the maintenance type.');
      return;
    }

    if (
      maintenanceForm.lastServiceDate &&
      !parseDateOnly(maintenanceForm.lastServiceDate)
    ) {
      Alert.alert(
        'Invalid date',
        'Enter the date as YYYY-MM-DD, for example 2026-12-24.'
      );
      return;
    }

    const numericFields = [
      ['lastServiceMileage', 'Last service mileage'],
      ['intervalMonths', 'Month interval'],
      ['intervalMiles', 'Mileage interval'],
    ];

    for (const [field, label] of numericFields) {
      const value = maintenanceForm[field].trim();

      if (value && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        Alert.alert('Invalid value', `${label} must be a valid positive number.`);
        return;
      }
    }

    if (
      maintenanceForm.intervalMonths.trim() &&
      Number(maintenanceForm.intervalMonths) === 0
    ) {
      Alert.alert('Invalid interval', 'Month interval must be greater than zero.');
      return;
    }

    if (
      maintenanceForm.intervalMiles.trim() &&
      Number(maintenanceForm.intervalMiles) === 0
    ) {
      Alert.alert('Invalid interval', 'Mileage interval must be greater than zero.');
      return;
    }

    if (
      maintenanceForm.intervalMonths.trim() &&
      !maintenanceForm.lastServiceDate
    ) {
      Alert.alert(
        'Date required',
        'Enter the last service date when using a date-based interval.'
      );
      return;
    }

    if (
      maintenanceForm.intervalMiles.trim() &&
      !maintenanceForm.lastServiceMileage.trim()
    ) {
      Alert.alert(
        'Mileage required',
        'Enter the mileage at the last service when using a mileage-based interval.'
      );
      return;
    }

    const record = {
      vehicleId,
      serviceType: serviceName,
      lastServiceDate: maintenanceForm.lastServiceDate.trim(),
      lastServiceMileage: maintenanceForm.lastServiceMileage.trim()
        ? Number(maintenanceForm.lastServiceMileage)
        : null,
      intervalMonths: maintenanceForm.intervalMonths.trim()
        ? Number(maintenanceForm.intervalMonths)
        : null,
      intervalMiles: maintenanceForm.intervalMiles.trim()
        ? Number(maintenanceForm.intervalMiles)
        : null,
      notes: maintenanceForm.notes.trim(),
    };

    try {
      setSavingMaintenance(true);

      let savedRecord;

      if (editingMaintenanceId) {
        savedRecord = await updateMaintenanceRecord(
          editingMaintenanceId,
          record
        );
      } else {
        savedRecord = await saveMaintenanceRecord(record);
      }

      // Schedule date-based maintenance reminders.
      if (
        savedRecord &&
        savedRecord.lastServiceDate &&
        Number(savedRecord.intervalMonths) > 0
      ) {
        const lastServiceDate = parseDateOnly(savedRecord.lastServiceDate);
        const nextServiceDate = lastServiceDate
          ? addMonths(lastServiceDate, Number(savedRecord.intervalMonths))
          : null;

        if (nextServiceDate) {
          const dueDate = [
            nextServiceDate.getFullYear(),
            String(nextServiceDate.getMonth() + 1).padStart(2, '0'),
            String(nextServiceDate.getDate()).padStart(2, '0'),
          ].join('-');

          const vehicleName = [
            vehicle?.year,
            vehicle?.make,
            vehicle?.model,
          ].filter(Boolean).join(' ') || vehicle?.nickname || 'your vehicle';

          const result = await scheduleMaintenanceNotifications({
            maintenanceId: savedRecord.id,
            vehicleName,
            serviceType: savedRecord.serviceType,
            dueDate,
          });

          if (result.success) {
            Alert.alert(
              'Reminder scheduled',
              result.scheduledCount > 0
                ? `${result.scheduledCount} maintenance reminder(s) scheduled successfully.`
                : 'The calculated due date is today or has passed, so there are no future reminders to schedule.'
            );
          } else {
            Alert.alert(
              'Reminder not scheduled',
              result.reason || 'MeccaFix could not schedule this reminder.'
            );
          }
        }
      } else if (savedRecord?.id) {
        await cancelMaintenanceNotifications(savedRecord.id);
      }

      setMaintenanceModalVisible(false);
      setEditingMaintenanceId(null);
      setMaintenanceForm(emptyForm);

      await loadVehicleData();
    } catch (err) {
      console.error('Maintenance save error:', err);
      Alert.alert(
        'Could not save',
        'Your maintenance record could not be saved. Please try again.'
      );
    } finally {
      setSavingMaintenance(false);
    }
  };

  const confirmDeleteMaintenance = record => {
    Alert.alert(
      'Delete maintenance record?',
      `Are you sure you want to delete "${record.serviceType}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMaintenanceRecord(record.id);
              await cancelMaintenanceNotifications(record.id);
              await loadVehicleData();
            } catch (err) {
              console.error('Maintenance delete error:', err);
              Alert.alert(
                'Could not delete',
                'The maintenance record could not be deleted.'
              );
            }
          },
        },
      ]
    );
  };

  const renderMaintenanceCard = record => {
    const status = getMaintenanceStatus(record, currentMileage);

    return (
      <View key={record.id} style={styles.maintenanceCard}>
        <View style={styles.maintenanceCardTop}>
          <View style={styles.maintenanceIcon}>
            <Ionicons
              name="construct-outline"
              size={21}
              color={colors.primary}
            />
          </View>

          <View style={styles.maintenanceMain}>
            <Text style={styles.maintenanceName}>
              {record.serviceType}
            </Text>

            <Text style={styles.maintenanceDate}>
              Last serviced: {record.lastServiceDate || 'Date not recorded'}
            </Text>
          </View>

          <View
            style={[
              styles.maintenanceStatus,
              { backgroundColor: status.background },
            ]}
          >
            <Text
              style={[
                styles.maintenanceStatusText,
                { color: status.color },
              ]}
            >
              {status.label}
            </Text>
          </View>
        </View>

        <View style={styles.maintenanceDetails}>
          {record.lastServiceMileage !== null &&
          record.lastServiceMileage !== undefined ? (
            <Text style={styles.maintenanceDetailText}>
              Last service mileage: {Number(record.lastServiceMileage).toLocaleString()} mi
            </Text>
          ) : null}

          {status.nextDate ? (
            <Text style={styles.maintenanceDetailText}>
              Next date: {formatShortDate(status.nextDate)}
            </Text>
          ) : null}

          {status.nextMileage !== null ? (
            <Text style={styles.maintenanceDetailText}>
              Next mileage: {Number(status.nextMileage).toLocaleString()} mi
            </Text>
          ) : null}

          {record.notes ? (
            <Text style={styles.maintenanceNotes}>
              {record.notes}
            </Text>
          ) : null}
        </View>

        <View style={styles.maintenanceActions}>
          <TouchableOpacity
            style={styles.maintenanceActionButton}
            onPress={() => openEditMaintenance(record)}
          >
            <Ionicons name="create-outline" size={16} color={colors.primary} />
            <Text style={styles.maintenanceActionText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.maintenanceActionButton}
            onPress={() => confirmDeleteMaintenance(record)}
          >
            <Ionicons name="trash-outline" size={16} color="#FF8888" />
            <Text style={[styles.maintenanceActionText, { color: '#FF8888' }]}>
              Delete
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <BackgroundWrapper>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>
            Loading vehicle dashboard...
          </Text>
        </View>
      </BackgroundWrapper>
    );
  }

  if (error || !vehicle) {
    return (
      <BackgroundWrapper>
        <View style={styles.centerContainer}>
          <Ionicons
            name="car-outline"
            size={48}
            color={colors.textSecondary}
          />

          <Text style={styles.emptyTitle}>
            {error ? 'Something went wrong' : 'Vehicle not found'}
          </Text>

          <Text style={styles.emptyDescription}>
            {error || 'This vehicle may have been deleted.'}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setLoading(true);
              loadVehicleData();
            }}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      </BackgroundWrapper>
    );
  }

  return (
    <BackgroundWrapper>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* VEHICLE OVERVIEW */}
        <View style={styles.vehicleCard}>
          <View style={styles.vehicleIconContainer}>
            <Ionicons
              name="car-sport-outline"
              size={40}
              color={colors.primary}
            />
          </View>

          <Text style={styles.vehicleName}>
            {vehicle.nickname || getVehicleName()}
          </Text>

          {vehicle.nickname ? (
            <Text style={styles.vehicleSubtitle}>
              {getVehicleName()}
            </Text>
          ) : null}

          <View style={styles.vehicleInfoRow}>
            <View style={styles.infoItem}>
              <Ionicons
                name="speedometer-outline"
                size={20}
                color={colors.primary}
              />
              <Text style={styles.infoLabel}>Mileage</Text>
              <Text style={styles.infoValue}>
                {vehicle.mileage !== undefined &&
                vehicle.mileage !== null &&
                vehicle.mileage !== ''
                  ? `${Number(vehicle.mileage).toLocaleString()} mi`
                  : 'Not provided'}
              </Text>
            </View>

            <View style={styles.infoDivider} />

            <View style={styles.infoItem}>
              <Ionicons
                name="document-text-outline"
                size={20}
                color={colors.primary}
              />
              <Text style={styles.infoLabel}>Diagnoses</Text>
              <Text style={styles.infoValue}>{dashboard.total}</Text>
            </View>
          </View>
        </View>

        {/* DASHBOARD HEADER */}
        <View style={styles.dashboardHeader}>
          <View>
            <Text style={styles.dashboardTitle}>Vehicle Dashboard</Text>
            <Text style={styles.dashboardSubtitle}>
              Your vehicle's diagnostic overview
            </Text>
          </View>

          <View style={styles.dashboardIcon}>
            <Ionicons
              name="analytics-outline"
              size={23}
              color={colors.primary}
            />
          </View>
        </View>

        {/* DASHBOARD STATISTICS */}
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <View style={styles.statIconBlue}>
              <Ionicons
                name="document-text-outline"
                size={21}
                color="#55B9FF"
              />
            </View>
            <Text style={styles.statNumber}>{dashboard.total}</Text>
            <Text style={styles.statLabel}>Total diagnoses</Text>
          </View>

          <View style={styles.statCard}>
            <View style={styles.statIconPurple}>
              <Ionicons
                name="git-branch-outline"
                size={21}
                color="#B9A0FF"
              />
            </View>
            <Text style={styles.statNumber}>
              {dashboard.potentiallyRelatedIssues.length}
            </Text>
            <Text style={styles.statLabel}>Potentially related groups</Text>
          </View>
        </View>

        {/* MAINTENANCE REMINDERS */}
        <View style={styles.dashboardSection}>
          <View style={styles.maintenanceHeader}>
            <View style={styles.sectionHeading}>
              <Ionicons
                name="calendar-outline"
                size={20}
                color={colors.primary}
              />
              <Text style={styles.sectionTitle}>Maintenance Reminders</Text>
            </View>

            <TouchableOpacity
              style={styles.addMaintenanceButton}
              onPress={openAddMaintenance}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addMaintenanceText}>Add</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.maintenanceSummaryRow}>
            <View style={styles.maintenanceSummaryCard}>
              <Text style={styles.maintenanceSummaryNumber}>
                {maintenanceSummary.total}
              </Text>
              <Text style={styles.maintenanceSummaryLabel}>Tracked</Text>
            </View>

            <View style={styles.maintenanceSummaryCard}>
              <Text style={[styles.maintenanceSummaryNumber, { color: '#FFD28B' }]}>
                {maintenanceSummary.dueSoon}
              </Text>
              <Text style={styles.maintenanceSummaryLabel}>Due soon</Text>
            </View>

            <View style={styles.maintenanceSummaryCard}>
              <Text style={[styles.maintenanceSummaryNumber, { color: '#FF8888' }]}>
                {maintenanceSummary.overdue}
              </Text>
              <Text style={styles.maintenanceSummaryLabel}>Overdue</Text>
            </View>
          </View>

          {maintenanceRecords.length > 0 ? (
            maintenanceRecords
              .slice()
              .sort((a, b) => {
                const statusOrder = {
                  Overdue: 0,
                  'Due soon': 1,
                  'No interval': 2,
                  'On track': 3,
                };

                const aStatus = getMaintenanceStatus(a, currentMileage).label;
                const bStatus = getMaintenanceStatus(b, currentMileage).label;

                return statusOrder[aStatus] - statusOrder[bStatus];
              })
              .map(renderMaintenanceCard)
          ) : (
            <View style={styles.maintenanceEmptyCard}>
              <Ionicons
                name="calendar-clear-outline"
                size={32}
                color={colors.primary}
              />
              <Text style={styles.maintenanceEmptyTitle}>
                No maintenance records yet
              </Text>
              <Text style={styles.maintenanceEmptyDescription}>
                Add your last service date and mileage to start tracking
                maintenance for this vehicle.
              </Text>
              <TouchableOpacity
                style={styles.maintenanceEmptyButton}
                onPress={openAddMaintenance}
              >
                <Text style={styles.maintenanceEmptyButtonText}>
                  Add first record
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.maintenanceDisclaimer}>
            Reminder statuses are calculated from the dates and mileage you
            enter. Keep your vehicle mileage updated in My Garage. Service
            intervals should follow your vehicle manufacturer's guidance.
          </Text>
        </View>

        {/* SERVICE JOURNAL */}
        <ServiceJournalSection vehicleId={vehicleId} vehicle={vehicle} />

        {/* RECENT ACTIVITY */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons
              name="time-outline"
              size={20}
              color={colors.primary}
            />
            <Text style={styles.sectionTitle}>Recent Activity</Text>
          </View>

          {dashboard.latestReport ? (
            <TouchableOpacity
              style={styles.latestCard}
              activeOpacity={0.75}
              onPress={() => openReport(dashboard.latestReport)}
            >
              <View style={styles.latestIcon}>
                <Ionicons
                  name={getMethodIcon(dashboard.latestReport.method)}
                  size={22}
                  color={colors.primary}
                />
              </View>

              <View style={styles.latestText}>
                <Text style={styles.latestTitle} numberOfLines={2}>
                  {getReportTitle(dashboard.latestReport)}
                </Text>
                <Text style={styles.latestDate}>
                  {formatDate(
                    dashboard.latestReport.updatedAt ||
                    dashboard.latestReport.createdAt
                  )}
                </Text>
              </View>

              <Ionicons
                name="chevron-forward"
                size={19}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          ) : (
            <View style={styles.infoCard}>
              <Text style={styles.infoCardText}>
                No diagnosis activity has been recorded for this vehicle yet.
              </Text>
            </View>
          )}
        </View>

        {/* POTENTIALLY RELATED ISSUES */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons
              name="git-branch-outline"
              size={20}
              color={colors.primary}
            />
            <Text style={styles.sectionTitle}>
              Potentially Related Issues
            </Text>
          </View>

          {dashboard.potentiallyRelatedIssues.length > 0 ? (
            dashboard.potentiallyRelatedIssues.map((problem, index) => (
              <View
                key={`${problem.id}-${index}`}
                style={styles.problemCard}
              >
                <View style={styles.problemIcon}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={21}
                    color="#F5B85B"
                  />
                </View>

                <View style={styles.problemText}>
                  <Text style={styles.problemTitle}>
                    Potentially related reports
                  </Text>
                  <Text style={styles.problemSubtitle}>
                    {problem.count} reports share symptom and context clues
                  </Text>

                  {problem.reports.slice(0, 3).map((relatedReport, reportIndex) => (
                    <TouchableOpacity
                      key={relatedReport.id || reportIndex}
                      onPress={() => openReport(relatedReport)}
                      style={styles.relatedReportLink}
                    >
                      <Text
                        style={styles.relatedReportText}
                        numberOfLines={1}
                      >
                        • {getReportTitle(relatedReport)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.repeatBadge}>
                  <Text style={styles.repeatBadgeText}>
                    {problem.count}x
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.infoCard}>
              <Ionicons
                name="checkmark-circle-outline"
                size={22}
                color={colors.primary}
              />
              <Text style={styles.infoCardText}>
                No potentially related symptom patterns have been identified
                in the saved reports.
              </Text>
            </View>
          )}
        </View>

        {/* VEHICLE STATUS */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.primary}
            />
            <Text style={styles.sectionTitle}>Recorded Status</Text>
          </View>

          <View style={styles.statusCard}>
            <View
              style={[
                styles.statusIndicator,
                dashboard.total > 0
                  ? styles.statusIndicatorWarning
                  : styles.statusIndicatorNeutral,
              ]}
            />

            <View style={styles.statusTextContainer}>
              <Text style={styles.statusTitle}>
                {dashboard.total > 0
                  ? 'Diagnosis reports available'
                  : 'No diagnosis reports yet'}
              </Text>

              <Text style={styles.statusDescription}>
                {dashboard.total > 0
                  ? 'This vehicle has recorded diagnostic activity. Review the reports for more details.'
                  : 'There are currently no saved diagnosis reports associated with this vehicle.'}
              </Text>
            </View>
          </View>

          <Text style={styles.disclaimer}>
            This overview reflects saved MeccaFix reports only. It is not a
            mechanical inspection or a verified assessment of vehicle condition.
          </Text>
        </View>

        {/* DIAGNOSIS HISTORY */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Diagnosis History</Text>
            <Text style={styles.sectionSubtitle}>
              All reports associated with this vehicle
            </Text>
          </View>

          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{reports.length}</Text>
          </View>
        </View>

        {reports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="document-text-outline"
              size={38}
              color={colors.primary}
            />
            <Text style={styles.emptyTitle}>No diagnoses yet</Text>
            <Text style={styles.emptyDescription}>
              Diagnoses you create using this vehicle will appear here.
            </Text>
          </View>
        ) : (
          <View style={styles.timeline}>
            {reports.map((report, index) => (
              <TouchableOpacity
                key={report.id || index}
                style={styles.reportCard}
                activeOpacity={0.75}
                onPress={() => openReport(report)}
              >
                <View style={styles.timelineIndicator}>
                  <View style={styles.timelineDot} />
                  {index !== reports.length - 1 && (
                    <View style={styles.timelineLine} />
                  )}
                </View>

                <View style={styles.reportContent}>
                  <View style={styles.reportTopRow}>
                    <View style={styles.methodIconContainer}>
                      <Ionicons
                        name={getMethodIcon(report.method)}
                        size={20}
                        color={colors.primary}
                      />
                    </View>

                    <View style={styles.reportTextContainer}>
                      <Text style={styles.reportTitle} numberOfLines={2}>
                        {getReportTitle(report)}
                      </Text>
                      <Text style={styles.reportDate}>
                        {formatDate(report.updatedAt || report.createdAt)}
                      </Text>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={20}
                      color={colors.textSecondary}
                    />
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
            {/* ADD / EDIT MAINTENANCE MODAL */}
      <Modal
        visible={maintenanceModalVisible}
        animationType="slide"
        transparent
        onRequestClose={closeMaintenanceModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingMaintenanceId ? 'Edit maintenance' : 'Add maintenance'}
              </Text>

              <TouchableOpacity
                onPress={closeMaintenanceModal}
                disabled={savingMaintenance}
              >
                <Ionicons
                  name="close-circle-outline"
                  size={27}
                  color="#C2D4E5"
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.inputLabel}>Service type</Text>

              <View style={styles.serviceTypeList}>
                {SERVICE_TYPES.map(type => (
                  <TouchableOpacity
                    key={type}
                    style={[
                      styles.serviceTypeOption,
                      maintenanceForm.serviceType === type &&
                        styles.serviceTypeOptionSelected,
                    ]}
                    onPress={() => updateFormField('serviceType', type)}
                  >
                    <Text
                      style={[
                        styles.serviceTypeText,
                        maintenanceForm.serviceType === type &&
                          styles.serviceTypeTextSelected,
                      ]}
                    >
                      {type}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {maintenanceForm.serviceType === 'Other' ? (
                <>
                  <Text style={styles.inputLabel}>Custom service name</Text>
                  <TextInput
                    style={styles.formInput}
                    value={maintenanceForm.customService}
                    onChangeText={value =>
                      updateFormField('customService', value)
                    }
                    placeholder="Enter service name"
                    placeholderTextColor="#8298AA"
                  />
                </>
              ) : null}

              <Text style={styles.inputLabel}>
                Last service date (YYYY-MM-DD)
              </Text>
              <TextInput
                style={styles.formInput}
                value={maintenanceForm.lastServiceDate}
                onChangeText={value =>
                  updateFormField('lastServiceDate', value)
                }
                placeholder="2026-12-24"
                placeholderTextColor="#8298AA"
                autoCapitalize="none"
              />

              <Text style={styles.inputLabel}>Mileage at last service</Text>
              <TextInput
                style={styles.formInput}
                value={maintenanceForm.lastServiceMileage}
                onChangeText={value =>
                  updateFormField('lastServiceMileage', value)
                }
                placeholder="e.g. 85000"
                placeholderTextColor="#8298AA"
                keyboardType="numeric"
              />

              <Text style={styles.formSectionTitle}>Reminder intervals</Text>
              <Text style={styles.formHint}>
                Enter either interval or both. Use your manufacturer's
                recommended schedule.
              </Text>

              <Text style={styles.inputLabel}>Remind after (months)</Text>
              <TextInput
                style={styles.formInput}
                value={maintenanceForm.intervalMonths}
                onChangeText={value =>
                  updateFormField('intervalMonths', value)
                }
                placeholder="e.g. 6"
                placeholderTextColor="#8298AA"
                keyboardType="numeric"
              />

              <Text style={styles.inputLabel}>Remind after (miles)</Text>
              <TextInput
                style={styles.formInput}
                value={maintenanceForm.intervalMiles}
                onChangeText={value =>
                  updateFormField('intervalMiles', value)
                }
                placeholder="e.g. 5000"
                placeholderTextColor="#8298AA"
                keyboardType="numeric"
              />

              <Text style={styles.inputLabel}>Notes (optional)</Text>
              <TextInput
                style={[styles.formInput, styles.notesInput]}
                value={maintenanceForm.notes}
                onChangeText={value => updateFormField('notes', value)}
                placeholder="Add details about this service..."
                placeholderTextColor="#8298AA"
                multiline
                textAlignVertical="top"
              />

              <TouchableOpacity
                style={[
                  styles.saveMaintenanceButton,
                  savingMaintenance && styles.disabledButton,
                ]}
                onPress={handleSaveMaintenance}
                disabled={savingMaintenance}
              >
                {savingMaintenance ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveMaintenanceText}>
                    {editingMaintenanceId ? 'Save changes' : 'Save maintenance'}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelMaintenanceButton}
                onPress={closeMaintenanceModal}
                disabled={savingMaintenance}
              >
                <Text style={styles.cancelMaintenanceText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </BackgroundWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
  },

  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },

  loadingText: {
    color: colors.textSecondary,
    marginTop: 12,
    fontSize: 14,
  },

  vehicleCard: {
    backgroundColor: '#1B3045',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    marginBottom: 27,
    borderWidth: 1,
    borderColor: '#36536D',
  },

  vehicleIconContainer: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },

  vehicleName: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '700',
    textAlign: 'center',
  },

  vehicleSubtitle: {
    color: '#C2D4E5',
    fontSize: 14,
    marginTop: 5,
  },

  vehicleInfoRow: {
    flexDirection: 'row',
    width: '100%',
    marginTop: 24,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#45617A',
  },

  infoItem: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },

  infoLabel: {
    color: '#C2D4E5',
    fontSize: 12,
  },

  infoValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },

  infoDivider: {
    width: 1,
    backgroundColor: '#45617A',
  },

  dashboardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },

  dashboardTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
  },

  dashboardSubtitle: {
    color: '#AFC2D5',
    fontSize: 12,
    marginTop: 4,
  },

  dashboardIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: '#294967',
    borderWidth: 1,
    borderColor: '#45617A',
    justifyContent: 'center',
    alignItems: 'center',
  },

  statsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 23,
  },

  statCard: {
    flex: 1,
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 16,
    padding: 15,
  },

  statIconBlue: {
    width: 39,
    height: 39,
    borderRadius: 11,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 13,
  },

  statIconPurple: {
    width: 39,
    height: 39,
    borderRadius: 11,
    backgroundColor: '#3C365D',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 13,
  },

  statNumber: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },

  statLabel: {
    color: '#C2D4E5',
    fontSize: 11,
    marginTop: 4,
  },

  dashboardSection: {
    marginBottom: 23,
  },

  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 12,
  },

  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },

  maintenanceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  addMaintenanceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },

  addMaintenanceText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  maintenanceSummaryRow: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 12,
  },

  maintenanceSummaryCard: {
    flex: 1,
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 12,
    padding: 12,
  },

  maintenanceSummaryNumber: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
  },

  maintenanceSummaryLabel: {
    color: '#C2D4E5',
    fontSize: 10,
    marginTop: 4,
  },

  maintenanceCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 14,
    marginBottom: 10,
  },

  maintenanceCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  maintenanceIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 11,
  },

  maintenanceMain: {
    flex: 1,
  },

  maintenanceName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  maintenanceDate: {
    color: '#C2D4E5',
    fontSize: 10,
    marginTop: 5,
  },

  maintenanceStatus: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },

  maintenanceStatusText: {
    fontSize: 10,
    fontWeight: '800',
  },

  maintenanceDetails: {
    marginTop: 13,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#36536D',
    gap: 5,
  },

  maintenanceDetailText: {
    color: '#C2D4E5',
    fontSize: 11,
  },

  maintenanceNotes: {
    color: '#AFC2D5',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 3,
  },

  maintenanceActions: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 13,
  },

  maintenanceActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  maintenanceActionText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },

  maintenanceEmptyCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 22,
    alignItems: 'center',
  },

  maintenanceEmptyTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },

  maintenanceEmptyDescription: {
    color: '#C2D4E5',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 7,
  },

  maintenanceEmptyButton: {
    backgroundColor: colors.primary,
    borderRadius: 9,
    paddingHorizontal: 15,
    paddingVertical: 9,
    marginTop: 14,
  },

  maintenanceEmptyButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  maintenanceDisclaimer: {
    color: '#AFC2D5',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 11,
  },

  latestCard: {
    backgroundColor: '#1B3045',
    borderRadius: 15,
    padding: 15,
    borderWidth: 1,
    borderColor: '#36536D',
    flexDirection: 'row',
    alignItems: 'center',
  },

  latestIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: '#294967',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  latestText: {
    flex: 1,
  },

  latestTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },

  latestDate: {
    color: '#C2D4E5',
    fontSize: 11,
    marginTop: 5,
  },

  problemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 14,
    padding: 13,
    marginBottom: 9,
  },

  problemIcon: {
    width: 39,
    height: 39,
    borderRadius: 11,
    backgroundColor: '#51432F',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 11,
  },

  problemText: {
    flex: 1,
  },

  problemTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  problemSubtitle: {
    color: '#C2D4E5',
    fontSize: 11,
    marginTop: 4,
  },

  relatedReportLink: {
    marginTop: 5,
  },

  relatedReportText: {
    color: '#D7E8F7',
    fontSize: 10,
    lineHeight: 15,
  },

  repeatBadge: {
    backgroundColor: '#51432F',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },

  repeatBadgeText: {
    color: '#FFD28B',
    fontSize: 12,
    fontWeight: '800',
  },

  infoCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 14,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  infoCardText: {
    flex: 1,
    color: '#C2D4E5',
    fontSize: 12,
    lineHeight: 19,
  },

  statusCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 14,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },

  statusIndicator: {
    width: 11,
    height: 11,
    borderRadius: 6,
    marginTop: 5,
  },

  statusIndicatorWarning: {
    backgroundColor: '#F5B85B',
  },

  statusIndicatorNeutral: {
    backgroundColor: '#7FAED1',
  },

  statusTextContainer: {
    flex: 1,
  },

  statusTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  statusDescription: {
    color: '#C2D4E5',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },

  disclaimer: {
    color: '#AFC2D5',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 9,
  },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },

  sectionSubtitle: {
    color: '#AFC2D5',
    fontSize: 12,
    marginTop: 4,
  },

  countBadge: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: '#294967',
    borderWidth: 1,
    borderColor: '#45617A',
    justifyContent: 'center',
    alignItems: 'center',
  },

  countBadgeText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  emptyCard: {
    backgroundColor: '#1B3045',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#36536D',
  },

  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 12,
    textAlign: 'center',
  },

  emptyDescription: {
    color: '#C2D4E5',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 7,
    lineHeight: 20,
  },

  retryButton: {
    marginTop: 20,
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
  },

  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  timeline: {
    marginTop: 4,
  },

  reportCard: {
    flexDirection: 'row',
    minHeight: 86,
  },

  timelineIndicator: {
    width: 24,
    alignItems: 'center',
  },

  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
    marginTop: 19,
  },

  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#45617A',
    marginTop: 4,
  },

  reportContent: {
    flex: 1,
    backgroundColor: '#1B3045',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#36536D',
  },

  reportTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  methodIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },

  reportTextContainer: {
    flex: 1,
  },

  reportTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },

  reportDate: {
    color: '#C2D4E5',
    fontSize: 11,
    marginTop: 5,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },

  modalCard: {
    backgroundColor: '#14283A',
    borderTopLeftRadius: 23,
    borderTopRightRadius: 23,
    borderWidth: 1,
    borderColor: '#36536D',
    padding: 20,
    paddingBottom: 30,
    maxHeight: '92%',
  },

  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 19,
  },

  modalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },

  inputLabel: {
    color: '#D7E8F7',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
    marginTop: 14,
  },

  serviceTypeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  serviceTypeOption: {
    borderWidth: 1,
    borderColor: '#45617A',
    backgroundColor: '#1B3045',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 9,
  },

  serviceTypeOptionSelected: {
    backgroundColor: '#294967',
    borderColor: colors.primary,
  },

  serviceTypeText: {
    color: '#C2D4E5',
    fontSize: 11,
  },

  serviceTypeTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  formInput: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#45617A',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 13,
  },

  formSectionTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 23,
  },

  formHint: {
    color: '#AFC2D5',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },

  notesInput: {
    minHeight: 85,
  },

  saveMaintenanceButton: {
    backgroundColor: colors.primary,
    borderRadius: 11,
    padding: 14,
    alignItems: 'center',
    marginTop: 22,
  },

  disabledButton: {
    opacity: 0.6,
  },

  saveMaintenanceText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  cancelMaintenanceButton: {
    padding: 13,
    alignItems: 'center',
  },

  cancelMaintenanceText: {
    color: '#C2D4E5',
    fontSize: 12,
    fontWeight: '600',
  },
});