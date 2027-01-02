/** Everything Practice can train, by the value the address keeps under `drill`. */
export const TRAININGS = ['games', 'openings', 'play', 'internalise', 'exercises', 'stats'] as const
export type Training = (typeof TRAININGS)[number]

export function trainingOf(params: URLSearchParams): Training {
  const raw = params.get('drill')
  return TRAININGS.find(one => one === raw) ?? 'games'
}

/** An address one of the pattern drills had when it was a page of its own, read forward. */
export function movedToPractice(part: Training, asked: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams({ drill: part })
  for (const [key, value] of Object.entries(asked)) {
    // `tag` is the games' own filter in Practice, so a pattern's tag has another name there
    for (const one of [value ?? []].flat()) params.append(key === 'tag' ? 'ptag' : key, one)
  }
  // a drill is a position now, and not a pattern: the old link opens the set-up
  if (part === 'play') params.delete('pattern')
  else if (params.has('pattern')) params.set('start', '1')
  return `/learn?${params}`
}
