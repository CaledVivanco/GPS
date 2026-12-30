import { PendingSosRecord } from '../models/domain.models';

export interface OutboxPersistence {
  getPending(): Promise<PendingSosRecord[]>;
  putPending(record: PendingSosRecord): Promise<void>;
  removePending(id: string): Promise<void>;
}

export type OutboxSendResult = 'delivered' | 'retry' | 'rejected';

export interface OutboxSyncSummary {
  attempted: number;
  delivered: number;
  pending: number;
  rejected: number;
}

/**
 * Cola durable de SOS. El identificador se crea una sola vez y se reutiliza en
 * cada reintento; el backend rechaza cualquier escritura sobre un ID existente.
 */
export class SosOutbox {
  constructor(private readonly persistence: OutboxPersistence) {}

  async enqueue(record: PendingSosRecord): Promise<void> {
    await this.persistence.putPending(record);
  }

  async list(): Promise<PendingSosRecord[]> {
    return this.persistence.getPending();
  }

  async sync(isOnline: boolean, send: (record: PendingSosRecord) => Promise<OutboxSendResult>): Promise<OutboxSyncSummary> {
    const records = await this.persistence.getPending();
    const summary: OutboxSyncSummary = { attempted: 0, delivered: 0, pending: records.length, rejected: 0 };
    if (!isOnline) return summary;
    let pending = records.length;
    for (const record of records) {
      summary.attempted++;
      let result: OutboxSendResult = 'retry';
      try {
        result = await send(record);
      } catch (error) {
        result = 'retry';
        record.lastError = error instanceof Error ? error.message : 'network-error';
      }
      if (result === 'delivered' || result === 'rejected') {
        await this.persistence.removePending(record.id);
        pending--;
        if (result === 'delivered') summary.delivered++;
        else summary.rejected++;
      } else {
        record.attempts = (record.attempts || 0) + 1;
        await this.persistence.putPending(record);
      }
    }
    summary.pending = pending;
    return summary;
  }
}
