import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ConnectivityService implements OnDestroy {
  private readonly onlineSubject: BehaviorSubject<boolean>;
  readonly online$: Observable<boolean>;

  private readonly handleOnline = () => this.zone.run(() => this.onlineSubject.next(true));
  private readonly handleOffline = () => this.zone.run(() => this.onlineSubject.next(false));

  constructor(private readonly zone: NgZone) {
    this.onlineSubject = new BehaviorSubject<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
    this.online$ = this.onlineSubject.asObservable();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
  }

  get online(): boolean {
    return this.onlineSubject.value;
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
  }
}
