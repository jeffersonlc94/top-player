import {
  classify,
  CLASSIFICATION_VERSION,
  categoryKey,
} from "../models/catalog";
import { responseLines, type ImportOptions } from "./importing";
import { importReport } from "./diagnostics";
import type { Source, Media } from "../models";
import { parseM3U } from "./M3UProvider";
import { importXtream } from "./XtreamProvider";
import { request, validUrl } from "../security/urls";
export async function importSource(s: Source, options: ImportOptions = {}) {
  validUrl(s.url, s.allowHttp);
  if (s.type === "xtream") return importXtream(s, options);
  if (s.type === "direct") {
    const items: Media[] = [
      {
        id: s.id + ":direct",
        sourceId: s.id,
        externalId: "direct",
        title: s.name,
        kind: classify(s.name, s.category || "", s.url, "live"),
        classificationVersion: CLASSIFICATION_VERSION,
        classification: "direct-link",
        category: s.category || "Links diretos",
        image: s.image,
        description: s.description,
        url: s.url,
        added: Date.now(),
      },
    ];
    const item = items[0];
    item.categoryKey = categoryKey(s.id, item.kind, item.category);
    s.categories = [
      {
        id: item.category,
        key: item.categoryKey,
        name: item.category,
        kind: item.kind,
      },
    ];
    s.importReport = importReport(s, items, 1);
    options.onProgress?.(100);
    return items;
  }
  const u = new URL(s.url);
  if (s.username) u.searchParams.set("username", s.username);
  if (s.password) u.searchParams.set("password", s.password);
  return parseM3U(
    responseLines(await request(u.href, options.signal), options.signal, options.onProgress),
    s,
    options,
  );
}
