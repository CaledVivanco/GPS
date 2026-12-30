import type { VivaGoEnvironment } from './environment.types';
export type { FirebaseWebConfig, VivaGoEnvironment } from './environment.types';

export const environment: VivaGoEnvironment = {
  production: false,
  useEmulators: false,
  firebase: {
    apiKey: "AIzaSyAWn9eg6GTW4TrBb-i65yLcYgZ3weLhPT0",
    authDomain: "gps-viavgo.firebaseapp.com",
    databaseURL: "https://gps-viavgo-default-rtdb.firebaseio.com",
    projectId: "gps-viavgo",
    appId: "1:739677943270:web:8855aadaa74f03ec769227",
    messagingSenderId: "739677943270",
    measurementId: "G-93HH6LCSWT"
  },
  vapidKey: "",
  mapTileUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  mapAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  gpsMinIntervalMs: 5000,
  locationStaleAfterMs: 30000
};
