import { Injectable } from '@angular/core';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Why the assistant cannot be used right now; the page shows a plain sentence for each. */
export type ChatUnavailable = 'unavailable' | 'signed-out' | 'forbidden';

export class ChatError extends Error {
  constructor(message: string, readonly kind: ChatUnavailable | 'failed') {
    super(message);
  }
}

/**
 * The mesh's model server, reached through the gateway's OpenAI-compatible `/v1` API with the
 * HttpOnly session cookie (same origin, so no token is handled here). The gateway enforces the
 * member floor; this class only translates its answers. Replies are streamed as server-sent events.
 */
@Injectable({ providedIn: 'root' })
export class AiChatService {
  /** Overridable in tests. */
  protected fetcher: typeof fetch = (input, init) => fetch(input, init);

  /** Chat models only: embedding models cannot answer a prompt. */
  async models(): Promise<string[]> {
    const r = await this.fetcher('/v1/models', { credentials: 'include', cache: 'no-store' });
    this.check(r);
    const body = (await r.json()) as { data?: { id: string }[] };
    return (body.data ?? []).map((m) => m.id).filter((id) => !/embed/i.test(id));
  }

  /** Streams the assistant's reply, calling `onDelta` with each piece; resolves when it is complete. */
  async stream(model: string, messages: ChatMessage[], onDelta: (text: string) => void, signal?: AbortSignal): Promise<void> {
    const r = await this.fetcher('/v1/chat/completions', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ model, messages, stream: true }),
      signal,
    });
    this.check(r);
    if (!r.body) throw new ChatError('The server sent no reply.', 'failed');
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!this.handleLine(line, onDelta)) return;
      }
    }
    this.handleLine(buffer.trim(), onDelta);
  }

  /** @returns false once the stream says it is done. */
  private handleLine(line: string, onDelta: (text: string) => void): boolean {
    if (!line.startsWith('data:')) return true;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return false;
    try {
      const piece = (JSON.parse(data) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content;
      if (piece) onDelta(piece);
    } catch {
      /* a partial or keep-alive line is not an error */
    }
    return true;
  }

  private check(r: Response): void {
    if (r.ok) return;
    if (r.status === 401) throw new ChatError('Sign in to use the assistant.', 'signed-out');
    if (r.status === 403) throw new ChatError('Your account cannot use the assistant.', 'forbidden');
    if (r.status === 404 || r.status === 502 || r.status === 503) {
      throw new ChatError('The assistant is not available on this mesh.', 'unavailable');
    }
    throw new ChatError(`The assistant could not answer (error ${r.status}).`, 'failed');
  }
}
