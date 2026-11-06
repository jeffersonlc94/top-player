import { responseLines, type ImportOptions } from "./importing";
import type { Source } from "../models";
import { parseM3U } from "./M3UProvider";
import { importXtream } from "./XtreamProvider";
import { request, validUrl } from "../security/urls";
export async function importSource(s: Source, options: ImportOptions = {}) {
  validUrl(s.url, s.allowHttp);
  if (s.type === "xtream") return importXtream(s, options);
  if (s.type === "direct")
    return [
      {
        id: s.id + ":direct",
        sourceId: s.id,
        externalId: "direct",
        title: s.name,
        kind: s.kind,
        category: s.category || "Links diretos",
        image: s.image,
        description: s.description,
        url: s.url,
        added: Date.now(),
      },
    ];
  const u = new URL(s.url);
  if (s.username) u.searchParams.set("username", s.username);
  if (s.password) u.searchParams.set("password", s.password);
  return parseM3U(
    responseLines(await request(u.href, options.signal), options.signal),
    s,
    options,
  );
}
