import { afterEach } from 'vitest'
import { _resetSourceHealthForTest } from '../sources/deadline'
import { _setCacheBackendForTest } from '../library/disk-cache'

// Källornas hälsa och listcachen bor på modulnivå: nollställ mellan testerna.
const NO_CACHE = { get: async () => null, put: async () => {} }
_setCacheBackendForTest(NO_CACHE)
afterEach(() => { _resetSourceHealthForTest(); _setCacheBackendForTest(NO_CACHE) })
