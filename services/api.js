
import axios from 'axios';
import { supabase } from './supabase';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

if (!API_BASE_URL) {
  console.warn(
    'EXPO_PUBLIC_API_URL is not set. Add it to the app .env file and restart Expo.'
  );
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
  headers: {
    Accept: 'application/json',
  },
});

// Attach the current authenticated Supabase session to every AI request.
api.interceptors.request.use(async (config) => {
  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      throw new Error(
        'Your session could not be verified. Please sign in again.'
      );
    }

    const accessToken = data?.session?.access_token;

    if (!accessToken) {
      throw new Error(
        'Please sign in to use MeccaFix AI features.'
      );
    }

    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${accessToken}`;

    return config;
  } catch (error) {
    return Promise.reject(error);
  }
});

// Normalize vehicle information before sending it to the backend.
function normalizeVehicle(vehicle) {
  if (!vehicle) return null;

  return {
    year: String(vehicle.year || '').slice(0, 8),
    make: String(vehicle.make || '').slice(0, 80),
    model: String(vehicle.model || '').slice(0, 100),
    nickname: String(vehicle.nickname || '').slice(0, 80),
    mileage: String(vehicle.mileage || '').slice(0, 20),
    engine: String(vehicle.engine || '').slice(0, 100),
    trim: String(vehicle.trim || '').slice(0, 80),
    transmission: String(vehicle.transmission || '').slice(0, 80),
  };
}

// Provide useful, consistent errors across all API methods.
function getErrorMessage(error) {
  if (error?.response?.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error?.response?.status === 429) {
    return 'MeccaFix is receiving too many requests. Please wait and try again.';
  }

  if (
    error?.code === 'ECONNABORTED' ||
    error?.code === 'ETIMEDOUT'
  ) {
    return 'The diagnosis is taking longer than expected. Please try again.';
  }

  if (error?.response?.data?.error) {
    return error.response.data.error;
  }

  if (
    error?.code === 'ERR_NETWORK' ||
    error?.message === 'Network Error'
  ) {
    return 'Unable to connect to MeccaFix. Check your internet connection and try again.';
  }

  return error?.message || 'The request failed. Please try again.';
}

// TEXT DIAGNOSIS
export async function sendChat(messages, vehicle = null) {
  try {
    const response = await api.post('/api/chat', {
      messages,
      vehicle: normalizeVehicle(vehicle),
    });

    return response.data.reply;
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}

// IMAGE DIAGNOSIS
export async function sendImage(
  uri,
  mimeType = 'image/jpeg',
  vehicle = null
) {
  try {
    const form = new FormData();

    const extension =
      mimeType === 'image/png' ? 'png' : 'jpg';

    form.append('image', {
      uri,
      name: `vehicle-photo.${extension}`,
      type: mimeType,
    });

    form.append(
      'vehicle',
      JSON.stringify(normalizeVehicle(vehicle) || {})
    );

    const response = await api.post('/api/image', form, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data.reply;
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}

// VOICE DIAGNOSIS
export async function sendVoice(uri, vehicle = null) {
  try {
    const form = new FormData();

    form.append('audio', {
      uri,
      name: 'vehicle-recording.m4a',
      type: 'audio/m4a',
    });

    form.append(
      'vehicle',
      JSON.stringify(normalizeVehicle(vehicle) || {})
    );

    const response = await api.post('/api/voice', form, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data;
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}

// REPAIR ESTIMATE
export async function getRepairEstimate({
  vehicle,
  repairDescription,
}) {
  try {
    const response = await api.post('/api/repair-estimate', {
      vehicle: normalizeVehicle(vehicle),
      repairDescription,
    });

    return response.data.estimate;
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}
