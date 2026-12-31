const ids = new WeakMap<object, string>();
let counter = 0;

export function getStableFileId(file: object): string {
  let id = ids.get(file);
  if (id === undefined) {
    id = String(++counter);
    ids.set(file, id);
  }
  return id;
}
