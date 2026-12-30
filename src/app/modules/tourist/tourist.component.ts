import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import {
  ActiveSosState
} from '../../core/services/alert.service';
import { AlertService } from '../../core/services/alert.service';
import { ConnectivityService } from '../../core/services/connectivity.service';
import { IdbService } from '../../core/offline/idb.service';
import { ToastService } from '../../core/services/toast.service';
import { TourService } from '../../core/services/tour.service';
import {
  GuideLocation,
  MarkerData,
  SosAlert,
  TemporarySession,
  Tour
} from '../../core/models/domain.models';
import {
  digitsOnly,
  formatClock,
  googleMapsDirectionsUrl,
  locationStateLabel,
  SOS_STATUS_LABEL,
  timeAgo,
  whatsappUrl
} from '../../shared/utilities/domain-utils';

@Component({
  selector: 'app-tourist',
  standalone: false,
  templateUrl: './tourist.component.html',
  styleUrls: ['./tourist.component.css']
})
export class TouristComponent implements OnInit, OnDestroy {
  session!: TemporarySession;
  tour: Tour | null = null;
  location: GuideLocation | null = null;
  loading = true;
  now = Date.now();
  online = true;
  staleAfter = environment.locationStaleAfterMs;
  markers: MarkerData[] = [];
  activeSos: ActiveSosState | null = null;
  ownAlert: SosAlert | null = null;
  sosModalOpen = false;
  sosMessage = '';
  sosSubmitting = false;
  chatOpen = false;
  leaveOpen = false;
  leaving = false;
  resolvedDismissed = false;
  error = '';
  private readonly subscriptions = new Subscription();
  private alertSubscription?: Subscription;
  private watchedAlertId: string | null = null;
  private readonly clock = window.setInterval(() => (this.now = Date.now()), 5000);

  constructor(
    readonly auth: AuthService,
    private readonly tours: TourService,
    private readonly alerts: AlertService,
    private readonly idb: IdbService,
    private readonly connectivity: ConnectivityService,
    private readonly toast: ToastService,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    const session = this.auth.session;
    if (!session) {
      void this.router.navigate(['/acceder']);
      return;
    }
    this.session = session;
    this.subscriptions.add(this.connectivity.online$.subscribe((online) => (this.online = online)));
    this.subscriptions.add(
      this.alerts.activeSos$.subscribe((state) => {
        this.zone.run(() => {
          this.activeSos = state;
          if (state?.delivery !== 'delivered') this.resolvedDismissed = false;
          this.watchSosIfDelivered(state);
        });
      })
    );
    void this.hydrateFromCache();
    this.subscriptions.add(
      this.tours.watchTour(this.session.tourId).subscribe({
        next: (tour) => {
          this.tour = tour;
          this.loading = false;
          this.rebuildMarkers();
          void this.persistSnapshot();
        },
        error: () => {
          this.loading = false;
          this.error = 'No pudimos actualizar la información del recorrido. Mostrando los últimos datos guardados.';
        }
      })
    );
    this.subscriptions.add(
      this.tours.watchGuideLocation(this.session.tourId).subscribe({
        next: (location) => {
          this.location = location;
          this.rebuildMarkers();
          void this.persistSnapshot();
        },
        error: () => undefined
      })
    );
  }

  get locationStatus(): ReturnType<typeof locationStateLabel> {
    return locationStateLabel(this.location, this.now, this.staleAfter);
  }

  get locationTone(): string {
    return this.locationStatus === 'fresh' ? 'success' : this.locationStatus === 'paused' ? 'warning' : this.locationStatus === 'waiting' ? 'neutral' : 'danger';
  }

  get locationLabel(): string {
    switch (this.locationStatus) {
      case 'fresh':
        return 'Guía en vivo';
      case 'paused':
        return 'Transmisión en pausa';
      case 'offline':
        return 'Guía sin conexión';
      case 'stale':
        return 'Ubicación desactualizada';
      default:
        return 'Esperando señal del guía';
    }
  }

  get fadedMap(): boolean {
    return this.locationStatus !== 'fresh';
  }

  get sosStatusLabel(): string {
    if (!this.activeSos) return '';
    if (this.ownAlert && this.ownAlert.id === this.activeSos.id) return SOS_STATUS_LABEL[this.ownAlert.status];
    if (this.activeSos.delivery === 'queued') return 'Pendiente de envío';
    if (this.activeSos.delivery === 'syncing') return 'Enviando…';
    if (this.activeSos.delivery === 'failed') return 'No enviado';
    return 'Recibida por seguridad';
  }

  get sosTone(): string {
    if (this.ownAlert && this.ownAlert.id === this.activeSos?.id) {
      return this.ownAlert.status === 'resolved' ? 'success' : this.ownAlert.status === 'cancelled' ? 'neutral' : 'danger';
    }
    return this.activeSos?.delivery === 'failed' ? 'danger' : this.activeSos?.delivery === 'delivered' ? 'success' : 'warning';
  }

