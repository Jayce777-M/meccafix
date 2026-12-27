import AsyncStorage from '@react-native-async-storage/async-storage';

import { getUserScopedStorageKey } from './userStorage';
const STORAGE_KEY = '@meccafix_maintenance_records';

// Get all maintenance records
export const getAllMaintenanceRecords = async () => {
  try {
    const storedRecords = await AsyncStorage.getItem(await getUserScopedStorageKey(STORAGE_KEY));
    return storedRecords ? JSON.parse(storedRecords) : [];
  } catch (error) {
    console.error('Error loading maintenance records:', error);
    return [];
  }
};

// Get maintenance records for a specific vehicle
export const getMaintenanceRecordsForVehicle = async (vehicleId) => {
  try {
    const records = await getAllMaintenanceRecords();
    return records.filter(
      (record) => record.vehicleId === vehicleId
    );
  } catch (error) {
    console.error('Error loading vehicle maintenance:', error);
    return [];
  }
};

// Save a new maintenance record
export const saveMaintenanceRecord = async (record) => {
  try {
    if (!record?.vehicleId) {
      throw new Error('A vehicle ID is required for a maintenance record.');
    }

    const records = await getAllMaintenanceRecords();

    const now = new Date().toISOString();

    const newRecord = {
      ...record,
      id: record.id || `maintenance_${Date.now()}`,
      createdAt: record.createdAt || now,
      updatedAt: now,
    };

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify([...records, newRecord])
    );

    return newRecord;
  } catch (error) {
    console.error('Error saving maintenance record:', error);
    throw error;
  }
};

// Update an existing maintenance record
export const updateMaintenanceRecord = async (recordId, updates) => {
  try {
    const records = await getAllMaintenanceRecords();

    const updatedRecords = records.map((record) =>
      record.id === recordId
        ? {
            ...record,
            ...updates,
            id: record.id,
            vehicleId: record.vehicleId,
            createdAt: record.createdAt,
            updatedAt: new Date().toISOString(),
          }
        : record
    );

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(updatedRecords)
    );

    return updatedRecords.find((record) => record.id === recordId) || null;
  } catch (error) {
    console.error('Error updating maintenance record:', error);
    throw error;
  }
};

// Delete a maintenance record
export const deleteMaintenanceRecord = async (recordId) => {
  try {
    const records = await getAllMaintenanceRecords();

    const updatedRecords = records.filter(
      (record) => record.id !== recordId
    );

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(updatedRecords)
    );

    return true;
  } catch (error) {
    console.error('Error deleting maintenance record:', error);
    throw error;
  }
};

// Clear all maintenance records
export const clearMaintenanceRecords = async () => {
  try {
    await AsyncStorage.removeItem(await getUserScopedStorageKey(STORAGE_KEY));
    return true;
  } catch (error) {
    console.error('Error clearing maintenance records:', error);
    throw error;
  }
};

export const deleteMaintenanceRecordsForVehicle = async (vehicleId) => {
  if (!vehicleId) return 0;
  const records = await getAllMaintenanceRecords();
  const remaining = records.filter(record => record.vehicleId !== vehicleId);
  const removed = records.length - remaining.length;
  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify(remaining)
  );
  return removed;
};
