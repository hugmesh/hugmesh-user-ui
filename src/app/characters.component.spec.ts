import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CharactersComponent } from './characters.component';
import { chatPicture, kindOf } from './characters.service';

const PACK_URL = '/bff/user/matrix/_matrix/client/v3/user/@me:x.org/account_data/im.ponies.user_emotes';
const FLAT = { name: 'Mochi', packId: 'p', slots: {}, palette: {} };

describe('CharactersComponent', () => {
  let http: HttpTestingController;
  let f: ComponentFixture<CharactersComponent>;
  const q = (id: string) => (f.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const settle = async () => { for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r)); f.detectChanges(); } };
  const press = async (row: string, label: string) => {
    [...q(row)!.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click(); await settle();
  };
  const stickers = async (made: unknown[] = [], images: object | null = null) => {
    http.expectOne('/bff/user/character/stickers').flush(made);
    http.expectOne('/bff/user/matrix/_matrix/client/v3/account/whoami').flush({ user_id: '@me:x.org' }); await settle();
    const r = http.expectOne(PACK_URL);
    if (images) r.flush({ pack: { display_name: 'mine' }, images }); else r.flush({}, { status: 404, statusText: 'Not Found' });
    await settle();
  };

  async function render(flat: unknown[] = [], solid: unknown[] = []) {
    f = TestBed.createComponent(CharactersComponent);
    http = TestBed.inject(HttpTestingController);
    f.detectChanges();
    http.expectOne('/bff/user/vn-characters').flush(flat);
    http.expectOne('/bff/character-forge/characters').flush(solid);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [CharactersComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => { http.verify(); localStorage.clear(); });

  it('shows characters of both makers and stickers of both places', async () => {
    await render([{ id: 'a', name: 'Mochi', preview: true, updatedAt: 't' }, { id: 'b', name: 'Old', preview: false }], [{ id: 'c', name: 'Forged', active: true }]);
    await stickers([{ id: 's1', label: 'happy', status: 'PENDING' }], { wave: { url: 'mxc://x.org/abc', body: 'Wave' }, bad: { url: 'javascript:x' } });
    expect(q('char-a')!.textContent).toContain('In use');
    expect(q('char-a')!.querySelector('img')!.getAttribute('src')).toBe('/bff/user/vn-characters/a/preview?v=t');
    expect(q('char-b')!.textContent).not.toContain('In use');
    expect(q('char-c')!.textContent).toContain('Forged');
    expect(q('sticker-s1')!.textContent).toContain('Not checked by a moderator yet');
    expect(q('sticker-wave')!.querySelector('img')!.getAttribute('src')).toContain('/v1/media/thumbnail/x.org/abc');
    expect(q('sticker-bad')).toBeNull();
  });

  it('adds the character that only this browser has, and forgets the copy once it is stored', async () => {
    localStorage.setItem('hug.session', '{"id":"me"}');
    localStorage.setItem('hug.studio.character.v1:me', JSON.stringify(FLAT));
    await render(); await stickers();
    q('chars-add-local')!.click(); await settle();
    const bad = http.expectOne({ method: 'POST', url: '/bff/user/vn-characters' });
    expect(bad.request.body).toEqual(FLAT);
    bad.flush({}, { status: 500, statusText: 'x' }); await settle();
    expect(q('chars-status')!.textContent).toContain('was not added');
    expect(localStorage.getItem('hug.studio.character.v1:me')).not.toBeNull();
    q('chars-add-local')!.click(); await settle();
    http.expectOne({ method: 'POST', url: '/bff/user/vn-characters' }).flush({ id: 'n' }); await settle();
    http.expectOne('/bff/user/vn-characters').flush([{ id: 'n', name: 'Mochi', preview: false }]); await settle();
    expect(localStorage.getItem('hug.studio.character.v1:me')).toBeNull();
    expect(q('chars-local')).toBeNull();
    expect(q('char-n')).not.toBeNull();
  });

  it('deletes only after a second press', async () => {
    await render([], [{ id: 'c', name: 'Forged', active: false }]);
    await stickers([], { wave: { url: 'mxc://x.org/abc' }, keep: { url: 'mxc://x.org/def' } });
    await press('char-c', 'Delete…'); await press('char-c', 'Keep it'); await press('char-c', 'Delete…'); await press('char-c', 'Delete for good');
    http.expectOne({ method: 'DELETE', url: '/bff/character-forge/characters/c' }).flush(null); await settle();
    http.expectOne('/bff/character-forge/characters').flush([]); await settle();
    await press('sticker-wave', 'Delete…'); await press('sticker-wave', 'Delete for good');
    http.expectOne('/bff/user/matrix/_matrix/client/v3/account/whoami').flush({ user_id: '@me:x.org' }); await settle();
    http.expectOne(PACK_URL).flush({ pack: { display_name: 'mine' }, images: { wave: {}, keep: { url: 'mxc://x.org/def' }, late: 1 } }); await settle();
    const put = http.expectOne({ method: 'PUT', url: PACK_URL });
    expect(put.request.body).toEqual({ pack: { display_name: 'mine' }, images: { keep: { url: 'mxc://x.org/def' }, late: 1 } });
    put.flush({}); await settle(); await stickers();
  });

  it('puts a character in use before its maker opens', async () => {
    await render([{ id: 'a', name: 'A', preview: false }, { id: 'b', name: 'B', preview: false }]); await stickers();
    const go = spyOn(f.componentInstance as unknown as { go(a: string): void }, 'go');
    await press('char-b', 'Change');
    expect(go).not.toHaveBeenCalled();
    http.expectOne({ method: 'PUT', url: '/bff/user/vn-characters/b/active' }).flush(null); await settle();
    expect(go).toHaveBeenCalledOnceWith('/character-studio');
  });

  it('adds a 3D character from a file, and refuses a file that is none', async () => {
    await render(); await stickers();
    const give = async (content: string) => {
      const files = new DataTransfer(); files.items.add(new File([content], 'c.json'));
      const input = q('chars-file') as HTMLInputElement; input.files = files.files;
      input.dispatchEvent(new Event('change')); await settle();
    };
    await give('not json');
    expect(q('chars-status')!.textContent).toContain('not a character');
    await give('{"name":"Solid","body":{}}');
    const post = http.expectOne({ method: 'POST', url: '/bff/character-forge/characters' });
    expect(post.request.body).toEqual({ name: 'Solid', definition: { name: 'Solid', body: {} } });
    post.flush({}); await settle();
    http.expectOne('/bff/character-forge/characters').flush([]); await settle();
  });

  it('tells the kinds apart, and takes only chat addresses for pictures', () => {
    expect([kindOf(FLAT), kindOf({ body: {} }), kindOf([]), kindOf('x')]).toEqual(['2d', '3d', null, null]);
    expect(chatPicture('mxc://x/../y')).toBeNull();
  });
});
