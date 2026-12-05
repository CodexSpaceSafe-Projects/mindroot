import { describe, expect, it } from 'vitest'
import { detectOs, installSteps } from '../src/core/download'

const UA = {
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  chromeOs: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
}

describe('detectOs', () => {
  it('knows the three desktop systems', () => {
    expect(detectOs({ platform: 'MacIntel', userAgent: UA.macSafari, maxTouchPoints: 0 })).toBe('mac')
    expect(detectOs({ platform: 'Win32', userAgent: UA.win })).toBe('windows')
    expect(detectOs({ platform: 'Linux x86_64', userAgent: UA.linux })).toBe('linux')
  })

  it('does not offer an installer to a phone or a tablet', () => {
    expect(detectOs({ platform: 'Linux armv81', userAgent: UA.android })).toBe('mobile')
    expect(detectOs({ platform: 'iPhone', userAgent: UA.iphone, maxTouchPoints: 5 })).toBe('mobile')
    // An iPad asks for the desktop site: it says it is a Mac, but it has a touch screen.
    expect(detectOs({ platform: 'MacIntel', userAgent: UA.macSafari, maxTouchPoints: 5 })).toBe('mobile')
    expect(detectOs({ uaMobile: true, uaPlatform: 'Android' })).toBe('mobile')
  })

  it('gives unknown for a system without an installer', () => {
    expect(detectOs({ platform: 'Linux x86_64', userAgent: UA.chromeOs })).toBe('unknown')
    expect(detectOs({})).toBe('unknown')
  })
})

describe('installSteps', () => {
  it('tells how to pass the warning for an unsigned app on each system', () => {
    expect(installSteps('mac').some((s) => s.code === 'xattr -dr com.apple.quarantine /Applications/Mindroot.app')).toBe(true)
    expect(installSteps('mac').some((s) => s.text.includes('仍要打开'))).toBe(true)
    expect(installSteps('windows').some((s) => s.text.includes('仍要运行'))).toBe(true)
    expect(installSteps('linux').some((s) => s.code?.startsWith('chmod +x'))).toBe(true)
  })
})
