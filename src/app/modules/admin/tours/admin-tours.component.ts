import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AppUser, Tour, TourStatus, TourUpsertInput } from '../../../core/models/domain.models';
import { ToastService } from '../../../core/services/toast.service';
import { TourService } from '../../../core/services/tour.service';
import { TOUR_STATUS_LABEL, formatDateTime, formatClock, toDateTimeLocal } from '../../../shared/utilities/domain-utils';

interface TourFormModel {
  name: string;
  description: string;
  locationLabel: string;
  guideId: string;
  startAt: string;
  endAt: string;
  whatsappNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  meetingLabel: string;
  meetingInstructions: string;
  lat: number;
  lng: number;
}

@Component({
  selector: 'app-admin-tours',
  standalone: false,
  templateUrl: './admin-tours.component.html',
  styleUrls: ['./admin-tours.component.css']
})
export class AdminToursComponent implements OnInit, OnDestroy {
  tours: Tour[] = [];
  users: AppUser[] = [];
  loading = true;
  search = '';
  statusFilter: 'all' | TourStatus = 'all';
  formOpen = false;
  editing: Tour | null = null;
  saving = false;
  formError = '';
  model: TourFormModel = this.emptyModel();
  readonly statuses: Array<'all' | TourStatus> = ['all', 'active', 'scheduled', 'completed', 'draft', 'cancelled'];
  private readonly subscriptions = new Subscription();

  constructor(
    private readonly toursService: TourService,
    private readonly toast: ToastService,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(
      this.toursService.watchRecentTours(100).subscribe({
        next: (tours) => {
          this.tours = tours;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.toast.error('No pudimos cargar los recorridos.');
        }
      })
    );
    this.subscriptions.add(this.toursService.watchUsers().subscribe((users) => (this.users = users)));
  }

  get guides(): AppUser[] {
    return this.users.filter((user) => user.active && user.role === 'guide');
  }

  get filteredTours(): Tour[] {
    const term = this.search.trim().toLocaleLowerCase('es');
    return this.tours.filter((tour) => {
      const byStatus = this.statusFilter === 'all' || tour.status === this.statusFilter;
      const bySearch = !term || `${tour.name} ${tour.locationLabel} ${tour.guideName}`.toLocaleLowerCase('es').includes(term);
      return byStatus && bySearch;
    });
  }

  count(status: 'all' | TourStatus): number {
    return status === 'all' ? this.tours.length : this.tours.filter((tour) => tour.status === status).length;
  }

  statusLabel(status: TourStatus): string {
    return TOUR_STATUS_LABEL[status];
  }

  statusTone(status: TourStatus): string {
    return status === 'active' ? 'success' : status === 'scheduled' ? 'info' : status === 'draft' ? 'neutral' : status === 'completed' ? 'gold' : 'danger';
  }

  statusFilterLabel(status: 'all' | TourStatus): string {
    return status === 'all' ? 'Todos' : TOUR_STATUS_LABEL[status];
  }

  openCreate(): void {
    this.editing = null;
    this.model = this.emptyModel();
    this.formError = '';
    this.formOpen = true;
  }

  openEdit(tour: Tour): void {
    this.editing = tour;
    this.model = {
      name: tour.name,
      description: tour.description || '',
      locationLabel: tour.locationLabel,
      guideId: tour.guideId || '',
      startAt: toDateTimeLocal(tour.startAt),
      endAt: toDateTimeLocal(tour.endAt),
      whatsappNumber: tour.whatsappNumber || '',
      emergencyContactName: tour.emergencyContactName || '',
      emergencyContactPhone: tour.emergencyContactPhone || '',
      meetingLabel: tour.meetingPoint.label,
      meetingInstructions: tour.meetingPoint.instructions || '',
      lat: tour.meetingPoint.lat,
      lng: tour.meetingPoint.lng
    };
    this.formError = '';
    this.formOpen = true;
  }

  async save(): Promise<void> {
    if (this.saving) return;
    this.formError = '';
    const m = this.model;
    if (m.name.trim().length < 3 || !m.locationLabel.trim() || !m.meetingLabel.trim()) {
      this.formError = 'Completa el nombre, la ubicación y el punto de encuentro.';
      return;
    }
    if (!m.guideId) {
      this.formError = 'Asigna un guía responsable para el recorrido.';
      return;
    }
    const startAt = new Date(m.startAt).getTime();
    const endAt = new Date(m.endAt).getTime();
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) {
      this.formError = 'Indica fechas de inicio y finalización válidas.';
      return;
    }
    if (endAt <= startAt) {
      this.formError = 'La finalización debe ser posterior al inicio.';
      return;
    }
    if (!Number.isFinite(Number(m.lat)) || !Number.isFinite(Number(m.lng)) || Math.abs(Number(m.lat)) > 90 || Math.abs(Number(m.lng)) > 180) {
      this.formError = 'Las coordenadas del punto de encuentro no son válidas.';
      return;
    }
    if (this.editing?.status === 'active' && startAt !== this.editing.startAt) {
      this.formError = 'La hora de inicio de un recorrido activo no se puede cambiar.';
      return;
    }
    const input: TourUpsertInput = {
      name: m.name.trim(),
      description: m.description.trim(),
      locationLabel: m.locationLabel.trim(),
      guideId: m.guideId,
      whatsappNumber: m.whatsappNumber.trim(),
      emergencyContactName: m.emergencyContactName.trim(),
      emergencyContactPhone: m.emergencyContactPhone.trim(),
      startAt,
      endAt,
      meetingPoint: { lat: Number(m.lat), lng: Number(m.lng), label: m.meetingLabel.trim(), instructions: m.meetingInstructions.trim() }
    };
    this.saving = true;
    try {
      if (this.editing) {
        await this.toursService.updateTour({ ...input, id: this.editing.id });
        this.toast.success('Recorrido actualizado', `Los cambios de «${input.name}» ya están visibles para el equipo.`);
        this.zone.run(() => (this.formOpen = false));
      } else {
        const result = await this.toursService.createTour(input);
        this.toast.success('Recorrido creado', 'Ya está programado. Asígnale staff o inícialo cuando corresponda.');
        this.zone.run(() => (this.formOpen = false));
        await this.router.navigate(['/admin/recorridos', result.tourId]);
      }
    } catch (error) {
      this.formError = error instanceof Error ? error.message : 'No se pudo guardar el recorrido.';
    } finally {
      this.zone.run(() => (this.saving = false));
    }
  }

  formatDate(timestamp: number): string {
    return formatDateTime(timestamp);
  }

  formatTime(timestamp: number): string {
    return formatClock(timestamp);
  }

  trackTour(_index: number, tour: Tour): string {
    return tour.id;
  }

  private emptyModel(): TourFormModel {
    const interval = 15 * 60 * 1000;
    const start = Math.ceil((Date.now() + 15 * 60 * 1000) / interval) * interval;
    const end = start + 2 * 60 * 60 * 1000;
    return {
      name: '',
      description: '',
      locationLabel: 'Cartagena de Indias',
      guideId: '',
      startAt: toDateTimeLocal(start),
      endAt: toDateTimeLocal(end),
      whatsappNumber: '',
      emergencyContactName: 'Central VivaGo Experience',
      emergencyContactPhone: '',
      meetingLabel: '',
      meetingInstructions: '',
      lat: 10.4236,
      lng: -75.5449
    };
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}
