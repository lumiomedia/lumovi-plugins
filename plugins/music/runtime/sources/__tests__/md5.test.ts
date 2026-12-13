import { describe, expect, it } from 'vitest'
import { md5 } from '../md5'

describe('md5', () => {
  it('empty string', () => expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e'))
  it('pangram', () => expect(md5('The quick brown fox jumps over the lazy dog')).toBe('9e107d9d372bb6826bd81d3542a419d6'))
  it('hashes utf-8 bytes', () => expect(md5('å')).toBe('e726cc85f77337c9816323749b573281'))
  it('long input crosses block boundaries', () => expect(md5('a'.repeat(1000))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8'))
})
