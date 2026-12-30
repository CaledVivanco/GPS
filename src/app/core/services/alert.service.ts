import { Injectable, NgZone, OnDestroy } from '@angular/core';
import {
  DataSnapshot,
  equalTo,
  get,
  onValue,
  orderByChild,
  query,
  ref,
  runTransaction,
  serverTimestamp,
  set
} from 'firebase/database';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AlertActionRequest,
  AlertIndexEntry,
  AppUser,
  PendingSosRecord,
  SosAlert,
  SosNewPayload,
  SosStatus,
  Tour
} from '../models/domain.models';
import { FirebaseService } from '../firebase/firebase.service';
import { AuthService } from '../auth/auth.service';
import { ConnectivityService } from './connectivity.service';
import { IdbService } from '../offline/idb.service';
import { OutboxSendResult, OutboxSyncSummary, SosOutbox } from '../offline/sos-outbox';
import { errorMessage, newLocalId, safeText } from '../../shared/utilities/domain-utils';

export interface ActiveSosState {
  id: string;
  tourId: string;
  createdAt: number;
  delivery: 'idle' | 'syncing' | 'queued' | 'delivered' | 'failed';
  hasLocation: boolean;
  detail: string;
}

export interface SubmitSosResult {
  id: string;
  delivery: ActiveSosState['delivery'];
  hasLocation: boolean;
}

@Injectable({ providedIn: 'root' })
export class AlertService implements OnDestroy {
  private readonly outbox: SosOutbox;
  private readonly activeSubject = new BehaviorSubject<ActiveSosState | null>(null);
  readonly activeSos$: Observable<ActiveSosState | null> = this.activeSubject.asObservable();
  private readonly syncSubject = new BehaviorSubject<OutboxSyncSummary | null>(null);
  readonly lastSync$: Observable<OutboxSyncSummary | null> = this.syncSubject.asObservable();
  private syncInFlight?: Promise<OutboxSyncSummary>;
  private readonly connectivitySub: Subscription;
  private readonly authSub: Subscription;
  private timer?: number;

  constructor(
    private readonly firebase: FirebaseService,
    private readonly connectivity: ConnectivityService,
    private readonly auth: AuthService,
    private readonly idb: IdbService,
    private readonly zone: NgZone
  ) {
    this.outbox = new SosOutbox(idb);
    this.connectivitySub = this.connectivity.online$.subscribe((online) => {
      if (online) void this.syncPending();
    });
    this.authSub = this.auth.state$.subscribe((state) => {
      if (state.ready && state.session && state.session.expiresAt > Date.now()) void this.syncPending();
    });
    this.timer = window.setInterval(() => {
      if (this.connectivity.online && this.auth.session) void this.syncPending();
    }, 15000);
    void this.restoreActiveState();
  }

