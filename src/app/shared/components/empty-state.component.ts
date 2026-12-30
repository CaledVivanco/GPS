import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: false,
  template: `
    <div class="empty-state">
      <span class="empty-icon" aria-hidden="true"><lucide-icon [name]="icon" [size]="28"></lucide-icon></span>
      <h3>{{ title }}</h3>
      <p>{{ body }}</p>
      <ng-content></ng-content>
    </div>
  `
})
export class EmptyStateComponent {
  @Input() icon = 'compass';
  @Input() title = '';
  @Input() body = '';
}
