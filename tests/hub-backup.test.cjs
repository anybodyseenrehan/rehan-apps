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
