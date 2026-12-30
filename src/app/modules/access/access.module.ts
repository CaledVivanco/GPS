import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AccessRoutingModule } from './access-routing.module';
import { AccessComponent } from './access.component';

@NgModule({
  declarations: [AccessComponent],
  imports: [SharedModule, AccessRoutingModule]
})
export class AccessModule {}
