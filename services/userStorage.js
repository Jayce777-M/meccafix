import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const legacyMigrationLocks = new Map();

/** Return a per-account key. Existing unscoped data is claimed once by the first
 * signed-in account that opens this store, then removed from the legacy key. */
export async function getUserScopedStorageKey(baseKey) {
  const { data, error } = await supabase.auth.getSession();
  const userId = data?.session?.user?.id;
  if (error || !userId) {
    throw new Error('Please sign in to access your MeccaFix data.');
  }

  const scopedKey = `${baseKey}::user:${userId}`;

  // Serialize first-account migration so parallel screens cannot copy the same
  // legacy data into multiple account namespaces.
  let migration = legacyMigrationLocks.get(baseKey);
  if (!migration) {
    migration = (async () => {
      const scopedValue = await AsyncStorage.getItem(scopedKey);
      if (scopedValue !== null) return;

      const claimKey = `@meccafix_legacy_claim:${baseKey}`;
      const claimedBy = await AsyncStorage.getItem(claimKey);
      if (claimedBy) return;

      const legacyValue = await AsyncStorage.getItem(baseKey);
      if (legacyValue !== null) {
        // Write the destination before recording the claim/removing the source.
        await AsyncStorage.setItem(scopedKey, legacyValue);
        await AsyncStorage.setItem(claimKey, userId);
        await AsyncStorage.removeItem(baseKey);
      }
    })();
    legacyMigrationLocks.set(baseKey, migration);
  }

  try {
    await migration;
  } finally {
    if (legacyMigrationLocks.get(baseKey) === migration) {
      legacyMigrationLocks.delete(baseKey);
    }
  }

  return scopedKey;
}
