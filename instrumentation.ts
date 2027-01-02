import { report } from './lib/monitor'

// Next supplies the error, request and context. Intentionally consume none of them.
export function onRequestError() {
  report('render')
}
