import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export type Kind = '2d' | '3d';

/** One of the member's characters, from either maker. */
export interface Character { kind: Kind; id: string; name: string; active: boolean; picture: string | null }

/** A sticker saved from a character maker, or a picture in the member's chat stickers. */
export interface Sticker { source: 'made' | 'chat'; id: string; label: string; picture: string; note: string }

const FLAT = '/bff/user';
const FORGE = '/bff/character-forge/characters';
const STICKERS = '/bff/user/character/stickers';
const CHAT = '/bff/user/matrix/_matrix/client';
const PACK = 'im.ponies.user_emotes';

type Json = Record<string, unknown>;
const isMap = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** What a character file holds: the 2D maker names an art pack and its parts, the 3D one does not. */
export function kindOf(definition: unknown): Kind | null {
  if (!isMap(definition)) return null;
  return typeof definition['packId'] === 'string' && isMap(definition['slots']) ? '2d' : '3d';
}

/** The address of a small version of a picture in the chat, through the member's own session. */
export function chatPicture(mxc: unknown): string | null {
  const m = /^mxc:\/\/([\w.:[\]-]+)\/([\w-]+)$/.exec(text(mxc));
  return m ? `${CHAT}/v1/media/thumbnail/${m[1]}/${m[2]}?width=128&height=128&method=scale` : null;
}

/** The member's characters and stickers, wherever they are kept: the two makers, and the chat's sticker pack. */
@Injectable({ providedIn: 'root' })
export class CharactersService {
  private readonly http = inject(HttpClient);

  private get<T>(url: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(url));
  }

  /** The characters of one maker, the one in use first. */
  async characters(kind: Kind): Promise<Character[]> {
    if (kind === '2d') {
      const rows = await this.get<{ id: string; name: string; preview: boolean; updatedAt: string }[]>(`${FLAT}/vn-characters`);
      return rows.map((r, i) => ({ kind, id: r.id, name: r.name, active: i === 0,
        picture: r.preview ? `${FLAT}/vn-characters/${r.id}/preview?v=${encodeURIComponent(r.updatedAt)}` : null }));
    }
    const rows = await this.get<{ id: string; name: string; active: boolean }[]>(FORGE);
    return rows.map((r) => ({ kind, id: r.id, name: r.name, active: r.active, picture: null }))
      .sort((a, b) => Number(b.active) - Number(a.active));
  }

  async use(c: Character): Promise<void> {
    await firstValueFrom(this.http.put(c.kind === '2d' ? `${FLAT}/vn-characters/${c.id}/active` : `${FORGE}/${c.id}/active`, null));
  }

  async remove(c: Character): Promise<void> {
    await firstValueFrom(this.http.delete(c.kind === '2d' ? `${FLAT}/vn-characters/${c.id}` : `${FORGE}/${c.id}`));
  }

  /** What the maker stored, to keep in a file. */
  async definition(c: Character): Promise<unknown> {
    return c.kind === '2d' ? this.get(`${FLAT}/vn-characters/${c.id}`)
      : (await this.get<{ definition: unknown }>(`${FORGE}/${c.id}`)).definition;
  }

  async add(kind: Kind, definition: Json): Promise<void> {
    const name = text(definition['name']).trim().slice(0, 120) || 'My character';
    await firstValueFrom(kind === '2d' ? this.http.post(`${FLAT}/vn-characters`, definition)
      : this.http.post(FORGE, { name, definition }));
  }

  async made(): Promise<Sticker[]> {
    const rows = await this.get<{ id: string; label?: string; status: string }[]>(STICKERS);
    return rows.map((r) => ({ source: 'made', id: r.id, label: r.label || 'sticker',
      picture: r.status === 'REJECTED' ? '' : `${STICKERS}/${r.id}/body`,
      note: r.status === 'ACTIVE' ? 'Checked by a moderator'
        : r.status === 'REJECTED' ? 'Refused by a moderator' : 'Not checked by a moderator yet' }));
  }

  /** The chat's sticker pack; none without chat on this mesh or before the first sticker. */
  async inChat(): Promise<Sticker[]> {
    const { images } = await this.pack();
    return Object.entries(images).flatMap(([id, v]) => {
      const picture = isMap(v) ? chatPicture(v['url']) : null;
      return picture ? [{ source: 'chat' as const, id, label: text((v as Json)['body']) || id, picture, note: '' }] : [];
    });
  }

  async removeSticker(s: Sticker): Promise<void> {
    if (s.source === 'made') {
      await firstValueFrom(this.http.delete(`${STICKERS}/${s.id}`));
      return;
    }
    const { url, raw, images } = await this.pack();
    const { [s.id]: _gone, ...rest } = images;
    await firstValueFrom(this.http.put(url, { ...raw, images: rest }));
  }

  /** Read right before a change, so that a sticker added elsewhere meanwhile is not lost. */
  private async pack(): Promise<{ url: string; raw: Json; images: Json }> {
    const me = (await this.get<{ user_id: string }>(`${CHAT}/v3/account/whoami`)).user_id;
    // The id goes in as it is: the chat proxy would escape an escaped one a second time.
    const url = `${CHAT}/v3/user/${me}/account_data/${PACK}`;
    const raw = await this.get<Json>(url).catch((e: HttpErrorResponse) => {
      if (e.status === 404) return {} as Json;
      throw e;
    });
    return { url, raw, images: isMap(raw['images']) ? raw['images'] : {} };
  }
}

const LOCAL = 'hug.studio.character.v1';

function localKey(): string {
  let who = 'guest';
  try {
    who = String((JSON.parse(localStorage.getItem('hug.session') ?? 'null') as { id?: unknown } | null)?.id ?? who);
  } catch { /* nobody is signed in as far as this copy is concerned */ }
  return `${LOCAL}:${who}`;
}

/** The 2D character the maker kept in this browser because it could not save it to the account. */
export function localCharacter(): Json | null {
  try {
    const c: unknown = JSON.parse(localStorage.getItem(localKey()) ?? 'null');
    return kindOf(c) === '2d' ? (c as Json) : null;
  } catch {
    return null;
  }
}

export function forgetLocalCharacter(): void {
  try { localStorage.removeItem(localKey()); } catch { /* storage is off, so nothing is there */ }
}
