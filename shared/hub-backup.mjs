const format = 'personal-app-backup';
const reminderKey = 'personal-app.backup-reminder.v1';
const reminderInterval = 14 * 24 * 60 * 60 * 1000;
const keys = [
  'push-workout-log-v1',
  'mobility.sessions.v1',
  'mobility.completions.v1',
  'meditation.sessions.v1',
  'meditation.settings.v1',
  'zuri.potty.v1',
  'zuri.training.v1',
  'rehan-halifax-v1',
];

export function makeBackup(storage) {
  const data = {};
  for (const key of keys) {
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return {format, version:1, exportedAt:new Date().toISOString(), data};
}

export function restoreBackup(backup, storage, approve) {
  if (backup?.format !== format || backup.version !== 1 ||
      !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
    throw new Error('Choose a full backup downloaded from the Apps home screen.');
  }
  const entries = Object.entries(backup.data);
  if (!entries.length) throw new Error('This backup contains no saved data.');
  for (const [key, value] of entries) {
    if (!keys.includes(key) || typeof value !== 'string') throw new Error('Invalid backup data.');
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) !== (key === 'zuri.potty.v1')) {
      throw new Error('Invalid backup data.');
    }
  }

  if (!approve()) return false;
  const previous = new Map(entries.map(([key]) => [key, storage.getItem(key)]));
  const written = [];
  try {
    for (const [key, value] of entries) {
      storage.setItem(key, value);
      written.push(key);
    }
  } catch {
    try {
      for (const key of written.reverse()) {
        const oldValue = previous.get(key);
        if (oldValue === null) storage.removeItem(key);
        else storage.setItem(key, oldValue);
      }
    } catch {
      throw new Error('Restore was interrupted and some data may have changed. Keep your backup file.');
    }
    throw new Error('Restore could not be saved. Check your available storage.');
  }
  return true;
}

export function backupReminderDue(storage, now = Date.now()) {
  if (!keys.some(key => storage.getItem(key) !== null)) return false;
  const value = storage.getItem(reminderKey);
  const since = Number(value);
  if (value === null || !Number.isFinite(since) || since > now) {
    storage.setItem(reminderKey, String(now));
    return false;
  }
  return now - since >= reminderInterval;
}

if (typeof document !== 'undefined') {
  const status = document.querySelector('#backupStatus');
  const reminder = document.querySelector('#backupReminder');
  const refreshReminder = () => {
    try {
      reminder.hidden = !backupReminderDue(localStorage);
    } catch {
      reminder.hidden = true;
    }
  };
  refreshReminder();
  window.addEventListener('pageshow', refreshReminder);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshReminder();
  });
  document.querySelector('#downloadBackup').onclick = () => {
    try {
      const backup = makeBackup(localStorage);
      if (!Object.keys(backup.data).length) throw new Error('There is no saved app data in this browser yet.');
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'personal-app-backup-' + backup.exportedAt.slice(0, 10) + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Backup download started.';
      try {
        localStorage.setItem(reminderKey, String(Date.parse(backup.exportedAt)));
        refreshReminder();
      } catch {
        status.textContent += ' The reminder could not be reset.';
      }
    } catch (error) {
      status.textContent = error.message;
    }
  };
  document.querySelector('#restoreBackup').onchange = async event => {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (restoreBackup(backup, localStorage, () => confirm('Replace saved data for the apps included in this backup?'))) {
        status.textContent = 'Backup restored. Reopen any app you already have open.';
        refreshReminder();
      }
    } catch (error) {
      status.textContent = error.message;
    }
  };
}
