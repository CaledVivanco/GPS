import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { AppUser, UserCreateInput, UserRole } from '../../../core/models/domain.models';
import { ToastService } from '../../../core/services/toast.service';
import { TourService } from '../../../core/services/tour.service';
import { ROLE_LABEL, timeAgo } from '../../../shared/utilities/domain-utils';
import { AuthService } from '../../../core/auth/auth.service';

interface UserFormModel {
  displayName: string;
  email: string;
  phone: string;
  role: UserRole;
  password: string;
}

@Component({
  selector: 'app-admin-team',
  standalone: false,
  templateUrl: './admin-team.component.html',
  styleUrls: ['./admin-team.component.css']
})
export class AdminTeamComponent implements OnInit, OnDestroy {
  users: AppUser[] = [];
  loading = true;
  search = '';
  roleFilter: 'all' | UserRole = 'all';
  createOpen = false;
  saving = false;
  formError = '';
  showPassword = false;
  model: UserFormModel = this.emptyModel();
  confirmUser: AppUser | null = null;
  toggling = false;
  now = Date.now();
  readonly roles: Array<'all' | UserRole> = ['all', 'admin', 'guide', 'staff'];
  private readonly subscriptions = new Subscription();

  constructor(
    private readonly toursService: TourService,
    readonly auth: AuthService,
    private readonly toast: ToastService,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(
      this.toursService.watchUsers().subscribe({
        next: (users) => {
          this.users = users;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.toast.error('No pudimos cargar el equipo.');
        }
      })
    );
  }

  get filteredUsers(): AppUser[] {
    const term = this.search.trim().toLocaleLowerCase('es');
    return this.users.filter((user) => {
      const roleOk = this.roleFilter === 'all' || user.role === this.roleFilter;
      const searchOk = !term || `${user.displayName} ${user.email} ${user.phone}`.toLocaleLowerCase('es').includes(term);
      return roleOk && searchOk;
    });
  }

  get activeUsers(): number {
    return this.users.filter((user) => user.active).length;
  }

  count(role: 'all' | UserRole): number {
    return role === 'all' ? this.users.length : this.users.filter((user) => user.role === role).length;
  }

  roleLabel(role: 'all' | UserRole): string {
    return role === 'all' ? 'Todos' : ROLE_LABEL[role];
  }

  roleTone(role: UserRole): string {
    return role === 'admin' ? 'gold' : role === 'guide' ? 'info' : 'success';
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
  }

  openCreate(): void {
    this.model = this.emptyModel();
    this.formError = '';
    this.showPassword = false;
    this.createOpen = true;
  }

  async create(): Promise<void> {
    if (this.saving) return;
    this.formError = '';
    const m = this.model;
    if (m.displayName.trim().length < 3) return void (this.formError = 'Escribe el nombre completo.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email.trim())) return void (this.formError = 'Escribe un correo electrónico válido.');
    if (m.phone.trim().length < 7) return void (this.formError = 'Escribe un teléfono de contacto válido.');
    if (m.password.length < 10 || !/[A-Za-z]/.test(m.password) || !/\d/.test(m.password) || !/[^A-Za-z0-9]/.test(m.password)) {
      this.formError = 'La contraseña debe tener 10+ caracteres, una letra, un número y un símbolo.';
      return;
    }
    const input: UserCreateInput = { displayName: m.displayName.trim(), email: m.email.trim(), phone: m.phone.trim(), role: m.role, password: m.password };
    this.saving = true;
    try {
      await this.toursService.createStaffUser(input);
      this.toast.success('Cuenta creada', `${input.displayName} ya puede ingresar con el correo y la contraseña definidos.`);
      this.zone.run(() => (this.createOpen = false));
    } catch (error) {
      this.formError = error instanceof Error ? error.message : 'No se pudo crear la cuenta.';
    } finally {
      this.zone.run(() => (this.saving = false));
    }
  }

  askToggle(user: AppUser): void {
    if (user.uid === this.auth.user?.uid) {
      this.toast.warning('No puedes desactivar tu propia cuenta', 'Pide a otro administrador que lo haga si es necesario.');
      return;
    }
    this.confirmUser = user;
  }

  async toggleActive(): Promise<void> {
    if (!this.confirmUser || this.toggling) return;
    const target = this.confirmUser;
    this.toggling = true;
    try {
      await this.toursService.setUserActive(target.uid, !target.active);
      this.toast.success(target.active ? 'Usuario desactivado' : 'Usuario reactivado', target.active ? 'Su acceso quedó bloqueado y se revocaron sus sesiones.' : 'Puede volver a ingresar con sus credenciales.');
      this.zone.run(() => (this.confirmUser = null));
    } catch (error) {
      this.toast.error('No se pudo cambiar el estado', error instanceof Error ? error.message : 'Intenta de nuevo.');
    } finally {
      this.zone.run(() => (this.toggling = false));
    }
  }

  ago(timestamp: number): string {
    return timeAgo(timestamp, this.now);
  }

  trackUser(_index: number, user: AppUser): string {
    return user.uid;
  }

  private emptyModel(): UserFormModel {
    return { displayName: '', email: '', phone: '', role: 'guide', password: '' };
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}
