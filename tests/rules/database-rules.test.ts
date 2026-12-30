import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref, serverTimestamp, set, update } from 'firebase/database';

let env: RulesTestEnvironment;
const now = Date.now();
const rulesPath = resolve('database.rules.json');

function fixture() {
  return {
    users: {
      admin: { email: 'admin@test.dev', displayName: 'Admin', role: 'admin', active: true, phone: '', createdAt: now, updatedAt: now },
      guideA: { email: 'guideA@test.dev', displayName: 'Guía A', role: 'guide', active: true, phone: '', createdAt: now, updatedAt: now },
      guideB: { email: 'guideB@test.dev', displayName: 'Guía B', role: 'guide', active: true, phone: '', createdAt: now, updatedAt: now },
      staffA: { email: 'staffA@test.dev', displayName: 'Staff A', role: 'staff', active: true, phone: '', createdAt: now, updatedAt: now },
      staffB: { email: 'staffB@test.dev', displayName: 'Staff B', role: 'staff', active: true, phone: '', createdAt: now, updatedAt: now },
      guideC: { email: 'guideC@test.dev', displayName: 'Guía C', role: 'guide', active: true, phone: '', createdAt: now, updatedAt: now },
      disabled: { email: 'x@test.dev', displayName: 'Inactivo', role: 'guide', active: false, phone: '', createdAt: now, updatedAt: now }
    },
    assignmentsByUser: {
      guideA: { tourA: { tourId: 'tourA', role: 'guide', active: true, assignedAt: now } },
      staffA: { tourA: { tourId: 'tourA', role: 'staff', active: true, assignedAt: now } }
    },
    tours: {
      tourA: { id: 'tourA', name: 'Recorrido A', description: '', locationLabel: 'Cartagena', guideId: 'guideA', guideName: 'Guía A', guidePhone: '', whatsappNumber: '', emergencyContactName: '', emergencyContactPhone: '', staffIds: { staffA: true }, status: 'active', startAt: now - 1000, endAt: now + 3600000, allowJoin: true, joinExpiresAt: now + 600000, participantCount: 2, meetingPoint: { lat: 10.42, lng: -75.54, label: 'Punto A', instructions: '' }, createdAt: now, updatedAt: now, createdBy: 'admin' },
      tourB: { id: 'tourB', name: 'Recorrido B', description: '', locationLabel: 'Cartagena', guideId: 'guideB', guideName: 'Guía B', guidePhone: '', whatsappNumber: '', emergencyContactName: '', emergencyContactPhone: '', staffIds: { staffB: true }, status: 'active', startAt: now - 1000, endAt: now + 3600000, allowJoin: true, joinExpiresAt: now + 600000, participantCount: 1, meetingPoint: { lat: 10.43, lng: -75.55, label: 'Punto B', instructions: '' }, createdAt: now, updatedAt: now, createdBy: 'admin' },
      tourC: { id: 'tourC', name: 'Recorrido C', description: '', locationLabel: 'Cartagena', guideId: 'guideC', guideName: 'Guía C', guidePhone: '', whatsappNumber: '', emergencyContactName: '', emergencyContactPhone: '', staffIds: {}, status: 'active', startAt: now - 1000, endAt: now + 3600000, allowJoin: true, joinExpiresAt: now + 600000, participantCount: 0, meetingPoint: { lat: 10.44, lng: -75.56, label: 'Punto C', instructions: '' }, createdAt: now, updatedAt: now, createdBy: 'admin' },
      tourDone: { id: 'tourDone', name: 'Recorrido final', description: '', locationLabel: 'Cartagena', guideId: 'guideA', guideName: 'Guía A', guidePhone: '', whatsappNumber: '', emergencyContactName: '', emergencyContactPhone: '', staffIds: {}, status: 'completed', startAt: now - 5000, endAt: now - 1000, allowJoin: false, joinExpiresAt: 0, participantCount: 0, meetingPoint: { lat: 10.42, lng: -75.54, label: 'Punto', instructions: '' }, createdAt: now, updatedAt: now, createdBy: 'admin' }
    },
    tourSecrets: { tourA: { code: '123456', expiresAt: now + 600000, rotatedAt: now }, tourDone: { code: '000000' } },
    tourCodes: { abcdef: { tourId: 'tourA', expiresAt: now + 600000, active: true } },
    temporarySessions: {
      touristA: { uid: 'touristA', tourId: 'tourA', displayName: 'Turista A', issuedAt: now - 1000, expiresAt: now + 3600000, revoked: false },
      touristExpired: { uid: 'touristExpired', tourId: 'tourA', displayName: 'Vencido', issuedAt: now - 9000000, expiresAt: now - 1000, revoked: false },
      touristRevoked: { uid: 'touristRevoked', tourId: 'tourA', displayName: 'Revocado', issuedAt: now - 1000, expiresAt: now + 3600000, revoked: true },
      touristOld: { uid: 'touristOld', tourId: 'tourA', displayName: 'Antiguo', issuedAt: now - 100000000, expiresAt: now - 90000000, revoked: false },
      touristDone: { uid: 'touristDone', tourId: 'tourDone', displayName: 'Finalizado', issuedAt: now - 60000, expiresAt: now + 3600000, revoked: false }
    },
    tourParticipants: { tourA: { touristA: { uid: 'touristA', tourId: 'tourA', displayName: 'Turista A', joinedAt: now, expiresAt: now + 3600000 } } },
    guideLocations: {
      tourA: { guideId: 'guideA', lat: 10.42, lng: -75.54, accuracy: 8, capturedAt: now, updatedAt: now, lastSeenAt: now, status: 'live', connection: 'online' },
      tourB: { guideId: 'guideB', lat: 10.43, lng: -75.55, accuracy: 9, capturedAt: now, updatedAt: now, lastSeenAt: now, status: 'live', connection: 'online' }
      ,tourC: { guideId: 'guideC', lat: 10.44, lng: -75.56, accuracy: 10, capturedAt: now, updatedAt: now, lastSeenAt: now, status: 'live', connection: 'online' }
    },
    sosAlerts: {
      tourA: { alertA: { id: 'alertA', tourId: 'tourA', sessionUid: 'touristA', touristName: 'Turista A', hasLocation: true, lat: 10.42, lng: -75.54, accuracy: 12, message: 'Ayuda', createdAt: now - 1000, receivedAt: now, status: 'pending', assignedTo: null, updatedAt: now, history: { received: { id: 'received', status: 'received', actorUid: 'system', actorName: 'VivaGo', note: '', at: now } } } },
      tourB: { alertB: { id: 'alertB', tourId: 'tourB', sessionUid: 'touristB', touristName: 'Turista B', hasLocation: false, message: '', createdAt: now, receivedAt: now, status: 'pending', assignedTo: null, updatedAt: now, history: {} } }
    },
    alertIndex: {
      alertA: { alertId: 'alertA', tourId: 'tourA', tourName: 'Recorrido A', status: 'pending', createdAt: now - 1000, receivedAt: now, assignedTo: null, assignedName: null, touristName: 'Turista A' },
      alertB: { alertId: 'alertB', tourId: 'tourB', tourName: 'Recorrido B', status: 'pending', createdAt: now, receivedAt: now, assignedTo: null, assignedName: null, touristName: 'Turista B' }
    },
    messages: { tourA: { existing: { senderUid: 'guideA', senderRole: 'guide', senderName: 'Guía A', text: 'Hola grupo', createdAt: now } } },
    devices: {},
    auditLogs: { log1: { id: 'log1', actorUid: 'admin', actorName: 'Admin', action: 'tour_created', targetType: 'tour', targetId: 'tourA', detail: '', createdAt: now } },
    emergencyHistory: { tourA: { alertA: { received: { id: 'received', status: 'received', actorUid: 'system', actorName: 'VivaGo', note: '', at: now } } } },
    rateLimits: {}, tourAssignments: {}
  };
}

