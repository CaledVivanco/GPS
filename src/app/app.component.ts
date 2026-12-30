import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  standalone: false,
  template: `
    <a class="skip-link" href="#contenido-principal">Saltar al contenido principal</a>
    <router-outlet></router-outlet>
    <app-toast-host></app-toast-host>
  `
})
export class AppComponent {}
