# Changelog

## 0.1.5

- Folder sources keep their decade rows on Home. They used to disappear once the song list for the mixes had loaded, because the songs carried no year.

## 0.1.4

- The waveform is drawn only once the whole song has been buffered, so it can no longer interrupt a song that is still streaming over a slow connection.

## 0.1.3

- Playback starts right away on slow connections. The waveform used to download the whole song at the same moment and could hold the music back for half a minute.
- Folder sources (WebDAV and a folder on the device) show the cover stored inside the songs when the album folder has no cover file, and read the genre from the tags. Both need a newer app or server than 0.1.658; older ones keep working as before.

## 0.1.2

- On a Lumovi server the folder source is called "Folder on the server", since the folder is on the server and not on the device you are holding.
- The name box for a new playlist is glass, like the menus.

## 0.1.1

First public version. Needs app 0.1.658.

- Sources: Navidrome and other Subsonic servers, WebDAV folders, a folder on the device, and Jellyfin, Emby and Plex. Several sources are merged into one library.
- Library: albums, artists, songs and playlists with search, filters and your own playlists.
- Home: featured album, quick picks, daily mixes, moods and configurable rows.
- Now Playing: lyrics, cover flow, queue, sleep timer and transitions.
- A mini player that follows you through the app, background play and a home-screen widget on Android, and a TV layout with its own side menu.

## 0.1.0

- First version: Navidrome/Subsonic source, music home, album and playlist views,
  now playing, queue and mini player.
