import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { AppUser } from '../models/domain.models';

export interface NotificationState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  registered: boolean;
  soundEnabled: boolean;
  busy: boolean;
  error: string | null;
}

/**
 * Avisos locales de la central mientras la PWA está abierta.
 * El plan gratuito Spark no permite Cloud Functions para envío FCM autenticado.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService implements OnDestroy {
  private readonly stateSubject = new BehaviorSubject<NotificationState>({
    supported: typeof window !== 'undefined' && 'Notification' in window,
    permission: typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
    registered: typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted',
    soundEnabled: localStorage.getItem('vivago.sound') !== 'off',
    busy: false,
    error: null
  });
  readonly state$: Observable<NotificationState> = this.stateSubject.asObservable();
  private audioContext: AudioContext | null = null;

  constructor(private readonly zone: NgZone) {}

  get state(): NotificationState {
    return this.stateSubject.value;
  }

  initialize(_user: AppUser): void {
    if (!this.state.supported) {
      this.patch({ permission: 'unsupported', registered: false });
      return;
    }
    const permission = Notification.permission;
    this.patch({ permission, registered: permission === 'granted' });
  }

  async requestPermission(user?: AppUser): Promise<void> {
    if (!user || !this.state.supported) {
      this.patch({ error: 'Este navegador no admite avisos del sistema.' });
      return;
    }
    this.patch({ busy: true, error: null });
    try {
      const permission = await Notification.requestPermission();
      const registered = permission === 'granted';
      this.patch({ permission, registered, busy: false, error: registered ? null : 'Permiso no concedido. Puedes habilitarlo desde los ajustes del navegador.' });
      if (registered) {
        this.playAlertSound();
        this.showLocalAlert('Avisos VivaGo activados', 'Recibirás avisos locales de nuevas alertas mientras este panel permanezca abierto.');
      }
    } catch {
      this.patch({ busy: false, registered: false, error: 'No se pudieron activar los avisos del sistema.' });
    }
  }

  unregister(): void {
    this.patch({ registered: false });
  }

  setSoundEnabled(enabled: boolean): void {
    localStorage.setItem('vivago.sound', enabled ? 'on' : 'off');
    this.patch({ soundEnabled: enabled });
    if (enabled) this.playAlertSound();
  }

  showLocalAlert(title: string, body: string, tag?: string): void {
    if (!this.state.registered || !this.state.supported || Notification.permission !== 'granted') return;
    try {
      new Notification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag });
    } catch {
      // Algunos navegadores móviles solo permiten Notification a través del Service Worker.
    }
  }

  playAlertSound(): void {
    if (!this.state.soundEnabled) return;
    try {
      const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      this.audioContext ??= new Context();
      if (this.audioContext.state === 'suspended') void this.audioContext.resume();
      const now = this.audioContext.currentTime;
      [0, 0.18, 0.36].forEach((offset, index) => {
        const oscillator = this.audioContext!.createOscillator();
        const gain = this.audioContext!.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = index === 1 ? 740 : 880;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
        oscillator.connect(gain).connect(this.audioContext!.destination);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.15);
      });
    } catch {
      // WebAudio puede requerir un primer gesto del usuario.
    }
  }

  private patch(patch: Partial<NotificationState>): void {
    this.stateSubject.next({ ...this.stateSubject.value, ...patch });
  }

  ngOnDestroy(): void {
    this.audioContext?.close().catch(() => undefined);
  }
}
