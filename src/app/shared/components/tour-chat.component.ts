import { AfterViewChecked, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { Component as AngComponent } from '@angular/core';
import { Subscription } from 'rxjs';
import { AppRole, ChatMessage } from '../../core/models/domain.models';
import { ChatService } from '../../core/services/chat.service';

@AngComponent({
  selector: 'app-tour-chat',
  standalone: false,
  template: `
    <section class="chat" aria-label="Canal de comunicación del recorrido">
      <div class="chat-head">
        <div>
          <span class="eyebrow">Canal del grupo</span>
          <h3>Comunicación del recorrido</h3>
        </div>
        <span class="chip info"><lucide-icon name="message-circle" [size]="14"></lucide-icon>{{ messages.length }} mensaje{{ messages.length === 1 ? '' : 's' }}</span>
      </div>
      <div class="chat-list" #list role="log" aria-live="polite" aria-relevant="additions">
        <div *ngIf="!messages.length" class="chat-empty">
          <lucide-icon name="message-square-text" [size]="24" aria-hidden="true"></lucide-icon>
          <p>Aún no hay mensajes. Usa este canal para coordinar con tu guía y el equipo de apoyo.</p>
        </div>
        <article *ngFor="let message of messages; trackBy: trackMessage" class="message" [class.mine]="message.senderUid === senderUid">
          <div class="message-meta"><strong>{{ message.senderName }}</strong><span>{{ roleName(message.senderRole) }} · {{ time(message.createdAt) }}</span></div>
          <p>{{ message.text }}</p>
        </article>
      </div>
      <form class="chat-form" (ngSubmit)="send()">
        <label class="sr-only" for="chat-message-input">Escribe un mensaje</label>
        <input id="chat-message-input" name="text" class="input" [(ngModel)]="draft" maxlength="500" autocomplete="off" placeholder="Escribe al grupo…" [disabled]="sending || disabled" />
        <button type="submit" class="btn btn-primary btn-icon" [disabled]="sending || disabled || !draft.trim()" aria-label="Enviar mensaje">
          <lucide-icon name="send" [size]="18"></lucide-icon>
        </button>
      </form>
      <p class="chat-error" role="alert" *ngIf="error">{{ error }}</p>
      <p class="fine-print chat-note">Los mensajes no sustituyen una llamada de emergencia. Si hay peligro, activa SOS o llama al 123.</p>
    </section>
  `,
  styles: [`
    .chat { display: flex; min-height: 360px; flex-direction: column; }
    .chat-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
    .chat-head .eyebrow { margin-bottom: 4px; }
    .chat-head h3 { margin: 0; }
    .chat-list { display: flex; max-height: 300px; min-height: 150px; padding: 12px; flex: 1; flex-direction: column; gap: 10px; overflow-y: auto; border: 1px solid var(--line); border-radius: 16px; background: var(--sand-100); }
    .chat-empty { display: flex; margin: auto; max-width: 280px; align-items: center; flex-direction: column; gap: 8px; color: var(--muted); text-align: center; }
    .chat-empty p { margin: 0; font-size: .86rem; }
    .message { max-width: 86%; align-self: flex-start; padding: 9px 12px; border-radius: 5px 15px 15px 15px; background: var(--white); box-shadow: 0 2px 8px rgba(4,30,43,.06); }
    .message.mine { align-self: flex-end; border-radius: 15px 5px 15px 15px; color: var(--white); background: var(--ocean-700); }
    .message-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 7px; margin-bottom: 2px; font-size: .72rem; }
    .message-meta strong { font-weight: 760; }
    .message-meta span { opacity: .7; }
    .message p { margin: 0; font-size: .9rem; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
    .chat-form { display: flex; gap: 8px; margin-top: 10px; }
    .chat-form .input { min-height: 46px; }
    .chat-form .btn-icon { width: 46px; height: 46px; flex-basis: 46px; border-radius: 14px; }
    .chat-error { margin: 8px 0 0; color: var(--coral-600); font-size: .82rem; font-weight: 650; }
    .chat-note { margin: 9px 0 0; }
  `]
})
export class TourChatComponent implements OnChanges, AfterViewChecked, OnDestroy {
  @Input() tourId = '';
  @Input() senderUid = '';
  @Input() senderName = '';
  @Input() senderRole: AppRole = 'tourist';
  @Input() disabled = false;
  @ViewChild('list') list?: ElementRef<HTMLDivElement>;
  messages: ChatMessage[] = [];
  draft = '';
  sending = false;
  error = '';
  private subscription?: Subscription;
  private shouldScroll = false;

  constructor(private readonly chat: ChatService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tourId']) {
      this.subscription?.unsubscribe();
      this.messages = [];
      if (this.tourId) {
        this.subscription = this.chat.watchMessages(this.tourId).subscribe({
          next: (messages) => {
            this.messages = messages;
            this.shouldScroll = true;
          },
          error: () => {
            this.error = 'No se pudo abrir el canal de mensajes.';
          }
        });
      }
    }
  }

  ngAfterViewChecked(): void {
    if (this.shouldScroll && this.list) {
      this.list.nativeElement.scrollTop = this.list.nativeElement.scrollHeight;
      this.shouldScroll = false;
    }
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text || this.sending || this.disabled) return;
    this.sending = true;
    this.error = '';
    try {
      await this.chat.send(this.tourId, {
        senderUid: this.senderUid,
        senderName: this.senderName,
        senderRole: this.senderRole,
        text
      });
      this.draft = '';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'No se pudo enviar el mensaje.';
    } finally {
      this.sending = false;
    }
  }

  roleName(role: AppRole): string {
    return role === 'admin' ? 'Administración' : role === 'guide' ? 'Guía' : role === 'staff' ? 'Seguridad' : 'Turista';
  }

  time(timestamp: number): string {
    return new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' }).format(timestamp);
  }

  trackMessage(_index: number, message: ChatMessage): string | undefined {
    return message.id;
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }
}
