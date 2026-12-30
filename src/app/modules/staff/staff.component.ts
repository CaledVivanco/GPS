import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, map, of, Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { AppUser, GuideLocation, MarkerData, SosAlert, SosHistoryEntry, Tour } from '../../core/models/domain.models';
import { AlertService } from '../../core/services/alert.service';
import { ConnectivityService } from '../../core/services/connectivity.service';
import { NotificationService, NotificationState } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { TourService } from '../../core/services/tour.service';
import {
  formatClock,
  googleMapsDirectionsUrl,
  isLocationFresh,
  SOS_STATUS_LABEL,
  timeAgo,
  whatsappUrl
} from '../../shared/utilities/domain-utils';

@Component({
  selector: 'app-staff',
  standalone: false,
  templateUrl: './staff.component.html',
  styleUrls: ['./staff.component.css']
})
export class StaffComponent implements OnInit, OnDestroy {
  readonly SOS_STATUS_LABEL = SOS_STATUS_LABEL;
  user!: AppUser;
  tours: Tour[] = [];
  alerts: SosAlert[] = [];
  selectedAlert: SosAlert | null = null;
  locations: Record<string, GuideLocation> = {};
  markers: MarkerData[] = [];
  loading = true;
  online = true;
  now = Date.now();
  filter: 'active' | 'all' = 'active';
  resolutionNote = '';
  acting = false;
  actionError = '';
  chatOpen = false;
  chatTourId = '';
  notificationState: NotificationState;
  private readonly subscriptions = new Subscription();
  private alertsSub?: Subscription;
  private locationsSub?: Subscription;
  private readonly knownAlertIds = new Set<string>();
  private firstAlertsSnapshot = true;
  private requestedAlertId: string | null = null;
  private selectedAlertId: string | null = null;
  private readonly timer = window.setInterval(() => (this.now = Date.now()), 5000);

