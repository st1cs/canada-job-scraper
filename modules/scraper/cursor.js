export function encodeCursor(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function decodeSearchCursor(cursor) {
  if (!cursor) return { page: 1, offset: 0 };
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      !Number.isInteger(value.page) || value.page < 1 ||
      !Number.isInteger(value.offset) || value.offset < 0 || value.offset >= 25
    ) {
      throw new Error("invalid range");
    }
    return { page: value.page, offset: value.offset };
  } catch {
    throw new Error("Invalid search cursor");
  }
}
