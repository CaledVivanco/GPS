import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { guestOnlyGuard, roleGuard } from './core/auth/role.guard';

const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'acceder'
  },
  {
    path: 'acceder',
    canActivate: [guestOnlyGuard],
    loadChildren: () => import('./modules/access/access.module').then((module) => module.AccessModule),
    title: 'Acceso · VivaGo GPS'
  },
  {
    path: 'tour',
    canActivate: [roleGuard],
    data: { roles: ['tourist'] },
    loadChildren: () => import('./modules/tourist/tourist.module').then((module) => module.TouristModule),
    title: 'Mi recorrido · VivaGo GPS'
  },
  {
    path: 'guia',
    canActivate: [roleGuard],
    data: { roles: ['guide'] },
    loadChildren: () => import('./modules/guide/guide.module').then((module) => module.GuideModule),
    title: 'Modo guía · VivaGo GPS'
  },
  {
    path: 'staff',
    canActivate: [roleGuard],
    data: { roles: ['staff'] },
    loadChildren: () => import('./modules/staff/staff.module').then((module) => module.StaffModule),
    title: 'Central de seguridad · VivaGo GPS'
  },
  {
    path: 'admin',
    canActivate: [roleGuard],
    data: { roles: ['admin'] },
    loadChildren: () => import('./modules/admin/admin.module').then((module) => module.AdminModule),
    title: 'Administración · VivaGo GPS'
  },
  { path: '**', redirectTo: '' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
