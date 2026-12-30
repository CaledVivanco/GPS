import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AdminRoutingModule } from './admin-routing.module';
import { AdminAlertsComponent } from './alerts/admin-alerts.component';
import { AdminOverviewComponent } from './overview/admin-overview.component';
import { AdminShellComponent } from './shell/admin-shell.component';
import { AdminTeamComponent } from './team/admin-team.component';
import { AdminTourDetailComponent } from './tour-detail/admin-tour-detail.component';
import { AdminToursComponent } from './tours/admin-tours.component';

@NgModule({
  declarations: [AdminShellComponent, AdminOverviewComponent, AdminToursComponent, AdminTourDetailComponent, AdminAlertsComponent, AdminTeamComponent],
  imports: [SharedModule, AdminRoutingModule]
})
export class AdminModule {}
