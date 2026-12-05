// One error type for the whole backend. `code` picks the plain message the user sees; `detail` is for logs only.
export const USER_MESSAGES = {
  bad_request: 'Something went wrong with that request. Please try again.',
  no_key: 'BoB is not set up yet: the Gemini key is missing.',
  bad_key: 'BoB could not sign in to the model service.',
  model_rejected: 'BoB is set up with a model it cannot use.',
  rate_limited: 'BoB is busy right now. Wait a moment, then try again.',
  slow: 'That took too long. Please try again.',
  network: 'BoB could not reach the internet. Check the connection and try again.',
  upstream: 'The model service had a problem. Please try again.',
  bad_output: 'BoB got a confusing answer. Please try again.',
};

export class BobError extends Error {
  constructor(code, detail = '', { component = 'bob', stage } = {}) {
    super(`${code}: ${detail}`);
    this.code = code;
    this.detail = detail;
    this.component = component;
    this.stage = stage;
  }
  get userMessage() {
    return USER_MESSAGES[this.code] ?? USER_MESSAGES.upstream;
  }
}