  get showSosBanner(): boolean {
    return !!this.activeSos && !(this.ownAlert?.status === 'resolved' && this.resolvedDismissed);
  }

  get guideInitials(): string {
    return this.initials(this.tour?.guideName || 'Guía');
  }

  get guideDirectionsLink(): string | null {
    return this.location ? googleMapsDirectionsUrl(this.location.lat, this.location.lng) : null;
  }

  get meetingDirectionsLink(): string | null {
    return this.tour ? googleMapsDirectionsUrl(this.tour.meetingPoint.lat, this.tour.meetingPoint.lng) : null;
  }

  private async hydrateFromCache(): Promise<void> {
    try {
      const cached = await this.idb.getTourSnapshot(this.session.tourId);
      if (cached) {
        this.zone.run(() => {
          if (!this.tour) this.tour = cached.tour;
          if (!this.location && cached.guideLocation) this.location = cached.guideLocation;
          this.loading = false;
          this.rebuildMarkers();
        });
      }
    } catch {
      // IndexedDB puede estar deshabilitado en modos privados; la app sigue en línea.
    }
  }

  private async persistSnapshot(): Promise<void> {
    if (!this.tour) return;
    try {
      await this.idb.saveTourSnapshot({ tourId: this.session.tourId, savedAt: Date.now(), tour: this.tour, guideLocation: this.location });
    } catch {
      // La caché local es una optimización; no debe interrumpir la experiencia.
    }
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    if (this.tour) {
      markers.push({
        id: 'meeting',
        kind: 'meeting',
        lat: this.tour.meetingPoint.lat,
        lng: this.tour.meetingPoint.lng,
        label: 'Punto de encuentro',
        caption: this.tour.meetingPoint.label,
        directionsUrl: googleMapsDirectionsUrl(this.tour.meetingPoint.lat, this.tour.meetingPoint.lng)
      });
    }
    if (this.location) {
      markers.push({
        id: 'guide',
        kind: 'guide',
        lat: this.location.lat,
        lng: this.location.lng,
        label: `${this.tour?.guideName || 'Tu guía'} · ${this.locationLabel}`,
        caption: this.locationStatus === 'fresh' ? `Precisión ±${Math.round(this.location.accuracy)} m` : 'Última posición conocida',
        stale: this.locationStatus !== 'fresh',
        directionsUrl: googleMapsDirectionsUrl(this.location.lat, this.location.lng)
      });
    }
    this.markers = markers;
  }

  openSos(): void {
    this.sosMessage = '';
    this.sosModalOpen = true;
  }

  closeSos(): void {
    if (!this.sosSubmitting) this.sosModalOpen = false;
  }

  async confirmSos(): Promise<void> {
    if (this.sosSubmitting) return;
    this.sosSubmitting = true;
    try {
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      await this.alerts.submitSos(this.sosMessage);
    } catch (error) {
      this.toast.error('No pudimos registrar el SOS', error instanceof Error ? error.message : 'Intenta otra vez o llama al guía.');
    } finally {
      this.zone.run(() => (this.sosSubmitting = false));
    }
  }

  dismissResolved(): void {
    if (this.ownAlert?.status === 'resolved') this.resolvedDismissed = true;
  }

  private watchSosIfDelivered(state: ActiveSosState | null): void {
    if (!state || state.delivery !== 'delivered' || this.watchedAlertId === state.id) return;
    this.watchedAlertId = state.id;
    this.alertSubscription?.unsubscribe();
    this.alertSubscription = this.alerts.watchAlert(state.tourId, state.id).subscribe((alert) => {
      this.zone.run(() => {
        if (alert) this.ownAlert = alert;
      });
    });
  }

  openChat(): void {
    this.chatOpen = true;
  }

  async leave(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    try {
      if (this.online) await this.tours.leaveTour();
    } catch {
      // Sin red, olvidar el token local sigue siendo una salida segura del dispositivo.
    }
    await this.auth.logout();
    await this.router.navigate(['/acceder']);
  }

  blockOfflineWhatsApp(event: Event): void {
    if (!this.online) {
      event.preventDefault();
      this.toast.warning('WhatsApp necesita Internet', 'Puedes llamar al guía o al 123, que funcionan con cobertura de voz.');
    }
  }

  callLink(phone: string): string {
    return `tel:${digitsOnly(phone)}`;
  }

  whatsappLink(): string {
    const number = this.tour?.whatsappNumber || this.tour?.guidePhone || '';
    return whatsappUrl(number, `Hola, estoy en el recorrido «${this.tour?.name || 'VivaGo'}». Necesito apoyo.`);
  }

  formatTime(timestamp: number | null | undefined): string {
    return formatClock(timestamp);
  }

  ago(timestamp: number | null | undefined): string {
    return timeAgo(timestamp, this.now);
  }

  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }

  ngOnDestroy(): void {
    window.clearInterval(this.clock);
    this.subscriptions.unsubscribe();
    this.alertSubscription?.unsubscribe();
  }
}
