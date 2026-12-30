import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { TouristRoutingModule } from './tourist-routing.module';
import { TouristComponent } from './tourist.component';

@NgModule({
  declarations: [TouristComponent],
  imports: [SharedModule, TouristRoutingModule]
})
export class TouristModule {}
