import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AppUser, GuideLocation, MarkerData, SosAlert, Tour, TourParticipant, TourSecret } from '../../core/models/domain.models';
import { environment } from '../../../environments/environment';
import { AlertService } from '../../core/services/alert.service';
import { ConnectivityService } from '../../core/services/connectivity.service';
import { GpsService, GpsState, GpsUiStatus } from '../../core/services/gps.service';
import { ToastService } from '../../core/services/toast.service';
import { TourService } from '../../core/services/tour.service';
import { SOS_STATUS_LABEL, formatClock, googleMapsDirectionsUrl, isLocationFresh, timeAgo } from '../../shared/utilities/domain-utils';

@Component({
  selector: 'app-guide',
  standalone: false,
  templateUrl: './guide.component.html',
  styleUrls: ['./guide.component.css']
})
export class GuideComponent implements OnInit, OnDestroy {
  readonly SOS_STATUS_LABEL = SOS_STATUS_LABEL;
  user!: AppUser;
  tours: Tour[] = [];
  selected: Tour | null = null;
  loading = true;
  online = true;
  now = Date.now();
  gps: GpsState = { status: 'idle', tourId: null, lastLocation: null, error: null, accuracy: null };
  serverLocation: GuideLocation | null = null;
  alerts: SosAlert[] = [];
  participants: TourParticipant[] = [];
  secret: TourSecret | null = null;
  markers: MarkerData[] = [];
  chatOpen = false;
  participantsOpen = false;
  meetingModalOpen = false;
  meetingLabel = '';
  meetingInstructions = '';
  savingMeeting = false;
  meetingError = '';
  rotatingCode = false;
  acknowledgingId: string | null = null;
  actionError = '';
  private readonly subscriptions = new Subscription();
  private selectionSub?: Subscription;
  private readonly timer = window.setInterval(() => (this.now = Date.now()), 1000);

  constructor(
    readonly auth: AuthService,
    private readonly toursService: TourService,
    readonly gpsService: GpsService,
    private readonly alertsService: AlertService,
    private readonly connectivity: ConnectivityService,
    private readonly toast: ToastService,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    const user = this.auth.user;
    if (!user) {
      void this.router.navigate(['/acceder']);
      return;
    }
    this.user = user;
    this.subscriptions.add(
      this.connectivity.online$.subscribe((online) => {
        this.online = online;
        this.rebuildMarkers();
      })
    );
    this.subscriptions.add(
      this.gpsService.state$.subscribe((state) => {
        this.gps = state;
        if (state.tourId === this.selected?.id) this.rebuildMarkers();
      })
    );
    this.subscriptions.add(
      this.toursService.watchAssignedTours(user.uid).subscribe({
        next: (tours) => {
          this.tours = tours;
          this.loading = false;
          if (!this.selected || !tours.some((tour) => tour.id === this.selected?.id)) {
            const preferred = tours.find((tour) => tour.status === 'active') || tours.find((tour) => tour.status === 'scheduled') || tours[0];
            if (preferred) this.selectTour(preferred.id);
            else this.selected = null;
          } else {
            this.selected = tours.find((tour) => tour.id === this.selected?.id) || this.selected;
            if (this.selected && this.selected.status !== 'active' && this.gpsService.state.tourId === this.selected.id) {
              this.gpsService.stop(true);
            }
            this.rebuildMarkers();
          }
        },
        error: () => {
          this.loading = false;
          this.toast.error('No pudimos cargar tus recorridos asignados.');
        }
      })
    );
  }

  get gpsTone(): string {
    if (this.gps.status === 'live') return 'live';
    if (['paused', 'offline', 'no-signal', 'requesting', 'idle'].includes(this.gps.status)) return 'wait';
    return 'error';
  }

  get gpsTitle(): string {
    const titles: Record<GpsUiStatus, string> = {
      idle: 'Transmisión detenida',
      requesting: 'Buscando señal GPS…',
      live: 'GPS activo',
      paused: 'Transmisión en pausa',
      offline: 'Sin conexión a Internet',
      'permission-denied': 'Permiso de ubicación requerido',
      unavailable: 'GPS no disponible',
      'no-signal': 'Señal GPS perdida'
    };
    return titles[this.gps.status];
  }

  get gpsCaption(): string {
    if (this.gps.error) return this.gps.error;
    switch (this.gps.status) {
      case 'live':
        return 'Tus turistas están viendo tu posición actualizada. Puedes guardar el teléfono, pero mantén esta pestaña activa.';
      case 'requesting':
        return 'Acepta el permiso de ubicación precisa cuando tu navegador lo solicite.';
      case 'paused':
        return 'Tu última posición conocida sigue visible como pausada. Reanuda cuando vuelvas a avanzar.';
      case 'offline':
        return 'Las posiciones se guardan localmente y se enviarán al recuperar Internet.';
      case 'idle':
        return this.selected?.status === 'active' ? 'Pulsa Iniciar GPS cuando estés listo para compartir tu ubicación con el grupo.' : 'La transmisión se habilita cuando administración inicia el recorrido.';
      default:
        return 'Revisa los permisos de ubicación y la señal del dispositivo.';
    }
  }