  watchTourAlerts(tourId: string): Observable<SosAlert[]> {
    const alertsQuery = query(ref(this.firebase.db, `sosAlerts/${tourId}`), orderByChild('createdAt'));
    return new Observable<SosAlert[]>((subscriber) => {
      const unsubscribe = onValue(
        alertsQuery,
        (snapshot) => {
          const value = snapshot.val() as Record<string, Omit<SosAlert, 'id' | 'tourId'>> | null;
          const alerts = value
            ? Object.entries(value)
                .map(([id, alert]) => ({ ...alert, id, tourId }))
                .sort((a, b) => b.createdAt - a.createdAt)
            : [];
          this.zone.run(() => subscriber.next(alerts));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchAlertIndex(status?: SosStatus): Observable<AlertIndexEntry[]> {
    return new Observable<AlertIndexEntry[]>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, 'sosAlerts'),
        (snapshot) => {
          const raw = snapshot.val() as Record<string, Record<string, SosAlert>> | null;
          const alerts: AlertIndexEntry[] = [];
          for (const [tourId, group] of Object.entries(raw || {})) {
            for (const [alertId, alert] of Object.entries(group || {})) {
              if (status && alert.status !== status) continue;
              alerts.push({
                alertId, tourId, tourName: tourId, touristName: alert.touristName || 'Turista', status: alert.status,
                createdAt: Number(alert.createdAt) || 0, receivedAt: Number(alert.receivedAt) || Number(alert.createdAt) || 0,
                assignedTo: alert.assignedTo || null, assignedName: alert.assignedName || null,
                hasLocation: alert.hasLocation === true, lat: alert.lat ?? null, lng: alert.lng ?? null, accuracy: alert.accuracy ?? null
              });
            }
          }
          alerts.sort((a, b) => b.receivedAt - a.receivedAt);
          this.zone.run(() => subscriber.next(alerts));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  watchAlert(tourId: string, alertId: string): Observable<SosAlert | null> {
    return new Observable<SosAlert | null>((subscriber) => {
      const unsubscribe = onValue(
        ref(this.firebase.db, `sosAlerts/${tourId}/${alertId}`),
        (snapshot) => {
          const alert = snapshot.exists() ? ({ ...snapshot.val(), id: alertId, tourId } as SosAlert) : null;
          if (alert) void this.idb.putOwnAlert(alert);
          this.zone.run(() => subscriber.next(alert));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  async getAlert(tourId: string, alertId: string): Promise<SosAlert | null> {
    const snapshot = await get(ref(this.firebase.db, `sosAlerts/${tourId}/${alertId}`));
    return snapshot.exists() ? ({ ...snapshot.val(), id: alertId, tourId } as SosAlert) : null;
  }

  async submitSos(message = ''): Promise<SubmitSosResult> {
    const session = this.auth.session;
    if (!session || session.revoked || session.expiresAt <= Date.now()) {
      throw new Error('Tu sesión temporal ya no está activa. Vuelve a vincularte al recorrido.');
    }
    const location = await this.captureEmergencyLocation();
    const now = Date.now();
    const id = newLocalId();
    const historyId = newLocalId();
    const safeMessage = safeText(message, 280);
    const payload: SosNewPayload = {
      id,
      tourId: session.tourId,
      sessionUid: session.uid,
      touristName: safeText(session.displayName, 60) || 'Turista',
      hasLocation: !!location,
      lat: location?.coords.latitude ?? null,
      lng: location?.coords.longitude ?? null,
      accuracy: location?.coords.accuracy ?? null,
      message: safeMessage,
      createdAt: now,
      receivedAt: serverTimestamp() as unknown as number,
      status: 'pending',
      assignedTo: null,
      assignedName: null,
      updatedAt: serverTimestamp() as unknown as number,
      history: {
        [historyId]: {
          id: historyId,
          status: 'created',
          actorUid: session.uid,
          actorName: safeText(session.displayName, 60) || 'Turista',
          note: location ? 'SOS activado con ubicación del dispositivo.' : 'SOS activado sin ubicación disponible.',
          at: now
        }
      }
    };
    const record: PendingSosRecord = { id, tourId: session.tourId, createdAt: now, payload, attempts: 0 };
    this.zone.run(() =>
      this.activeSubject.next({
        id,
        tourId: session.tourId,
        createdAt: now,
        delivery: this.connectivity.online ? 'syncing' : 'queued',
        hasLocation: !!location,
        detail: this.connectivity.online
          ? 'Guardado en tu teléfono. Enviando a seguridad…'
          : 'Guardado en tu teléfono. Se enviará automáticamente cuando vuelva Internet.'
      })
    );
    await this.outbox.enqueue(record);
    if (this.connectivity.online) await this.syncPending();
    else await this.refreshActiveState();
    const active = this.activeSubject.value;
    return { id, delivery: active?.delivery ?? 'queued', hasLocation: !!location };
  }

  async syncPending(): Promise<OutboxSyncSummary> {
    if (this.syncInFlight) return this.syncInFlight;
    const session = this.auth.session;
    if (!session || !this.connectivity.online) {
      return { attempted: 0, delivered: 0, pending: (await this.outbox.list()).length, rejected: 0 };
    }
    this.syncInFlight = this.outbox
      .sync(true, (record) => {
        if (record.tourId !== session.tourId || record.payload.sessionUid !== session.uid) return Promise.resolve('retry');
        return this.sendIfAbsent(record);
      })
      .then(async (summary) => {
        this.zone.run(() => this.syncSubject.next(summary));
        await this.refreshActiveState();
        return summary;
      })
      .finally(() => {
        this.syncInFlight = undefined;
      });
    return this.syncInFlight;
  }

  async updateAlertStatus(request: AlertActionRequest): Promise<{ status: SosStatus }> {
    const actor = this.auth.user;
    if (!actor) throw new Error('Debes iniciar sesión con un perfil operativo.');
    try {
      const alertRef = ref(this.firebase.db, `sosAlerts/${request.tourId}/${request.alertId}`);
      const [snapshot, tourSnapshot] = await Promise.all([get(alertRef), get(ref(this.firebase.db, `tours/${request.tourId}`))]);
      const initial = snapshot.val() as SosAlert | null;
      const tour = tourSnapshot.val() as Tour | null;
      if (!initial || !tour) throw new Error('La alerta ya no existe.');
      const authorized = actor.role === 'admin' || (actor.role === 'staff' && tour.staffIds?.[actor.uid]) || (actor.role === 'guide' && tour.guideId === actor.uid);
      if (!authorized) throw new Error('No tienes autorización sobre este recorrido.');
      let assignee: AppUser | null = null;
      if (request.action === 'assign') {
        if (actor.role !== 'admin') throw new Error('Solo administración puede asignar responsables.');
        if (!request.assigneeUid) throw new Error('Selecciona un responsable.');
        const userSnapshot = await get(ref(this.firebase.db, `users/${request.assigneeUid}`));
        assignee = userSnapshot.exists() ? ({ ...userSnapshot.val(), uid: request.assigneeUid } as AppUser) : null;
        const allowed = assignee && assignee.active && (assignee.role === 'admin' || (assignee.role === 'staff' && tour.staffIds?.[assignee.uid]) || (assignee.role === 'guide' && tour.guideId === assignee.uid));
        if (!allowed) throw new Error('El responsable no está activo o no pertenece a este recorrido.');
      }
      const note = (request.note || '').trim();
      if ((request.action === 'resolve' || request.action === 'cancel') && note.length < 3) throw new Error('Escribe una nota breve para cerrar la alerta.');
      const now = Date.now();
      const eventId = crypto.randomUUID();
      let conflict = '';
      let resultStatus: SosStatus = initial.status;
      const transaction = await runTransaction(alertRef, (latest: SosAlert | null) => {
        if (!latest) {
          conflict = 'La alerta ya no existe.';
          return undefined;
        }
        if (['resolved', 'cancelled'].includes(latest.status)) {
          conflict = 'La alerta ya fue cerrada.';
          return latest;
        }
        let nextStatus: SosStatus = latest.status;
        let assignedTo = latest.assignedTo || null;
        let assignedName = latest.assignedName || null;
        let resolutionNote = latest.resolutionNote;
        if (request.action === 'acknowledge') {
          if (!['pending', 'received'].includes(latest.status)) {
            conflict = 'La alerta ya fue tomada o cerrada.';
            return latest;
          }
          nextStatus = 'received';
        } else if (request.action === 'attend') {
          if (actor.role === 'guide') {
            conflict = 'El personal de seguridad o administración debe asumir la atención.';
            return latest;
          }
          if (!['pending', 'received'].includes(latest.status)) {
            conflict = 'La alerta ya fue tomada o cerrada.';
            return latest;
          }
          if (latest.assignedTo && latest.assignedTo !== actor.uid) {
            conflict = `Otra persona ya tomó esta alerta (${latest.assignedName || 'otro operador'}).`;
            return latest;
          }
          nextStatus = 'attending';
          assignedTo = actor.uid;
          assignedName = actor.displayName;
        } else if (request.action === 'assign' && assignee) {
          if (!['pending', 'received', 'attending'].includes(latest.status)) {
            conflict = 'La alerta ya fue cerrada.';
            return latest;
          }
          nextStatus = 'attending';
          assignedTo = assignee.uid;
          assignedName = assignee.displayName;
        } else if (request.action === 'resolve') {
          if (!['received', 'attending'].includes(latest.status)) {
            conflict = 'La alerta debe ser asumida antes de resolverla.';
            return latest;
          }
          if (actor.role === 'guide' || (actor.role === 'staff' && latest.assignedTo !== actor.uid)) {
            conflict = 'Solo el responsable asignado o administración puede resolver esta alerta.';
            return latest;
          }
          nextStatus = 'resolved';
          resolutionNote = note;
          assignedTo = latest.assignedTo || actor.uid;
          assignedName = latest.assignedName || actor.displayName;
        } else if (request.action === 'cancel') {
          if (actor.role !== 'admin') {
            conflict = 'Solo administración puede cancelar una alerta.';
            return latest;
          }
          nextStatus = 'cancelled';
          resolutionNote = note;
        }
        resultStatus = nextStatus;
        const history = latest.history || {};
        history[eventId] = {
          id: eventId, status: nextStatus, actorUid: actor.uid, actorName: actor.displayName,
          note: note || (request.action === 'attend' ? 'Emergencia asumida.' : request.action === 'assign' ? `Asignada a ${assignedName}.` : request.action === 'acknowledge' ? 'Recepción confirmada.' : 'Estado actualizado.'),
          at: now
        };
        const updated: SosAlert = { ...latest, status: nextStatus, assignedTo, assignedName, updatedAt: now, history };
        if (resolutionNote) updated.resolutionNote = resolutionNote;
        else delete updated.resolutionNote;
        return updated;
      });
      if (!transaction.committed || conflict) throw new Error(conflict || 'Otra persona actualizó la alerta. Actualiza e intenta nuevamente.');
      return { status: resultStatus };
    } catch (error) {
      throw new Error(errorMessage(error, 'No se pudo actualizar la alerta. Otra persona pudo haberla tomado.'));
    }
  }

  private async sendIfAbsent(record: PendingSosRecord): Promise<OutboxSendResult> {
    if (!this.connectivity.online) return 'retry';
    const alertRef = ref(this.firebase.db, `sosAlerts/${record.tourId}/${record.id}`);
    try {
      await this.withTimeout(set(alertRef, record.payload), 7000);
      return 'delivered';
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      if (code.includes('PERMISSION_DENIED')) {
        try {
          const existing = await get(alertRef);
          if (existing.exists()) return 'delivered';
        } catch {
          return 'retry';
        }
        return 'rejected';
      }
      record.lastError = errorMessage(error, 'network');
      return 'retry';
    }
  }

  private async refreshActiveState(): Promise<void> {
    const pending = await this.outbox.list();
    const active = this.activeSubject.value;
    let target = active;
    if (!target && pending.length) {
      target = { id: pending[0].id, tourId: pending[0].tourId, createdAt: pending[0].createdAt, delivery: 'queued', hasLocation: !!pending[0].payload.hasLocation, detail: '' };
    }
    if (!target) return;
    const stillPending = pending.some((item) => item.id === target?.id);
    if (stillPending) {
      this.zone.run(() =>
        this.activeSubject.next({
          ...target!,
          delivery: this.connectivity.online ? 'syncing' : 'queued',
          detail: this.connectivity.online
            ? 'Aún no hemos recibido confirmación del servidor. Reintentando…'
            : 'Pendiente de envío. Mantén la aplicación abierta y recupera la conexión.'
        })
      );
      return;
    }
    let exists = false;
    if (this.connectivity.online) {
      try {
        exists = !!(await this.withTimeout(get(ref(this.firebase.db, `sosAlerts/${target.tourId}/${target.id}`)), 5000)).exists();
      } catch {
        exists = false;
      }
    }
    this.zone.run(() =>
      this.activeSubject.next({
        ...target!,
        delivery: exists ? 'delivered' : 'failed',
        detail: exists
          ? 'Alerta recibida por el equipo de seguridad.'
          : 'No pudimos enviarla: tu sesión de acceso venció. Llama al guía o a emergencias.'
      })
    );
  }

  private async restoreActiveState(): Promise<void> {
    const pending = await this.outbox.list();
    if (pending.length) {
      const first = pending[0];
      this.zone.run(() =>
        this.activeSubject.next({
          id: first.id,
          tourId: first.tourId,
          createdAt: first.createdAt,
          delivery: 'queued',
          hasLocation: !!first.payload.hasLocation,
          detail: 'Tienes un SOS pendiente de sincronización.'
        })
      );
    }
  }

  private captureEmergencyLocation(): Promise<GeolocationPosition | null> {
    if (!('geolocation' in navigator)) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (position: GeolocationPosition | null) => {
        if (settled) return;
        settled = true;
        resolve(position);
      };
      const guard = window.setTimeout(() => finish(null), 4500);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          window.clearTimeout(guard);
          finish(position);
        },
        () => {
          window.clearTimeout(guard);
          finish(null);
        },
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 15000 }
      );
    });
  }

  private withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('network-timeout')), milliseconds);
      promise.then(
        (value) => {
          window.clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          window.clearTimeout(timer);
          reject(error);
        }
      );
    });
  }

  ngOnDestroy(): void {
    this.connectivitySub.unsubscribe();
    this.authSub.unsubscribe();
    if (this.timer) window.clearInterval(this.timer);
  }
}
