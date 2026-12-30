import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { AlertIndexEntry, AppUser, GuideLocation, MarkerData, SosAlert, SosHistoryEntry, SosStatus, Tour } from '../../../core/models/domain.models';
import { AlertService } from '../../../core/services/alert.service';
import { ToastService } from '../../../core/services/toast.service';
import { TourService } from '../../../core/services/tour.service';
import { SOS_STATUS_LABEL, formatClock, googleMapsDirectionsUrl, timeAgo } from '../../../shared/utilities/domain-utils';

@Component({
  selector: 'app-admin-alerts',
  standalone: false,
  templateUrl: './admin-alerts.component.html',
  styleUrls: ['./admin-alerts.component.css']
})
export class AdminAlertsComponent implements OnInit, OnDestroy {
  readonly SOS_STATUS_LABEL = SOS_STATUS_LABEL;
  entries: AlertIndexEntry[] = [];
  users: AppUser[] = [];
  tours: Tour[] = [];
  selectedAlert: SosAlert | null = null;
  selectedAlertId: string | null = null;
  locations: Record<string, GuideLocation> = {};
  markers: MarkerData[] = [];
  filter: 'all' | SosStatus = 'all';
  assigneeUid = '';
  note = '';
  acting = false;
  actionError = '';
  loading = true;
  now = Date.now();
  readonly filters: Array<'all' | SosStatus> = ['all', 'pending', 'received', 'attending', 'resolved', 'cancelled'];
  private readonly subscriptions = new Subscription();
  private alertSub?: Subscription;
  private locationSub?: Subscription;
  private requestedDeepLink: string | null = null;
  private readonly timer = window.setInterval(() => (this.now = Date.now()), 5000);

  constructor(
    private readonly alertService: AlertService,
    private readonly toursService: TourService,
    private readonly toast: ToastService,
    private readonly route: ActivatedRoute,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    this.requestedDeepLink = this.route.snapshot.queryParamMap.get('alert');
    this.subscriptions.add(this.toursService.watchUsers().subscribe((users) => (this.users = users)));
    this.subscriptions.add(
      this.toursService.watchRecentTours(100).subscribe((tours) => {
        this.tours = tours;
        this.rebuildMarkers();
      })
    );
    this.subscriptions.add(this.toursService.watchAllLocations().subscribe((locations) => { this.locations = locations; this.rebuildMarkers(); }));
    this.subscriptions.add(
      this.alertService.watchAlertIndex().subscribe({
        next: (entries) => {
          this.entries = entries;
          this.loading = false;
          const wanted = this.requestedDeepLink || this.selectedAlertId;
          let chosen = wanted ? entries.find((entry) => entry.alertId === wanted) : undefined;
          if (chosen) this.requestedDeepLink = null;
          chosen ||= entries.find((entry) => !['resolved', 'cancelled'].includes(entry.status)) || entries[0];
          if (chosen && chosen.alertId !== this.selectedAlertId) this.select(chosen);
          else if (!chosen) {
            this.selectedAlertId = null;
            this.selectedAlert = null;
          }
        },
        error: () => {
          this.loading = false;
          this.toast.error('No se pudo cargar el índice global de alertas.');
        }
      })
    );
  }

  get filteredEntries(): AlertIndexEntry[] {
    return this.entries.filter((entry) => this.filter === 'all' || entry.status === this.filter);
  }

  get selectedEntry(): AlertIndexEntry | null {
    return this.entries.find((entry) => entry.alertId === this.selectedAlertId) || null;
  }

  get activeCount(): number {
    return this.entries.filter((entry) => !['resolved', 'cancelled'].includes(entry.status)).length;
  }

  get pendingCount(): number {
    return this.entries.filter((entry) => entry.status === 'pending').length;
  }

  get selectedTour(): Tour | null {
    return this.tours.find((tour) => tour.id === (this.selectedAlert?.tourId || this.selectedEntry?.tourId)) || null;
  }

  get candidates(): AppUser[] {
    const tour = this.selectedTour;
    if (!tour) return this.users.filter((user) => user.active && user.role === 'admin');
    return this.users.filter((user) => user.active && (user.role === 'admin' || user.role === 'guide' && tour.guideId === user.uid || user.role === 'staff' && tour.staffIds?.[user.uid]));
  }

  get history(): SosHistoryEntry[] {
    return this.selectedAlert?.history ? Object.values(this.selectedAlert.history).sort((a, b) => Number(a.at) - Number(b.at)) : [];
  }

  get canWork(): boolean {
    return !!this.selectedAlert && ['pending', 'received'].includes(this.selectedAlert.status);
  }

  get canResolve(): boolean {
    return !!this.selectedAlert && ['received', 'attending'].includes(this.selectedAlert.status);
  }

  get terminal(): boolean {
    return !!this.selectedAlert && ['resolved', 'cancelled'].includes(this.selectedAlert.status);
  }

  count(status: 'all' | SosStatus): number {
    return status === 'all' ? this.entries.length : this.entries.filter((entry) => entry.status === status).length;
  }

  filterLabel(status: 'all' | SosStatus): string {
    return status === 'all' ? 'Todas' : SOS_STATUS_LABEL[status];
  }