  constructor(
    readonly auth: AuthService,
    private readonly toursService: TourService,
    private readonly alertService: AlertService,
    private readonly connectivity: ConnectivityService,
    readonly notifications: NotificationService,
    private readonly toast: ToastService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {
    this.notificationState = notifications.state;
  }

  ngOnInit(): void {
    this.user = this.auth.user!;
    this.requestedAlertId = this.route.snapshot.queryParamMap.get('alert');
    this.subscriptions.add(this.connectivity.online$.subscribe((online) => (this.online = online)));
    this.subscriptions.add(this.notifications.state$.subscribe((state) => (this.notificationState = state)));
    void this.notifications.initialize(this.user);
    this.subscriptions.add(
      this.toursService.watchAssignedTours(this.user.uid).subscribe({
        next: (tours) => {
          const changed = tours.map((tour) => tour.id + tour.status + tour.staffIds?.[this.user.uid]).join('|');
          this.tours = tours;
          this.loading = false;
          this.setupAlertListeners();
          this.setupLocationListeners();
          if (changed) this.rebuildMarkers();
        },
        error: () => {
          this.loading = false;
          this.toast.error('No pudimos cargar los grupos asignados.');
        }
      })
    );
  }

  get activeTours(): Tour[] {
    return this.tours.filter((tour) => tour.status === 'active');
  }

  get unresolvedAlerts(): SosAlert[] {
    return this.alerts.filter((alert) => !['resolved', 'cancelled'].includes(alert.status));
  }

  get pendingCount(): number {
    return this.alerts.filter((alert) => alert.status === 'pending').length;
  }

  get visibleAlerts(): SosAlert[] {
    const list = this.filter === 'active' ? this.unresolvedAlerts : this.alerts;
    const priority: Record<string, number> = { pending: 0, received: 1, attending: 2, resolved: 3, cancelled: 4 };
    return [...list].sort((a, b) => priority[a.status] - priority[b.status] || b.createdAt - a.createdAt);
  }

  get connectedGuides(): number {
    return this.activeTours.filter((tour) => isLocationFresh(this.locations[tour.id], this.now, environment.locationStaleAfterMs)).length;
  }

  get resolvedToday(): number {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return this.alerts.filter((alert) => alert.status === 'resolved' && alert.updatedAt >= start.getTime()).length;
  }

  get selectedTour(): Tour | null {
    return this.tours.find((tour) => tour.id === this.selectedAlert?.tourId) || this.activeTours[0] || this.tours[0] || null;
  }

  get selectedTourLocation(): GuideLocation | null {
    const tour = this.selectedTour;
    return tour ? this.locations[tour.id] || null : null;
  }

  get history(): SosHistoryEntry[] {
    if (!this.selectedAlert?.history) return [];
    return Object.values(this.selectedAlert.history).sort((a, b) => Number(a.at) - Number(b.at));
  }

  get canAttend(): boolean {
    const alert = this.selectedAlert;
    return !!alert && ['pending', 'received'].includes(alert.status) && (!alert.assignedTo || alert.assignedTo === this.user.uid);
  }

  get canResolve(): boolean {
    const alert = this.selectedAlert;
    return !!alert && alert.status === 'attending' && alert.assignedTo === this.user.uid;
  }

  get pushLabel(): string {
    if (this.notificationState.registered) return 'Avisos activos';
    if (this.notificationState.permission === 'denied') return 'Avisos bloqueados';
    return 'Activar avisos';
  }

  selectAlert(alert: SosAlert): void {
    this.selectedAlertId = alert.id;
    this.selectedAlert = alert;
    this.resolutionNote = '';
    this.actionError = '';
  }

  tourName(tourId: string): string {
    return this.tours.find((tour) => tour.id === tourId)?.name || 'Recorrido';
  }

  guideOf(tourId: string): string {
    return this.tours.find((tour) => tour.id === tourId)?.guideName || 'Guía';
  }

  alertTone(alert: SosAlert): string {
    return alert.status === 'pending' ? 'danger' : alert.status === 'received' ? 'info' : alert.status === 'attending' ? 'warning' : alert.status === 'resolved' ? 'success' : 'neutral';
  }

  async attend(): Promise<void> {
    if (!this.selectedAlert || !this.canAttend || this.acting) return;
    this.acting = true;
    this.actionError = '';
    try {
      await this.alertService.updateAlertStatus({ tourId: this.selectedAlert.tourId, alertId: this.selectedAlert.id, action: 'attend', note: 'Personal de seguridad asumió la atención.' });
      this.toast.success('Atención asumida', `${this.selectedAlert.touristName} ya está bajo tu responsabilidad.`);
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'No se pudo asumir la alerta.';
    } finally {
      this.zone.run(() => (this.acting = false));
    }
  }

  async resolve(): Promise<void> {
    if (!this.selectedAlert || !this.canResolve || this.acting) return;
    if (this.resolutionNote.trim().length < 3) {
      this.actionError = 'Registra brevemente cómo se atendió la emergencia.';
      return;
    }
    this.acting = true;
    this.actionError = '';
    try {
      await this.alertService.updateAlertStatus({ tourId: this.selectedAlert.tourId, alertId: this.selectedAlert.id, action: 'resolve', note: this.resolutionNote.trim() });
      this.resolutionNote = '';
      this.toast.success('Emergencia resuelta', 'El cierre y tus notas quedaron en el historial.');
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'No se pudo cerrar la alerta.';
    } finally {
      this.zone.run(() => (this.acting = false));
    }
  }

  async enablePush(): Promise<void> {
    await this.notifications.requestPermission(this.user);
    if (this.notifications.state.error) this.toast.warning('Avisos del sistema', this.notifications.state.error);
    else if (this.notifications.state.registered) this.toast.success('Avisos activados', 'Las alertas SOS avisarán mientras este panel permanezca abierto.');
  }

  toggleSound(): void {
    this.notifications.setSoundEnabled(!this.notificationState.soundEnabled);
  }

  openChat(tourId: string): void {
    this.chatTourId = tourId;
    this.chatOpen = true;
  }

  callLink(phone: string): string {
    return `tel:${(phone || '').replace(/[^\d+]/g, '')}`;
  }

  whatsappGuide(): string {
    const tour = this.tours.find((item) => item.id === this.selectedTour?.id);
    return whatsappUrl(tour?.whatsappNumber || tour?.guidePhone || '', `Hola ${tour?.guideName || ''}, seguridad VivaGo te contacta por la alerta del recorrido.`);
  }

  directionsLink(alert: SosAlert): string {
    return googleMapsDirectionsUrl(alert.lat || 0, alert.lng || 0);
  }

  trackAlert(_index: number, alert: SosAlert): string {
    return alert.id;
  }

  historyTone(status: string): string {
    return status === 'created' ? 'danger' : status === 'received' ? 'info' : status === 'attending' ? 'warning' : status === 'resolved' ? 'success' : status === 'escalated' ? 'danger' : 'neutral';
  }

  clockAt(value: number | object): string {
    return formatClock(Number(value));
  }

  historyLabel(status: string): string {
    const map: Record<string, string> = { created: 'SOS creado', received: 'Recibido', attending: 'Atendiendo', resolved: 'Resuelta', cancelled: 'Cancelada', escalated: 'Escalamiento' };
    return map[status] || status;
  }

  async logout(): Promise<void> {
    await this.notifications.unregister();
    await this.auth.logout();
    await this.router.navigate(['/acceder']);
  }

  private setupAlertListeners(): void {
    this.alertsSub?.unsubscribe();
    if (!this.tours.length) {
      this.alerts = [];
      this.selectedAlert = null;
      return;
    }
    this.alertsSub = combineLatest(
      this.tours.map((tour) => this.alertService.watchTourAlerts(tour.id))
    ).subscribe({
      next: (groups) => {
        const all = groups.flat();
        const newUrgent = this.firstAlertsSnapshot ? [] : all.filter((alert) => alert.status === 'pending' && !this.knownAlertIds.has(alert.id));
        this.zone.run(() => {
          this.alerts = all;
          all.forEach((alert) => this.knownAlertIds.add(alert.id));
          if (this.firstAlertsSnapshot) this.firstAlertsSnapshot = false;
          if (newUrgent.length) {
            this.notifications.playAlertSound();
            newUrgent.forEach((alert) => {
              const title = `Nuevo SOS · ${this.tourName(alert.tourId)}`;
              const detail = `${alert.touristName}: ${alert.message || 'Solicita ayuda inmediata.'}`;
              this.toast.warning(title, detail);
              this.notifications.showLocalAlert(title, detail, alert.id);
            });
          }
          this.syncSelectedAlert();
          this.rebuildMarkers();
        });
      },
      error: () => this.toast.error('No se pudieron actualizar las alertas SOS.')
    });
  }

  private setupLocationListeners(): void {
    this.locationsSub?.unsubscribe();
    const active = this.activeTours;
    if (!active.length) {
      this.locations = {};
      return;
    }
    this.locationsSub = combineLatest(active.map((tour) => this.toursService.watchGuideLocation(tour.id))).subscribe({
      next: (items) => {
        const next: Record<string, GuideLocation> = {};
        active.forEach((tour, index) => {
          if (items[index]) next[tour.id] = items[index] as GuideLocation;
        });
        this.locations = next;
        this.rebuildMarkers();
      },
      error: () => undefined
    });
  }

  private syncSelectedAlert(): void {
    const wantedId = this.selectedAlertId || this.requestedAlertId;
    let selected = wantedId ? this.alerts.find((alert) => alert.id === wantedId) : undefined;
    if (wantedId && selected) this.requestedAlertId = null;
    selected ||= this.unresolvedAlerts[0] || this.alerts[0];
    this.selectedAlertId = selected?.id || null;
    this.selectedAlert = selected || null;
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    for (const tour of this.activeTours) {
      const location = this.locations[tour.id];
      if (location) {
        const fresh = isLocationFresh(location, this.now, environment.locationStaleAfterMs);
        markers.push({
          id: `guide-${tour.id}`,
          kind: 'guide',
          lat: location.lat,
          lng: location.lng,
          label: `${tour.name} · ${tour.guideName}`,
          caption: fresh ? `Guía en vivo · ±${Math.round(location.accuracy)} m` : 'Última ubicación conocida',
          stale: !fresh
        });
      }
    }
    for (const alert of this.unresolvedAlerts) {
      if (!alert.hasLocation || alert.lat === null || alert.lng === null) continue;
      markers.push({
        id: `sos-${alert.id}`,
        kind: 'sos',
        lat: alert.lat,
        lng: alert.lng,
        label: `SOS · ${alert.touristName} · ${this.tourName(alert.tourId)}`,
        caption: `${SOS_STATUS_LABEL[alert.status]} · ${timeAgo(alert.createdAt, this.now)}`,
        stale: alert.status === 'resolved' || alert.status === 'cancelled',
        directionsUrl: googleMapsDirectionsUrl(alert.lat, alert.lng)
      });
    }
    this.markers = markers;
  }

  clock(timestamp: number | null | undefined): string {
    return formatClock(timestamp);
  }

  ago(timestamp: number | null | undefined): string {
    return timeAgo(timestamp, this.now);
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
    this.alertsSub?.unsubscribe();
    this.locationsSub?.unsubscribe();
    this.subscriptions.unsubscribe();
  }
}
