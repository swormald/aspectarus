// Checks JSON against a JSON Schema. The app uses it when loading, and cli.js uses it in CI.
// The validator interprets schemas instead of generating code from them, because anyone can publish one.
import { Validator } from '@cfworker/json-schema';

const containers = new Set(['$ref', 'properties', 'patternProperties', 'items', 'prefixItems',
  'additionalProperties', 'propertyNames', 'allOf']);

function draft({ $schema = '' }) {
  if ($schema.includes('draft-07')) return '7';
  return $schema.includes('2019-09') ? '2019-09' : '2020-12';
}

// Returns a function that lists what is wrong with a value, e.g. ["lat: 95 is greater than 90."].
export function checker(schema) {
  const validator = new Validator(schema, draft(schema), false);
  return value => {
    const { valid, errors } = validator.validate(value);
    if (valid) return [];
    // A failure is also reported by every keyword that contains it. Keep only the reports that say what is wrong.
    const messages = errors
      .filter(({ keyword }) => !containers.has(keyword))
      .map(({ instanceLocation, keyword, error }) => {
        const field = instanceLocation.slice(2).split('/').map(part => decodeURIComponent(part)
          .replaceAll('~1', '/').replaceAll('~0', '~')).join('.');
        return (field ? field + ': ' : '') + (keyword === 'false' ? 'Unknown field.' : error);
      });
    return messages.length ? [...new Set(messages)] : [errors.at(-1).error];
  };
}

// Checks each record and names the ones that fail, e.g. "record 12 (<id>) lat: 95 is greater than 90."
export function recordErrors(records, schema, limit = 10) {
  if (!Array.isArray(records)) return ['Expected a list of records.'];
  const check = checker(schema);
  const found = [];
  for (const [index, record] of records.entries()) {
    for (const message of check(record)) {
      found.push(`record ${index + 1}${record?.id ? ` (${record.id})` : ''} ${message}`);
      if (found.length === limit) return found;
    }
  }
  return found;
}
