import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AppUser, GuideLocation, MarkerData, SosAlert, Tour, TourParticipant, TourSecret } from '../../../core/models/domain.models';
import { AlertService } from '../../../core/services/alert.service';
import { ToastService } from '../../../core/services/toast.service';
import { TourService } from '../../../core/services/tour.service';
import { SOS_STATUS_LABEL, TOUR_STATUS_LABEL, formatClock, formatDateTime, googleMapsDirectionsUrl, isLocationFresh, timeAgo } from '../../../shared/utilities/domain-utils';

type TourAction = 'start' | 'finish' | 'cancel';

@Component({
  selector: 'app-admin-tour-detail',
  standalone: false,
  templateUrl: './admin-tour-detail.component.html',
  styleUrls: ['./admin-tour-detail.component.css']
})
export class AdminTourDetailComponent implements OnInit, OnDestroy {
  readonly SOS_STATUS_LABEL = SOS_STATUS_LABEL;
  tourId = '';
  tour: Tour | null = null;
  users: AppUser[] = [];
  participants: TourParticipant[] = [];
  alerts: SosAlert[] = [];
  location: GuideLocation | null = null;
  secret: TourSecret | null = null;
  markers: MarkerData[] = [];
  loading = true;
  now = Date.now();
  assignmentBusy = false;
  rotating = false;
  actionDialog: TourAction | null = null;
  actionBusy = false;
  actionError = '';
  participantsOpen = false;
  private readonly subscriptions = new Subscription();
  private routeSub?: Subscription;
  private tourSub?: Subscription;
  private secretSub?: Subscription;
  private readonly timer = window.setInterval(() => {
    this.now = Date.now();
    this.rebuildMarkers();
  }, 1000);

