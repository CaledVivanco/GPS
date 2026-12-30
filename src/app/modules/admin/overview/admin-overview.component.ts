import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { AlertIndexEntry, AppUser, AuditLog, GuideLocation, MarkerData, Tour } from '../../../core/models/domain.models';
import { AlertService } from '../../../core/services/alert.service';
import { ConnectivityService } from '../../../core/services/connectivity.service';
import { TourService } from '../../../core/services/tour.service';
import { googleMapsDirectionsUrl, isLocationFresh, timeAgo } from '../../../shared/utilities/domain-utils';

@Component({
  selector: 'app-admin-overview',
  standalone: false,
  templateUrl: './admin-overview.component.html',
  styleUrls: ['./admin-overview.component.css']
})
export class AdminOverviewComponent implements OnInit, OnDestroy {
  tours: Tour[] = [];
  locations: Record<string, GuideLocation> = {};
  alertIndex: AlertIndexEntry[] = [];
  users: AppUser[] = [];
  logs: AuditLog[] = [];
  markers: MarkerData[] = [];
  loading = true;
  online = true;
  now = Date.now();
  private readonly subscriptions = new Subscription();
  private readonly timer = window.setInterval(() => {
    this.now = Date.now();
    this.rebuildMarkers();
  }, 10000);

  constructor(
    readonly auth: AuthService,
    private readonly toursService: TourService,
    private readonly alertService: AlertService,
    private readonly connectivity: ConnectivityService,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(this.connectivity.online$.subscribe((online) => (this.online = online)));
    this.subscriptions.add(
      this.toursService.watchActiveTours().subscribe({
        next: (tours) => {
          this.tours = tours;
          this.loading = false;
          this.rebuildMarkers();
        },
        error: () => (this.loading = false)
      })
    );
    this.subscriptions.add(this.toursService.watchAllLocations().subscribe((locations) => (this.locations = locations)));
    this.subscriptions.add(
      this.alertService.watchAlertIndex().subscribe((alerts) => {
        this.alertIndex = alerts;
        this.rebuildMarkers();
      })
    );
    this.subscriptions.add(this.toursService.watchUsers().subscribe((users) => (this.users = users)));
    this.subscriptions.add(this.toursService.watchAuditLogs(9).subscribe((logs) => (this.logs = logs)));
  }

  get greeting(): string {
    const hour = new Date().getHours();
    return hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
  }

  get firstName(): string {
    return this.auth.user?.displayName.split(/\s+/)[0] || '';
  }

  get totalTourists(): number {
    return this.tours.reduce((total, tour) => total + (Number(tour.participantCount) || 0), 0);
  }

  get connectedGuides(): number {
    return this.tours.filter((tour) => isLocationFresh(this.locations[tour.id], this.now, environment.locationStaleAfterMs)).length;
  }

  get staffAvailable(): number {
    const busy = new Set<string>();
    for (const tour of this.tours) Object.keys(tour.staffIds || {}).forEach((uid) => busy.add(uid));
    return this.users.filter((user) => user.active && user.role === 'staff' && !busy.has(user.uid)).length;
  }

  get unresolvedAlerts(): AlertIndexEntry[] {
    return this.alertIndex.filter((alert) => !['resolved', 'cancelled'].includes(alert.status));
  }

  get urgentCount(): number {
    return this.alertIndex.filter((alert) => alert.status === 'pending').length;
  }

  get systemLabel(): string {
    if (!this.online) return 'Modo degradado sin conexión';
    return this.unresolvedAlerts.length ? 'Atención requerida' : 'Operación estable';
  }

  get systemDetail(): string {
    if (!this.online) return 'Los datos se actualizarán al recuperar Internet.';
    return this.unresolvedAlerts.length ? `${this.unresolvedAlerts.length} alerta(s) abierta(s) en la central.` : 'Ubicaciones y alertas sincronizadas.';
  }

  alertCount(tourId: string): number {
    return this.unresolvedAlerts.filter((alert) => alert.tourId === tourId).length;
  }

  locationLabel(tourId: string): string {
    const location = this.locations[tourId];
    const state = !location ? 'waiting' : location.connection === 'offline' ? 'offline' : location.status === 'paused' ? 'paused' : isLocationFresh(location, this.now, environment.locationStaleAfterMs) ? 'fresh' : 'stale';
    return state === 'fresh' ? 'Guía en vivo' : state === 'paused' ? 'GPS en pausa' : state === 'waiting' ? 'Sin señal aún' : state === 'offline' ? 'Guía sin conexión' : 'Señal desactualizada';
  }

  locationTone(tourId: string): string {
    const label = this.locationLabel(tourId);
    return label === 'Guía en vivo' ? 'success' : label === 'GPS en pausa' || label === 'Señal desactualizada' ? 'warning' : label === 'Guía sin conexión' ? 'danger' : 'neutral';
  }

  activityLabel(action: string): string {
    const map: Record<string, string> = {
      tour_created: 'Recorrido creado',
      tour_updated: 'Recorrido actualizado',
      tour_started: 'Recorrido iniciado',
      tour_completed: 'Recorrido finalizado',
      tour_cancelled: 'Recorrido cancelado',
      sos_created: 'Nuevo SOS recibido',
      assignment_added: 'Asignación añadida',
      assignment_removed: 'Asignación retirada',
      join_code_rotated: 'Código rotado',
      tourist_joined: 'Turista vinculado',
      tourist_left: 'Turista salió',
      user_created: 'Usuario creado',
      user_enabled: 'Usuario reactivado',
      user_disabled: 'Usuario desactivado',
      sos_attend: 'SOS asumido',
      sos_acknowledge: 'SOS confirmado',
      sos_assign: 'SOS asignado',
      sos_resolve: 'SOS resuelto',
      sos_cancel: 'SOS cancelado'
    };
    return map[action] || 'Actividad';
  }

  activityIcon(action: string): string {
    if (action.startsWith('sos_')) return 'siren';
    if (action.startsWith('user_')) return 'user-plus';
    if (action.includes('code')) return 'timer';
    if (action.includes('assignment')) return 'users-round';
    if (action.includes('tourist')) return 'footprints';
    return 'route';
  }

  ago(timestamp: number): string {
    return timeAgo(timestamp, this.now);
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    for (const tour of this.tours) {
      const location = this.locations[tour.id];
      if (!location) continue;
      const fresh = isLocationFresh(location, this.now, environment.locationStaleAfterMs);
      markers.push({ id: `tour-${tour.id}`, kind: 'guide', lat: location.lat, lng: location.lng, label: tour.name, caption: `${tour.guideName} · ${fresh ? 'En vivo' : 'Última ubicación'}`, stale: !fresh });
    }
    for (const alert of this.unresolvedAlerts) {
      if (!alert.hasLocation || alert.lat === null || alert.lat === undefined || alert.lng === null || alert.lng === undefined) continue;
      markers.push({ id: `sos-${alert.alertId}`, kind: 'sos', lat: alert.lat, lng: alert.lng, label: `SOS · ${alert.touristName}`, caption: this.tours.find((tour) => tour.id === alert.tourId)?.name || 'Recorrido', directionsUrl: googleMapsDirectionsUrl(alert.lat, alert.lng!) });
    }
    this.markers = markers;
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
    this.subscriptions.unsubscribe();
  }
}
