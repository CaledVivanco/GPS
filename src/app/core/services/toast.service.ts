import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { ToastMessage } from '../models/domain.models';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly toastsSubject = new BehaviorSubject<ToastMessage[]>([]);
  readonly toasts$: Observable<ToastMessage[]> = this.toastsSubject.asObservable();
  private nextId = 1;

  show(kind: ToastMessage['kind'], title: string, detail?: string, durationMs = 4500): void {
    const id = this.nextId++;
    this.toastsSubject.next([...this.toastsSubject.value, { id, kind, title, detail }]);
    window.setTimeout(() => this.dismiss(id), durationMs);
  }

  success(title: string, detail?: string): void {
    this.show('success', title, detail);
  }

  error(title: string, detail?: string): void {
    this.show('error', title, detail, 6500);
  }

  info(title: string, detail?: string): void {
    this.show('info', title, detail);
  }

  warning(title: string, detail?: string): void {
    this.show('warning', title, detail, 6000);
  }

  dismiss(id: number): void {
    this.toastsSubject.next(this.toastsSubject.value.filter((toast) => toast.id !== id));
  }
}
