import { Injectable, NgZone, OnDestroy } from '@angular/core';
import {
  User,
  getAdditionalUserInfo,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  Unsubscribe
} from 'firebase/auth';
import { onValue, ref, Unsubscribe as DataUnsubscribe } from 'firebase/database';
import { BehaviorSubject, filter, firstValueFrom, Observable } from 'rxjs';
import { AppUser, TemporarySession } from '../models/domain.models';
import { FirebaseService } from '../firebase/firebase.service';
import { ROLE_HOME } from '../../shared/utilities/domain-utils';

export interface AuthState {
  ready: boolean;
  user: AppUser | null;
  session: TemporarySession | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly stateSubject = new BehaviorSubject<AuthState>({ ready: false, user: null, session: null });
  readonly state$: Observable<AuthState> = this.stateSubject.asObservable();
  private profileUnsubscribe?: DataUnsubscribe;
  private sessionUnsubscribe?: DataUnsubscribe;
  private authUnsubscribe?: Unsubscribe;
  private expiryTimer?: number;
  private missingSessionTimer?: number;
  private disposed = false;

  constructor(
    private readonly firebase: FirebaseService,
    private readonly zone: NgZone
  ) {
    if (!this.firebase.isConfigured) {
      this.stateSubject.next({ ready: true, user: null, session: null });
      return;
    }
    this.authUnsubscribe = onAuthStateChanged(
      this.firebase.auth,
      (firebaseUser) => this.zone.run(() => void this.handleAuthUser(firebaseUser)),
      () => this.zone.run(() => this.stateSubject.next({ ready: true, user: null, session: null }))
    );
  }

  get snapshot(): AuthState {
    return this.stateSubject.value;
  }

  get user(): AppUser | null {
    return this.stateSubject.value.user;
  }

  get session(): TemporarySession | null {
    return this.stateSubject.value.session;
  }

  async waitUntilReady(): Promise<AuthState> {
    if (this.stateSubject.value.ready) return this.stateSubject.value;
    return firstValueFrom(this.state$.pipe(filter((state) => state.ready)));
  }

  async login(email: string, password: string): Promise<AppUser> {
    if (!this.firebase.isConfigured) {
      throw new Error('Firebase aún no está configurado. Completa src/environments/environment.prod.ts.');
    }
    try {
      await signInWithEmailAndPassword(this.firebase.auth, email.trim().toLowerCase(), password);
    } catch (error) {
      throw new Error(this.translateAuthError(error));
    }
    const state = await firstValueFrom(
      this.state$.pipe(filter((value) => value.ready && (!!value.user || !!value.session) || !this.firebase.auth.currentUser))
    );
    if (!state.user) {
      await signOut(this.firebase.auth);
      throw new Error('Esta cuenta está inactiva o no tiene un perfil operativo válido.');
    }
    return state.user;
  }

  async resetPassword(email: string): Promise<void> {
    if (!email.trim()) throw new Error('Escribe tu correo primero.');
    try {
      await sendPasswordResetEmail(this.firebase.auth, email.trim().toLowerCase());
    } catch (error) {
      throw new Error(this.translateAuthError(error));
    }
  }

  async logout(): Promise<void> {
    this.clearProfileListener();
    this.sessionUnsubscribe?.();
    this.sessionUnsubscribe = undefined;
    await signOut(this.firebase.auth);
    this.stateSubject.next({ ready: true, user: null, session: null });
  }

  homeForCurrentRole(): string {
    const state = this.stateSubject.value;
    if (state.user) return ROLE_HOME[state.user.role];
    if (state.session) return ROLE_HOME.tourist;
    return '/acceder';
  }

