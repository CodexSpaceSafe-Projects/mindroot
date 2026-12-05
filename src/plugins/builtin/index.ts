import type { Plugin } from '../types'
import { cloudPlugin } from './cloud'
import { aiPlugin } from './ai'

export const builtinPlugins: Plugin[] = [cloudPlugin, aiPlugin]
