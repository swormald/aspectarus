// Reads references.json and finds where its links lead.
import referenceSchema from './schema/v1/reference.schema.json' with { type: 'json' };
import { load, openUses } from './repo.js';
import { recordErrors } from './validate.js';

export const referenceErrors = links => recordErrors(links, referenceSchema);

// Returns { links, repos }. repos has every repo a link can name: the ones in uses, and self.
export async function openReferences(repo) {
  const { manifest, url } = repo;
  if (!manifest.references) throw new Error(`${manifest.name} has no references.`);
  const [links, uses] = await Promise.all([load(new URL(manifest.references, url)), openUses(repo)]);
  const [error] = referenceErrors(links);
  if (error) throw new Error(`Invalid references in ${manifest.name}: ${error}`);
  return { links, repos: { ...uses, self: repo } };
}

const sameDbs = (left, right) => left.length === right.length && left.every(name => right.includes(name));

// How closely a link starts at a place: 0 is anywhere in its dbs, 3 is one part of a record. undefined is no match.
function closeness(from, { dbs = [], viewer, app, record, part }) {
  if (from.dbs && !sameDbs(from.dbs, dbs)) return;
  if (from.viewer && from.viewer !== viewer) return;
  if (from.app && from.app !== app) return;
  if (!from.record) return 0;
  if (!record || (from.record !== '*' && from.record !== record)) return;
  if (from.part && from.part !== part) return;
  if (from.part) return 3;
  return from.record === '*' ? 1 : 2;
}

// Targets have every field that changes, so state.set(target) also clears an old record or part.
function resolve({ id, relation, to: place }, { record }, records) {
  const to = relation === 'similarTo' ? place : { record: undefined, part: undefined, ...place };
  if (to.record === '*') return record && { ...to, id, record };
  if (to.record !== '+1' && to.record !== '-1') return { ...to, id };
  const position = records.findIndex(entry => entry.id === record);
  const target = position < 0 ? undefined : records[position + Number(to.record)];
  return target && { ...to, id, record: target.id };
}

// Lists where a relation leads from a place: { dbs, viewer, record, part }. The closest links win, so a link
// from one record goes before a link from any record. records gives the order for +1 and -1.
export function findLinks(links, relation, place, records = []) {
  const found = links.filter(link => link.relation === relation)
    .map(link => ({ level: closeness(link.from, place), target: resolve(link, place, records) }))
    .filter(({ level, target }) => level !== undefined && target);
  const closest = Math.max(...found.map(({ level }) => level));
  return found.filter(({ level }) => level === closest).map(({ target }) => target);
}
