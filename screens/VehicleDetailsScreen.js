import React, { useCallback, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getUserScopedStorageKey } from '../services/userStorage';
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

const ESTIMATES_KEY = '@meccafix_saved_repair_estimates';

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

const SIGNAL_LABELS = {
  'unusual-noise': 'Unusual noise or vibration',
  overheating: 'Overheating or temperature',
  braking: 'Braking or pedal symptoms',
  steering: 'Steering or wheel symptoms',
  'fluid-leak': 'Fluid or oil leak clues',
  tires: 'Tire-related symptoms',
  electrical: 'Electrical or battery symptoms',
  'engine-performance': 'Engine performance symptoms',
  starting: 'Starting or cranking context',
  idling: 'Idling or stationary context',
  driving: 'Driving or speed context',
  'stopping-context': 'Stopping or braking context',
  turning: 'Turning or cornering context',
};

const formatReportDateShort = report => {
  const value = report.updatedAt || report.createdAt;
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString([], {
    month: 'short', day: 'numeric', year: 'numeric',
  });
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

      const signalCounts = new Map();
      groupIndexes.forEach(index => {
        entries[index].signals.forEach(signal => {
          signalCounts.set(signal, (signalCounts.get(signal) || 0) + 1);
        });
      });

      const sharedSignals = [...signalCounts.entries()]
        .filter(([, count]) => count > 1)
        .map(([signal]) => signal);

      const reportTimestamps = groupedReports
        .map(report => new Date(report.updatedAt || report.createdAt || 0).getTime())
        .filter(timestamp => Number.isFinite(timestamp) && timestamp > 0);

      const firstSeenTimestamp = reportTimestamps.length
        ? Math.min(...reportTimestamps)
        : null;
      const lastSeenTimestamp = reportTimestamps.length
        ? Math.max(...reportTimestamps)
        : null;

      const now = Date.now();
      const thirtyDays = 30 * 24 * 60 * 60 * 1000;
      const recentCount = reportTimestamps.filter(
        timestamp => timestamp >= now - thirtyDays && timestamp <= now
      ).length;
      const previousCount = reportTimestamps.filter(
        timestamp => timestamp >= now - (2 * thirtyDays) &&
          timestamp < now - thirtyDays
      ).length;

      let trendLabel = 'Not enough history';
      let trendDetail = 'More time and reports are needed to compare recent activity.';
      if (
        firstSeenTimestamp !== null &&
        now - firstSeenTimestamp >= 2 * thirtyDays
      ) {
        if (recentCount > previousCount) {
          trendLabel = 'Increasing';
          trendDetail = `${recentCount} report(s) in the last 30 days vs ${previousCount} in the previous 30 days.`;
        } else if (recentCount < previousCount) {
          trendLabel = 'Less frequent';
          trendDetail = `${recentCount} report(s) in the last 30 days vs ${previousCount} in the previous 30 days.`;
        } else {
          trendLabel = 'No change';
          trendDetail = `${recentCount} report(s) in each of the last two 30-day periods.`;
        }
      }

      groups.push({
        id: String(groupedReports[0].id || groups.length),
        title: getReportTitle(groupedReports[0]),
        count: groupedReports.length,
        reports: groupedReports,
        sharedSignals,
        firstSeen: firstSeenTimestamp ? new Date(firstSeenTimestamp).toISOString() : null,
        lastSeen: lastSeenTimestamp ? new Date(lastSeenTimestamp).toISOString() : null,
        trendLabel,
        trendDetail,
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


const getMaintenanceRecommendation = item => {
  const name = String(item.serviceType || '').toLowerCase();

  if (!item.hasSchedule) {
    return {
      title: 'Complete the service schedule',
      action: 'Add the last service date and/or mileage, then enter the interval recommended in your owner’s manual.',
      icon: 'create-outline',
    };
  }

  if (item.statusLabel === 'Overdue') {
    if (name.includes('brake')) {
      return {
        title: 'Arrange a brake inspection promptly',
        action: 'Contact a qualified technician and avoid delaying an inspection, especially if braking feels different or warning signs are present.',
        icon: 'alert-circle-outline',
      };
    }
    if (name.includes('tire') || name.includes('tyre')) {
      return {
        title: 'Arrange the tire service',
        action: 'Book the recorded tire service and check tire condition and pressure as described in your vehicle manual.',
        icon: 'alert-circle-outline',
      };
    }
    return {
      title: 'Arrange the overdue service',
      action: 'Book this service when practical and confirm the interval against your vehicle manufacturer’s maintenance schedule.',
      icon: 'alert-circle-outline',
    };
  }

  if (item.statusLabel === 'Due soon') {
    return {
      title: 'Plan this service next',
      action: 'Consider booking an appointment before the recorded date or mileage interval is reached.',
      icon: 'calendar-outline',
    };
  }

  return {
    title: 'Keep monitoring this item',
    action: 'No immediate action is indicated by the interval you entered. Keep mileage and service records up to date.',
    icon: 'checkmark-circle-outline',
  };
};

export default function VehicleDetailsScreen({ route, navigation }) {
  const { vehicleId } = route.params || {};

  const [vehicle, setVehicle] = useState(null);
  const [reports, setReports] = useState([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState([]);
  const [savedEstimates, setSavedEstimates] = useState([]);
  const [serviceEntries, setServiceEntries] = useState([]);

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

      const [vehicleData, allReports, vehicleMaintenance, storedEstimates, storedServiceEntries] = await Promise.all([
        getVehicleById(vehicleId),
        getAllReports(),
        getMaintenanceRecordsForVehicle(vehicleId),
        AsyncStorage.getItem(await getUserScopedStorageKey(ESTIMATES_KEY)),
        AsyncStorage.getItem(await getUserScopedStorageKey('@meccafix_service_journal')),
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

      const parsedEstimates = storedEstimates ? JSON.parse(storedEstimates) : [];
      setSavedEstimates(
        (Array.isArray(parsedEstimates) ? parsedEstimates : [])
          .filter(item => item.vehicleId === vehicleId)
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );

      const parsedServiceEntries = storedServiceEntries
        ? JSON.parse(storedServiceEntries)
        : [];
      setServiceEntries(
        (Array.isArray(parsedServiceEntries) ? parsedServiceEntries : [])
          .filter(item => item.vehicleId === vehicleId)
          .sort((a, b) => new Date(b.serviceDate || 0) - new Date(a.serviceDate || 0))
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

  // Keep the vehicle-level cost dashboard synchronized with Service Journal
  // changes made while this screen remains open.
  const handleServiceEntriesChanged = useCallback(async updatedEntries => {
    if (Array.isArray(updatedEntries)) {
      setServiceEntries(
        updatedEntries
          .filter(item => item.vehicleId === vehicleId)
          .sort((a, b) => new Date(b.serviceDate || 0) - new Date(a.serviceDate || 0))
      );
      return;
    }

    try {
      const stored = await AsyncStorage.getItem(await getUserScopedStorageKey('@meccafix_service_journal'));
      const parsed = stored ? JSON.parse(stored) : [];
      setServiceEntries(
        (Array.isArray(parsed) ? parsed : [])
          .filter(item => item.vehicleId === vehicleId)
          .sort((a, b) => new Date(b.serviceDate || 0) - new Date(a.serviceDate || 0))
      );
    } catch (err) {
      console.error('Service cost dashboard refresh error:', err);
    }
  }, [vehicleId]);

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

  // A transparent maintenance-record readiness score, not a measure of
  // mechanical condition. Untracked records lower confidence in the overview.
  const maintenanceReadiness = useMemo(() => {
    if (maintenanceRecords.length === 0) {
      return {
        score: null,
        label: 'Not enough records',
        overdue: 0,
        dueSoon: 0,
        onTrack: 0,
        missingSchedule: 0,
      };
    }

    const statuses = maintenanceRecords.map(record =>
      getMaintenanceStatus(record, currentMileage).label
    );
    const overdue = statuses.filter(label => label === 'Overdue').length;
    const dueSoon = statuses.filter(label => label === 'Due soon').length;
    const onTrack = statuses.filter(label => label === 'On track').length;
    const missingSchedule = statuses.filter(label => label === 'No interval').length;

    const deductions =
      Math.min(overdue * 25, 60) +
      Math.min(dueSoon * 10, 30) +
      Math.min(missingSchedule * 5, 25);
    const score = Math.max(0, 100 - deductions);

    return {
      score,
      label: score >= 85 ? 'Well maintained on record'
        : score >= 60 ? 'Some attention recommended'
          : 'Maintenance needs attention',
      overdue,
      dueSoon,
      onTrack,
      missingSchedule,
    };
  }, [maintenanceRecords, currentMileage]);

  // Forecast only from service intervals explicitly entered by the driver.
  // This is a planning aid, not a manufacturer schedule or mechanical prediction.
  const maintenanceForecast = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return maintenanceRecords
      .map(record => {
        const status = getMaintenanceStatus(record, currentMileage);
        const hasSchedule = !!status.nextDate || status.nextMileage !== null;
        if (!hasSchedule) {
          return {
            id: record.id,
            serviceType: record.serviceType,
            statusLabel: 'Schedule not set',
            priority: 3,
            details: 'Add a service interval to calculate an estimated due point.',
            hasSchedule: false,
            record,
          };
        }

        const details = [];
        let priority = status.label === 'Overdue' ? 0
          : status.label === 'Due soon' ? 1 : 2;

        if (status.nextDate) {
          const daysRemaining = Math.ceil(
            (status.nextDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)
          );
          details.push(daysRemaining < 0
            ? `Date interval passed ${Math.abs(daysRemaining)} day(s) ago`
            : daysRemaining === 0
              ? 'Date interval reaches its due date today'
              : `Estimated date due in ${daysRemaining} day(s) · ${formatShortDate(status.nextDate)}`);
        }

        if (status.nextMileage !== null) {
          const milesRemaining = status.nextMileage - currentMileage;
          details.push(!Number.isFinite(currentMileage)
            ? `Next service at ${Number(status.nextMileage).toLocaleString()} mi · update current mileage`
            : milesRemaining <= 0
              ? `Mileage interval passed by ${Math.abs(milesRemaining).toLocaleString()} mi`
              : `${milesRemaining.toLocaleString()} mi remaining · next service at ${Number(status.nextMileage).toLocaleString()} mi`);
        }

        return {
          id: record.id,
          serviceType: record.serviceType,
          statusLabel: status.label,
          priority,
          details: details.join('  •  '),
          hasSchedule: true,
          record,
        };
      })
      .sort((a, b) => a.priority - b.priority);
  }, [maintenanceRecords, currentMileage]);

  // Turn recorded intervals into practical next steps without inventing a
  // manufacturer schedule or diagnosing a mechanical fault.
  const maintenanceRecommendations = useMemo(
    () => maintenanceForecast.map(item => ({
      ...item,
      recommendation: getMaintenanceRecommendation(item),
    })),
    [maintenanceForecast]
  );


  // Actual spending is calculated only from completed Service Journal entries.
  // AI repair estimates remain separate and are never counted as money spent.
  const maintenanceCostIntelligence = useMemo(() => {
    const validEntries = serviceEntries.map(entry => {
      const partsCost = Number(entry.partsCost) || 0;
      const laborCost = Number(entry.laborCost) || 0;
      const explicitTotal = Number(entry.totalCost);
      const total = Number.isFinite(explicitTotal) && explicitTotal > 0
        ? explicitTotal
        : partsCost + laborCost;
      const date = new Date(entry.serviceDate);
      return {
        ...entry,
        partsCost,
        laborCost,
        total,
        date: Number.isNaN(date.getTime()) ? null : date,
        category: String(
          entry.category || entry.serviceName || entry.serviceType || 'Other'
        ).trim() || 'Other',
      };
    }).filter(entry =>
      Number.isFinite(entry.total) &&
      entry.total >= 0 &&
      (entry.partsCost > 0 || entry.laborCost > 0 ||
        (Number.isFinite(Number(entry.totalCost)) && Number(entry.totalCost) > 0))
    );

    const totalSpent = validEntries.reduce((sum, entry) => sum + entry.total, 0);
    const totalParts = validEntries.reduce((sum, entry) => sum + entry.partsCost, 0);
    const totalLabor = validEntries.reduce((sum, entry) => sum + entry.laborCost, 0);

    const now = new Date();
    const currentMonth = validEntries.filter(entry =>
      entry.date &&
      entry.date.getFullYear() === now.getFullYear() &&
      entry.date.getMonth() === now.getMonth()
    ).reduce((sum, entry) => sum + entry.total, 0);
    const currentYear = validEntries.filter(entry =>
      entry.date && entry.date.getFullYear() === now.getFullYear()
    ).reduce((sum, entry) => sum + entry.total, 0);

    const datedEntries = validEntries.filter(entry => entry.date);
    const firstDate = datedEntries.length
      ? new Date(Math.min(...datedEntries.map(entry => entry.date.getTime())))
      : null;
    const monthsCovered = firstDate
      ? Math.max(1,
          (now.getFullYear() - firstDate.getFullYear()) * 12 +
          now.getMonth() - firstDate.getMonth() + 1)
      : 0;

    const categoryMap = new Map();
    validEntries.forEach(entry => {
      const current = categoryMap.get(entry.category) || { name: entry.category, total: 0, count: 0 };
      current.total += entry.total;
      current.count += 1;
      categoryMap.set(entry.category, current);
    });

    const categories = [...categoryMap.values()]
      .sort((a, b) => b.total - a.total);

    const monthly = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const amount = datedEntries.filter(entry =>
        entry.date.getFullYear() === monthDate.getFullYear() &&
        entry.date.getMonth() === monthDate.getMonth()
      ).reduce((sum, entry) => sum + entry.total, 0);
      monthly.push({
        label: monthDate.toLocaleDateString([], { month: 'short' }),
        amount,
      });
    }

    return {
      entryCount: validEntries.length,
      totalSpent,
      totalParts,
      totalLabor,
      currentMonth,
      currentYear,
      averageMonthly: monthsCovered ? totalSpent / monthsCovered : 0,
      categories,
      monthly,
      recent: validEntries.slice(0, 5),
    };
  }, [serviceEntries]);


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

        {/* SMART VEHICLE INSIGHTS */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="sparkles-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Smart Vehicle Insights</Text>
          </View>

          <View style={styles.insightsCard}>
            <View style={styles.insightIntroRow}>
              <Ionicons name="analytics-outline" size={21} color={colors.primary} />
              <Text style={styles.insightIntroText}>
                Based on the diagnoses and maintenance information recorded in MeccaFix.
              </Text>
            </View>

            {dashboard.potentiallyRelatedIssues.length > 0 ? (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="repeat-outline" size={17} color="#FFD28B" />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>Potentially recurring symptoms</Text>
                  <Text style={styles.insightDescription}>
                    {dashboard.potentiallyRelatedIssues.length} group(s) contain repeated symptom or context clues. Review the evidence below; this does not confirm a shared mechanical cause.
                  </Text>
                  {dashboard.potentiallyRelatedIssues.map((group, groupIndex) => (
                    <View key={`${group.id}-${groupIndex}`} style={styles.insightEvidenceCard}>
                      <Text style={styles.insightEvidenceTitle}>Pattern {groupIndex + 1} · {group.count} reports</Text>
                      <View style={styles.recurrenceMetrics}>
                        <View style={styles.recurrenceMetric}>
                          <Text style={styles.recurrenceMetricLabel}>FIRST SEEN</Text>
                          <Text style={styles.recurrenceMetricValue}>
                            {group.firstSeen ? formatReportDateShort({ createdAt: group.firstSeen }) : 'Unavailable'}
                          </Text>
                        </View>
                        <View style={styles.recurrenceMetric}>
                          <Text style={styles.recurrenceMetricLabel}>LAST SEEN</Text>
                          <Text style={styles.recurrenceMetricValue}>
                            {group.lastSeen ? formatReportDateShort({ createdAt: group.lastSeen }) : 'Unavailable'}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.trendPanel}>
                        <View style={styles.trendHeader}>
                          <Text style={styles.trendLabel}>30-DAY TREND</Text>
                          <Text style={styles.trendValue}>{group.trendLabel}</Text>
                        </View>
                        <Text style={styles.trendDetail}>{group.trendDetail}</Text>
                      </View>
                      <Text style={styles.insightEvidenceLabel}>Overlapping clues</Text>
                      <Text style={styles.insightEvidenceText}>
                        {group.sharedSignals?.length
                          ? group.sharedSignals.map(signal => SIGNAL_LABELS[signal] || signal).join(' · ')
                          : 'Reports contain overlapping symptom/context keywords.'}
                      </Text>
                      <Text style={styles.insightEvidenceLabel}>Supporting diagnosis reports</Text>
                      {group.reports.map((relatedReport, reportIndex) => (
                        <TouchableOpacity
                          key={relatedReport.id || reportIndex}
                          style={styles.insightReportLink}
                          activeOpacity={0.75}
                          onPress={() => openReport(relatedReport)}
                        >
                          <View style={styles.insightReportTextWrap}>
                            <Text style={styles.insightReportTitle} numberOfLines={2}>
                              {getReportTitle(relatedReport)}
                            </Text>
                            <Text style={styles.insightReportDate}>
                              {formatReportDateShort(relatedReport)}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={17} color={colors.primary} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="checkmark-circle-outline" size={17} color="#91D6B0" />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>No repeated symptom pattern detected</Text>
                  <Text style={styles.insightDescription}>
                    There are not enough overlapping recorded diagnoses to identify a recurring pattern yet.
                  </Text>
                </View>
              </View>
            )}

            {maintenanceSummary.overdue > 0 ? (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="alert-circle-outline" size={17} color="#FF8888" />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>Maintenance needs attention</Text>
                  <Text style={styles.insightDescription}>
                    {maintenanceSummary.overdue} tracked maintenance item(s) are marked overdue based on the dates or mileage entered.
                  </Text>
                </View>
              </View>
            ) : maintenanceSummary.dueSoon > 0 ? (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="calendar-outline" size={17} color="#FFD28B" />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>Maintenance coming up</Text>
                  <Text style={styles.insightDescription}>
                    {maintenanceSummary.dueSoon} tracked maintenance item(s) are approaching their entered service interval.
                  </Text>
                </View>
              </View>
            ) : maintenanceSummary.total > 0 ? (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="checkmark-circle-outline" size={17} color="#91D6B0" />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>No tracked maintenance currently due</Text>
                  <Text style={styles.insightDescription}>
                    Your saved maintenance intervals are not currently marked overdue or due soon.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.insightItem}>
                <View style={styles.insightBullet}>
                  <Ionicons name="information-circle-outline" size={17} color={colors.primary} />
                </View>
                <View style={styles.insightContent}>
                  <Text style={styles.insightTitle}>Add maintenance records</Text>
                  <Text style={styles.insightDescription}>
                    Record service dates and mileage to receive maintenance insights for this vehicle.
                  </Text>
                </View>
              </View>
            )}

            {!Number.isFinite(currentMileage) || currentMileage <= 0 ? (
              <Text style={styles.insightFooter}>
                Add the current mileage in My Garage to make mileage-based maintenance tracking more useful.
              </Text>
            ) : null}
          </View>
        </View>

        {/* MAINTENANCE READINESS SCORE */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="speedometer-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Maintenance Readiness Score</Text>
          </View>

          <View style={styles.readinessCard}>
            <View style={styles.readinessTopRow}>
              <View style={styles.readinessScoreWrap}>
                <Text style={styles.readinessScore}>
                  {maintenanceReadiness.score === null
                    ? '—'
                    : maintenanceReadiness.score}
                </Text>
                <Text style={styles.readinessOutOf}>
                  {maintenanceReadiness.score === null ? 'NO SCORE' : 'OUT OF 100'}
                </Text>
              </View>
              <View style={styles.readinessSummary}>
                <Text style={styles.readinessLabel}>
                  {maintenanceReadiness.label}
                </Text>
                <Text style={styles.readinessDescription}>
                  {maintenanceReadiness.score === null
                    ? 'Add maintenance records to calculate a readiness score.'
                    : 'Based on the maintenance records and service intervals saved for this vehicle.'}
                </Text>
              </View>
            </View>

            {maintenanceReadiness.score !== null ? (
              <>
                <View style={styles.readinessBarTrack}>
                  <View
                    style={[
                      styles.readinessBarFill,
                      {
                        width: `${maintenanceReadiness.score}%`,
                        backgroundColor: maintenanceReadiness.score >= 85
                          ? '#91D6B0'
                          : maintenanceReadiness.score >= 60
                            ? '#FFD28B'
                            : '#FF8888',
                      },
                    ]}
                  />
                </View>

                <View style={styles.readinessBreakdown}>
                  <View style={styles.readinessBreakdownItem}>
                    <Text style={[styles.readinessCount, { color: '#FF8888' }]}>
                      {maintenanceReadiness.overdue}
                    </Text>
                    <Text style={styles.readinessBreakdownLabel}>Overdue</Text>
                  </View>
                  <View style={styles.readinessBreakdownItem}>
                    <Text style={[styles.readinessCount, { color: '#FFD28B' }]}>
                      {maintenanceReadiness.dueSoon}
                    </Text>
                    <Text style={styles.readinessBreakdownLabel}>Due soon</Text>
                  </View>
                  <View style={styles.readinessBreakdownItem}>
                    <Text style={[styles.readinessCount, { color: '#91D6B0' }]}>
                      {maintenanceReadiness.onTrack}
                    </Text>
                    <Text style={styles.readinessBreakdownLabel}>On track</Text>
                  </View>
                  <View style={styles.readinessBreakdownItem}>
                    <Text style={[styles.readinessCount, { color: '#B9C9D8' }]}>
                      {maintenanceReadiness.missingSchedule}
                    </Text>
                    <Text style={styles.readinessBreakdownLabel}>No interval</Text>
                  </View>
                </View>
              </>
            ) : null}
          </View>

          <Text style={styles.readinessDisclaimer}>
            This score measures maintenance-record readiness only. It is not a vehicle health rating, safety assessment, or prediction of mechanical condition. The score starts at 100 and deducts points for overdue items, items due soon, and records without a service interval.
          </Text>
        </View>

        {/* PREDICTIVE MAINTENANCE FORECAST */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="calendar-number-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Predictive Maintenance</Text>
          </View>

          <View style={styles.forecastIntroCard}>
            <Ionicons name="time-outline" size={20} color={colors.primary} />
            <Text style={styles.forecastIntroText}>
              MeccaFix estimates upcoming service points from the dates and mileage intervals you have recorded.
            </Text>
          </View>

          {maintenanceForecast.length > 0 ? (
            maintenanceForecast.map(item => (
              <View key={item.id} style={styles.forecastCard}>
                <View style={styles.forecastTopRow}>
                  <View style={styles.forecastIcon}>
                    <Ionicons
                      name={item.statusLabel === 'Overdue' ? 'alert-circle-outline' : 'construct-outline'}
                      size={19}
                      color={item.statusLabel === 'Overdue' ? '#FF8888' : colors.primary}
                    />
                  </View>
                  <View style={styles.forecastMain}>
                    <Text style={styles.forecastService}>{item.serviceType}</Text>
                    <Text style={[
                      styles.forecastStatus,
                      item.statusLabel === 'Overdue' ? { color: '#FF8888' }
                        : item.statusLabel === 'Due soon' ? { color: '#FFD28B' }
                          : { color: '#91D6B0' },
                    ]}>
                      {item.statusLabel}
                    </Text>
                  </View>
                </View>
                <Text style={styles.forecastDetails}>{item.details}</Text>
              </View>
            ))
          ) : (
            <View style={styles.forecastEmptyCard}>
              <Ionicons name="calendar-clear-outline" size={25} color={colors.primary} />
              <Text style={styles.forecastEmptyTitle}>No maintenance forecast yet</Text>
              <Text style={styles.forecastEmptyText}>
                Add a maintenance record with its last service date or mileage and the interval you want to track.
              </Text>
            </View>
          )}

          <Text style={styles.forecastDisclaimer}>
            Forecasts are calculated only from information you enter. They are not predictions of component failure or a substitute for the vehicle manufacturer's maintenance schedule.
          </Text>
        </View>

        {/* SMART MAINTENANCE RECOMMENDATIONS */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="bulb-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Smart Maintenance Recommendations</Text>
          </View>

          <View style={styles.forecastIntroCard}>
            <Ionicons name="navigate-outline" size={20} color={colors.primary} />
            <Text style={styles.forecastIntroText}>
              Practical next steps based on your saved maintenance intervals and current mileage.
            </Text>
          </View>

          {maintenanceRecommendations.length > 0 ? (
            maintenanceRecommendations.map(item => (
              <View key={`recommendation-${item.id}`} style={styles.recommendationCard}>
                <View style={styles.recommendationTopRow}>
                  <View style={styles.recommendationIcon}>
                    <Ionicons
                      name={item.recommendation.icon}
                      size={19}
                      color={
                        item.statusLabel === 'Overdue' ? '#FF8888'
                          : item.statusLabel === 'Due soon' ? '#FFD28B'
                            : colors.primary
                      }
                    />
                  </View>
                  <View style={styles.recommendationMain}>
                    <Text style={styles.recommendationService}>{item.serviceType}</Text>
                    <Text style={styles.recommendationTitle}>
                      {item.recommendation.title}
                    </Text>
                  </View>
                </View>

                <Text style={styles.recommendationAction}>
                  {item.recommendation.action}
                </Text>

                <View style={styles.recommendationFooter}>
                  <Text style={[
                    styles.recommendationStatus,
                    item.statusLabel === 'Overdue' ? { color: '#FF8888' }
                      : item.statusLabel === 'Due soon' ? { color: '#FFD28B' }
                        : item.statusLabel === 'On track' ? { color: '#91D6B0' }
                          : { color: '#B9C9D8' },
                  ]}>
                    {item.statusLabel}
                  </Text>
                  {item.record ? (
                    <TouchableOpacity
                      style={styles.recommendationEditButton}
                      onPress={() => openEditMaintenance(item.record)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="create-outline" size={15} color={colors.primary} />
                      <Text style={styles.recommendationEditText}>Update record</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <View style={styles.forecastEmptyCard}>
              <Ionicons name="clipboard-outline" size={25} color={colors.primary} />
              <Text style={styles.forecastEmptyTitle}>No recommendations yet</Text>
              <Text style={styles.forecastEmptyText}>
                Add maintenance records to receive practical next steps for this vehicle.
              </Text>
              <TouchableOpacity
                style={styles.maintenanceEmptyButton}
                onPress={openAddMaintenance}
              >
                <Text style={styles.maintenanceEmptyButtonText}>Add maintenance record</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.forecastDisclaimer}>
            Recommendations are based only on information you entered. Follow your owner’s manual and a qualified technician’s advice; these suggestions do not diagnose faults or replace an inspection.
          </Text>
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

        {/* MAINTENANCE COST INTELLIGENCE */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="wallet-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Maintenance Cost Intelligence</Text>
          </View>

          <View style={styles.costHeroCard}>
            <Text style={styles.costEyebrow}>RECORDED SERVICE SPENDING</Text>
            <Text style={styles.costTotal}>
              ${maintenanceCostIntelligence.totalSpent.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </Text>
            <Text style={styles.costSubtext}>
              Across {maintenanceCostIntelligence.entryCount} costed service
              {maintenanceCostIntelligence.entryCount === 1 ? '' : ' entries'}
            </Text>
            <View style={styles.costSummaryRow}>
              <View style={styles.costSummaryItem}>
                <Text style={styles.costSummaryLabel}>PARTS</Text>
                <Text style={styles.costSummaryValue}>
                  ${maintenanceCostIntelligence.totalParts.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </Text>
              </View>
              <View style={styles.costSummaryDivider} />
              <View style={styles.costSummaryItem}>
                <Text style={styles.costSummaryLabel}>LABOUR</Text>
                <Text style={styles.costSummaryValue}>
                  ${maintenanceCostIntelligence.totalLabor.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.costStatsRow}>
            <View style={styles.costStatCard}>
              <Text style={styles.costStatLabel}>THIS MONTH</Text>
              <Text style={styles.costStatValue}>
                ${maintenanceCostIntelligence.currentMonth.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={styles.costStatCard}>
              <Text style={styles.costStatLabel}>THIS YEAR</Text>
              <Text style={styles.costStatValue}>
                ${maintenanceCostIntelligence.currentYear.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </Text>
            </View>
          </View>

          <View style={styles.costStatsRow}>
            <View style={styles.costStatCard}>
              <Text style={styles.costStatLabel}>AVERAGE / MONTH</Text>
              <Text style={styles.costStatValue}>
                ${maintenanceCostIntelligence.averageMonthly.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={styles.costStatCard}>
              <Text style={styles.costStatLabel}>COSTED ENTRIES</Text>
              <Text style={styles.costStatValue}>{maintenanceCostIntelligence.entryCount}</Text>
            </View>
          </View>

          <View style={styles.costBreakdownCard}>
            <Text style={styles.costSectionTitle}>Spending by service</Text>
            {maintenanceCostIntelligence.categories.length > 0 ? (
              maintenanceCostIntelligence.categories.map(item => {
                const share = maintenanceCostIntelligence.totalSpent > 0
                  ? (item.total / maintenanceCostIntelligence.totalSpent) * 100
                  : 0;
                return (
                  <View key={item.name} style={styles.costCategoryRow}>
                    <View style={styles.costCategoryTop}>
                      <Text style={styles.costCategoryName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.costCategoryAmount}>
                        ${item.total.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </Text>
                    </View>
                    <View style={styles.costBarTrack}>
                      <View style={[styles.costBarFill, { width: `${Math.min(100, share)}%` }]} />
                    </View>
                    <Text style={styles.costCategoryMeta}>
                      {item.count} {item.count === 1 ? 'entry' : 'entries'} · {share.toFixed(0)}% of recorded spend
                    </Text>
                  </View>
                );
              })
            ) : (
              <Text style={styles.costEmptyText}>
                Add parts and labour costs to Service Journal entries to see category totals.
              </Text>
            )}
          </View>

          <View style={styles.costBreakdownCard}>
            <Text style={styles.costSectionTitle}>Last 6 months</Text>
            <View style={styles.costMonthlyRow}>
              {maintenanceCostIntelligence.monthly.map(item => {
                const max = Math.max(1, ...maintenanceCostIntelligence.monthly.map(month => month.amount));
                const height = item.amount > 0 ? Math.max(5, (item.amount / max) * 66) : 3;
                return (
                  <View key={item.label} style={styles.costMonthColumn}>
                    <Text style={styles.costMonthAmount}>
                      {item.amount > 0 ? `$${Math.round(item.amount)}` : '$0'}
                    </Text>
                    <View style={styles.costMonthBarArea}>
                      <View style={[styles.costMonthBar, { height }]} />
                    </View>
                    <Text style={styles.costMonthLabel}>{item.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.costBreakdownCard}>
            <Text style={styles.costSectionTitle}>Recent recorded costs</Text>
            {maintenanceCostIntelligence.recent.length > 0 ? (
              maintenanceCostIntelligence.recent.map((entry, index) => (
                <View key={entry.id || `${entry.category}-${index}`} style={styles.costRecentRow}>
                  <View style={styles.costRecentMain}>
                    <Text style={styles.costRecentName} numberOfLines={1}>
                      {entry.serviceName || entry.serviceType || entry.category}
                    </Text>
                    <Text style={styles.costRecentDate}>
                      {entry.date ? entry.date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date unavailable'}
                    </Text>
                  </View>
                  <Text style={styles.costRecentAmount}>
                    ${entry.total.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.costEmptyText}>
                No costed service entries have been recorded for this vehicle yet.
              </Text>
            )}
          </View>

          <Text style={styles.forecastDisclaimer}>
            Totals use actual parts and labour costs recorded in Service Journal. Entries without costs are excluded. Saved AI repair estimates are planning figures and are not counted as money spent. All amounts are shown in USD.
          </Text>
        </View>

        {/* SAVED REPAIR ESTIMATES */}
        <View style={styles.dashboardSection}>
          <View style={styles.sectionHeading}>
            <Ionicons name="calculator-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Saved Repair Estimates</Text>
          </View>

          {savedEstimates.length > 0 ? (
            savedEstimates.map(item => {
              const estimate = item.estimate || {};
              const savedDate = item.createdAt
                ? new Date(item.createdAt).toLocaleDateString([], {
                    month: 'short', day: 'numeric', year: 'numeric',
                  })
                : 'Date unavailable';

              return (
                <View key={item.id} style={styles.savedEstimateCard}>
                  <View style={styles.savedEstimateTop}>
                    <View style={styles.savedEstimateIcon}>
                      <Ionicons name="receipt-outline" size={20} color={colors.primary} />
                    </View>
                    <View style={styles.savedEstimateMain}>
                      <Text style={styles.savedEstimateTitle}>
                        {item.repairDescription || 'Repair estimate'}
                      </Text>
                      <Text style={styles.savedEstimateDate}>Saved {savedDate}</Text>
                    </View>
                  </View>

                  <Text style={styles.savedEstimateRange}>
                    ${Number(estimate.totalLow || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    {' – '}
                    ${Number(estimate.totalHigh || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </Text>
                  <Text style={styles.savedEstimateTypical}>
                    Typical estimate: ${Number(estimate.totalTypical || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </Text>
                  <View style={styles.savedEstimateBreakdown}>
                    <Text style={styles.savedEstimateDetail}>
                      Parts: ${Number(estimate.partsTypical || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </Text>
                    <Text style={styles.savedEstimateDetail}>
                      Labor: ${Number(estimate.laborTypical || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </Text>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.infoCard}>
              <Ionicons name="bookmark-outline" size={22} color={colors.primary} />
              <Text style={styles.infoCardText}>
                No saved repair estimates for this vehicle yet. Generate an estimate and tap Save Estimate to keep it here.
              </Text>
            </View>
          )}

          <Text style={styles.disclaimer}>
            These are AI-generated planning estimates, not confirmed repair quotes. Actual costs may differ.
          </Text>
        </View>

        {/* SERVICE JOURNAL */}
        <ServiceJournalSection vehicleId={vehicleId} vehicle={vehicle} onEntriesChanged={handleServiceEntriesChanged} />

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

  insightsCard: {
    backgroundColor: '#172B3F',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#34516B',
    padding: 15,
  },

  insightIntroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 5,
  },

  insightIntroText: {
    color: '#B9CCDE',
    fontSize: 11,
    lineHeight: 17,
    flex: 1,
    marginLeft: 9,
  },

  insightItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 14,
  },

  insightBullet: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#263F56',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  insightContent: {
    flex: 1,
  },

  insightTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 3,
  },

  insightDescription: {
    color: '#B9CCDE',
    fontSize: 11,
    lineHeight: 17,
  },

  insightEvidenceCard: {
    backgroundColor: '#20384E',
    borderWidth: 1,
    borderColor: '#3A5872',
    borderRadius: 11,
    padding: 11,
    marginTop: 11,
  },
  insightEvidenceTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  recurrenceMetrics: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  recurrenceMetric: {
    flex: 1,
    backgroundColor: '#172D41',
    borderRadius: 8,
    padding: 8,
  },
  recurrenceMetricLabel: {
    color: '#8FCFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  recurrenceMetricValue: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 4,
  },
  trendPanel: {
    backgroundColor: '#172D41',
    borderRadius: 8,
    padding: 9,
    marginTop: 8,
  },
  trendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trendLabel: {
    color: '#8FCFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  trendValue: {
    color: '#FFD28B',
    fontSize: 10,
    fontWeight: '800',
  },
  trendDetail: {
    color: '#D1DFEA',
    fontSize: 9,
    lineHeight: 14,
    marginTop: 5,
  },
  insightEvidenceLabel: {
    color: '#8FCFFF',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  insightEvidenceText: {
    color: '#D1DFEA',
    fontSize: 11,
    lineHeight: 17,
  },
  insightReportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#3A5872',
    marginTop: 5,
  },
  insightReportTextWrap: { flex: 1, paddingRight: 8 },
  insightReportTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
  },
  insightReportDate: {
    color: '#AFC2D5',
    fontSize: 10,
    marginTop: 3,
  },

  insightFooter: {
    color: '#8FA9BF',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 14,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#34516B',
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

  readinessCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 14,
    padding: 15,
  },
  readinessTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  readinessScoreWrap: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#294967',
    borderWidth: 2,
    borderColor: '#55B9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 13,
  },
  readinessScore: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
  },
  readinessOutOf: {
    color: '#B9C9D8',
    fontSize: 7,
    fontWeight: '700',
    marginTop: -2,
  },
  readinessSummary: {
    flex: 1,
  },
  readinessLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  readinessDescription: {
    color: '#C2D4E5',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 5,
  },
  readinessBarTrack: {
    height: 8,
    borderRadius: 5,
    backgroundColor: '#34495B',
    overflow: 'hidden',
    marginTop: 15,
  },
  readinessBarFill: {
    height: '100%',
    borderRadius: 5,
  },
  readinessBreakdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  readinessBreakdownItem: {
    alignItems: 'center',
    flex: 1,
  },
  readinessCount: {
    fontSize: 17,
    fontWeight: '800',
  },
  readinessBreakdownLabel: {
    color: '#AFC2D5',
    fontSize: 9,
    marginTop: 3,
    textAlign: 'center',
  },
  readinessDisclaimer: {
    color: '#91A8BA',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 8,
  },

  forecastIntroCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 13,
    padding: 13,
    marginBottom: 10,
    gap: 10,
  },
  forecastIntroText: {
    flex: 1,
    color: '#C2D4E5',
    fontSize: 12,
    lineHeight: 18,
  },
  forecastCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 13,
    padding: 13,
    marginBottom: 9,
  },
  forecastTopRow: { flexDirection: 'row', alignItems: 'center' },
  forecastIcon: {
    width: 37,
    height: 37,
    borderRadius: 11,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  forecastMain: { flex: 1 },
  forecastService: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  forecastStatus: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  forecastDetails: { color: '#C2D4E5', fontSize: 11, lineHeight: 17, marginTop: 10 },
  forecastEmptyCard: {
    alignItems: 'center',
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 13,
    padding: 18,
  },
  forecastEmptyTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 9 },
  forecastEmptyText: { color: '#C2D4E5', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 6 },
  forecastDisclaimer: { color: '#91A8BA', fontSize: 10, lineHeight: 15, marginTop: 8 },
  recommendationCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 13,
    padding: 13,
    marginBottom: 9,
  },
  recommendationTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recommendationIcon: {
    width: 37,
    height: 37,
    borderRadius: 11,
    backgroundColor: '#294967',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  recommendationMain: {
    flex: 1,
  },
  recommendationService: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  recommendationTitle: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  recommendationAction: {
    color: '#C2D4E5',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 10,
  },
  recommendationFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#36536D',
    marginTop: 11,
    paddingTop: 10,
  },
  recommendationStatus: {
    fontSize: 10,
    fontWeight: '800',
  },
  recommendationEditButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
  },
  recommendationEditText: {
    color: colors.primary,
    fontSize: 10,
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

  costHeroCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 16,
    marginBottom: 10,
  },
  costEyebrow: {
    color: '#8FCFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  costTotal: {
    color: '#FFFFFF',
    fontSize: 29,
    fontWeight: '800',
    marginTop: 7,
  },
  costSubtext: {
    color: '#AFC2D5',
    fontSize: 10,
    marginTop: 3,
  },
  costSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: '#36536D',
  },
  costSummaryItem: { flex: 1 },
  costSummaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#45617A',
    marginHorizontal: 12,
  },
  costSummaryLabel: {
    color: '#8FCFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  costSummaryValue: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  costStatsRow: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 9,
  },
  costStatCard: {
    flex: 1,
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 12,
    padding: 12,
  },
  costStatLabel: {
    color: '#8FCFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  costStatValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 6,
  },
  costBreakdownCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 13,
    padding: 13,
    marginBottom: 9,
  },
  costSectionTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 10,
  },
  costCategoryRow: { marginBottom: 11 },
  costCategoryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  costCategoryName: {
    color: '#D7E8F7',
    fontSize: 10,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  costCategoryAmount: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  costBarTrack: {
    height: 6,
    backgroundColor: '#34495B',
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 6,
  },
  costBarFill: {
    height: '100%',
    backgroundColor: '#55B9FF',
    borderRadius: 4,
  },
  costCategoryMeta: {
    color: '#91A8BA',
    fontSize: 8,
    marginTop: 4,
  },
  costEmptyText: {
    color: '#AFC2D5',
    fontSize: 10,
    lineHeight: 16,
  },
  costMonthlyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    minHeight: 100,
  },
  costMonthColumn: {
    flex: 1,
    alignItems: 'center',
  },
  costMonthAmount: {
    color: '#AFC2D5',
    fontSize: 8,
    marginBottom: 4,
  },
  costMonthBarArea: {
    height: 68,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  costMonthBar: {
    width: 17,
    minHeight: 3,
    backgroundColor: '#55B9FF',
    borderRadius: 4,
  },
  costMonthLabel: {
    color: '#AFC2D5',
    fontSize: 9,
    marginTop: 5,
  },
  costRecentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#36536D',
  },
  costRecentMain: { flex: 1, paddingRight: 8 },
  costRecentName: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  costRecentDate: {
    color: '#91A8BA',
    fontSize: 9,
    marginTop: 3,
  },
  costRecentAmount: {
    color: '#91D6B0',
    fontSize: 11,
    fontWeight: '800',
  },

  savedEstimateCard: {
    backgroundColor: '#1B3045',
    borderWidth: 1,
    borderColor: '#36536D',
    borderRadius: 15,
    padding: 15,
    marginBottom: 10,
  },
  savedEstimateTop: { flexDirection: 'row', alignItems: 'center' },
  savedEstimateIcon: {
    width: 40, height: 40, borderRadius: 11,
    backgroundColor: '#294967', justifyContent: 'center',
    alignItems: 'center', marginRight: 11,
  },
  savedEstimateMain: { flex: 1 },
  savedEstimateTitle: {
    color: '#FFFFFF', fontSize: 13, fontWeight: '700', lineHeight: 19,
  },
  savedEstimateDate: { color: '#C2D4E5', fontSize: 10, marginTop: 4 },
  savedEstimateRange: {
    color: '#FFFFFF', fontSize: 23, fontWeight: '800', marginTop: 15,
  },
  savedEstimateTypical: {
    color: '#91D6B0', fontSize: 12, fontWeight: '700', marginTop: 4,
  },
  savedEstimateBreakdown: {
    flexDirection: 'row', gap: 18, borderTopWidth: 1,
    borderTopColor: '#36536D', marginTop: 13, paddingTop: 11,
  },
  savedEstimateDetail: { color: '#C2D4E5', fontSize: 11 },
});