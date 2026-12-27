
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getUserScopedStorageKey } from './userStorage';
const STORAGE_KEY = '@meccafix/diagnosis_history';

export async function getAllReports() {
  try {
    const stored = await AsyncStorage.getItem(await getUserScopedStorageKey(STORAGE_KEY));
    const reports = stored ? JSON.parse(stored) : [];

    if (!Array.isArray(reports)) return [];

    return reports.sort(
      (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
    );
  } catch (error) {
    console.error('Could not load diagnosis history:', error);
    return [];
  }
}

export async function getReportById(id) {
  const reports = await getAllReports();
  return reports.find(report => report.id === id) || null;
}

export async function saveDiagnosisReport(report) {
  try {
    const reports = await getAllReports();

    const now = new Date().toISOString();

    const newReport = {
      ...report,
      id: report.id || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      createdAt: report.createdAt || now,
      updatedAt: now,
    };

    const updatedReports = [
      newReport,
      ...reports.filter(item => item.id !== newReport.id),
    ];

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(updatedReports)
    );

    return newReport;
  } catch (error) {
    console.error('Could not save diagnosis:', error);
    throw error;
  }
}

export async function updateDiagnosisReport(id, updates) {
  try {
    const reports = await getAllReports();
    const index = reports.findIndex(report => report.id === id);

    if (index === -1) {
      throw new Error('Diagnosis report not found.');
    }

    const updatedReport = {
      ...reports[index],
      ...updates,
      id,
      // A follow-up or rename must not silently reassign the diagnosis.
      vehicleId: reports[index].vehicleId,
      vehicle: reports[index].vehicle,
      updatedAt: new Date().toISOString(),
    };

    reports[index] = updatedReport;

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(reports)
    );

    return updatedReport;
  } catch (error) {
    console.error('Could not update diagnosis:', error);
    throw error;
  }
}

export async function deleteDiagnosisReport(id) {
  try {
    const reports = await getAllReports();
    const updatedReports = reports.filter(report => report.id !== id);

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(updatedReports)
    );

    return true;
  } catch (error) {
    console.error('Could not delete diagnosis:', error);
    throw error;
  }
}

export async function clearDiagnosisHistory() {
  await AsyncStorage.removeItem(await getUserScopedStorageKey(STORAGE_KEY));
}


export async function deleteDiagnosisReportsForVehicle(vehicleId) {
  if (!vehicleId) return 0;
  const reports = await getAllReports();
  const remaining = reports.filter(report =>
    report.vehicleId !== vehicleId && report.vehicle?.id !== vehicleId
  );
  const removed = reports.length - remaining.length;
  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify(remaining)
  );
  return removed;
}