  private async handleAuthUser(firebaseUser: User | null): Promise<void> {
    this.clearProfileListener();
    this.sessionUnsubscribe?.();
    this.sessionUnsubscribe = undefined;
    if (this.expiryTimer) window.clearTimeout(this.expiryTimer);

    if (!firebaseUser) {
      this.stateSubject.next({ ready: true, user: null, session: null });
      return;
    }

    try {
      if (firebaseUser.isAnonymous) {
        this.observeTouristSession(firebaseUser);
        return;
      }
      this.observeOperationalProfile(firebaseUser);
    } catch {
      await signOut(this.firebase.auth);
      this.stateSubject.next({ ready: true, user: null, session: null });
    }
  }

  private observeOperationalProfile(firebaseUser: User): void {
    const profileRef = ref(this.firebase.db, `users/${firebaseUser.uid}`);
    let emitted = false;
    this.profileUnsubscribe = onValue(
      profileRef,
      (snapshot) => {
        if (this.disposed) return;
        emitted = true;
        const user = snapshot.exists() ? ({ ...snapshot.val(), uid: firebaseUser.uid } as AppUser) : null;
        if (!user || !user.active || !['admin', 'guide', 'staff'].includes(user.role)) {
          this.zone.run(() => void this.logoutWithoutNotification());
          return;
        }
        this.zone.run(() => this.stateSubject.next({ ready: true, user, session: null }));
      },
      () => {
        if (!emitted) this.zone.run(() => this.stateSubject.next({ ready: true, user: null, session: null }));
      }
    );
  }

  private observeTouristSession(firebaseUser: User): void {
    const sessionRef = ref(this.firebase.db, `temporarySessions/${firebaseUser.uid}`);
    let emitted = false;
    this.sessionUnsubscribe = onValue(
      sessionRef,
      (snapshot) => {
        if (this.disposed) return;
        emitted = true;
        const session = snapshot.exists() ? ({ ...snapshot.val(), uid: firebaseUser.uid } as TemporarySession) : null;
        const now = Date.now();
        if (!session) {
          if (this.missingSessionTimer) window.clearTimeout(this.missingSessionTimer);
          this.missingSessionTimer = window.setTimeout(() => void this.logoutWithoutNotification(), 5000);
          return;
        }
        if (this.missingSessionTimer) {
          window.clearTimeout(this.missingSessionTimer);
          this.missingSessionTimer = undefined;
        }
        if (session.revoked || session.expiresAt <= now || !session.tourId) {
          this.zone.run(() => void this.logoutWithoutNotification());
          return;
        }
        this.zone.run(() => {
          this.stateSubject.next({ ready: true, user: null, session });
          if (this.expiryTimer) window.clearTimeout(this.expiryTimer);
          this.expiryTimer = window.setTimeout(() => void this.logoutWithoutNotification(), Math.max(1000, session.expiresAt - Date.now() + 250));
        });
      },
      () => {
        if (!emitted) this.zone.run(() => void this.logoutWithoutNotification());
      }
    );
  }

  private async logoutWithoutNotification(): Promise<void> {
    this.clearProfileListener();
    this.sessionUnsubscribe?.();
    this.sessionUnsubscribe = undefined;
    try {
      await signOut(this.firebase.auth);
    } finally {
      this.stateSubject.next({ ready: true, user: null, session: null });
    }
  }

  private clearProfileListener(): void {
    this.profileUnsubscribe?.();
    this.profileUnsubscribe = undefined;
  }

  private translateAuthError(error: unknown): string {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Correo o contraseña incorrectos.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos. Espera unos minutos antes de volver a intentar.';
      case 'auth/network-request-failed':
        return 'No hay conexión con el servicio de autenticación.';
      case 'auth/invalid-email':
        return 'El correo electrónico no es válido.';
      default:
        return 'No pudimos iniciar sesión. Intenta nuevamente.';
    }
  }

  ngOnDestroy(): void {
    this.disposed = true;
    this.authUnsubscribe?.();
    this.clearProfileListener();
    this.sessionUnsubscribe?.();
    if (this.expiryTimer) window.clearTimeout(this.expiryTimer);
    if (this.missingSessionTimer) window.clearTimeout(this.missingSessionTimer);
  }
}
