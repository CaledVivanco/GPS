import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { GuideRoutingModule } from './guide-routing.module';
import { GuideComponent } from './guide.component';

@NgModule({ declarations: [GuideComponent], imports: [SharedModule, GuideRoutingModule] })
export class GuideModule {}