function dbFor(uid: string, claims: Record<string, unknown>) {
  if (claims['role'] === 'tourist') claims = { firebase: { sign_in_provider: 'anonymous' } };
  return env.authenticatedContext(uid, claims).database();
}

function anonymousDb() {
  return env.unauthenticatedContext().database();
}

function geolocationPayload(overrides: Record<string, unknown> = {}) {
  return {
    guideId: 'guideA',
    lat: 10.422,
    lng: -75.543,
    accuracy: 7,
    capturedAt: Date.now(),
    updatedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
    status: 'live',
    connection: 'online',
    ...overrides
  };
}

describe('VivaGo GPS · Realtime Database Security Rules', () => {
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-vivago-gps',
      database: { host: '127.0.0.1', port: 9000, rules: readFileSync(rulesPath, 'utf8') }
    });
  });

  beforeEach(async () => {
    await env.clearDatabase();
    await env.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), '/'), fixture());
    });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it('01 · turista A lee su recorrido y ubicación, pero nunca los del grupo B', async () => {
    const db = dbFor('touristA', { role: 'tourist', tourId: 'tourA' });
    await assertSucceeds(get(ref(db, 'tours/tourA')));
    await assertSucceeds(get(ref(db, 'guideLocations/tourA')));
    await assertFails(get(ref(db, 'tours/tourB')));
    await assertFails(get(ref(db, 'guideLocations/tourB')));
    await assertFails(get(ref(db, 'tours')));
  });

  it('02 · guía solo publica GPS en un recorrido activo que tiene asignado', async () => {
    const guideA = dbFor('guideA', { role: 'guide' });
    await assertSucceeds(set(ref(guideA, 'guideLocations/tourA'), geolocationPayload()));
    await assertFails(set(ref(guideA, 'guideLocations/tourB'), geolocationPayload({ guideId: 'guideB' })));
    const disabled = dbFor('disabled', { role: 'guide' });
    await assertFails(set(ref(disabled, 'guideLocations/tourA'), geolocationPayload({ guideId: 'disabled' })));
  });

  it('03 · guía no puede suplantar identidad ni publicar una posición antigua como actual', async () => {
    const guideA = dbFor('guideA', { role: 'guide' });
    await assertFails(set(ref(guideA, 'guideLocations/tourA'), geolocationPayload({ guideId: 'guideB' })));
    await assertFails(set(ref(guideA, 'guideLocations/tourA'), geolocationPayload({ capturedAt: Date.now() - 300000 })));
    await assertFails(set(ref(guideA, 'guideLocations/tourA'), geolocationPayload({ lat: 200 })));
  });

  it('04 · staff monitorea solo grupos autorizados y no puede finalizar ni editar recorridos', async () => {
    const staffA = dbFor('staffA', { role: 'staff' });
    await assertSucceeds(get(ref(staffA, 'guideLocations/tourA')));
    await assertSucceeds(get(ref(staffA, 'tours/tourA/staffIds')));
    await assertFails(get(ref(staffA, 'guideLocations/tourB')));
    await assertFails(get(ref(staffA, 'tourSecrets/tourA')));
    await assertFails(update(ref(staffA, 'tours/tourA'), { status: 'completed' }));
    await assertFails(set(ref(staffA, 'sosAlerts/tourA/alertA'), { status: 'resolved' }));
  });

  it('05 · administrador puede supervisar varios grupos sin descargar datos de más por rol', async () => {
    const admin = dbFor('admin', { role: 'admin' });
    await assertSucceeds(get(ref(admin, 'tours')));
    await assertSucceeds(get(ref(admin, 'guideLocations')));
    await assertSucceeds(get(ref(admin, 'alertIndex')));
    await assertSucceeds(get(ref(admin, 'tourSecrets/tourA')));
    await assertFails(set(ref(admin, 'tours/tourA'), { hacked: true }));
  });

  it('06 · sesiones vencidas, revocadas o antiguas no acceden a datos del recorrido', async () => {
    await assertFails(get(ref(dbFor('touristExpired', { role: 'tourist', tourId: 'tourA' }), 'tours/tourA')));
    await assertFails(get(ref(dbFor('touristRevoked', { role: 'tourist', tourId: 'tourA' }), 'guideLocations/tourA')));
    await assertFails(get(ref(dbFor('touristIntruder', { role: 'tourist', tourId: 'tourA' }), 'tours/tourA')));
  });

  it('07 · turista crea un SOS propio con timestamps de servidor y datos válidos', async () => {
    const db = dbFor('touristA', { role: 'tourist', tourId: 'tourA' });
    const createdAt = Date.now() - 4000;
    await assertSucceeds(
      set(ref(db, 'sosAlerts/tourA/newAlert'), {
        id: 'newAlert', tourId: 'tourA', sessionUid: 'touristA', touristName: 'Turista A', hasLocation: true, lat: 10.421, lng: -75.543, accuracy: 16,
        message: 'Me separé', createdAt, receivedAt: serverTimestamp(), status: 'pending', assignedTo: null, assignedName: null, updatedAt: serverTimestamp(),
        history: { created: { id: 'created', status: 'created', actorUid: 'touristA', actorName: 'Turista A', note: 'SOS', at: createdAt } }
      })
    );
  });

  it('08 · SOS rechaza suplantación, sobrescritura, tour ajeno y datos maliciosos', async () => {
    const db = dbFor('touristA', { role: 'tourist', tourId: 'tourA' });
    const createdAt = Date.now();
    const base = { id: 'x', tourId: 'tourA', sessionUid: 'touristA', touristName: 'A', hasLocation: false, lat: null, lng: null, accuracy: null, message: '', createdAt, receivedAt: serverTimestamp(), status: 'pending', assignedTo: null, assignedName: null, updatedAt: serverTimestamp(), history: { created: { id: 'created', status: 'created', actorUid: 'touristA', actorName: 'A', note: 'SOS', at: createdAt } } };
    await assertFails(set(ref(db, 'sosAlerts/tourA/alertA'), { ...base, id: 'alertA' }));
    await assertFails(set(ref(db, 'sosAlerts/tourA/split'), { ...base, id: 'split', sessionUid: 'touristB' }));
    await assertFails(set(ref(db, 'sosAlerts/tourB/other'), { ...base, id: 'other', tourId: 'tourB' }));
    await assertFails(set(ref(db, 'sosAlerts/tourA/bad'), { ...base, id: 'bad', lat: 500, hasLocation: true }));
  });

  it('09 · un SOS offline antiguo puede sincronizarse si la sesión sigue vigente, pero no tras revocación', async () => {
    const createdAt = Date.now() - 3600000;
    const alert = (id: string) => ({ id, tourId: 'tourA', sessionUid: 'touristA', touristName: 'Turista A', hasLocation: false, message: 'Offline', createdAt, receivedAt: serverTimestamp(), status: 'pending', assignedTo: null, assignedName: null, updatedAt: serverTimestamp(), history: { created: { id: 'created', status: 'created', actorUid: 'touristA', actorName: 'Turista A', note: 'SOS', at: createdAt } } });
    await assertSucceeds(set(ref(dbFor('touristA', { role: 'tourist', tourId: 'tourA' }), 'sosAlerts/tourA/late'), alert('late')));
    await assertFails(set(ref(dbFor('touristRevoked', { role: 'tourist', tourId: 'tourA' }), 'sosAlerts/tourA/revoked'), { ...alert('revoked'), sessionUid: 'touristRevoked', history: { created: { id: 'created', status: 'created', actorUid: 'touristRevoked', actorName: 'Turista A', note: 'SOS', at: createdAt } } }));
  });

  it('10 · alertas e índice solo son visibles a responsables del tour o al propio turista', async () => {
    await assertSucceeds(get(ref(dbFor('staffA', { role: 'staff' }), 'sosAlerts/tourA/alertA')));
    await assertFails(get(ref(dbFor('staffA', { role: 'staff' }), 'sosAlerts/tourB/alertB')));
    await assertSucceeds(get(ref(dbFor('guideA', { role: 'guide' }), 'sosAlerts/tourA/alertA')));
    await assertFails(get(ref(dbFor('guideB', { role: 'guide' }), 'sosAlerts/tourA/alertA')));
    await assertSucceeds(get(ref(dbFor('touristA', { role: 'tourist', tourId: 'tourA' }), 'sosAlerts/tourA/alertA')));
    await assertFails(get(ref(dbFor('touristA', { role: 'tourist', tourId: 'tourA' }), 'alertIndex')));
    await assertSucceeds(get(ref(dbFor('admin', { role: 'admin' }), 'alertIndex')));
  });

  it('11 · finalizar un recorrido no rompe la lectura autorizada del historial del turista', async () => {
    const db = dbFor('touristDone', { role: 'tourist', tourId: 'tourDone' });
    await assertSucceeds(get(ref(db, 'tours/tourDone')));
    await assertFails(get(ref(db, 'guideLocations/tourDone')));
  });

  it('12 · chat permite mensajes del turista solo con su identidad y tour vigente', async () => {
    const tourist = dbFor('touristA', { role: 'tourist', tourId: 'tourA' });
    const valid = { senderUid: 'touristA', senderRole: 'tourist', senderName: 'Turista A', text: 'Estoy junto al arco', createdAt: serverTimestamp() };
    await assertSucceeds(set(ref(tourist, 'messages/tourA/m1'), valid));
    await assertFails(set(ref(tourist, 'messages/tourA/m2'), { ...valid, senderRole: 'guide', senderName: 'Guía A' }));
    await assertFails(set(ref(tourist, 'messages/tourA/m3'), { ...valid, senderUid: 'guideA' }));
    await assertFails(set(ref(tourist, 'messages/tourB/m4'), valid));
  });

  it('13 · guía y staff autorizados responden en el canal; un staff ajeno no puede', async () => {
    const guide = dbFor('guideA', { role: 'guide' });
    const message = { senderUid: 'guideA', senderRole: 'guide', senderName: 'Guía A', text: 'Los espero en la plaza', createdAt: serverTimestamp() };
    await assertSucceeds(set(ref(guide, 'messages/tourA/g1'), message));
    await assertSucceeds(get(ref(guide, 'messages/tourA')));
    const staff = dbFor('staffA', { role: 'staff' });
    await assertSucceeds(set(ref(staff, 'messages/tourA/s1'), { senderUid: 'staffA', senderRole: 'staff', senderName: 'Staff A', text: 'En camino', createdAt: serverTimestamp() }));
    await assertSucceeds(get(ref(staff, 'messages/tourA')));
    await assertFails(set(ref(dbFor('staffB', { role: 'staff' }), 'messages/tourA/s2'), { senderUid: 'staffB', senderRole: 'staff', senderName: 'Staff B', text: 'No autorizado', createdAt: serverTimestamp() }));
    await assertFails(get(ref(dbFor('staffB', { role: 'staff' }), 'messages/tourA')));
  });

  it('14 · usuarios y roles son inmutables desde cualquier cliente', async () => {
    await assertFails(set(ref(dbFor('staffA', { role: 'staff' }), 'users/staffA/role'), 'admin'));
    await assertFails(set(ref(dbFor('guideA', { role: 'guide' }), 'assignmentsByUser/guideA/tourB'), { tourId: 'tourB', role: 'guide', active: true, assignedAt: now }));
  });

  it('15 · dispositivos push pertenecen solo a cuentas operativas propias', async () => {
    const staff = dbFor('staffA', { role: 'staff' });
    const device = { token: 'token-1', platform: 'web', updatedAt: now };
    await assertSucceeds(set(ref(staff, 'devices/staffA/token-1'), device));
    await assertFails(set(ref(dbFor('staffA', { role: 'staff' }), 'devices/staffB/token-1'), device));
    await assertFails(set(ref(dbFor('touristA', { role: 'tourist', tourId: 'tourA' }), 'devices/touristA/token-1'), device));
  });

  it('16 · participantes, historial y auditoría respetan el aislamiento por tour y rol', async () => {
    await assertSucceeds(get(ref(dbFor('staffA', { role: 'staff' }), 'tourParticipants/tourA')));
    await assertFails(get(ref(dbFor('staffA', { role: 'staff' }), 'tourParticipants/tourB')));
    await assertSucceeds(get(ref(dbFor('guideA', { role: 'guide' }), 'emergencyHistory/tourA/alertA')));
    await assertFails(get(ref(dbFor('staffA', { role: 'staff' }), 'emergencyHistory/tourB/alertB')));
    await assertSucceeds(get(ref(dbFor('admin', { role: 'admin' }), 'auditLogs')));
    await assertFails(get(ref(dbFor('staffA', { role: 'staff' }), 'auditLogs')));
    await assertFails(set(ref(dbFor('admin', { role: 'admin' }), 'auditLogs/fake'), { id: 'fake' }));
    await assertFails(get(ref(anonymousDb(), 'tourSecrets/tourA')));
  });

  it('17 · tres grupos de 40 turistas leen en paralelo solo su grupo y cada guía actualiza su posición de forma independiente', async () => {
    const groups = [
      { id: 'tourA', guide: 'guideA', lat: 10.421 },
      { id: 'tourB', guide: 'guideB', lat: 10.431 },
      { id: 'tourC', guide: 'guideC', lat: 10.441 }
    ];
    await env.withSecurityRulesDisabled(async (context) => {
      const updates: Record<string, unknown> = {};
      for (const [groupIndex, group] of groups.entries()) {
        for (let index = 0; index < 40; index++) {
          const uid = `load_${groupIndex}_${index}`;
          updates[`temporarySessions/${uid}`] = { uid, tourId: group.id, displayName: `Turista ${index + 1}`, issuedAt: now, expiresAt: now + 3600000, revoked: false };
          updates[`tourParticipants/${group.id}/${uid}`] = { uid, tourId: group.id, displayName: `Turista ${index + 1}`, joinedAt: now, expiresAt: now + 3600000 };
        }
      }
      await update(ref(context.database(), '/'), updates);
    });

    // 120 lecturas concurrentes: 40 por cada tour, todas limitadas a su tourId.
    const reads = groups.flatMap((group, groupIndex) =>
      Array.from({ length: 40 }, (_, index) => {
        const db = dbFor(`load_${groupIndex}_${index}`, { role: 'tourist', tourId: group.id });
        return get(ref(db, `guideLocations/${group.id}`));
      })
    );
    const readResults = await Promise.allSettled(reads);
    expect(readResults.filter((result) => result.status === 'fulfilled')).toHaveLength(120);
    expect(readResults.filter((result) => result.status === 'rejected')).toHaveLength(0);

    // Tres guías publican a la vez; cada escritura queda bajo su propio tourId.
    const guideClients = groups.map((group) => dbFor(group.guide, { role: 'guide' }));
    const writes = groups.map((group, index) =>
      set(ref(guideClients[index], `guideLocations/${group.id}`), geolocationPayload({ guideId: group.guide, lat: group.lat, lng: -75.55 - index * 0.01 }))
    );
    const writeResults = await Promise.allSettled(writes);
    expect(writeResults.every((result) => result.status === 'fulfilled')).toBe(true);
    const stored = await get(ref(dbFor('admin', { role: 'admin' }), 'guideLocations'));
    for (const group of groups) {
      expect(stored.val()[group.id].guideId).toBe(group.guide);
      expect(stored.val()[group.id].lat).toBe(group.lat);
    }
  });

  it('18 · el guía asignado puede convertir su ubicación actual en punto de encuentro; otro staff no puede', async () => {
    const guide = dbFor('guideA', { role: 'guide' });
    const point = { lat: 10.4262, lng: -75.5481, label: 'Estoy frente a la plaza', instructions: 'Camina hasta mi marcador.' };
    await assertSucceeds(update(ref(guide, '/'), { 'tours/tourA/meetingPoint': point, 'tours/tourA/updatedAt': Date.now() }));
    await assertFails(update(ref(dbFor('staffA', { role: 'staff' }), '/'), { 'tours/tourA/meetingPoint': point, 'tours/tourA/updatedAt': Date.now() }));
    await assertFails(update(ref(dbFor('guideB', { role: 'guide' }), '/'), { 'tours/tourA/meetingPoint': point, 'tours/tourA/updatedAt': Date.now() }));
  });
});
