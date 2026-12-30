import { Injectable, NgZone } from '@angular/core';
import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  signInAnonymously,
  signOut
} from 'firebase/auth';
import {
  DataSnapshot,
  equalTo,
  get,
  limitToLast,
  onValue,
  orderByChild,
  orderByKey,
  push,
  query,
  ref,
  remove,
  runTransaction,
  set,
  update
} from 'firebase/database';
import { combineLatest, map, Observable, of, switchMap } from 'rxjs';
import {
  AppUser,
  AuditLog,
  CreatedTourResult,
  GuideLocation,
  JoinCodeResult,
  RedeemAccessResult,
  TemporarySession,
  Tour,
  TourAssignment,
  TourParticipant,
  TourSecret,
  TourStatus,
  TourUpsertInput,
  UserCreateInput,
  UserRole
} from '../models/domain.models';
import { FirebaseService } from '../firebase/firebase.service';
import { errorMessage } from '../../shared/utilities/domain-utils';

const CODE_TTL_MS = 15 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class TourService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly zone: NgZone
  ) {}

  watchTour(tourId: string): Observable<Tour | null> {
    return new Observable<Tour | null>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `tours/${tourId}`),
        (snapshot) => this.zone.run(() => subscriber.next(this.mapTour(tourId, snapshot))),
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchTourSecret(tourId: string): Observable<TourSecret | null> {
    return new Observable<TourSecret | null>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `tourSecrets/${tourId}`),
        (snapshot) => this.zone.run(() => subscriber.next(snapshot.exists() ? (snapshot.val() as TourSecret) : null)),
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchAssignedTours(uid: string): Observable<Tour[]> {
    const ids$ = new Observable<string[]>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `assignmentsByUser/${uid}`),
        (snapshot) => {
          const value = snapshot.val() as Record<string, TourAssignment> | null;
          const ids = value ? Object.values(value).filter((item) => item?.active).map((item) => item.tourId) : [];
          this.zone.run(() => subscriber.next(Array.from(new Set(ids))));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
    return ids$.pipe(
      switchMap((ids) => (ids.length ? combineLatest(ids.map((id) => this.watchTour(id))) : of([] as Array<Tour | null>))),
      map((tours) =>
        tours
          .filter((tour): tour is Tour => !!tour)
          .sort((a, b) => {
            const rank = (tour: Tour) => (tour.status === 'active' ? 0 : tour.status === 'scheduled' ? 1 : 2);
            return rank(a) - rank(b) || b.startAt - a.startAt;
          })
      )
    );
  }

  watchActiveTours(): Observable<Tour[]> {
    const activeQuery = query(ref(this.firebase.db, 'tours'), orderByChild('status'), equalTo('active'));
    return new Observable<Tour[]>((subscriber) => {
      const unsubscribe = onValue(activeQuery, (snapshot) => this.zone.run(() => subscriber.next(this.mapTours(snapshot))), (error) => subscriber.error(error));
      return unsubscribe;
    });
  }

  watchRecentTours(maxItems = 100): Observable<Tour[]> {
    const recentQuery = query(ref(this.firebase.db, 'tours'), orderByKey(), limitToLast(maxItems));
    return new Observable<Tour[]>((subscriber) => {
      const unsubscribe = onValue(
        recentQuery,
        (snapshot) => this.zone.run(() => subscriber.next(this.mapTours(snapshot).sort((a, b) => b.startAt - a.startAt))),
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchAllLocations(): Observable<Record<string, GuideLocation>> {
    return new Observable<Record<string, GuideLocation>>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, 'guideLocations'),
        (snapshot) => this.zone.run(() => subscriber.next((snapshot.val() as Record<string, GuideLocation> | null) ?? {})),
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchGuideLocation(tourId: string): Observable<GuideLocation | null> {
    return new Observable<GuideLocation | null>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `guideLocations/${tourId}`),
        (snapshot) => this.zone.run(() => subscriber.next(snapshot.exists() ? (snapshot.val() as GuideLocation) : null)),
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchTourAssignments(tourId: string): Observable<TourAssignment[]> {
    return new Observable<TourAssignment[]>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `tourAssignments/${tourId}`),
        (snapshot) => {
          const value = snapshot.val() as Record<string, TourAssignment> | null;
          this.zone.run(() => subscriber.next(value ? Object.values(value).filter((item) => item?.active) : []));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchTourParticipants(tourId: string): Observable<TourParticipant[]> {
    return new Observable<TourParticipant[]>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `tourParticipants/${tourId}`),
        (snapshot) => {
          const value = snapshot.val() as Record<string, TourParticipant> | null;
          const participants = value ? Object.entries(value).map(([uid, item]) => ({ ...item, uid: item.uid || uid })) : [];
          participants.sort((a, b) => a.joinedAt - b.joinedAt);
          this.zone.run(() => subscriber.next(participants));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchUsers(): Observable<AppUser[]> {
    return new Observable<AppUser[]>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, 'users'),
        (snapshot) => {
          const value = snapshot.val() as Record<string, AppUser> | null;
          const users = value ? Object.entries(value).map(([uid, user]) => ({ ...user, uid })) : [];
          this.zone.run(() => subscriber.next(users.sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchAuditLogs(maxItems = 12): Observable<AuditLog[]> {
    const auditQuery = query(ref(this.firebase.db, 'auditLogs'), orderByChild('createdAt'), limitToLast(maxItems));
    return new Observable<AuditLog[]>((subscriber) => {
      const unsubscribe = onValue(
        auditQuery,
        (snapshot) => {
          const value = snapshot.val() as Record<string, AuditLog> | null;
          const logs = value ? Object.values(value) : [];
          this.zone.run(() => subscriber.next(logs.sort((a, b) => b.createdAt - a.createdAt)));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  async createTour(input: TourUpsertInput): Promise<CreatedTourResult> {
    const admin = await this.requireRole(['admin']);
    const guide = input.guideId ? await this.requireGuide(input.guideId) : null;
    const id = crypto.randomUUID();
    const now = Date.now();
    const tour: Tour = {
      id,
      ...input,
      guideName: guide?.displayName || '',
      guidePhone: guide?.phone || '',
      staffIds: {},
      status: 'scheduled',
      allowJoin: false,
      joinExpiresAt: 0,
      participantCount: 0,
      createdAt: now,
      updatedAt: now,
      createdBy: admin.uid
    };
    await set(ref(this.firebase.db, `tours/${id}`), tour);
    if (guide) await this.writeAssignment(guide.uid, id, 'guide', true);
    await this.writeAudit(admin, 'tour_created', 'tour', id, `Recorrido «${tour.name}» creado.`);
    return { tourId: id };
  }

  async updateTour(input: TourUpsertInput & { id: string }): Promise<{ tourId: string }> {
    const admin = await this.requireRole(['admin']);
    const snapshot = await get(ref(this.firebase.db, `tours/${input.id}`));
    const existing = snapshot.val() as Tour | null;
    if (!existing) throw new Error('El recorrido ya no existe.');
    if (['completed', 'cancelled'].includes(existing.status)) throw new Error('Un recorrido cerrado no se puede editar.');
    if (existing.status === 'active' && input.guideId !== existing.guideId) throw new Error('No cambies el guía de un recorrido en curso.');
    if (existing.status === 'active' && input.endAt <= Date.now() + 60_000) throw new Error('Un recorrido activo debe conservar una finalización futura.');
    const guide = input.guideId ? await this.requireGuide(input.guideId) : null;
    const updated: Tour = {
      ...existing,
      ...input,
      id: input.id,
      startAt: existing.status === 'active' ? existing.startAt : input.startAt,
      guideName: guide?.displayName || '',
      guidePhone: guide?.phone || '',
      updatedAt: Date.now()
    };
    await set(ref(this.firebase.db, `tours/${input.id}`), updated);
    if (existing.guideId !== input.guideId) {
      if (existing.guideId) await this.writeAssignment(existing.guideId, input.id, 'guide', false);
      if (guide) await this.writeAssignment(guide.uid, input.id, 'guide', true);
    }
    await this.writeAudit(admin, 'tour_updated', 'tour', input.id, `Datos de «${updated.name}» actualizados.`);
    return { tourId: input.id };
  }

  async assignUserToTour(tourId: string, userId: string, role: 'guide' | 'staff', assigned: boolean): Promise<{ ok: true }> {
    const admin = await this.requireRole(['admin']);
    const [tourSnapshot, userSnapshot] = await Promise.all([
      get(ref(this.firebase.db, `tours/${tourId}`)),
      get(ref(this.firebase.db, `users/${userId}`))
    ]);
    const tour = tourSnapshot.val() as Tour | null;
    const target = userSnapshot.exists() ? ({ ...userSnapshot.val(), uid: userId } as AppUser) : null;
    if (!tour) throw new Error('Recorrido no encontrado.');
    if (['completed', 'cancelled'].includes(tour.status)) throw new Error('El recorrido ya está cerrado.');
    if (!target || !target.active || target.role !== role) throw new Error(`El usuario no es un ${role === 'guide' ? 'guía' : 'staff'} activo.`);
    if (role === 'guide') {
      if (assigned) {
        if (tour.status === 'active' && tour.guideId && tour.guideId !== userId) throw new Error('No se puede cambiar el guía de un recorrido activo.');
        const updates: Record<string, unknown> = {
          [`tours/${tourId}/guideId`]: userId,
          [`tours/${tourId}/guideName`]: target.displayName,
          [`tours/${tourId}/guidePhone`]: target.phone,
          [`tours/${tourId}/staffIds/${userId}`]: null,
          [`tours/${tourId}/updatedAt`]: Date.now()
        };
        if (tour.guideId && tour.guideId !== userId) {
          updates[`assignmentsByUser/${tour.guideId}/${tourId}`] = null;
          updates[`tourAssignments/${tourId}/${tour.guideId}`] = null;
        }
        const now = Date.now();
        updates[`assignmentsByUser/${userId}/${tourId}`] = { tourId, role, active: true, assignedAt: now };
        updates[`tourAssignments/${tourId}/${userId}`] = { tourId, uid: userId, role, active: true, assignedAt: now, assignedBy: admin.uid };
        await update(ref(this.firebase.db), updates);
      } else {
        if (tour.guideId !== userId) throw new Error('Ese usuario no es el guía actual.');
        await update(ref(this.firebase.db), {
          [`tours/${tourId}/guideId`]: '', [`tours/${tourId}/guideName`]: '', [`tours/${tourId}/guidePhone`]: '',
          [`tours/${tourId}/updatedAt`]: Date.now(), [`assignmentsByUser/${userId}/${tourId}`]: null, [`tourAssignments/${tourId}/${userId}`]: null
        });
      }
    } else {
      await update(ref(this.firebase.db), {
        [`tours/${tourId}/staffIds/${userId}`]: assigned ? true : null,
        [`assignmentsByUser/${userId}/${tourId}`]: assigned ? { tourId, role, active: true, assignedAt: Date.now() } : null,
        [`tourAssignments/${tourId}/${userId}`]: assigned ? { tourId, uid: userId, role, active: true, assignedAt: Date.now(), assignedBy: admin.uid } : null,
        [`tours/${tourId}/updatedAt`]: Date.now()
      });
    }
    await this.writeAudit(admin, assigned ? 'assignment_added' : 'assignment_removed', 'tour', tourId, `${target.displayName} (${role}) ${assigned ? 'asignado' : 'retirado'}.`);
    return { ok: true };
  }

  async setTourStatus(tourId: string, status: 'active' | 'completed' | 'cancelled'): Promise<{ status: string }> {
    const admin = await this.requireRole(['admin']);
    const snapshot = await get(ref(this.firebase.db, `tours/${tourId}`));
    const tour = snapshot.val() as Tour | null;
    if (!tour) throw new Error('Recorrido no encontrado.');
    const now = Date.now();
    if (status === 'active') {
      if (!['draft', 'scheduled'].includes(tour.status)) throw new Error('Solo un recorrido programado puede iniciarse.');
      if (!tour.guideId) throw new Error('Asigna un guía antes de iniciar el recorrido.');
      if (tour.endAt <= now + 60_000) throw new Error('La finalización ya pasó. Extiende el horario antes de iniciar.');
      tour.status = 'active';
      tour.startAt = now;
      await update(ref(this.firebase.db, `tours/${tourId}`), { status: 'active', startAt: now, allowJoin: true, updatedAt: now });
      await this.rotateTourJoinCode(tourId);
      await this.writeAudit(admin, 'tour_started', 'tour', tourId, `«${tour.name}» inició.`);
      return { status: 'active' };
    }
    if (status === 'completed' && tour.status !== 'active') throw new Error('Solo un recorrido activo puede finalizarse.');
    if (status === 'cancelled' && ['completed', 'cancelled'].includes(tour.status)) throw new Error('El recorrido ya está cerrado.');
    const [participantsSnapshot, secretSnapshot, locationSnapshot] = await Promise.all([
      get(ref(this.firebase.db, `tourParticipants/${tourId}`)),
      get(ref(this.firebase.db, `tourSecrets/${tourId}`)),
      get(ref(this.firebase.db, `guideLocations/${tourId}`))
    ]);
    const participants = (participantsSnapshot.val() as Record<string, unknown> | null) || {};
    const secret = secretSnapshot.val() as TourSecret | null;
    const updates: Record<string, unknown> = {
      [`tours/${tourId}/status`]: status, [`tours/${tourId}/allowJoin`]: false, [`tours/${tourId}/joinExpiresAt`]: 0,
      [`tours/${tourId}/participantCount`]: 0, [`tours/${tourId}/endedAt`]: now, [`tours/${tourId}/updatedAt`]: now,
      [`tourParticipants/${tourId}`]: null, [`tourSecrets/${tourId}`]: null
    };
    if (secret?.code) updates[`tourCodes/${secret.code}/active`] = false;
    for (const uid of Object.keys(participants)) {
      updates[`temporarySessions/${uid}/revoked`] = true;
      updates[`temporarySessions/${uid}/revokedAt`] = now;
    }
    if (locationSnapshot.exists()) {
      updates[`guideLocations/${tourId}/status`] = 'offline';
      updates[`guideLocations/${tourId}/connection`] = 'offline';
      updates[`guideLocations/${tourId}/updatedAt`] = now;
      updates[`guideLocations/${tourId}/lastSeenAt`] = now;
    }
    await update(ref(this.firebase.db), updates);
    await this.writeAudit(admin, status === 'completed' ? 'tour_completed' : 'tour_cancelled', 'tour', tourId, `«${tour.name}» ${status === 'completed' ? 'finalizado' : 'cancelado'}.`);
    return { status };
  }

  async rotateTourJoinCode(tourId: string): Promise<JoinCodeResult> {
    const actor = await this.requireRole(['admin', 'guide', 'staff']);
    const tour = (await get(ref(this.firebase.db, `tours/${tourId}`))).val() as Tour | null;
    if (!tour) throw new Error('Recorrido no encontrado.');
    if (tour.status !== 'active') throw new Error('El recorrido no está activo.');
    if (actor.role !== 'admin' && !(actor.role === 'guide' && tour.guideId === actor.uid)) throw new Error('Solo administración o el guía asignado pueden rotar el código.');
    return this.rotateCodeInternal(tour, actor);
  }

  async updateGuideMeetingPoint(
    tourId: string,
    point: { lat: number; lng: number; label: string; instructions: string }
  ): Promise<void> {
    const guide = await this.requireRole(['guide']);
    const tour = (await get(ref(this.firebase.db, `tours/${tourId}`))).val() as Tour | null;
    if (!tour || tour.guideId !== guide.uid) throw new Error('Solo el guía asignado puede cambiar el punto de encuentro.');
    if (tour.status !== 'active') throw new Error('El recorrido debe estar activo para actualizar el punto de encuentro.');
    if (![point.lat, point.lng].every(Number.isFinite) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
      throw new Error('La ubicación recibida no es válida.');
    }
    const label = (point.label || 'Ubicación actual del guía').trim().slice(0, 120);
    const instructions = (point.instructions || 'Si te pierdes, abre este mapa y camina hasta el punto marcado por tu guía.').trim().slice(0, 500);
    const now = Date.now();
    await update(ref(this.firebase.db, `tours/${tourId}`), {
      meetingPoint: { lat: point.lat, lng: point.lng, label, instructions },
      updatedAt: now
    });
    await this.writeAudit(guide, 'meeting_point_updated', 'tour', tourId, `El guía actualizó el punto de encuentro a «${label}».`);
  }

  async createStaffUser(input: UserCreateInput): Promise<{ uid: string }> {
    const admin = await this.requireRole(['admin']);
    let secondary: FirebaseApp | null = null;
    let createdUid = '';
    try {
      secondary = initializeApp(this.firebase.app.options, `staff-creation-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      const secondaryAuth = getAuth(secondary);
      const credential = await createUserWithEmailAndPassword(secondaryAuth, input.email.trim().toLowerCase(), input.password);
      createdUid = credential.user.uid;
      const now = Date.now();
      const profile: AppUser = {
        uid: createdUid, email: input.email.trim().toLowerCase(), displayName: input.displayName.trim(), phone: input.phone.trim(),
        role: input.role, active: true, createdAt: now, updatedAt: now
      };
      try {
        await set(ref(this.firebase.db, `users/${createdUid}`), profile);
      } catch (error) {
        await deleteUser(credential.user).catch(() => undefined);
        throw error;
      }
      await signOut(secondaryAuth).catch(() => undefined);
      await deleteApp(secondary).catch(() => undefined);
      secondary = null;
      await this.writeAudit(admin, 'user_created', 'user', createdUid, `${profile.displayName} fue creado con rol ${profile.role}.`);
      return { uid: createdUid };
    } catch (error) {
      if (secondary) await deleteApp(secondary).catch(() => undefined);
      const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: string }).code) : '';
      if (code.includes('email-already-in-use')) throw new Error('Ya existe una cuenta con ese correo.');
      throw new Error(errorMessage(error, 'No se pudo crear la cuenta.'));
    }
  }

  async setUserActive(uid: string, active: boolean): Promise<{ ok: true }> {
    const admin = await this.requireRole(['admin']);
    if (uid === admin.uid && !active) throw new Error('No puedes desactivar tu propia cuenta administradora.');
    const target = (await get(ref(this.firebase.db, `users/${uid}`))).val() as AppUser | null;
    if (!target) throw new Error('Usuario no encontrado.');
    await update(ref(this.firebase.db, `users/${uid}`), { active, updatedAt: Date.now() });
    await this.writeAudit(admin, active ? 'user_enabled' : 'user_disabled', 'user', uid, `${target.displayName} fue ${active ? 'reactivado' : 'desactivado'}.`);
    return { ok: true };
  }

  async redeemTourAccess(code: string, _clientId: string, displayName: string): Promise<RedeemAccessResult> {
    if (!/^\d{6}$/.test(code)) throw new Error('Código inválido o vencido. Pide el código actual a tu guía.');
    const credential = this.firebase.auth.currentUser?.isAnonymous
      ? { user: this.firebase.auth.currentUser }
      : await signInAnonymously(this.firebase.auth);
    const uid = credential.user.uid;
    const generic = 'Código inválido o vencido. Pide el código actual a tu guía.';
    try {
      const mappingSnapshot = await get(ref(this.firebase.db, `tourCodes/${code}`));
      const mapping = mappingSnapshot.val() as { tourId?: string; expiresAt?: number; active?: boolean; tourEndAt?: number } | null;
      const now = Date.now();
      if (!mapping?.tourId || mapping.active !== true || typeof mapping.expiresAt !== 'number' || mapping.expiresAt <= now) throw new Error(generic);
      const plannedEnd = typeof mapping.tourEndAt === 'number' ? mapping.tourEndAt : now;
      const expiresAt = Math.min(now + 8 * 60 * 60 * 1000, Math.max(plannedEnd + 30 * 60 * 1000, now + 30 * 60 * 1000));
      const tourId = mapping.tourId;
      const session: TemporarySession = { uid, tourId, displayName: displayName.trim().slice(0, 60), issuedAt: now, expiresAt, revoked: false, lastSeenAt: now, accessCode: code };
      await set(ref(this.firebase.db, `temporarySessions/${uid}`), session);
      await set(ref(this.firebase.db, `tourParticipants/${tourId}/${uid}`), { uid, tourId, displayName: session.displayName, joinedAt: now, expiresAt });
      await runTransaction(ref(this.firebase.db, `tours/${tourId}/participantCount`), (count: number | null) => (count || 0) + 1);
      return { sessionUid: uid, tourId, expiresAt };
    } catch (error) {
      await this.firebase.auth.currentUser?.delete().catch(() => undefined);
      throw new Error(errorMessage(error, generic));
    }
  }

  async leaveTour(): Promise<{ ok: true }> {
    const user = this.firebase.auth.currentUser;
    if (!user || !user.isAnonymous) return { ok: true };
    const snapshot = await get(ref(this.firebase.db, `temporarySessions/${user.uid}`));
    const session = snapshot.val() as TemporarySession | null;
    if (session) {
      await remove(ref(this.firebase.db, `tourParticipants/${session.tourId}/${user.uid}`)).catch(() => undefined);
      await runTransaction(ref(this.firebase.db, `tours/${session.tourId}/participantCount`), (count: number | null) => Math.max(0, (count || 0) - 1)).catch(() => undefined);
      await remove(ref(this.firebase.db, `temporarySessions/${user.uid}`)).catch(() => undefined);
    }
    return { ok: true };
  }

  private async rotateCodeInternal(tour: Tour, actor: AppUser): Promise<JoinCodeResult> {
    const now = Date.now();
    let code = '';
    for (let attempt = 0; attempt < 20; attempt++) {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      const candidate = String(values[0] % 1_000_000).padStart(6, '0');
      if (!(await get(ref(this.firebase.db, `tourCodes/${candidate}`))).exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('No fue posible generar un código único. Intenta nuevamente.');
    const expiresAt = Math.max(now + 60_000, Math.min(now + CODE_TTL_MS, tour.endAt || now + CODE_TTL_MS));
    const previous = (await get(ref(this.firebase.db, `tourSecrets/${tour.id}`))).val() as TourSecret | null;
    const updates: Record<string, unknown> = {
      [`tourSecrets/${tour.id}`]: { code, expiresAt, rotatedAt: now, rotatedBy: actor.uid },
      [`tourCodes/${code}`]: { tourId: tour.id, expiresAt, active: true, tourEndAt: tour.endAt },
      [`tours/${tour.id}/joinExpiresAt`]: expiresAt,
      [`tours/${tour.id}/lastCodeRotatedAt`]: now,
      [`tours/${tour.id}/allowJoin`]: true,
      [`tours/${tour.id}/updatedAt`]: now
    };
    if (previous?.code && previous.code !== code) {
      updates[`tourCodes/${previous.code}/active`] = false;
      updates[`tourCodes/${previous.code}/expiresAt`] = 0;
    }
    await update(ref(this.firebase.db), updates);
    await this.writeAudit(actor, 'join_code_rotated', 'tour', tour.id, 'Código temporal rotado; el anterior quedó invalidado.');
    return { code, expiresAt };
  }

  private async requireGuide(uid: string): Promise<AppUser> {
    const guideSnapshot = await get(ref(this.firebase.db, `users/${uid}`));
    const guide = guideSnapshot.exists() ? ({ ...guideSnapshot.val(), uid } as AppUser) : null;
    if (!guide || !guide.active || guide.role !== 'guide') throw new Error('El usuario seleccionado no es un guía activo.');
    return guide;
  }

  private async requireRole(roles: UserRole[]): Promise<AppUser> {
    const uid = this.firebase.auth.currentUser?.uid;
    if (!uid) throw new Error('Debes iniciar sesión.');
    const snapshot = await get(ref(this.firebase.db, `users/${uid}`));
    const user = snapshot.exists() ? ({ ...snapshot.val(), uid } as AppUser) : null;
    if (!user || !user.active || !roles.includes(user.role)) throw new Error('Tu rol no permite realizar esta operación.');
    return user;
  }

  private async writeAssignment(uid: string, tourId: string, role: 'guide' | 'staff', active: boolean): Promise<void> {
    const uidActor = this.firebase.auth.currentUser?.uid || '';
    const now = Date.now();
    await update(ref(this.firebase.db), {
      [`assignmentsByUser/${uid}/${tourId}`]: active ? { tourId, role, active: true, assignedAt: now } : null,
      [`tourAssignments/${tourId}/${uid}`]: active ? { tourId, uid, role, active: true, assignedAt: now, assignedBy: uidActor } : null
    });
  }

  private async writeAudit(actor: AppUser, action: string, targetType: string, targetId: string, detail: string): Promise<void> {
    const logRef = push(ref(this.firebase.db, 'auditLogs'));
    const log: AuditLog = { id: logRef.key || crypto.randomUUID(), actorUid: actor.uid, actorName: actor.displayName, action, targetType, targetId, detail: detail.slice(0, 240), createdAt: Date.now() };
    await set(logRef, log).catch(() => undefined);
  }

  private mapTour(tourId: string, snapshot: DataSnapshot): Tour | null {
    return snapshot.exists() ? ({ ...(snapshot.val() as Omit<Tour, 'id'>), id: tourId }) : null;
  }

  private mapTours(snapshot: DataSnapshot): Tour[] {
    const value = snapshot.val() as Record<string, Omit<Tour, 'id'>> | null;
    return value ? Object.entries(value).map(([id, tour]) => ({ ...tour, id })) : [];
  }
}
