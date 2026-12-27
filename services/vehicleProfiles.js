
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getUserScopedStorageKey } from './userStorage';
const STORAGE_KEY = '@meccafix/vehicle_profiles';

// Get all saved vehicles
export async function getAllVehicles() {
  try {
    const stored = await AsyncStorage.getItem(await getUserScopedStorageKey(STORAGE_KEY));
    const vehicles = stored ? JSON.parse(stored) : [];

    if (!Array.isArray(vehicles)) return [];

    return vehicles.sort(
      (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
    );
  } catch (error) {
    console.error('Could not load vehicles:', error);
    return [];
  }
}

// Get one vehicle by ID
export async function getVehicleById(id) {
  const vehicles = await getAllVehicles();
  return vehicles.find(vehicle => vehicle.id === id) || null;
}

// Save a new vehicle
export async function saveVehicle(vehicle) {
  try {
    if (!vehicle.year || !vehicle.make?.trim() || !vehicle.model?.trim()) {
      throw new Error('Year, make, and model are required.');
    }

    const vehicles = await getAllVehicles();
    const now = new Date().toISOString();

    const newVehicle = {
      id: vehicle.id || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      nickname: vehicle.nickname?.trim() || '',
      year: String(vehicle.year).trim(),
      make: vehicle.make.trim(),
      model: vehicle.model.trim(),
      mileage: vehicle.mileage ? String(vehicle.mileage).trim() : '',
      createdAt: vehicle.createdAt || now,
      updatedAt: now,
    };

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify([newVehicle, ...vehicles])
    );

    return newVehicle;
  } catch (error) {
    console.error('Could not save vehicle:', error);
    throw error;
  }
}

// Update an existing vehicle
export async function updateVehicle(id, updates) {
  try {
    const vehicles = await getAllVehicles();
    const index = vehicles.findIndex(vehicle => vehicle.id === id);

    if (index === -1) {
      throw new Error('Vehicle not found.');
    }

    const updatedVehicle = {
      ...vehicles[index],
      ...updates,
      id,
      year: updates.year !== undefined
        ? String(updates.year).trim()
        : vehicles[index].year,
      make: updates.make !== undefined
        ? updates.make.trim()
        : vehicles[index].make,
      model: updates.model !== undefined
        ? updates.model.trim()
        : vehicles[index].model,
      mileage: updates.mileage !== undefined
        ? String(updates.mileage).trim()
        : vehicles[index].mileage,
      nickname: updates.nickname !== undefined
        ? updates.nickname.trim()
        : vehicles[index].nickname,
      updatedAt: new Date().toISOString(),
    };

    if (!updatedVehicle.year || !updatedVehicle.make || !updatedVehicle.model) {
      throw new Error('Year, make, and model are required.');
    }

    vehicles[index] = updatedVehicle;

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(vehicles)
    );

    return updatedVehicle;
  } catch (error) {
    console.error('Could not update vehicle:', error);
    throw error;
  }
}

// Delete a vehicle
export async function deleteVehicle(id) {
  try {
    const vehicles = await getAllVehicles();
    const updatedVehicles = vehicles.filter(vehicle => vehicle.id !== id);

    await AsyncStorage.setItem(
      await getUserScopedStorageKey(STORAGE_KEY),
      JSON.stringify(updatedVehicles)
    );

    return true;
  } catch (error) {
    console.error('Could not delete vehicle:', error);
    throw error;
  }
}

// Delete all saved vehicles
export async function clearVehicles() {
  try {
    await AsyncStorage.removeItem(await getUserScopedStorageKey(STORAGE_KEY));
  } catch (error) {
    console.error('Could not clear vehicles:', error);
    throw error;
  }
}
