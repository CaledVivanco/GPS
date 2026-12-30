import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IdbService } from '../../src/app/core/offline/idb.service';
import { SosOutbox } from '../../src/app/core/offline/sos-outbox';
import { PendingSosRecord, SosNewPayload } from '../../src/app/core/models/domain.models';

function payload(id: string, tourId = 'tour-a', createdAt = Date.now()): SosNewPayload {
  return {
    id,
    tourId,
    sessionUid: 'tourist_a',
    touristName: 'Turista A',
    hasLocation: true,
    lat: 10.4236,
    lng: -75.5449,
    accuracy: 12,
    message: 'Ayuda',
    createdAt,
    receivedAt: createdAt,
    status: 'pending',
    assignedTo: null,
    assignedName: null,
    updatedAt: createdAt,
    history: { created: { id: 'created', status: 'created', actorUid: 'tourist_a', actorName: 'Turista A', note: 'SOS', at: createdAt } }
  };
}

function record(id: string, tourId = 'tour-a', createdAt = Date.now()): PendingSosRecord {
  return { id, tourId, createdAt, payload: payload(id, tourId, createdAt), attempts: 0 };
}

describe('SosOutbox · persistencia y sincronización idempotente', () => {
  let idb: IdbService;
  let outbox: SosOutbox;

  beforeAll(async () => {
    idb = new IdbService();
    await idb.getPending();
    for (const existing of await idb.getPending()) await idb.removePending(existing.id);
    outbox = new SosOutbox(idb);
  });

  afterAll(async () => {
    for (const existing of await idb.getPending()) await idb.removePending(existing.id);
  });

  it('guarda el incidente en IndexedDB antes de que exista red', async () => {
    const incident = record('offline-1', 'tour-a', 1000);
    await outbox.enqueue(incident);
    expect(await idb.getPending()).toEqual([incident]);
    const summary = await outbox.sync(false, async () => 'delivered');
    expect(summary).toEqual({ attempted: 0, delivered: 0, pending: 1, rejected: 0 });
    expect(await idb.getPending()).toHaveLength(1);
  });

  it('sincroniza al recuperar conexión conservando el ID y la hora originales', async () => {
    const sent: PendingSosRecord[] = [];
    const summary = await outbox.sync(true, async (incident) => {
      sent.push(structuredClone(incident));
      return 'delivered';
    });
    expect(summary).toEqual({ attempted: 1, delivered: 1, pending: 0, rejected: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].id).toBe('offline-1');
    expect(sent[0].payload.createdAt).toBe(1000);
    expect(await idb.getPending()).toEqual([]);
  });

  it('un segundo intento no vuelve a enviar el incidente ya entregado', async () => {
    let calls = 0;
    const summary = await outbox.sync(true, async () => {
      calls++;
      return 'delivered';
    });
    expect(calls).toBe(0);
    expect(summary.attempted).toBe(0);
  });

  it('mantiene pendiente un envío recuperable y contabiliza intentos', async () => {
    await outbox.enqueue(record('retry-1', 'tour-a', 2000));
    const first = await outbox.sync(true, async () => 'retry');
    expect(first).toEqual({ attempted: 1, delivered: 0, pending: 1, rejected: 0 });
    expect((await idb.getPending())[0].attempts).toBe(1);
    const second = await outbox.sync(true, async () => 'delivered');
    expect(second.delivered).toBe(1);
  });

  it('retira una alerta rechazada definitivamente y la informa', async () => {
    await outbox.enqueue(record('rejected-1', 'tour-a', 3000));
    const summary = await outbox.sync(true, async () => 'rejected');
    expect(summary).toEqual({ attempted: 1, delivered: 0, pending: 0, rejected: 1 });
    expect(await idb.getPending()).toEqual([]);
  });
});
