import { NgModule, Optional, SkipSelf } from '@angular/core';

/** Los servicios de core son singletons `providedIn: 'root'`; este módulo
 * protege su importación única y mantiene explícita la frontera funcional. */
@NgModule({})
export class CoreModule {
  constructor(@Optional() @SkipSelf() parent: CoreModule | null) {
    if (parent) throw new Error('CoreModule solo debe importarse una vez, en AppModule.');
  }
}
