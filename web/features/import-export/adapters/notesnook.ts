import { BACKGROUNDS } from "@/lib/design/tokens";

function localDate(value: string | undefined) {
  const parts =
    /^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2})\s+(AM|PM)$/i.exec(
      value ?? "",
    );
  if (!parts) return undefined;
  const [, d, m, y, h, min, period] = parts;
  const hour = Number(h);
  if (hour < 1 || hour > 12 || Number(min) > 59) return undefined;
  const date = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    (hour % 12) + (period.toUpperCase() === "PM" ? 12 : 0),
    Number(min),
  );
  if (date.getDate() !== Number(d) || date.getMonth() !== Number(m) - 1)
    return undefined;
  return date.toISOString();
}

function quoted(value: string | undefined): string | undefined {
  if (!value?.startsWith('"')) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "string" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The fields Notesnook writes. Any other field means another app wrote it. */
const FIELDS = new Set([
  "title",
  "created_at",
  "updated_at",
  "pinned",
  "favorite",
  "archived",
  "color",
  "tags",
]);

export function notesnookMetadata(raw: string) {
  const header = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!header) return undefined;

  const values = new Map<string, string>();
  for (const line of header[1].split(/\r?\n/)) {
    const pair = /^([a-z_]+):[ \t]*(.*)$/.exec(line);
    // Stripping a header this import can't read would lose its fields.
    if (!pair || !FIELDS.has(pair[1])) return undefined;
    values.set(pair[1], pair[2].trim());
  }

  const title = quoted(values.get("title"));
  const createdAt = localDate(values.get("created_at"));
  const updatedAt = localDate(values.get("updated_at"));
  if (title === undefined || (!createdAt && !updatedAt)) return undefined;

  const color = quoted(values.get("color"))?.toLowerCase();
  return {
    body: raw.slice(header[0].length),
    title,
    createdAt,
    updatedAt,
    isPinned:
      values.get("pinned") === "true" || values.get("favorite") === "true",
    isArchived: values.get("archived") === "true",
    background: BACKGROUNDS.colors.find((item) => item.id === `color_${color}`)
      ?.id,
    tagNames: [
      ...new Set(
        (quoted(values.get("tags")) ?? "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ],
  };
}
