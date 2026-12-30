import { Injectable, NgZone } from '@angular/core';
import { limitToLast, onValue, orderByChild, push, query, ref, serverTimestamp, set } from 'firebase/database';
import { Observable } from 'rxjs';
import { ChatMessage } from '../models/domain.models';
import { FirebaseService } from '../firebase/firebase.service';

@Injectable({ providedIn: 'root' })
export class ChatService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly zone: NgZone
  ) {}

  watchMessages(tourId: string): Observable<ChatMessage[]> {
    const messagesQuery = query(ref(this.firebase.db, `messages/${tourId}`), orderByChild('createdAt'), limitToLast(100));
    return new Observable<ChatMessage[]>((subscriber) => {
      const unsubscribe = onValue(
        messagesQuery,
        (snapshot) => {
          const raw = snapshot.val() as Record<string, Omit<ChatMessage, 'id'>> | null;
          const messages = raw
            ? Object.entries(raw)
                .map(([id, message]) => ({ ...message, id, createdAt: typeof message.createdAt === 'number' ? message.createdAt : Date.now() }))
                .sort((a, b) => a.createdAt - b.createdAt)
            : [];
          this.zone.run(() => subscriber.next(messages));
        },
        (error) => subscriber.error(error)
      );
      return unsubscribe;
    });
  }

  async send(tourId: string, message: Omit<ChatMessage, 'id' | 'createdAt'>): Promise<void> {
    const text = message.text.trim();
    if (!text || text.length > 500) throw new Error('El mensaje debe tener entre 1 y 500 caracteres.');
    const messageRef = push(ref(this.firebase.db, `messages/${tourId}`));
    await set(messageRef, { ...message, text, createdAt: serverTimestamp() });
  }
}
