import { dayIn } from "../time.ts";
import { isPhoto, type Snapshot } from "./page.ts";

const isId = /^id$|_id$|_by$|^personal_of$/;
const isMoment = /_at$|^erase_after$/;

/**
 * What `data.json` says: the days that people chose and who paid, but never the moment at which somebody used the
 * app. Our own ids hold that moment too, so every copy has new ones, which still tie its rows together.
 */
export function dataOf(snapshot: Snapshot, proofs: Map<string, string>): object {
  const timeZone = snapshot.household.time_zone;
  const newIds = new Map<string, string>();
  const newId = (id: string) => {
    const known = newIds.get(id);
    if (known) return known;
    const made = crypto.randomUUID();
    newIds.set(id, made);
    return made;
  };
  const clean = (row: object) =>
    Object.fromEntries(
      Object.entries(row).flatMap(([key, value]: [string, unknown]) => {
        if (isId.test(key)) return [[key, typeof value === "string" ? newId(value) : value]];
        // When something was sold or thrown away is worth a day.
        if (key === "archived_at")
          return [["archived_on", typeof value === "string" ? dayIn(timeZone, new Date(value)) : null]];
        return isMoment.test(key) ? [] : [[key, value]];
      }),
    );
  const files = (snapshot.files ?? []).map((file) => ({
    ...file,
    name: isPhoto(file) ? null : file.name,
    path: proofs.get(file.id) ?? null,
  }));
  return Object.fromEntries(
    Object.entries({ ...snapshot, files }).map(([part, rows]: [string, object | null]) => [
      part,
      Array.isArray(rows) ? rows.map(clean) : rows && clean(rows),
    ]),
  );
}
