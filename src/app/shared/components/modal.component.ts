import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';

@Component({
  selector: 'app-modal',
  standalone: false,
  template: `
    <div *ngIf="open" class="modal-backdrop" role="presentation" (mousedown)="onBackdrop($event)">
      <section class="modal-panel" [class.wide]="size === 'wide'" [class.narrow]="size === 'narrow'" role="dialog" aria-modal="true" [attr.aria-labelledby]="titleId" tabindex="-1" #panel>
        <header class="modal-head">
          <div>
            <p class="eyebrow" *ngIf="eyebrow">{{ eyebrow }}</p>
            <h2 [id]="titleId">{{ title }}</h2>
          </div>
          <button #closeButton type="button" class="icon-btn" aria-label="Cerrar ventana" (click)="requestClose()">
            <lucide-icon name="x" [size]="20"></lucide-icon>
          </button>
        </header>
        <div class="modal-content">
          <ng-content></ng-content>
        </div>
      </section>
    </div>
  `
})
export class ModalComponent implements OnChanges, OnDestroy {
  private static nextId = 0;
  @Input() open = false;
  @Input() title = '';
  @Input() eyebrow = '';
  @Input() size: 'normal' | 'wide' | 'narrow' = 'normal';
  @Input() closeOnBackdrop = true;
  @Output() closed = new EventEmitter<void>();
  @ViewChild('panel') panel?: ElementRef<HTMLElement>;
  @ViewChild('closeButton') closeButton?: ElementRef<HTMLButtonElement>;
  readonly titleId = `vg-modal-title-${++ModalComponent.nextId}`;
  private previousFocus: HTMLElement | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open']) {
      if (this.open) {
        this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        document.body.style.overflow = 'hidden';
        window.setTimeout(() => this.closeButton?.nativeElement.focus());
      } else {
        this.restore();
      }
    }
  }

  onBackdrop(event: MouseEvent): void {
    if (this.closeOnBackdrop && event.target === event.currentTarget) this.requestClose();
  }

  requestClose(): void {
    this.closed.emit();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestClose();
    }
    if (event.key === 'Tab' && this.panel) {
      const focusable = Array.from(
        this.panel.nativeElement.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  private restore(): void {
    document.body.style.overflow = '';
    this.previousFocus?.focus();
    this.previousFocus = null;
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
  }
}
