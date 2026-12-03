import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AiChatService, ChatError, ChatMessage } from './ai-chat.service';

/**
 * ASSISTANT: a prompt box for the mesh's own model server. History lives only in this page (memory),
 * so closing or reloading clears it; nothing is stored. Replies are shown as plain text, never HTML.
 */
@Component({
  selector: 'hug-user-ai-chat',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './ai-chat.component.html',
  styleUrl: './ai-chat.component.scss',
})
export class AiChatComponent implements OnInit {
  private readonly chat = inject(AiChatService);

  readonly models = signal<string[]>([]);
  readonly model = signal('');
  readonly messages = signal<ChatMessage[]>([]);
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly unavailable = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly status = signal('');
  draft = '';

  private abort: AbortController | null = null;

  async ngOnInit(): Promise<void> {
    try {
      const names = await this.chat.models();
      this.models.set(names);
      this.model.set(names[0] ?? '');
      if (names.length === 0) this.unavailable.set('No chat model is installed on this mesh yet.');
    } catch (e) {
      this.unavailable.set(e instanceof ChatError ? e.message : 'The assistant could not be reached.');
    } finally {
      this.loading.set(false);
    }
  }

  onModelChange(value: string): void {
    this.model.set(value);
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void this.send();
    }
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text || this.busy() || !this.model()) return;
    this.draft = '';
    this.error.set(null);
    this.status.set('');
    const history: ChatMessage[] = [...this.messages(), { role: 'user', content: text }];
    this.messages.set([...history, { role: 'assistant', content: '' }]);
    this.busy.set(true);
    this.abort = new AbortController();
    try {
      await this.chat.stream(this.model(), history, (piece) => this.append(piece), this.abort.signal);
      this.status.set('Reply finished.');
    } catch (e) {
      if (this.abort?.signal.aborted) {
        this.status.set('Stopped.');
      } else {
        this.error.set(e instanceof ChatError ? e.message : 'The reply could not be completed.');
      }
    } finally {
      this.dropEmptyReply();
      this.busy.set(false);
      this.abort = null;
    }
  }

  stop(): void {
    this.abort?.abort();
  }

  newChat(): void {
    this.stop();
    this.messages.set([]);
    this.error.set(null);
    this.status.set('Started a new conversation.');
  }

  private append(piece: string): void {
    const all = this.messages();
    const last = all[all.length - 1];
    this.messages.set([...all.slice(0, -1), { ...last, content: last.content + piece }]);
  }

  private dropEmptyReply(): void {
    const all = this.messages();
    const last = all[all.length - 1];
    if (last && last.role === 'assistant' && last.content === '') this.messages.set(all.slice(0, -1));
  }
}
