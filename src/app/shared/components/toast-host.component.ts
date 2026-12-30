import { Component } from '@angular/core';
import { Observable } from 'rxjs';
import { ToastMessage } from '../../core/models/domain.models';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-toast-host',
  standalone: false,
  template: `
    <div class="toast-host" aria-live="polite" aria-atomic="false">
      <div *ngFor="let toast of toasts$ | async; trackBy: trackById" class="toast" [class]="'toast ' + toast.kind" role="status">
        <span class="toast-icon" aria-hidden="true">
          <lucide-icon [name]="iconFor(toast.kind)" [size]="18"></lucide-icon>
        </span>
        <div>
          <strong>{{ toast.title }}</strong>
          <p *ngIf="toast.detail">{{ toast.detail }}</p>
        </div>
        <button type="button" class="toast-close" aria-label="Cerrar notificación" (click)="dismiss(toast.id)">
          <lucide-icon name="x" [size]="17"></lucide-icon>
        </button>
      </div>
    </div>
  `
})
export class ToastHostComponent {
  readonly toasts$: Observable<ToastMessage[]>;
  constructor(private readonly toast: ToastService) {
    this.toasts$ = toast.toasts$;
  }
  iconFor(kind: ToastMessage['kind']): string {
    return kind === 'success' ? 'check-circle-2' : kind === 'error' ? 'circle-alert' : kind === 'warning' ? 'triangle-alert' : 'info';
  }
  dismiss(id: number): void {
    this.toast.dismiss(id);
  }
  trackById(_index: number, toast: ToastMessage): number {
    return toast.id;
  }
}
