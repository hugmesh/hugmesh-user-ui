import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Character, CharactersService, Kind, Sticker, forgetLocalCharacter, kindOf, localCharacter } from './characters.service';

const MAX_FILE = 1_000_000;

/** Plain words for a character that was not added. */
export function addFailure(err: unknown): string {
  switch ((err as HttpErrorResponse)?.status) {
    case 400: case 422: return 'It was not added: the file is not a character, or you have as many as you can keep.';
    case 409: return 'It was not added: you have as many characters as you can keep. Delete one first.';
    case 413: return 'It was not added: the file is too large.';
    default: return 'It was not added. Try again in a moment.';
  }
}

/** /characters: every character and sticker of the member in one place. */
@Component({
  selector: 'hug-user-characters',
  standalone: true,
  templateUrl: './characters.component.html',
  styleUrl: './characters.component.scss',
})
export class CharactersComponent implements OnInit {
  private readonly service = inject(CharactersService);

  readonly kinds = [
    { kind: '2d' as Kind, title: '2D characters', maker: '/character-studio', make: 'Make a 2D character' },
    { kind: '3d' as Kind, title: '3D characters', maker: '/character-forge', make: 'Make a 3D character' },
  ];
  /** null = not loaded; 'failed' = could not be read. */
  readonly characters = signal<Record<Kind, Character[] | 'failed' | null>>({ '2d': null, '3d': null });
  readonly made = signal<Sticker[] | 'failed' | null>(null);
  readonly inChat = signal<Sticker[] | 'failed' | null>(null);
  readonly local = signal(localCharacter());
  readonly busy = signal(false);
  readonly status = signal('');
  readonly isError = signal(false);
  /** The row whose Delete was pressed once. */
  readonly asking = signal('');

  ngOnInit(): void {
    void this.loadCharacters('2d');
    void this.loadCharacters('3d');
    void this.loadStickers();
  }

  private async loadCharacters(kind: Kind): Promise<void> {
    const list = await this.service.characters(kind).catch(() => 'failed' as const);
    this.characters.update((c) => ({ ...c, [kind]: list }));
  }

  private async loadStickers(): Promise<void> {
    await Promise.all([
      this.service.made().catch(() => 'failed' as const).then((s) => this.made.set(s)),
      this.service.inChat().catch(() => 'failed' as const).then((s) => this.inChat.set(s)),
    ]);
  }

  rows<T>(v: T[] | 'failed' | null): T[] {
    return Array.isArray(v) ? v : [];
  }

  key(x: Character | Sticker): string {
    return ('kind' in x ? x.kind : x.source) + ':' + x.id;
  }

  private async act(work: () => Promise<string>, failed: string | ((e: unknown) => string)): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.asking.set('');
    try {
      this.status.set(await work());
      this.isError.set(false);
    } catch (e) {
      this.status.set(typeof failed === 'string' ? failed : failed(e));
      this.isError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  use(c: Character): Promise<void> {
    return this.act(async () => {
      await this.service.use(c);
      await this.loadCharacters(c.kind);
      return `${c.name} is in use now.`;
    }, 'That did not work. Try again in a moment.');
  }

  /** The makers open the character in use, so it is put in use first. */
  open(c: Character): Promise<void> {
    return this.act(async () => {
      await this.service.use(c);
      this.go(c.kind === '2d' ? '/character-studio' : '/character-forge');
      return `Opening ${c.name}…`;
    }, 'It could not be opened. Try again in a moment.');
  }

  /** A maker is a page of the site around this one, so the address is a whole one. */
  protected go(address: string): void {
    window.location.assign(address);
  }

  removeCharacter(c: Character): Promise<void> {
    return this.act(async () => {
      await this.service.remove(c);
      await this.loadCharacters(c.kind);
      return `${c.name} was deleted.`;
    }, 'It was not deleted. Try again in a moment.');
  }

  removeSticker(s: Sticker): Promise<void> {
    return this.act(async () => {
      await this.service.removeSticker(s);
      await this.loadStickers();
      return `The sticker ${s.label} was deleted. Messages it was sent in keep it.`;
    }, 'It was not deleted. Try again in a moment.');
  }

  save(c: Character): Promise<void> {
    return this.act(async () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(await this.service.definition(c))], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${c.name.replace(/[^\p{L}\p{N} _-]+/gu, '') || 'character'}.${c.kind}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return `${c.name} was saved to a file.`;
    }, 'It could not be saved to a file. Try again in a moment.');
  }

  addLocal(): Promise<void> {
    return this.act(async () => {
      await this.service.add('2d', this.local()!);
      forgetLocalCharacter();
      this.local.set(null);
      await this.loadCharacters('2d');
      return 'The character from this browser is in your account now.';
    }, addFailure);
  }

  addFile(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return Promise.resolve();
    return this.act(async () => {
      if (file.size > MAX_FILE) throw { status: 413 };
      const definition: unknown = await file.text().then(JSON.parse).catch(() => null);
      const kind = kindOf(definition);
      if (!kind) throw { status: 400 };
      await this.service.add(kind, definition as Record<string, unknown>);
      await this.loadCharacters(kind);
      return `Added to your ${kind.toUpperCase()} characters.`;
    }, addFailure);
  }
}
