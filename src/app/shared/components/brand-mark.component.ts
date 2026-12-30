import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-brand-mark',
  standalone: false,
  template: `
    <div class="brand" [class.tone-light]="tone === 'light'" [class.compact]="compact" [class.sm]="size === 'sm'">
      <img src="/icons/icon-192.png" alt="" width="48" height="48" aria-hidden="true">
      <span class="brand-copy" *ngIf="!compact">
        <span class="brand-name">VivaGo<span class="brand-dot">.</span></span>
        <span class="brand-sub">EXPERIENCE <b>GPS</b></span>
      </span>
    </div>
  `,
  styles: [`
    .brand { display: inline-flex; align-items: center; gap: 11px; color: var(--ocean-900); }
    img { width: 46px; height: 46px; flex: 0 0 auto; border-radius: 14px; box-shadow: 0 7px 18px rgba(4,30,43,.18); }
    .brand-copy { display: flex; flex-direction: column; line-height: 1; }
    .brand-name { font-family: var(--font-display); font-size: 1.44rem; font-weight: 680; letter-spacing: -.035em; }
    .brand-dot { color: var(--gold-500); }
    .brand-sub { margin-top: 5px; color: var(--turquoise-700); font-size: .57rem; font-weight: 800; letter-spacing: .19em; }
    .brand-sub b { margin-left: 5px; padding: 2px 5px; border-radius: 5px; color: var(--ocean-950); background: var(--gold-300); letter-spacing: .08em; }
    .tone-light { color: var(--white); }
    .tone-light .brand-sub { color: var(--turquoise-300); }
    .brand.sm img { width: 38px; height: 38px; border-radius: 12px; }
    .brand.sm .brand-name { font-size: 1.22rem; }
    .brand.compact img { width: 42px; height: 42px; }
  `]
})
export class BrandMarkComponent {
  @Input() tone: 'dark' | 'light' = 'dark';
  @Input() size: 'sm' | 'md' = 'md';
  @Input() compact = false;
}
