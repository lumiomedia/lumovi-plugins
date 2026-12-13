import { describe, expect, it } from 'vitest'
import { droidStatsLines, htmlStatsLines, mpvStatsLines } from './player-stats'

describe('statistiköverlägget', () => {
  it('Android: ExoPlayers siffror blir läsbara rader', () => {
    const lines = droidStatsLines({ videoCodec: 'video/avc', width: 1920, height: 1080, fps: 50, bitrate: 6_500_000, audioCodec: 'audio/mp4a-latm', sampleRate: 48000, channels: 2, dropped: 3, buffered: 12.4, decoder: 'c2.amlogic.avc.decoder', speed: 1 })
    expect(lines).toEqual([
      'Video  avc  1920×1080  50.0 fps',
      'Decoder  c2.amlogic.avc.decoder',
      'Bitrate  6.5 Mbit/s',
      'Drops  3   Buffer  12 s',
      'Audio  mp4a-latm  48000 Hz  2ch',
    ])
  })
  it('Android utan siffror ännu: tomt', () => {
    expect(droidStatsLines(null)).toEqual([])
  })
  it('mpv svarar med strängar; saknade värden blir –', () => {
    const lines = mpvStatsLines({ 'video-codec': 'h264', 'hwdec-current': 'videotoolbox', 'video-params/w': '1280', 'video-params/h': '720', 'video-bitrate': '3000000', 'estimated-vf-fps': '25.0', 'frame-drop-count': '0', 'demuxer-cache-duration': '8.7', 'audio-codec-name': 'aac', 'audio-params/samplerate': '48000' })
    expect(lines).toEqual([
      'Video  h264  1280×720  25.0 fps',
      'Hwdec  videotoolbox',
      'Bitrate  3.0 Mbit/s',
      'Drops  0   Cache  9 s',
      'Audio  aac  48000 Hz',
    ])
    expect(mpvStatsLines({})[2]).toBe('Bitrate  –')
  })
  it('webbmotorn: upplösning, tappade bildrutor och buffert ur videoelementet', () => {
    const video = {
      videoWidth: 1920, videoHeight: 1080, currentTime: 10,
      buffered: { length: 1, start: () => 0, end: () => 16 },
      getVideoPlaybackQuality: () => ({ totalVideoFrames: 500, droppedVideoFrames: 2 }),
    } as unknown as HTMLVideoElement
    expect(htmlStatsLines(video, { bitrate: 4_000_000, level: '1080p' })).toEqual([
      'Video  1920×1080',
      'Bitrate  4.0 Mbit/s  (1080p)',
      'Frames  500   Drops  2   Buffer  6 s',
    ])
  })
})
