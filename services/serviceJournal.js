
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getUserScopedStorageKey } from './userStorage';
const STORAGE_KEY = '@meccafix_service_journal';

export const getAllServiceEntries = async () => {
  try {
    const stored = await AsyncStorage.getItem(await getUserScopedStorageKey(STORAGE_KEY));
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.error('Error loading service journal:', error);
    throw error;
  }
};

export const getServiceEntriesForVehicle = async (vehicleId) => {
  const entries = await getAllServiceEntries();

  return entries
    .filter(entry => entry.vehicleId === vehicleId)
    .sort((a, b) => new Date(b.serviceDate) - new Date(a.serviceDate));
};

export const getServiceEntryById = async (entryId) => {
  const entries = await getAllServiceEntries();
  return entries.find(entry => entry.id === entryId) || null;
};

export const saveServiceEntry = async (entry) => {
  if (!entry.vehicleId) {
    throw new Error('A vehicle ID is required.');
  }

  const entries = await getAllServiceEntries();
  const now = new Date().toISOString();

  const newEntry = {
    ...entry,
    id: `service_${Date.now()}`,
    createdAt: now,
    updatedAt: now,
  };

  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify([...entries, newEntry])
  );

  return newEntry;
};

export const updateServiceEntry = async (entryId, updates) => {
  const entries = await getAllServiceEntries();
  const existing = entries.find(entry => entry.id === entryId);

  if (!existing) {
    throw new Error('Service entry not found.');
  }

  const updatedEntry = {
    ...existing,
    ...updates,
    id: existing.id,
    vehicleId: existing.vehicleId,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };

  const updatedEntries = entries.map(entry =>
    entry.id === entryId ? updatedEntry : entry
  );

  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify(updatedEntries)
  );

  return updatedEntry;
};

export const deleteServiceEntry = async (entryId) => {
  const entries = await getAllServiceEntries();

  const updatedEntries = entries.filter(
    entry => entry.id !== entryId
  );

  if (updatedEntries.length === entries.length) {
    return false;
  }

  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify(updatedEntries)
  );

  return true;
};

export const clearServiceJournalForVehicle = async (vehicleId) => {
  const entries = await getAllServiceEntries();

  const updatedEntries = entries.filter(
    entry => entry.vehicleId !== vehicleId
  );

  await AsyncStorage.setItem(
    await getUserScopedStorageKey(STORAGE_KEY),
    JSON.stringify(updatedEntries)
  );

  return true;
};
