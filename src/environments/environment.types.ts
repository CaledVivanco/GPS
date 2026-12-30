export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  appId: string;
  messagingSenderId: string;
  measurementId?: string;
}

export interface VivaGoEnvironment {
  production: boolean;
  useEmulators: boolean;
  firebase: FirebaseWebConfig;
  vapidKey: string;
  mapTileUrl: string;
  mapAttribution: string;
  gpsMinIntervalMs: number;
  locationStaleAfterMs: number;
}
