// A tiny JSON-schema subset: type, properties, required, additionalProperties:false, items, enum,
// maxLength, minItems, maxItems, minimum, maximum. Returns a list of problems; empty means valid.
export function validate(schema, value, path = '$') {
  const out = [];
  const t = schema.type;
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) ? 'integer' : typeof value;
  const ok = !t || t === actual || (t === 'number' && actual === 'integer');
  if (!ok) return [`${path} should be ${t}, got ${actual}`];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${path} should be one of ${schema.enum.join(', ')}`);
  if (t === 'string' && schema.maxLength != null && value.length > schema.maxLength) out.push(`${path} is longer than ${schema.maxLength}`);
  if (t === 'number' || t === 'integer') {
    if (schema.minimum != null && value < schema.minimum) out.push(`${path} is below ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) out.push(`${path} is above ${schema.maximum}`);
  }
  if (t === 'array') {
    if (schema.minItems != null && value.length < schema.minItems) out.push(`${path} has fewer than ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) out.push(`${path} has more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => out.push(...validate(schema.items, v, `${path}[${i}]`)));
  }
  if (t === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) out.push(`${path}.${key} is missing`);
    for (const [key, v] of Object.entries(value)) {
      const child = schema.properties?.[key];
      if (child) out.push(...validate(child, v, `${path}.${key}`));
      else if (schema.additionalProperties === false) out.push(`${path}.${key} is not allowed`);
    }
  }
  return out;
}
