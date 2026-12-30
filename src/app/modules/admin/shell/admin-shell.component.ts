import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { AlertIndexEntry, AppUser } from '../../../core/models/domain.models';
import { AlertService } from '../../../core/services/alert.service';
import { ConnectivityService } from '../../../core/services/connectivity.service';
import { NotificationService, NotificationState } from '../../../core/services/notification.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-admin-shell',
  standalone: false,
  templateUrl: './admin-shell.component.html',
  styleUrls: ['./admin-shell.component.css']
})
export class AdminShellComponent implements OnInit, OnDestroy {
  user!: AppUser;
  online = true;
  activeAlerts = 0;
  pageTitle = 'Inicio';
  notificationState: NotificationState;
  readonly navItems = [
    { label: 'Inicio', path: '/admin/resumen', icon: 'layout-dashboard' },
    { label: 'Recorridos', path: '/admin/recorridos', icon: 'route' },
    { label: 'Emergencias', path: '/admin/alertas', icon: 'siren', alert: true },
    { label: 'Personal', path: '/admin/equipo', icon: 'users-round' }
  ];
  private readonly subscriptions = new Subscription();
  private readonly knownUrgent = new Set<string>();
  private firstIndex = true;

  constructor(
    readonly auth: AuthService,
    readonly notifications: NotificationService,
    private readonly alerts: AlertService,
    private readonly connectivity: ConnectivityService,
    private readonly toast: ToastService,
    private readonly router: Router,
    private readonly zone: NgZone
  ) {
    this.notificationState = notifications.state;
  }

  ngOnInit(): void {
    this.user = this.auth.user!;
    void this.notifications.initialize(this.user);
    this.subscriptions.add(this.notifications.state$.subscribe((state) => (this.notificationState = state)));
    this.subscriptions.add(this.connectivity.online$.subscribe((online) => (this.online = online)));
    this.subscriptions.add(
      this.alerts.watchAlertIndex().subscribe({
        next: (alerts) => {
          const unresolved = alerts.filter((alert) => !['resolved', 'cancelled'].includes(alert.status));
          const urgentNow = alerts.filter((alert) => alert.status === 'pending' && !this.knownUrgent.has(alert.alertId));
          alerts.forEach((alert) => this.knownUrgent.add(alert.alertId));
          this.zone.run(() => {
            this.activeAlerts = unresolved.length;
            if (!this.firstIndex && urgentNow.length) {
              this.notifications.playAlertSound();
              urgentNow.forEach((alert) => {
                const title = 'Nuevo SOS recibido';
                const detail = `${alert.touristName} requiere atención inmediata.`;
                this.toast.warning(title, detail);
                this.notifications.showLocalAlert(title, detail, alert.alertId);
              });
            }
            this.firstIndex = false;
          });
        },
        error: () => undefined
      })
    );
    this.subscriptions.add(
      this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd)).subscribe((event) => {
        const url = event.urlAfterRedirects.split('?')[0];
        if (url.includes('/alertas')) this.pageTitle = 'Emergencias';
        else if (url.includes('/equipo')) this.pageTitle = 'Personal';
        else if (url.includes('/recorridos/')) this.pageTitle = 'Detalle del recorrido';
        else if (url.includes('/recorridos')) this.pageTitle = 'Recorridos';
        else this.pageTitle = 'Inicio';
      })
    );
  }

  get initials(): string {
    return (this.user?.displayName || 'A')
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }

  get pushLabel(): string {
    if (this.notificationState.registered) return 'Avisos activos';
    if (this.notificationState.permission === 'denied') return 'Avisos bloqueados';
    return 'Activar avisos';
  }

  async enablePush(): Promise<void> {
    await this.notifications.requestPermission(this.user);
    if (this.notifications.state.error) this.toast.warning('Avisos del sistema', this.notifications.state.error);
    else if (this.notifications.state.registered) this.toast.success('Avisos activados', 'Las alertas SOS avisarán mientras este panel permanezca abierto.');
  }

  toggleSound(): void {
    this.notifications.setSoundEnabled(!this.notificationState.soundEnabled);
  }

  async logout(): Promise<void> {
    await this.notifications.unregister();
    await this.auth.logout();
    await this.router.navigate(['/acceder']);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}
