import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { onDisconnect, ref, serverTimestamp, set, Unsubscribe } from 'firebase/database';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import { GuideLocation, PresenceStatus } from '../models/domain.models';
import { FirebaseService } from '../firebase/firebase.service';
import { ConnectivityService } from './connectivity.service';
import { haversineMeters } from '../../shared/utilities/domain-utils';

export type GpsUiStatus = 'idle' | 'requesting' | 'live' | 'paused' | 'offline' | 'permission-denied' | 'unavailable' | 'no-signal';

export interface GpsState {
  status: GpsUiStatus;
  tourId: string | null;
  lastLocation: GuideLocation | null;
  error: string | null;
  accuracy: number | null;
}

@Injectable({ providedIn: 'root' })
export class GpsService implements OnDestroy {
  private readonly stateSubject = new BehaviorSubject<GpsState>({
    status: 'idle',
    tourId: null,
    lastLocation: null,
    error: null,
    accuracy: null
  });
  readonly state$: Observable<GpsState> = this.stateSubject.asObservable();
  private watchId: number | null = null;
  private tourId: string | null = null;
  private guideId: string | null = null;
  private paused = false;
  private latestPosition: GeolocationPosition | null = null;
  private lastPublishedAt = 0;
  private lastPublishedPoint: { lat: number; lng: number } | null = null;
  private lastGeoAt = 0;
  private heartbeatTimer?: number;
  private connectivitySub?: Subscription;
  private disconnectHandle: ReturnType<typeof onDisconnect> | null = null;

  constructor(
    private readonly firebase: FirebaseService,
    private readonly connectivity: ConnectivityService,
    private readonly zone: NgZone
  ) {}

  get state(): GpsState {
    return this.stateSubject.value;
  }

