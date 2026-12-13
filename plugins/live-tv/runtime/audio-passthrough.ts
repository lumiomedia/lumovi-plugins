/**
 * Surround till förstärkaren (2026-12-13), skrivbordets mpv.
 *
 * mpv avkodar allt ljud själv som standard och skickar PCM — en receiver får
 * då aldrig Dolby/DTS. `audio-spdif` låter de här formaten gå orörda (HDMI/
 * S/PDIF). Android-spelaren släpper redan igenom AC3/EAC3 (PlayerBridge), så
 * valet gäller bara mpv-vägen.
 *
 * Egenskapen lever kvar i mpv mellan filerna: den sätts vid VARJE öppning
 * (tom när valet är av) och nollas när spelaren stängs, så att appens
 * filmspelare aldrig ärver den.
 */
export const AUDIO_PASSTHROUGH_CODECS = 'ac3,eac3,dts,dts-hd,truehd'

export function audioSpdifValue(enabled: boolean): string {
  return enabled ? AUDIO_PASSTHROUGH_CODECS : ''
}