  constructor(
    private readonly route: ActivatedRoute,
    private readonly toursService: TourService,
    private readonly alertsService: AlertService,
    private readonly toast: ToastService,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(this.toursService.watchUsers().subscribe((users) => (this.users = users)));
    this.routeSub = this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      if (id && id !== this.tourId) this.loadTour(id);
    });
  }

  get guides(): AppUser[] {
    return this.users.filter((user) => user.active && user.role === 'guide');
  }

  get staff(): AppUser[] {
    return this.users.filter((user) => user.active && user.role === 'staff');
  }

  get assignedStaffIds(): string[] {
    return Object.keys(this.tour?.staffIds || {}).filter((uid) => this.tour?.staffIds?.[uid]);
  }

  get unresolvedAlerts(): SosAlert[] {
    return this.alerts.filter((alert) => !['resolved', 'cancelled'].includes(alert.status));
  }

  get guideFresh(): boolean {
    return isLocationFresh(this.location, this.now, environment.locationStaleAfterMs);
  }

  get codeExpired(): boolean {
    return !this.secret || this.secret.expiresAt <= this.now;
  }

  get codeRemaining(): string {
    if (!this.secret) return '—';
    const seconds = Math.max(0, Math.floor((this.secret.expiresAt - this.now) / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  get canCancel(): boolean {
    return !!this.tour && !['completed', 'cancelled'].includes(this.tour.status);
  }

  get nextStepTitle(): string {
    if (!this.tour) return '';
    switch (this.tour.status) {
      case 'scheduled':
      case 'draft':
        return this.tour.guideId ? 'Todo listo para iniciar' : 'Primero asigna un guía';
      case 'active':
        return 'El recorrido está en marcha';
      case 'completed':
        return 'Recorrido finalizado correctamente';
      default:
        return 'Recorrido cancelado';
    }
  }

  get nextStepText(): string {
    if (!this.tour) return '';
    switch (this.tour.status) {
      case 'scheduled':
      case 'draft':
        return this.tour.guideId
          ? 'Cuando estén reunidos pulsa «Iniciar recorrido». Se creará automáticamente el código que deben escribir los turistas.'
          : 'Selecciona abajo el guía responsable. Después podrás iniciar el recorrido.';
      case 'active':
        return 'Comparte el código temporal con los turistas. El guía debe mantener abierto su panel con el GPS activo. Al terminar pulsa «Finalizar recorrido».';
      case 'completed':
        return 'Los turistas ya no pueden ingresar y sus sesiones fueron cerradas. Puedes consultar el historial sin modificar nada.';
      default:
        return 'Este recorrido no admite nuevas sesiones.';
    }
  }

  get guideLocationLabel(): string {
    if (!this.location) return 'Sin señal registrada';
    if (this.location.connection === 'offline') return 'Guía sin conexión';
    if (this.location.status === 'paused') return 'Transmisión en pausa';
    return this.guideFresh ? 'Transmitiendo en vivo' : 'Última señal desactualizada';
  }

  statusLabel(): string {
    return this.tour ? TOUR_STATUS_LABEL[this.tour.status] : '';
  }

  statusTone(): string {
    const status = this.tour?.status;
    return status === 'active' ? 'success' : status === 'scheduled' ? 'info' : status === 'completed' ? 'gold' : status === 'cancelled' ? 'danger' : 'neutral';
  }

  displayDate(timestamp: number): string {
    return formatDateTime(timestamp);
  }

  clock(timestamp: number | null | undefined): string {
    return formatClock(timestamp);
  }

  ago(timestamp: number | null | undefined): string {
    return timeAgo(timestamp, this.now);
  }

  isStaffAssigned(uid: string): boolean {
    return this.tour?.staffIds?.[uid] === true;
  }

  async changeGuide(uid: string): Promise<void> {
    if (!this.tour || this.assignmentBusy || this.tour.status === 'active' || uid === this.tour.guideId) return;
    this.assignmentBusy = true;
    try {
      if (!uid && this.tour.guideId) {
        await this.toursService.assignUserToTour(this.tour.id, this.tour.guideId, 'guide', false);
        this.toast.info('Guía retirado', 'El recorrido quedó sin guía responsable.');
      } else if (uid) {
        await this.toursService.assignUserToTour(this.tour.id, uid, 'guide', true);
        this.toast.success('Guía actualizado', 'La asignación ya está activa para esta persona.');
      }
    } catch (error) {
      this.toast.error('No se pudo cambiar el guía', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.zone.run(() => (this.assignmentBusy = false));
    }
  }

  async toggleStaff(uid: string, assigned: boolean): Promise<void> {
    if (!this.tour || this.assignmentBusy) return;
    this.assignmentBusy = true;
    try {
      await this.toursService.assignUserToTour(this.tour.id, uid, 'staff', assigned);
      this.toast.success(assigned ? 'Staff asignado' : 'Staff retirado', 'El acceso a este grupo se actualizó inmediatamente.');
    } catch (error) {
      this.toast.error('No se pudo actualizar la asignación', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.zone.run(() => (this.assignmentBusy = false));
    }
  }

  openAction(action: TourAction): void {
    this.actionError = '';
    this.actionDialog = action;
  }

  async confirmAction(): Promise<void> {
    if (!this.tour || !this.actionDialog || this.actionBusy) return;
    this.actionBusy = true;
    this.actionError = '';
    const status = this.actionDialog === 'start' ? 'active' : this.actionDialog === 'finish' ? 'completed' : 'cancelled';
    try {
      await this.toursService.setTourStatus(this.tour.id, status);
      const messages: Record<TourAction, [string, string]> = {
        start: ['Recorrido iniciado', 'Se generó el primer código temporal para los turistas.'],
        finish: ['Recorrido finalizado', 'Se cerraron las nuevas incorporaciones y las sesiones turistas fueron revocadas.'],
        cancel: ['Recorrido cancelado', 'El recorrido dejó de aceptar accesos. Los demás grupos no fueron afectados.']
      };
      this.toast.success(messages[this.actionDialog][0], messages[this.actionDialog][1]);
      this.zone.run(() => (this.actionDialog = null));
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'No se pudo cambiar el estado.';
    } finally {
      this.zone.run(() => (this.actionBusy = false));
    }
  }

  async rotateCode(): Promise<void> {
    if (!this.tour || this.rotating) return;
    this.rotating = true;
    try {
      await this.toursService.rotateTourJoinCode(this.tour.id);
      this.toast.success('Nuevo código emitido', 'El código anterior ya no permite ingresar.');
    } catch (error) {
      this.toast.error('No se pudo rotar el código', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.rotating = false;
    }
  }

  async copyCode(): Promise<void> {
    if (!this.secret) return;
    try {
      await navigator.clipboard.writeText(this.secret.code);
      this.toast.success('Código copiado', 'Compártelo solo con el grupo autorizado.');
    } catch {
      this.toast.info('Código vigente: ' + this.secret.code);
    }
  }

  alertTone(alert: SosAlert): string {
    return alert.status === 'pending' ? 'danger' : alert.status === 'received' ? 'info' : alert.status === 'attending' ? 'warning' : alert.status === 'resolved' ? 'success' : 'neutral';
  }

  participantsRemaining(): number {
    return Math.max(0, (this.tour?.endAt || 0) - this.now);
  }

  private loadTour(tourId: string): void {
    this.tourSub?.unsubscribe();
    this.secretSub?.unsubscribe();
    this.secret = null;
    this.tourId = tourId;
    this.tour = null;
    this.loading = true;
    this.tourSub = this.toursService.watchTour(tourId).subscribe({
      next: (tour) => {
        this.tour = tour;
        this.loading = false;
        if (tour?.status === 'active' && !this.secretSub) {
          this.secretSub = this.toursService.watchTourSecret(tourId).subscribe((secret) => (this.secret = secret));
        } else if (tour?.status !== 'active') {
          this.secretSub?.unsubscribe();
          this.secretSub = undefined;
          this.secret = null;
        }
        this.rebuildMarkers();
      },
      error: () => {
        this.loading = false;
        this.tour = null;
      }
    });
    this.subscriptions.add(this.toursService.watchTourParticipants(tourId).subscribe((items) => (this.participants = items)));
    this.subscriptions.add(this.toursService.watchGuideLocation(tourId).subscribe((location) => { this.location = location; this.rebuildMarkers(); }));
    this.subscriptions.add(this.alertsService.watchTourAlerts(tourId).subscribe((alerts) => { this.alerts = alerts; this.rebuildMarkers(); }));
  }

  private rebuildMarkers(): void {
    const markers: MarkerData[] = [];
    if (this.tour) {
      markers.push({ id: 'meeting', kind: 'meeting', lat: this.tour.meetingPoint.lat, lng: this.tour.meetingPoint.lng, label: 'Punto de encuentro', caption: this.tour.meetingPoint.label });
      if (this.location) {
        const fresh = this.guideFresh;
        markers.push({ id: 'guide', kind: 'guide', lat: this.location.lat, lng: this.location.lng, label: `${this.tour.guideName || 'Guía'} · ${fresh ? 'En vivo' : 'Última ubicación'}`, caption: fresh ? `Precisión ±${Math.round(this.location.accuracy)} m` : this.guideLocationLabel, stale: !fresh });
      }
      for (const alert of this.unresolvedAlerts) {
        if (!alert.hasLocation || alert.lat === null || alert.lng === null) continue;
        markers.push({ id: alert.id, kind: 'sos', lat: alert.lat, lng: alert.lng, label: `SOS · ${alert.touristName}`, caption: SOS_STATUS_LABEL[alert.status], directionsUrl: googleMapsDirectionsUrl(alert.lat, alert.lng) });
      }
    }
    this.markers = markers;
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
    this.routeSub?.unsubscribe();
    this.tourSub?.unsubscribe();
    this.secretSub?.unsubscribe();
    this.subscriptions.unsubscribe();
  }
}
