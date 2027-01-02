// Only fixed categories leave the app. Never serialize the error or request.
const categories = ['auth', 'registration', 'api', 'leetcode', 'redis', 'render'] as const
type Category = (typeof categories)[number]

export function report(category: Category) {
  const event = categories.includes(category) ? category : 'unknown'
  const message = JSON.stringify({ service: 'pollflow', event, time: new Date().toISOString() })
  if (event === 'redis') console.warn(message)
  else console.error(message)
}
