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

// Stage 5 output, plus what the next photo should show (used by stage 6).
export const STEP = obj({
  step_number: int(1, 99),
  instruction_text: str(240),
  target_box: BOX_OR_NONE,
  arrow_direction: oneOf(ARROWS),
  source_badge: oneOf(BADGES),
  expected_result: str(240),
});

export const bobBody = obj(
  { image: str(400000), user_text: str(300), session_id: str(40), action: oneOf(['ask', 'check_in']) },
  ['action'],
);

export const STATUSES = ['step', 'done', 'need_photo', 'stopped'];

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
    trace,
  };
}

// A device id is model output from a photo: it must pass this before it gets near a file path.
export const ID_RE = /^[a-z0-9_]{3,60}$/;
