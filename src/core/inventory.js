// Dock inventory: a plain object mapping item id to count. Pure: never mutates inputs.

export function addItem(dock, id, count = 1) {
  if (!Number.isInteger(count) || count < 0)
    throw new Error("count must be a non-negative integer");
  return { ...dock, [id]: (dock[id] ?? 0) + count };
}

export function removeItem(dock, id, count = 1) {
  const have = dock[id] ?? 0;
  if (!Number.isInteger(count) || count < 0)
    throw new Error("count must be a non-negative integer");
  if (have < count) throw new Error(`insufficient ${id}: have ${have}, need ${count}`);
  return { ...dock, [id]: have - count };
}