  get canStart(): boolean {
    return !!this.selected && this.selected.status === 'active' && ['idle', 'paused', 'offline', 'no-signal', 'permission-denied', 'unavailable'].includes(this.gps.status);
  }

  get transmittingThisTour(): boolean {
    return !!this.selected && this.gps.tourId === this.selected.id && this.gps.status !== 'idle';
  }

  get primaryControlLabel(): string {
    if (this.gps.status === 'requesting') return 'Buscando señal…';
    if (this.gps.status === 'live') return 'Pausar transmisión';
    if (this.gps.status === 'paused') return 'Reanudar transmisión';
    if (this.gps.status === 'offline') return this.transmittingThisTour ? 'Reanudar al volver Internet' : 'Iniciar cuando vuelva Internet';
    if (this.gps.status === 'permission-denied' || this.gps.status === 'no-signal' || this.gps.status === 'unavailable') return 'Reintentar GPS';
    return 'Iniciar transmisión GPS';
  }

  get primaryControlIcon(): string {
    if (this.gps.status === 'live') return 'pause';
    if (this.gps.status === 'paused') return 'play';
    if (['requesting'].includes(this.gps.status)) return 'loader-circle';
    return 'satellite';
  }

  get lastLocation(): GuideLocation | null {
    return this.gps.tourId === this.selected?.id ? this.gps.lastLocation || this.serverLocation : this.serverLocation;
  }

  get lastLocationFresh(): boolean {
    return isLocationFresh(this.serverLocation || this.gps.lastLocation, this.now, environment.locationStaleAfterMs);
  }

  get unresolvedAlerts(): SosAlert[] {
    return this.alerts.filter((alert) => !['resolved', 'cancelled'].includes(alert.status));
  }

  get codeExpired(): boolean {
    return !this.secret || this.secret.expiresAt <= this.now;
  }

