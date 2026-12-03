import { TestBed } from '@angular/core/testing';
import { AiChatComponent } from './ai-chat.component';
import { AiChatService, ChatError } from './ai-chat.service';

describe('AiChatComponent', () => {
  let svc: jasmine.SpyObj<AiChatService>;
  const q = (f: { nativeElement: unknown }, sel: string) => (f.nativeElement as HTMLElement).querySelector(sel);

  async function create() {
    const f = TestBed.createComponent(AiChatComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f;
  }

  beforeEach(() => {
    svc = jasmine.createSpyObj<AiChatService>('AiChatService', ['models', 'stream']);
    svc.models.and.resolveTo(['llama3.1:8b', 'qwen3:8b']);
    TestBed.configureTestingModule({ imports: [AiChatComponent], providers: [{ provide: AiChatService, useValue: svc }] });
  });

  it('shows the models and an empty conversation', async () => {
    const f = await create();
    expect(f.nativeElement.querySelectorAll('#ai-model option').length).toBe(2);
    expect(q(f, '.empty')).not.toBeNull();
  });

  it('says so, in an alert, when the assistant is unavailable', async () => {
    svc.models.and.rejectWith(new ChatError('The assistant is not available on this mesh.', 'unavailable'));
    const f = await create();
    expect(q(f, '[data-testid="ai-unavailable"]')?.textContent).toContain('not available');
    expect(q(f, '[data-testid="ai-prompt"]')).toBeNull();
  });

  it('sends the history and shows the streamed reply as text', async () => {
    svc.stream.and.callFake(async (_m, _h, onDelta) => { onDelta('Hel'); onDelta('lo <b>x</b>'); });
    const f = await create();
    f.componentInstance.draft = 'hi';
    await f.componentInstance.send();
    f.detectChanges();
    expect(svc.stream.calls.mostRecent().args[0]).toBe('llama3.1:8b');
    expect(svc.stream.calls.mostRecent().args[1]).toEqual([{ role: 'user', content: 'hi' }]);
    const reply = f.nativeElement.querySelector('[data-role="assistant"] .text') as HTMLElement;
    expect(reply.textContent).toBe('Hello <b>x</b>');
    expect(reply.querySelector('b')).toBeNull();
    expect(f.componentInstance.busy()).toBeFalse();
  });

  it('keeps earlier turns when sending the next prompt', async () => {
    svc.stream.and.callFake(async (_m, _h, onDelta) => onDelta('A'));
    const f = await create();
    f.componentInstance.draft = 'one'; await f.componentInstance.send();
    f.componentInstance.draft = 'two'; await f.componentInstance.send();
    expect(svc.stream.calls.mostRecent().args[1]).toEqual([
      { role: 'user', content: 'one' }, { role: 'assistant', content: 'A' }, { role: 'user', content: 'two' },
    ]);
  });

  it('shows an error and drops the empty reply when the stream fails', async () => {
    svc.stream.and.rejectWith(new ChatError('The assistant could not answer (error 500).', 'failed'));
    const f = await create();
    f.componentInstance.draft = 'hi';
    await f.componentInstance.send();
    f.detectChanges();
    expect(q(f, '[data-testid="ai-error"]')?.textContent).toContain('error 500');
    expect(f.componentInstance.messages().length).toBe(1);
  });

  it('ignores a blank prompt and clears on a new conversation', async () => {
    svc.stream.and.callFake(async (_m, _h, onDelta) => onDelta('A'));
    const f = await create();
    f.componentInstance.draft = '   ';
    await f.componentInstance.send();
    expect(svc.stream).not.toHaveBeenCalled();
    f.componentInstance.draft = 'x'; await f.componentInstance.send();
    f.componentInstance.newChat();
    expect(f.componentInstance.messages().length).toBe(0);
  });

  it('shows a thinking note while the reply is still empty, and removes it when text arrives', async () => {
    let release: () => void = () => undefined;
    svc.stream.and.callFake((_m, _h, onDelta) => new Promise<void>((resolve) => { release = () => { onDelta('Hi'); resolve(); }; }));
    const f = await create();
    f.componentInstance.draft = 'hello';
    const sending = f.componentInstance.send();
    f.detectChanges();
    expect(q(f, '[data-testid="ai-thinking"]')).not.toBeNull();
    release();
    await sending;
    f.detectChanges();
    expect(q(f, '[data-testid="ai-thinking"]')).toBeNull();
  });
});
