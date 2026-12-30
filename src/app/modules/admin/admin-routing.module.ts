import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminAlertsComponent } from './alerts/admin-alerts.component';
import { AdminOverviewComponent } from './overview/admin-overview.component';
import { AdminShellComponent } from './shell/admin-shell.component';
import { AdminTeamComponent } from './team/admin-team.component';
import { AdminTourDetailComponent } from './tour-detail/admin-tour-detail.component';
import { AdminToursComponent } from './tours/admin-tours.component';

const routes: Routes = [
  {
    path: '',
    component: AdminShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'resumen' },
      { path: 'resumen', component: AdminOverviewComponent, data: { title: 'Inicio' }, title: 'Inicio · VivaGo GPS' },
      { path: 'recorridos', component: AdminToursComponent, data: { title: 'Recorridos' }, title: 'Recorridos · VivaGo GPS' },
      { path: 'recorridos/:id', component: AdminTourDetailComponent, data: { title: 'Detalle del recorrido' }, title: 'Recorrido · VivaGo GPS' },
      { path: 'alertas', component: AdminAlertsComponent, data: { title: 'Emergencias' }, title: 'Emergencias · VivaGo GPS' },
      { path: 'equipo', component: AdminTeamComponent, data: { title: 'Personal' }, title: 'Personal · VivaGo GPS' }
    ]
  }
];

@NgModule({ imports: [RouterModule.forChild(routes)], exports: [RouterModule] })
export class AdminRoutingModule {}