  select(entry: AlertIndexEntry): void {
    if (this.selectedAlertId === entry.alertId && this.alertSub) return;
    this.selectedAlertId = entry.alertId;
    this.selectedAlert = null;
    this.note = '';
    this.actionError = '';
    this.assigneeUid = entry.assignedTo || '';
    this.alertSub?.unsubscribe();
    this.locationSub?.unsubscribe();
    this.alertSub = this.alertService.watchAlert(entry.tourId, entry.alertId).subscribe((alert) => {
      this.zone.run(() => {
        this.selectedAlert = alert;
        if (!this.assigneeUid && alert?.assignedTo) this.assigneeUid = alert.assignedTo;
        this.rebuildMarkers();
      });
    });
    this.locationSub = this.toursService.watchGuideLocation(entry.tourId).subscribe((location) => {
      this.locations = { ...this.locations, [entry.tourId]: location as GuideLocation };
      this.rebuildMarkers();
    });
  }

  async attend(): Promise<void> {
    if (!this.selectedAlert || !this.canWork || this.acting) return;
    await this.runAction('attend', 'Atención asumida', 'La alerta ya está bajo tu responsabilidad como administrador.');
  }

  async assign(): Promise<void> {
    if (!this.selectedAlert || !this.assigneeUid || this.acting) return;
    await this.runAction('assign', 'Responsable asignado', 'La persona seleccionada recibirá la responsabilidad de atender la alerta.');
  }

  async resolve(): Promise<void> {
    if (!this.selectedAlert || !this.canResolve || this.acting) return;
    if (this.note.trim().length < 3) {
      this.actionError = 'Escribe una nota de cierre para conservar trazabilidad.';
      return;
    }
    await this.runAction('resolve', 'Emergencia resuelta', 'El cierre y la nota quedaron guardados en el historial.');
  }

  async cancelAlert(): Promise<void> {
    if (!this.selectedAlert || this.terminal || this.acting) return;
    if (this.note.trim().length < 3) {
      this.actionError = 'Indica brevemente por qué se cancela esta alerta.';
      return;
    }
    await this.runAction('cancel', 'Alerta cancelada', 'La cancelación quedó registrada con tu usuario y la nota.');
  }

  tone(status: SosStatus): string {
    return status === 'pending' ? 'danger' : status === 'received' ? 'info' : status === 'attending' ? 'warning' : status === 'resolved' ? 'success' : 'neutral';
  }

  historyTone(status: string): string {
    return status === 'created' || status === 'escalated' ? 'danger' : status === 'received' ? 'info' : status === 'attending' ? 'warning' : status === 'resolved' ? 'success' : 'neutral';
  }

  historyLabel(status: string): string {
    const labels: Record<string, string> = { created: 'SOS creado', received: 'Recibido por el servidor', attending: 'Atención asumida', resolved: 'Emergencia resuelta', cancelled: 'Alerta cancelada', escalated: 'Escalamiento automático' };
    return labels[status] || status;
  }

  displayName(uid: string | null): string {
    if (!uid) return 'Sin responsable';
    return this.users.find((user) => user.uid === uid)?.displayName || this.selectedAlert?.assignedName || 'Operador';
  }

  tourLabel(tourId: string | undefined): string {
    if (!tourId) return 'Recorrido';
    return this.tours.find((tour) => tour.id === tourId)?.name || 'Recorrido';
  }

  directionsLink(alert: SosAlert): string {
    return googleMapsDirectionsUrl(alert.lat || 0, alert.lng || 0);
  }

  trackEntry(_index: number, entry: AlertIndexEntry): string {
    return entry.alertId;
  }

  clockAt(value: number | object): string {
    return formatClock(Number(value));
  }

  clock(timestamp: number | null | undefined): string {
    return formatClock(timestamp);
  }

  ago(timestamp: number | null | undefined): string {
    return timeAgo(timestamp, this.now);
  }

  private async runAction(action: 'attend' | 'assign' | 'resolve' | 'cancel', successTitle: string, successDetail: string): Promise<void> {
    if (!this.selectedAlert) return;
    this.acting = true;
    this.actionError = '';
    try {
      await this.alertService.updateAlertStatus({
        tourId: this.selectedAlert.tourId,
        alertId: this.selectedAlert.id,
        action,
        note: this.note.trim(),
        assigneeUid: action === 'assign' ? this.assigneeUid : undefined
      });
      this.toast.success(successTitle, successDetail);
      if (action === 'resolve' || action === 'cancel') this.note = '';
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'No se pudo actualizar la alerta.';
    } finally {
      this.zone.run(() => (this.acting = false));
    }
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    const alert = this.selectedAlert;
    if (alert?.hasLocation && alert.lat !== null && alert.lng !== null) {
      markers.push({ id: alert.id, kind: 'sos', lat: alert.lat, lng: alert.lng, label: `SOS · ${alert.touristName}`, caption: `${SOS_STATUS_LABEL[alert.status]} · ${timeAgo(alert.createdAt, this.now)}`, directionsUrl: googleMapsDirectionsUrl(alert.lat, alert.lng) });
    }
    const tour = this.selectedTour;
    const location = tour ? this.locations[tour.id] : undefined;
    if (tour) markers.push({ id: 'meeting', kind: 'meeting', lat: tour.meetingPoint.lat, lng: tour.meetingPoint.lng, label: 'Punto de encuentro', caption: tour.meetingPoint.label });
    if (location) markers.push({ id: 'guide', kind: 'guide', lat: location.lat, lng: location.lng, label: `${tour?.guideName || 'Guía'} · última señal`, stale: location.connection !== 'online' || location.status !== 'live' });
    this.markers = markers;
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
    this.alertSub?.unsubscribe();
    this.locationSub?.unsubscribe();
    this.subscriptions.unsubscribe();
  }
}
