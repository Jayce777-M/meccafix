import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

/** Return a per-account key. Existing unscoped data is claimed once by the first
 * signed-in account that opens this store, then removed from the legacy key. */
export async function getUserScopedStorageKey(baseKey) {
  const { data, error } = await supabase.auth.getSession();
  const userId = data?.session?.user?.id;
  if (error || !userId) {
    throw new Error('Please sign in to access your MeccaFix data.');
  }

  const scopedKey = `${baseKey}::user:${userId}`;
  const scopedValue = await AsyncStorage.getItem(scopedKey);
  if (scopedValue === null) {
    const claimKey = `@meccafix_legacy_claim:${baseKey}`;
    const claimedBy = await AsyncStorage.getItem(claimKey);
    if (!claimedBy) {
      const legacyValue = await AsyncStorage.getItem(baseKey);
      if (legacyValue !== null) {
        await AsyncStorage.setItem(scopedKey, legacyValue);
        await AsyncStorage.setItem(claimKey, userId);
        await AsyncStorage.removeItem(baseKey);
      }
    }
  }
  return scopedKey;
}
