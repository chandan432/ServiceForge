// Run with: node --test test/feature-2-screen.test.cjs
// Exercises the component and HTTP service without a browser; template bindings are
// checked separately. A browser rendering test would provide additional coverage.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const app = path.join(__dirname, '../src/app');
function load(file, imports) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, experimentalDecorators: true }
  }).outputText;
  const exports = {};
  const core = { Component: () => value => value, Injectable: () => value => value };
  vm.runInNewContext(js, {
    exports, require: name => name === '@angular/core' ? core : imports[name]
  }, { filename: file });
  return exports;
}

test('screen delegates stock, reserve, confirm and release; displays unavailable and critic failure', () => {
  const { PartsReservationComponent } = load(path.join(app, 'parts-reservation/parts-reservation.component.ts'), {});
  const { ReservationService } = load(path.join(app, 'services/reservation.service.ts'), {
    '../../environments/environment': { environment: { apiBaseUrl: '/api' } }
  });
  const calls = [];
  const reservation = { id: 'r/1', sku: 'VALVE-01', quantity: 1, status: 'HELD', owner: 'owner' };
  let criticFails = false;
  let stockUnavailable = true;
  const reply = (value, error) => ({ subscribe: handlers => error ? handlers.error(error) : handlers.next(value) });
  const http = {
    get(url) {
      calls.push(['GET', url]);
      return reply(url === '/api/parts'
        ? [{ sku: 'VALVE-01', name: 'Valve', availableQuantity: 0 }]
        : [reservation]);
    },
    post(url, body) {
      calls.push(['POST', url, JSON.parse(JSON.stringify(body))]);
      if (url.endsWith('/confirm') && criticFails) {
        return reply(null, { error: { message: 'Reservation critic rejected confirmation' } });
      }
      if (url === '/api/reservations' && stockUnavailable) {
        return reply(null, { error: { message: 'Part unavailable; available quantity: 0' } });
      }
      if (url === '/api/reservations') return reply({ originalResult: reservation, currentStatus: 'HELD' });
      return reply({ ...reservation, status: url.endsWith('/release') ? 'RELEASED' : 'CONFIRMED' });
    }
  };
  const component = new PartsReservationComponent(new ReservationService(http));
  component.ngOnInit();
  assert.equal(component.parts[0].availableQuantity, 0);
  component.jobId = 1;
  component.sku = 'VALVE-01';
  component.quantity = 1;
  component.user = 'owner';
  component.requestId = 'request-1';
  component.notes = 'job notes';
  component.reserve();
  assert.match(component.error, /unavailable/);
  stockUnavailable = false;
  component.reserve();
  assert.match(component.message, /HELD/);
  assert.deepEqual(calls.find(c => c[1] === '/api/reservations'), ['POST', '/api/reservations',
    { jobId: 1, sku: 'VALVE-01', quantity: 1, user: 'owner', requestId: 'request-1', notes: 'job notes' }]);
  assert.ok(calls.some(c => c[1] === '/api/jobs/1/reservations'));
  criticFails = true;
  component.confirm(reservation);
  assert.match(component.error, /critic rejected/);
  criticFails = false;
  component.confirm(reservation);
  assert.match(component.message, /CONFIRMED/);
  component.release(reservation);
  assert.match(component.message, /RELEASED/);
  assert.ok(calls.some(c => c[1] === '/api/reservations/r%2F1/confirm'));
  assert.ok(calls.some(c => c[1] === '/api/reservations/r%2F1/release' && c[2].user === 'owner'));

  const template = fs.readFileSync(path.join(app, 'parts-reservation/parts-reservation.component.html'), 'utf8');
  assert.match(template, /part\.availableQuantity === 0[^>]*>Unavailable/);
  assert.match(template, /role="alert"[^>]*\*ngIf="error"[^>]*>\{\{ error \}\}/);
  for (const binding of ['refreshParts()', 'reserve()', 'confirm(reservation)', 'release(reservation)']) {
    assert.ok(template.includes(binding), `missing screen binding ${binding}`);
  }
  assert.match(fs.readFileSync(path.join(app, 'app.component.html'), 'utf8'), /<app-parts-reservation/);
  assert.match(fs.readFileSync(path.join(app, 'app.module.ts'), 'utf8'), /PartsReservationComponent/);
});