  get codeRemaining(): string {
    if (!this.secret) return '—';
    const seconds = Math.max(0, Math.floor((this.secret.expiresAt - this.now) / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  selectTour(tourId: string): void {
    if (tourId === this.selected?.id) return;
    if (this.gps.tourId && this.gps.tourId !== tourId && this.gps.status !== 'idle') {
      this.toast.warning('Detén la transmisión actual', 'Primero pulsa Detener en el recorrido que estás transmitiendo.');
      return;
    }
    const tour = this.tours.find((item) => item.id === tourId);
    if (!tour) return;
    this.selected = tour;
    this.actionError = '';
    this.serverLocation = null;
    this.alerts = [];
    this.secret = null;
    this.participants = [];
    this.selectionSub?.unsubscribe();
    this.selectionSub = new Subscription();
    this.selectionSub.add(
      this.toursService.watchGuideLocation(tourId).subscribe({
        next: (location) => {
          this.serverLocation = location;
          this.rebuildMarkers();
        },
        error: () => undefined
      })
    );
    this.selectionSub.add(
      this.alertsService.watchTourAlerts(tourId).subscribe({
        next: (alerts) => {
          this.alerts = alerts;
          this.rebuildMarkers();
        },
        error: () => (this.alerts = [])
      })
    );
    this.selectionSub.add(
      this.toursService.watchTourParticipants(tourId).subscribe({
        next: (participants) => (this.participants = participants),
        error: () => (this.participants = [])
      })
    );
    if (tour.status === 'active') {
      this.selectionSub.add(this.toursService.watchTourSecret(tourId).subscribe((secret) => (this.secret = secret)));
    }
    this.rebuildMarkers();
  }

  controlGps(): void {
    if (!this.selected || !this.canStart) return;
    this.actionError = '';
    if (this.gps.status === 'live') {
      this.gpsService.pause();
    } else if (this.gps.status === 'paused') {
      this.gpsService.resume();
    } else {
      this.gpsService.start(this.selected.id, this.user.uid);
    }
  }

  stopGps(): void {
    this.gpsService.stop(true);
  }

  async rotateCode(): Promise<void> {
    if (!this.selected || this.rotatingCode) return;
    this.rotatingCode = true;
    try {
      await this.toursService.rotateTourJoinCode(this.selected.id);
      this.toast.success('Código actualizado', 'El código anterior dejó de funcionar.');
    } catch (error) {
      this.toast.error('No se pudo generar el código', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.rotatingCode = false;
    }
  }

  async copyCode(): Promise<void> {
    if (!this.secret) return;
    try {
      await navigator.clipboard.writeText(this.secret.code);
      this.toast.success('Código copiado', 'Compártelo únicamente con los turistas del grupo.');
    } catch {
      this.toast.info('Código del recorrido: ' + this.secret.code);
    }
  }

  async shareCode(): Promise<void> {
    if (!this.secret || !this.selected) return;
    const text = `Únete a «${this.selected.name}» en VivaGo GPS. Abre ${location.origin}/acceder e ingresa el código ${this.secret.code}. Vence en ${this.codeRemaining} min.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VivaGo GPS', text });
        return;
      } catch {
        return;
      }
    }
    await this.copyCode();
  }

  async acknowledge(alert: SosAlert): Promise<void> {
    if (this.acknowledgingId) return;
    this.acknowledgingId = alert.id;
    try {
      await this.alertsService.updateAlertStatus({ tourId: alert.tourId, alertId: alert.id, action: 'acknowledge', note: 'El guía confirmó que recibió la alerta.' });
      this.toast.success('Recepción confirmada', 'La central sabe que viste la alerta.');
    } catch (error) {
      this.toast.error('No se pudo confirmar', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.acknowledgingId = null;
    }
  }

  openMeetingModal(): void {
    if (!this.selected) return;
    this.meetingLabel = this.selected.meetingPoint.label || 'Ubicación actual del guía';
    this.meetingInstructions = this.selected.meetingPoint.instructions || 'Si te pierdes, abre este mapa y camina hasta el punto marcado por tu guía.';
    this.meetingError = '';
    this.meetingModalOpen = true;
  }

  async saveMeetingPoint(): Promise<void> {
    if (!this.selected || this.savingMeeting) return;
    this.savingMeeting = true;
    this.meetingError = '';
    try {
      let lat: number;
      let lng: number;
      const known = this.lastLocation;
      if (known && Date.now() - known.capturedAt < 45000) {
        lat = known.lat;
        lng = known.lng;
      } else {
        if (!('geolocation' in navigator)) throw new Error('Este dispositivo no permite obtener tu ubicación.');
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 10000, timeout: 18000 });
        });
        lat = position.coords.latitude;
        lng = position.coords.longitude;
      }
      await this.toursService.updateGuideMeetingPoint(this.selected.id, {
        lat, lng,
        label: this.meetingLabel,
        instructions: this.meetingInstructions
      });
      this.meetingModalOpen = false;
      this.toast.success('Punto de encuentro actualizado', 'Los turistas y administración ya ven la nueva ubicación en el mapa.');
    } catch (error) {
      this.meetingError = error instanceof Error && error.message
        ? error.message
        : 'No pudimos obtener tu ubicación. Activa el permiso de ubicación e intenta otra vez.';
    } finally {
      this.savingMeeting = false;
    }
  }

  directionsLink(alert: SosAlert): string {
    return googleMapsDirectionsUrl(alert.lat || 0, alert.lng || 0);
  }

  async logout(): Promise<void> {
    this.gpsService.stop(true);
    await this.auth.logout();
    await this.router.navigate(['/acceder']);
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    if (this.selected) {
      markers.push({ id: 'meeting', kind: 'meeting', lat: this.selected.meetingPoint.lat, lng: this.selected.meetingPoint.lng, label: 'Punto de encuentro', caption: this.selected.meetingPoint.label });
    }
    const location = this.lastLocation;
    if (location) {
      const fresh = this.online && this.gps.status === 'live' && this.lastLocationFresh;
      markers.push({
        id: 'guide',
        kind: 'guide',
        lat: location.lat,
        lng: location.lng,
        label: 'Tu ubicación transmitida',
        caption: fresh ? `Señal activa · ±${Math.round(location.accuracy)} m` : 'Última posición conocida',
        stale: !fresh
      });
    }
    for (const alert of this.unresolvedAlerts.filter((item) => item.hasLocation && item.lat !== null && item.lng !== null)) {
      markers.push({ id: alert.id, kind: 'sos', lat: alert.lat!, lng: alert.lng!, label: `SOS · ${alert.touristName}`, caption: SOS_STATUS_LABEL[alert.status], directionsUrl: googleMapsDirectionsUrl(alert.lat!, alert.lng!) });
    }
    this.markers = markers;
  }

  clock(timestamp: number | null | undefined): string {
    return formatClock(timestamp);
  }

  ago(timestamp: number | null | undefined): string {
    return timeAgo(timestamp, this.now);
  }

  tourStatusLabel(tour: Tour): string {
    return tour.status === 'active' ? 'En vivo' : tour.status === 'scheduled' ? 'Programado' : tour.status;
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
    this.selectionSub?.unsubscribe();
    this.subscriptions.unsubscribe();
    this.gpsService.stop(true);
  }
}