  start(tourId: string, guideId: string): void {
    if (this.watchId !== null) this.stop(false);
    this.tourId = tourId;
    this.guideId = guideId;
    this.paused = false;
    this.latestPosition = null;
    this.lastPublishedAt = 0;
    this.lastPublishedPoint = null;
    this.lastGeoAt = 0;
    this.update({ status: 'requesting', tourId, lastLocation: null, error: null, accuracy: null });

    if (!('geolocation' in navigator)) {
      this.update({ status: 'unavailable', error: 'Este dispositivo o navegador no ofrece geolocalización.' });
      return;
    }

    this.connectivitySub = this.connectivity.online$.subscribe((online) => this.handleConnectivity(online));
    this.watchId = navigator.geolocation.watchPosition(
      (position) => this.zone.run(() => this.handlePosition(position)),
      (error) => this.zone.run(() => this.handleGeoError(error)),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 }
    );
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = window.setInterval(() => this.zone.run(() => this.heartbeat()), 10000);
  }

  pause(): void {
    if (!this.tourId || !this.guideId || this.state.status === 'idle') return;
    this.paused = true;
    this.update({ status: this.connectivity.online ? 'paused' : 'offline', error: null });
    if (this.latestPosition) this.publish(this.tourId, this.guideId, this.latestPosition, this.connectivity.online ? 'paused' : 'offline');
  }

  resume(): void {
    if (!this.tourId || !this.guideId) return;
    if (!this.connectivity.online) {
      this.paused = false;
      this.update({ status: 'offline', error: 'Sin Internet. Las posiciones se enviarán al recuperar la conexión.' });
      return;
    }
    this.paused = false;
    const age = this.latestPosition ? Date.now() - this.latestPosition.timestamp : Number.POSITIVE_INFINITY;
    if (this.latestPosition && age < 120000) {
      this.handlePosition(this.latestPosition);
      return;
    }
    this.update({ status: 'requesting', error: null });
    navigator.geolocation.getCurrentPosition(
      (position) => this.zone.run(() => this.handlePosition(position)),
      (error) => this.zone.run(() => this.handleGeoError(error)),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }

  stop(markOffline = true): void {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.heartbeatTimer) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    this.connectivitySub?.unsubscribe();
    this.connectivitySub = undefined;
    const activeTour = this.tourId;
    const activeGuide = this.guideId;
    if (markOffline && activeTour && activeGuide && this.latestPosition && this.connectivity.online) {
      const payload = this.buildPayload(activeGuide, this.latestPosition, 'offline', 'offline');
      void set(ref(this.firebase.db, `guideLocations/${activeTour}`), payload).catch(() => undefined);
    }
    if (this.disconnectHandle) {
      void this.disconnectHandle.cancel().catch(() => undefined);
      this.disconnectHandle = null;
    }
    this.tourId = null;
    this.guideId = null;
    this.latestPosition = null;
    this.paused = false;
    this.update({ status: 'idle', tourId: null, lastLocation: null, error: null, accuracy: null });
  }

  private handlePosition(position: GeolocationPosition): void {
    if (!this.tourId || !this.guideId) return;
    this.latestPosition = position;
    const state = this.state;
    const observedAt = Date.now();
    this.lastGeoAt = observedAt;
    const lastLocation: GuideLocation = {
      guideId: this.guideId,
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
      speed: Number.isFinite(position.coords.speed) ? position.coords.speed : null,
      capturedAt: observedAt,
      updatedAt: Date.now(),
      lastSeenAt: Date.now(),
      status: this.paused ? 'paused' : this.connectivity.online ? 'live' : 'offline',
      connection: this.connectivity.online ? 'online' : 'offline'
    };
    this.update({ status: this.paused ? 'paused' : this.connectivity.online ? 'live' : 'offline', lastLocation, error: null, accuracy: lastLocation.accuracy });
    if (this.paused) return;
    const now = Date.now();
    const moved = this.lastPublishedPoint ? haversineMeters(this.lastPublishedPoint, lastLocation) : Number.POSITIVE_INFINITY;
    const elapsed = now - this.lastPublishedAt;
    if (elapsed < environment.gpsMinIntervalMs || (moved < 2.5 && elapsed < 15000 && state.status === 'live' && this.connectivity.online)) return;
    this.publish(this.tourId, this.guideId, position, this.connectivity.online ? 'live' : 'offline');
  }

  private publish(tourId: string, guideId: string, position: GeolocationPosition, status: PresenceStatus): void {
    this.lastPublishedAt = Date.now();
    this.lastPublishedPoint = { lat: position.coords.latitude, lng: position.coords.longitude };
    const connection = status === 'offline' ? 'offline' : 'online';
    const payload = this.buildPayload(guideId, position, status, connection);
    const locationRef = ref(this.firebase.db, `guideLocations/${tourId}`);
    void set(locationRef, payload).catch((error) => {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: string }).code) : '';
      this.update({
        status: this.connectivity.online ? 'no-signal' : 'offline',
        error: code.includes('PERMISSION_DENIED')
          ? 'El servidor rechazó la ubicación. Verifica que el recorrido siga activo y que tu usuario sea el guía asignado.'
          : 'No se pudo confirmar el envío de ubicación. Revisa la conexión.'
      });
    });
    if (this.connectivity.online) {
      const handle = onDisconnect(locationRef);
      this.disconnectHandle = handle;
      void handle.set({ ...payload, status: 'offline', connection: 'offline' }).catch(() => undefined);
    }
  }

  private buildPayload(
    guideId: string,
    position: GeolocationPosition,
    status: PresenceStatus,
    connection: 'online' | 'offline'
  ): Record<string, unknown> {
    return {
      guideId,
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
      speed: Number.isFinite(position.coords.speed) ? position.coords.speed : null,
      capturedAt: this.lastGeoAt || Date.now(),
      updatedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      status,
      connection
    };
  }

  private handleConnectivity(online: boolean): void {
    if (!this.tourId || !this.guideId) return;
    if (!online) {
      this.update({ status: 'offline', error: 'Sin Internet. La última posición se reintentará al reconectar.' });
      if (this.latestPosition) this.publish(this.tourId, this.guideId, this.latestPosition, 'offline');
      return;
    }
    if (this.latestPosition) {
      this.publish(this.tourId, this.guideId, this.latestPosition, this.paused ? 'paused' : 'live');
      this.update({ status: this.paused ? 'paused' : 'live', error: null });
    } else {
      this.update({ status: 'requesting', error: null });
    }
  }

  private heartbeat(): void {
    if (!this.tourId || !this.guideId || !this.latestPosition || this.paused || !this.connectivity.online) return;
    if (Date.now() - this.lastGeoAt > 35000) {
      this.update({ status: 'no-signal', error: 'El GPS dejó de responder. Mantén la ubicación activa y busca una zona abierta.' });
      return;
    }
    this.lastPublishedAt = Date.now();
    this.publish(this.tourId, this.guideId, this.latestPosition, 'live');
  }

  private handleGeoError(error: GeolocationPositionError): void {
    if (error.code === error.PERMISSION_DENIED) {
      this.update({ status: 'permission-denied', error: 'Activa el permiso de ubicación precisa para este sitio en tu navegador.' });
      return;
    }
    this.update({
      status: this.connectivity.online ? 'no-signal' : 'offline',
      error: error.code === error.TIMEOUT ? 'El GPS está tardando en responder. Seguimos buscando señal.' : 'Señal GPS no disponible en este momento.'
    });
  }

  private update(patch: Partial<GpsState>): void {
    this.stateSubject.next({ ...this.stateSubject.value, ...patch });
  }

  ngOnDestroy(): void {
    this.stop(true);
  }
}
