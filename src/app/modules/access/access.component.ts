import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, filter, Subscription, timeout } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { FirebaseService } from '../../core/firebase/firebase.service';
import { TourService } from '../../core/services/tour.service';
import { errorMessage, ROLE_HOME } from '../../shared/utilities/domain-utils';

@Component({
  selector: 'app-access',
  standalone: false,
  templateUrl: './access.component.html',
  styleUrls: ['./access.component.css']
})
export class AccessComponent implements OnInit, OnDestroy {
  mode: 'tourist' | 'team' = 'tourist';
  code = '';
  displayName = '';
  joining = false;
  joinError = '';
  email = '';
  password = '';
  showPassword = false;
  loggingIn = false;
  loginError = '';
  loginNotice = '';
  private onlineSub?: Subscription;
  online = navigator.onLine;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly tourService: TourService,
    private readonly auth: AuthService,
    private readonly firebase: FirebaseService,
    private readonly zone: NgZone
  ) {}

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('equipo') === '1') this.mode = 'team';
    this.onlineSub = new Subscription();
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
  }

  setMode(mode: 'tourist' | 'team'): void {
    this.mode = mode;
    this.joinError = '';
    this.loginError = '';
    this.loginNotice = '';
  }

  onCodeInput(value: string): void {
    this.code = (value || '').replace(/\D/g, '').slice(0, 6);
    this.joinError = '';
  }

  async join(): Promise<void> {
    this.joinError = '';
    if (this.code.length !== 6) {
      this.joinError = 'Escribe los 6 dígitos del código que te compartió tu guía.';
      return;
    }
    if (this.displayName.trim().length < 2) {
      this.joinError = 'Escribe tu nombre para que el equipo sepa quién eres.';
      return;
    }
    if (!this.online) {
      this.joinError = 'Necesitas Internet para vincularte por primera vez. Pide el código cuando recuperes conexión.';
      return;
    }
    this.joining = true;
    try {
      let clientId = localStorage.getItem('vivago.clientId');
      if (!clientId) {
        clientId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem('vivago.clientId', clientId);
      }
      const result = await this.tourService.redeemTourAccess(this.code, clientId, this.displayName.trim());
      await firstValueFrom(
        this.auth.state$.pipe(
          filter((state) => state.ready && !!state.session && state.session.tourId === result.tourId),
          timeout(8000)
        )
      );
      await this.router.navigate(['/tour']);
    } catch (error) {
      this.joinError = errorMessage(error, 'No pudimos vincularte al recorrido. Verifica el código e inténtalo otra vez.');
    } finally {
      this.zone.run(() => {
        this.joining = false;
      });
    }
  }

  async login(): Promise<void> {
    this.loginError = '';
    this.loginNotice = '';
    if (!this.email.trim() || !this.password) {
      this.loginError = 'Escribe tu correo y contraseña.';
      return;
    }
    this.loggingIn = true;
    try {
      const user = await this.auth.login(this.email, this.password);
      await this.router.navigateByUrl(ROLE_HOME[user.role]);
    } catch (error) {
      this.zone.run(() => {
        this.loginError = errorMessage(error, 'No pudimos iniciar sesión.');
      });
    } finally {
      this.zone.run(() => {
        this.loggingIn = false;
      });
    }
  }

  async recoverPassword(): Promise<void> {
    this.loginError = '';
    this.loginNotice = '';
    try {
      await this.auth.resetPassword(this.email);
      this.loginNotice = 'Si el correo está registrado, recibirás un enlace para crear una nueva contraseña.';
    } catch (error) {
      this.loginError = errorMessage(error, 'No pudimos solicitar el restablecimiento.');
    }
  }

  private readonly onOnline = () => this.zone.run(() => (this.online = true));
  private readonly onOffline = () => this.zone.run(() => (this.online = false));

  ngOnDestroy(): void {
    this.onlineSub?.unsubscribe();
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
  }
}
