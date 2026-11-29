import { describe, expect, it } from 'vitest'
import { accessibleTextColor } from './color'

describe('accessible text colours', () => {
  it('chooses the higher-contrast dark or light foreground', () => {
    expect(accessibleTextColor('#00a28b')).toBe('#151417')
    expect(accessibleTextColor('#ffffff')).toBe('#151417')
    expect(accessibleTextColor('#000000')).toBe('#f7f4ee')
  })
})
