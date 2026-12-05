import type { Command } from './commands'

export const aiUpdateMapCommandId = 'mindroot.ai:update-map'
export const aiMenuShortcut = 'Alt+Shift+U'

const aiCommandIds = [
  'mindroot.ai:expand',
  'mindroot.ai:gaps',
  'mindroot.ai:summarize',
  'mindroot.ai:rewrite',
  aiUpdateMapCommandId,
]

export function getAiCommands(commands: readonly Command[]): Command[] {
  return aiCommandIds.flatMap((id) => commands.find((command) => command.id === id) ?? [])
}
