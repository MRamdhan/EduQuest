import assert from 'node:assert/strict';
import test from 'node:test';
import { QuestModel } from '../js/models/quest-model.js';
import { ProgressModel } from '../js/models/progress-model.js';

globalThis.window = {};
const { ApiClient } = await import('../js/models/api-client.js');

function setup() {
  const store = {
    state: { user: {}, completedMaterials: {}, quest: { materials: [{ id: 7 }] } },
    touch() {}
  };
  const progress = new ProgressModel({ store, api: ApiClient });
  return new QuestModel({ store, api: ApiClient, progress });
}

test('completion sends the reading receipt and applies only server XP once', async t => {
  const quest = setup();
  const send = t.mock.method(ApiClient, 'request', async (url, options) => {
    assert.equal(url, '/materials/7/complete/');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { reading_token: 'receipt' });
    return { progress: { xp: 15 } };
  });
  t.mock.method(ApiClient, 'getProgress', async () => ({ xp: 15 }));
  assert.equal((await quest.markMaterialDone(7, 'receipt')).ok, true);
  assert.equal(quest.store.state.user.totalXp, 15);
  assert.equal((await quest.markMaterialDone(7, 'receipt')).already, true);
  assert.equal(send.mock.callCount(), 1);
});

test('invalid receipt leaves local progress untouched', async t => {
  const quest = setup();
  t.mock.method(ApiClient, 'request', async () => { throw new Error('expired'); });
  assert.equal((await quest.markMaterialDone(7, 'invalid')).ok, false);
  assert.equal(quest.isCompleted(7), false);
  assert.equal(quest.store.state.user.totalXp, undefined);
});
