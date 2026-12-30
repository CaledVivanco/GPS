import { Injectable } from '@angular/core';
import { FirebaseApp, FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import { Database, connectDatabaseEmulator, getDatabase } from 'firebase/database';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FirebaseService {
  readonly app: FirebaseApp;
  readonly auth: Auth;
  readonly db: Database;
  readonly isConfigured: boolean;

  constructor() {
    this.isConfigured =
      environment.useEmulators ||
      (!environment.firebase.apiKey.startsWith('REPLACE_') && !environment.firebase.projectId.startsWith('REPLACE_'));

    const options: FirebaseOptions = { ...environment.firebase };
    this.app = getApps().length ? getApp() : initializeApp(options);
    this.auth = getAuth(this.app);
    this.db = getDatabase(this.app);

    if (environment.useEmulators) {
      connectAuthEmulator(this.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectDatabaseEmulator(this.db, '127.0.0.1', 9000);
    }
  }
}
