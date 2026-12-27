import axios from 'axios';
import { supabase } from './supabase';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
if (!API_BASE_URL) console.warn('EXPO_PUBLIC_API_URL is not set. Add it to the app .env file and restart Expo.');

const api = axios.create({ baseURL: API_BASE_URL, timeout: 120000, headers: { Accept: 'application/json' } });

// Every AI request must be associated with the currently signed-in Supabase user.
// The backend independently validates this access token before calling OpenAI.
api.interceptors.request.use(async (config) => {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error('Your session could not be verified. Please sign in again.');
  }

  const accessToken = data?.session?.access_token;
  if (!accessToken) {
    throw new Error('Please sign in to use MeccaFix AI features.');
  }

  config.headers = config.headers || {};
  config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});
function getErrorMessage(error) {
  return error?.response?.data?.error || error?.message || 'The request failed. Please try again.';
}

export async function sendChat(messages, vehicle = null) {
  try { const response = await api.post('/api/chat', { messages, vehicle: normalizeVehicle(vehicle) }); return response.data.reply; }
  catch (error) { throw new Error(getErrorMessage(error)); }
}

function normalizeVehicle(vehicle) {
  if (!vehicle) return null;
  return {
    year: String(vehicle.year || '').slice(0, 8),
    make: String(vehicle.make || '').slice(0, 80),
    model: String(vehicle.model || '').slice(0, 100),
    nickname: String(vehicle.nickname || '').slice(0, 80),
    mileage: String(vehicle.mileage || '').slice(0, 20),
  };
}

export async function sendImage(uri, mimeType = 'image/jpeg', vehicle = null) {
  try {
    const form = new FormData(); const extension = mimeType === 'image/png' ? 'png' : 'jpg';
    form.append('image', { uri, name: `vehicle-photo.${extension}`, type: mimeType });
    form.append('vehicle', JSON.stringify(normalizeVehicle(vehicle) || {}));
    const response = await api.post('/api/image', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data.reply;
  } catch (error) { throw new Error(getErrorMessage(error)); }
}

export async function sendVoice(uri, vehicle = null) {
  try {
    const form = new FormData();
    form.append('audio', { uri, name: 'vehicle-recording.m4a', type: 'audio/m4a' });
    form.append('vehicle', JSON.stringify(normalizeVehicle(vehicle) || {}));
    const response = await api.post('/api/voice', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
  } catch (error) { throw new Error(getErrorMessage(error)); }
}

export async function getRepairEstimate({ vehicle, repairDescription }) {
  try {
    const response = await api.post('/api/repair-estimate', { vehicle, repairDescription });
    return response.data.estimate;
  } catch (error) { throw new Error(getErrorMessage(error)); }
}
