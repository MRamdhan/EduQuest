import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = {};
const { AdminController } = await import('../js/controllers/admin-controller.js');
const { ApiClient } = await import('../js/models/api-client.js');

test('limited staff can still open an authorized section', async (t) => {
  const deny = async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); };
  for (const name of ['adminGetSubjects', 'adminGetMaterials', 'adminGetDashboard']) {
    t.mock.method(ApiClient, name, deny);
  }
  t.mock.method(ApiClient, 'getLevels', async () => []);
  t.mock.method(ApiClient, 'adminGetStudents', async () => [{ id: 1 }]);
  const controller = Object.create(AdminController.prototype);
  controller.section = 'siswa';
  await controller.fetchCore();
  await controller.fetchSectionData();
  assert.deepEqual(controller.students, [{ id: 1 }]);
  assert.deepEqual(controller.materials, []);
  assert.equal(controller.dashboard, null);
});

test('server errors still propagate', async (t) => {
  t.mock.method(ApiClient, 'adminGetDashboard', async () => {
    throw Object.assign(new Error('Server error'), { status: 500 });
  });
  for (const name of ['adminGetSubjects', 'adminGetMaterials', 'getLevels']) {
    t.mock.method(ApiClient, name, async () => []);
  }
  await assert.rejects(AdminController.prototype.fetchCore.call({}), /Server error/);
});
