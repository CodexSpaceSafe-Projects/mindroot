import { detectOs, type Os } from '../core/download'

interface UaData {
  platform?: string
  mobile?: boolean
}

/** Select the local installation guide without querying any download service. */
export const visitorOs: Os = typeof navigator === 'undefined' ? 'unknown' : detectOs({
  platform: navigator.platform,
  userAgent: navigator.userAgent,
  maxTouchPoints: navigator.maxTouchPoints,
  uaPlatform: (navigator as Navigator & { userAgentData?: UaData }).userAgentData?.platform,
  uaMobile: (navigator as Navigator & { userAgentData?: UaData }).userAgentData?.mobile,
})
