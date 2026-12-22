import { describe, expect, it } from 'vitest'
import { buildWebdavIndex, parseTrackPath, type DavFile, type DavTags } from '../webdav-index'

const f = (path: string, extra: Partial<DavFile> = {}): DavFile => ({ path, size: 5_000_000, mtime: 1_700_000_000, ...extra })

describe('reading artist, album and track from the folders', () => {
  it('Artist/Album/01 - Title.flac', () => {
    expect(parseTrackPath('/Music/Lina Holm/Kvällsljus/01 - Små eldar.flac')).toEqual({ artist: 'Lina Holm', album: 'Kvällsljus', title: 'Små eldar', track: 1 })
  })

  it('a year in the album folder is the year, not the name', () => {
    expect(parseTrackPath('/Lina Holm/Kvällsljus (2021)/02. Vind.mp3')).toMatchObject({ album: 'Kvällsljus', year: 2021, title: 'Vind', track: 2 })
    expect(parseTrackPath('/Lina Holm/2019 - Första/03 Hav.mp3')).toMatchObject({ album: 'Första', year: 2019, title: 'Hav', track: 3 })
    expect(parseTrackPath('/Lina Holm/Kvällsljus [2021]/04 - Natt.mp3')).toMatchObject({ album: 'Kvällsljus', year: 2021 })
  })

  it('"Artist - Album" in one folder', () => {
    expect(parseTrackPath('/Music/Lina Holm - Kvällsljus/05 - Ljus.flac')).toMatchObject({ artist: 'Lina Holm', album: 'Kvällsljus', title: 'Ljus', track: 5 })
  })

  it('disc folders belong to the album above them', () => {
    expect(parseTrackPath('/Lina Holm/Kvällsljus/CD2/01 - Gry.flac')).toEqual({ artist: 'Lina Holm', album: 'Kvällsljus', title: 'Gry', track: 1, disc: 2 })
    expect(parseTrackPath('/Lina Holm/Kvällsljus/Disc 1/01 - Gry.flac')).toMatchObject({ album: 'Kvällsljus', disc: 1 })
  })

  it('disc-track in the file name', () => {
    expect(parseTrackPath('/A/B/2-07 Sista.flac')).toMatchObject({ title: 'Sista', track: 7, disc: 2 })
  })

  it('a compilation file "01 - Artist - Title" keeps the track artist', () => {
    expect(parseTrackPath('/Samlingar/Sommar 2020/01 - Gäst - Solsken.mp3')).toEqual({ artist: 'Gäst', album: 'Sommar 2020', title: 'Solsken', track: 1, albumArtist: 'Samlingar' })
  })

  it('a loose file at the top: the name is the title', () => {
    expect(parseTrackPath('/Låt utan mapp.mp3')).toEqual({ artist: '', album: '', title: 'Låt utan mapp' })
  })
})

