// Schema builders shared by every stage, plus the one HTTP body and reply shape.
export const str = (maxLength) => ({ type: 'string', ...(maxLength ? { maxLength } : {}) });
export const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
export const bool = () => ({ type: 'boolean' });
export const oneOf = (values) => ({ type: 'string', enum: values });
export const arr = (items, maxItems, minItems) => ({ type: 'array', items, ...(maxItems != null ? { maxItems } : {}), ...(minItems != null ? { minItems } : {}) });
export const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });

// [ymin, xmin, ymax, xmax] in thousandths of the photo that was sent.
export const BOX = arr(int(0, 1000), 4, 4);
// Same, but [] means "nothing to point at".
export const BOX_OR_NONE = arr(int(0, 1000), 4);

export const ARROWS = ['top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right', 'none'];
export const BADGES = ['Official Manual', 'Video Guide', 'Web Guide', 'Reading your device'];

// The faces of a device that can be drawn. Front always; the others only where the device has controls on them.
export const VIEWS = ['front', 'back', 'top', 'bottom', 'left', 'right'];

// Stage 5 output, plus what the next photo should show (used by stage 6).
const STEP_FIELDS = {
  step_number: int(1, 99),
  instruction_text: str(240),
  target_box: BOX_OR_NONE,
  arrow_direction: oneOf(ARROWS),
  source_badge: oneOf(BADGES),
  expected_result: str(240),
  // true when the photo already shows the goal reached: BoB says "done" instead of giving another step.
  finished: bool(),
  // Button ids from BoB's picture of the device, in press order; they are circled and numbered there.
  keys: arr(str(24), 6),
  // The face of the device this step's controls are on: front unless the step needs another face (then BoB draws it).
  view: oneOf(VIEWS),
};
const OPTIONAL = ['finished', 'keys', 'view'];
export const STEP = obj(STEP_FIELDS, Object.keys(STEP_FIELDS).filter((k) => !OPTIONAL.includes(k)));
// When BoB has a picture of the device, every step must say which of its buttons to circle ([] if none).
export const STEP_KEYS = obj(STEP_FIELDS, [...STEP.required, 'keys', 'view']);

export const bobBody = obj(
  // ask: a new goal. done: the person says the step is done (no photo check). help: "I'm not sure", with what is wrong.
  // check_in: the person asks BoB to check the step against a photo (stage 6).
  // at_step: the step on screen when the person went back with "Previous step" (help then fixes that step).
  { image: str(400000), user_text: str(300), session_id: str(40), action: oneOf(['ask', 'done', 'help', 'check_in']), at_step: int(1, 99) },
  ['action'],
);

// ready: the device is named and BoB asks what the person needs (an Ask with no words).
export const STATUSES = ['step', 'ready', 'done', 'need_photo', 'stopped'];

// Every /api/bob reply has this shape, whatever happened.
export function reply(session_id, status, fields = {}, trace = []) {
  return {
    session_id,
    status,
    step_number: fields.step_number ?? 0,
    instruction_text: fields.instruction_text ?? '',
    target_box: fields.target_box ?? [],
    arrow_direction: fields.arrow_direction ?? 'none',
    source_badge: fields.source_badge ?? '',
    message: fields.message ?? '',
    diagram: fields.diagram ?? '', // the URL of BoB's picture of the device, once it is drawn (the face this step is on)
    view: fields.view ?? 'front', // which face of the device that picture shows
    marks: fields.marks ?? [], // boxes on that picture to circle, in press order (numbered when more than one)
    trace,
  };
}

// A device id is model output from a photo: it must pass this before it gets near a file path.
export const ID_RE = /^[a-z0-9_]{3,60}$/;
