import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';
import { CachedTourSnapshot, PendingSosRecord, SosAlert } from '../models/domain.models';

interface VivaGoDatabase extends DBSchema {
  pending_sos: { key: string; value: PendingSosRecord; indexes: { 'by-created-at': number } };
  tour_snapshots: { key: string; value: CachedTourSnapshot };
  own_alerts: { key: string; value: SosAlert };
}

@Injectable({ providedIn: 'root' })
export class IdbService {
  private databasePromise?: Promise<IDBPDatabase<VivaGoDatabase>>;

  constructor() {
    this.databasePromise = this.open();
  }

  private open(): Promise<IDBPDatabase<VivaGoDatabase>> {
    return openDB<VivaGoDatabase>('vivago-gps', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('pending_sos')) {
          const store = db.createObjectStore('pending_sos', { keyPath: 'id' });
          store.createIndex('by-created-at', 'createdAt');
        }
        if (!db.objectStoreNames.contains('tour_snapshots')) db.createObjectStore('tour_snapshots', { keyPath: 'tourId' });
        if (!db.objectStoreNames.contains('own_alerts')) db.createObjectStore('own_alerts', { keyPath: 'id' });
      }
    });
  }

  private async db(): Promise<IDBPDatabase<VivaGoDatabase>> {
    if (!this.databasePromise) this.databasePromise = this.open();
    return this.databasePromise;
  }

  async putPending(record: PendingSosRecord): Promise<void> {
    await (await this.db()).put('pending_sos', record);
  }

  async removePending(id: string): Promise<void> {
    await (await this.db()).delete('pending_sos', id);
  }

  async getPending(): Promise<PendingSosRecord[]> {
    return (await this.db()).getAllFromIndex('pending_sos', 'by-created-at');
  }

  async saveTourSnapshot(snapshot: CachedTourSnapshot): Promise<void> {
    await (await this.db()).put('tour_snapshots', snapshot);
  }

  async getTourSnapshot(tourId: string): Promise<CachedTourSnapshot | undefined> {
    return (await this.db()).get('tour_snapshots', tourId);
  }

  async putOwnAlert(alert: SosAlert): Promise<void> {
    await (await this.db()).put('own_alerts', alert);
  }

  async getOwnAlert(id: string): Promise<SosAlert | undefined> {
    return (await this.db()).get('own_alerts', id);
  }

  async clearOperationalCache(): Promise<void> {
    const db = await this.db();
    await db.clear('tour_snapshots');
  }
}
