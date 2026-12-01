const format = 'personal-app-backup';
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

if (typeof document !== 'undefined') {
  const status = document.querySelector('#backupStatus');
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
      }
    } catch (error) {
      status.textContent = error.message;
    }
  };
}
