
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL_ID = 'maintenance';
const STORAGE_KEY = '@meccafix_scheduled_maintenance_notifications';

// Show notifications even when MeccaFix is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const getNotificationStorage = async () => {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    console.error('Error loading scheduled maintenance notifications:', error);
    return {};
  }
};

const saveNotificationStorage = async (data) => {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
};

// Prepare Android's maintenance notification channel.
export const initializeMaintenanceNotifications = async () => {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Maintenance reminders',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#55B9FF',
      });
    }

    return true;
  } catch (error) {
    console.error('Error initializing notifications:', error);
    return false;
  }
};

// Ask the user for permission to send notifications.
export const requestMaintenanceNotificationPermission = async () => {
  try {
    await initializeMaintenanceNotifications();

    const current = await Notifications.getPermissionsAsync();

    if (current.granted) {
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch (error) {
    console.error('Error requesting notification permission:', error);
    return false;
  }
};

// Convert a date into a local 9:00 AM notification time.
const createNotificationDate = (dateValue) => {
  if (!dateValue) return null;

  let date;

  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    const [year, month, day] = dateValue.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else {
    date = new Date(dateValue);
  }

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  date.setHours(9, 0, 0, 0);
  return date;
};

// Cancel reminders belonging to one maintenance record.
export const cancelMaintenanceNotifications = async (maintenanceId) => {
  try {
    if (!maintenanceId) return;

    const stored = await getNotificationStorage();
    const identifiers = stored[maintenanceId] || [];

    await Promise.all(
      identifiers.map((identifier) =>
        Notifications.cancelScheduledNotificationAsync(identifier)
      )
    );

    delete stored[maintenanceId];
    await saveNotificationStorage(stored);
  } catch (error) {
    console.error('Error cancelling maintenance notifications:', error);
  }
};

// Schedule a 7-day warning and a due-date reminder.
//
// Expected input:
// {
//   maintenanceId: 'maintenance_123',
//   vehicleName: '2009 Honda Pilot',
//   serviceType: 'Oil Change',
//   dueDate: '2027-01-22'
// }
export const scheduleMaintenanceNotifications = async ({
  maintenanceId,
  vehicleName = 'Your vehicle',
  serviceType = 'Scheduled maintenance',
  dueDate,
}) => {
  try {
    if (!maintenanceId || !dueDate) {
      return { success: false, reason: 'Missing maintenance ID or due date.' };
    }

    const permissionGranted =
      await requestMaintenanceNotificationPermission();

    if (!permissionGranted) {
      return { success: false, reason: 'Notification permission not granted.' };
    }

    // Remove previous reminders before creating updated ones.
    await cancelMaintenanceNotifications(maintenanceId);

    const dueNotificationDate = createNotificationDate(dueDate);

    if (!dueNotificationDate) {
      return { success: false, reason: 'Invalid due date.' };
    }

    const now = new Date();
    const scheduledIdentifiers = [];

    const reminderDate = new Date(dueNotificationDate);
    reminderDate.setDate(reminderDate.getDate() - 7);

    const reminders = [
      {
        date: reminderDate,
        title: 'Maintenance coming up',
        body: `${serviceType} for your ${vehicleName} is due in 7 days.`,
        type: 'seven_day_warning',
      },
      {
        date: dueNotificationDate,
        title: 'Maintenance due today',
        body: `${serviceType} for your ${vehicleName} is due today.`,
        type: 'due_date',
      },
    ];

    for (const reminder of reminders) {
      // Do not schedule reminders for times that have already passed.
      if (reminder.date <= now) continue;

      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: reminder.title,
          body: reminder.body,
          sound: true,
          data: {
            maintenanceId,
            notificationType: reminder.type,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminder.date,
          channelId: CHANNEL_ID,
        },
      });

      scheduledIdentifiers.push(identifier);
    }

    const stored = await getNotificationStorage();
    stored[maintenanceId] = scheduledIdentifiers;
    await saveNotificationStorage(stored);

    return {
      success: true,
      scheduledCount: scheduledIdentifiers.length,
      identifiers: scheduledIdentifiers,
    };
  } catch (error) {
    console.error('Error scheduling maintenance notifications:', error);
    return { success: false, reason: error.message };
  }
};

// Cancel every maintenance reminder scheduled by MeccaFix.
export const cancelAllMaintenanceNotifications = async () => {
  try {
    const stored = await getNotificationStorage();
    const identifiers = Object.values(stored).flat();

    await Promise.all(
      identifiers.map((identifier) =>
        Notifications.cancelScheduledNotificationAsync(identifier)
      )
    );

    await saveNotificationStorage({});
    return true;
  } catch (error) {
    console.error('Error cancelling all maintenance notifications:', error);
    return false;
  }
};
