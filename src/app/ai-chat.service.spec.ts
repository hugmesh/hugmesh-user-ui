import { AiChatService, ChatError } from './ai-chat.service';

class Testable extends AiChatService {
  setFetch(f: typeof fetch): void { this.fetcher = f; }
}

function sse(chunks: string[]): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); },
  });
  return new Response(stream, { status: 200 });
}

describe('AiChatService', () => {
  let svc: Testable;
  beforeEach(() => { svc = new Testable(); });

  it('lists chat models and leaves out embedding models', async () => {
    svc.setFetch(async () => new Response(JSON.stringify({ data: [{ id: 'llama3.1:8b' }, { id: 'nomic-embed-text:latest' }] })));
    expect(await svc.models()).toEqual(['llama3.1:8b']);
  });

  it('streams deltas, including a line split across chunks, and stops at [DONE]', async () => {
    svc.setFetch(async () => sse([
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\ndata: {"choices":[{"del',
      'ta":{"content":"lo"}}]}\n\n',
      'data: [DONE]\n\ndata: {"choices":[{"delta":{"content":"IGNORED"}}]}\n\n',
    ]));
    const got: string[] = [];
    await svc.stream('m', [{ role: 'user', content: 'hi' }], (t) => got.push(t));
    expect(got.join('')).toBe('Hello');
  });

  it('ignores keep-alive and malformed lines', async () => {
    svc.setFetch(async () => sse([': keep-alive\n\n', 'data: not json\n\n', 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n']));
    const got: string[] = [];
    await svc.stream('m', [], (t) => got.push(t));
    expect(got).toEqual(['ok']);
  });

  it('sends the cookie, the model and stream:true', async () => {
    let init: RequestInit | undefined;
    svc.setFetch(async (_u, i) => { init = i; return sse(['data: [DONE]\n\n']); });
    await svc.stream('qwen', [{ role: 'user', content: 'x' }], () => undefined);
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(init?.body as string)).toEqual({ model: 'qwen', messages: [{ role: 'user', content: 'x' }], stream: true });
  });

  it('maps statuses to plain errors', async () => {
    for (const [status, kind] of [[401, 'signed-out'], [403, 'forbidden'], [404, 'unavailable'], [503, 'unavailable'], [500, 'failed']] as const) {
      svc.setFetch(async () => new Response('', { status }));
      const err = await svc.models().catch((e) => e);
      expect(err instanceof ChatError).toBeTrue();
      expect((err as ChatError).kind).toBe(kind);
    }
  });
});
