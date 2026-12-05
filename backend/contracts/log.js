// `[bob] [component] [stage N] message`, one line per event.
export function log(component, stage, message) {
  console.log(`[bob] [${component}]${stage ? ` [stage ${stage}]` : ''} ${message}`);
}