describe('the music index from a WebDAV file list', () => {
  const files: DavFile[] = [
    f('/Lina Holm/Kvällsljus (2021)/02 - Vind.flac', { mtime: 10 }),
    f('/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac', { mtime: 10 }),
    f('/Lina Holm/Kvällsljus (2021)/cover.jpg', { size: 90_000 }),
    f('/Lina Holm/Kvällsljus (2021)/01 - Små eldar.lrc', { size: 2_000 }),
    f('/Other/Album/01 - X.mp3', { mtime: 20 }),
    f('/Other/Album/notes.txt'),
  ]

  it('groups songs into albums by folder, sorted by track, with the folder cover', () => {
    const idx = buildWebdavIndex('dav1', files, {})
    const album = idx.albums.find((a) => a.title === 'Kvällsljus')!
    expect(album).toMatchObject({ id: '/Lina Holm/Kvällsljus (2021)', sourceId: 'dav1', artist: 'Lina Holm', year: 2021, songCount: 2, coverId: '/Lina Holm/Kvällsljus (2021)/cover.jpg' })
    expect(idx.tracksOf(album.id).map((t) => t.title)).toEqual(['Små eldar', 'Vind'])
    expect(idx.tracksOf(album.id)[0]).toMatchObject({ id: '/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac', albumId: album.id, coverId: album.coverId, track: 1 })
  })

  it('knows which song has a .lrc next to it; ignores other files', () => {
    const idx = buildWebdavIndex('dav1', files, {})
    expect(idx.lyricsFile('/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac')).toBe('/Lina Holm/Kvällsljus (2021)/01 - Små eldar.lrc')
    expect(idx.lyricsFile('/Lina Holm/Kvällsljus (2021)/02 - Vind.flac')).toBeNull()
    expect(idx.tracks).toHaveLength(3)
  })

  it('newest albums by the newest file in them', () => {
    const idx = buildWebdavIndex('dav1', files, {})
    expect(idx.albums.map((a) => a.title)).toEqual(['Album', 'Kvällsljus'])
  })

  it('tags win over the folder names, and give the length', () => {
    const tags: Record<string, DavTags> = {
      '/Other/Album/01 - X.mp3': { title: 'Riktig titel', artist: 'Riktig artist', album: 'Riktigt album', albumArtist: 'Riktig artist', track: 4, year: 2001, durationSec: 201 },
    }
    const idx = buildWebdavIndex('dav1', files, tags)
    const t = idx.tracks.find((x) => x.id === '/Other/Album/01 - X.mp3')!
    expect(t).toMatchObject({ title: 'Riktig titel', artist: 'Riktig artist', album: 'Riktigt album', track: 4, durationSec: 201, suffix: 'mp3' })
    expect(idx.albums.find((a) => a.id === '/Other/Album')).toMatchObject({ title: 'Riktigt album', artist: 'Riktig artist', year: 2001, durationSec: 201 })
  })

  it('search matches title, artist and album, case and accents ignored', () => {
    const idx = buildWebdavIndex('dav1', files, {})
    expect(idx.search('sma eldar', 10).tracks.map((t) => t.title)).toEqual(['Små eldar'])
    expect(idx.search('lina', 10).albums.map((a) => a.title)).toEqual(['Kvällsljus'])
  })

  it('the genre in the tags reaches the song, and the album takes its most common one', () => {
    const tags: Record<string, DavTags> = {
      '/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac': { genre: 'Indie' },
      '/Lina Holm/Kvällsljus (2021)/02 - Vind.flac': { genre: 'Folk' },
      '/Lina Holm/Kvällsljus (2021)/03 - Hav.flac': { genre: 'Folk' },
    }
    const more = [...files, f('/Lina Holm/Kvällsljus (2021)/03 - Hav.flac')]
    const idx = buildWebdavIndex('dav1', more, tags)
    expect(idx.tracks.find((t) => t.id === '/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac')!.genre).toBe('Indie')
    expect(idx.albums.find((a) => a.title === 'Kvällsljus')!.genre).toBe('Folk')
    expect(idx.albums.find((a) => a.id === '/Other/Album')!.genre).toBeUndefined()
  })

  it('a picture inside the song is the cover when the folder has no cover file', () => {
    const tags: Record<string, DavTags> = { '/Other/Album/01 - X.mp3': { art: { offset: 100, len: 5000, mime: 'image/jpeg' } } }
    const idx = buildWebdavIndex('dav1', files, tags)
    expect(idx.albums.find((a) => a.id === '/Other/Album')!.coverId).toBe('art:/Other/Album/01 - X.mp3')
  })

  it('a cover file in the folder wins over a picture inside the song', () => {
    const tags: Record<string, DavTags> = { '/Lina Holm/Kvällsljus (2021)/01 - Små eldar.flac': { art: { offset: 1, len: 2, mime: 'image/png' } } }
    const idx = buildWebdavIndex('dav1', files, tags)
    expect(idx.albums.find((a) => a.title === 'Kvällsljus')!.coverId).toBe('/Lina Holm/Kvällsljus (2021)/cover.jpg')
  })

  it('every song carries its album\'s year, so rows built from songs keep the decades', () => {
    const idx = buildWebdavIndex('dav1', files, { '/Other/Album/01 - X.mp3': { year: 1994 } })
    expect(idx.tracks.filter((t) => t.album === 'Kvällsljus').map((t) => t.year)).toEqual([2021, 2021])
    expect(idx.tracks.find((t) => t.id === '/Other/Album/01 - X.mp3')!.year).toBe(1994)
  })

  it('an album without a cover file has no cover', () => {
    const idx = buildWebdavIndex('dav1', files, {})
    expect(idx.albums.find((a) => a.id === '/Other/Album')!.coverId).toBeUndefined()
  })
})
