const {test} = require('node:test');
const assert = require('node:assert/strict');

function storageFrom(data) {
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test('hub backs up sub-app data and restores only the keys in the file', async () => {
  const {makeBackup, restoreBackup} = await import('../shared/hub-backup.mjs');
  const source = new Map([
    ['push-workout-log-v1', '{"workouts":[]}'],
    ['zuri.potty.v1', '[]'],
    ['unrelated', '"private"'],
  ]);
  const target = new Map([['meditation.settings.v1', '{"duration":10}']]);
  const backup = makeBackup(storageFrom(source));
  assert.deepEqual(Object.keys(backup.data), ['push-workout-log-v1', 'zuri.potty.v1']);
  assert.equal(restoreBackup(backup, storageFrom(target), () => false), false);
  assert.equal(target.size, 1);
  assert.equal(restoreBackup(backup, storageFrom(target), () => true), true);
  assert.equal(target.get('zuri.potty.v1'), '[]');
  assert.equal(target.get('meditation.settings.v1'), '{"duration":10}');
});

test('hub reminder becomes due after 14 days and stays out of the backup', async () => {
  const {makeBackup, backupReminderDue} = await import('../shared/hub-backup.mjs');
  const data = new Map();
  const storage = storageFrom(data);
  const start = Date.UTC(2026, 11, 1);
  const fortnight = 14 * 24 * 60 * 60 * 1000;
  assert.equal(backupReminderDue(storage, start), false);
  assert.equal(data.size, 0);
  data.set('zuri.potty.v1', '[]');
  assert.equal(backupReminderDue(storage, start), false);
  assert.equal(backupReminderDue(storage, start + fortnight - 1), false);
  assert.equal(backupReminderDue(storage, start + fortnight), true);
  assert.deepEqual(Object.keys(makeBackup(storage).data), ['zuri.potty.v1']);
});
