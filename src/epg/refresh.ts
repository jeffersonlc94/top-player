import { db } from "../database/db";
import type { Source } from "../models";
import { request, validUrl } from "../security/urls";
import { parseXMLTV } from "./xmltv";
export async function importEpg(source: Source) {
  if (!source.epg) throw Error("Fonte sem EPG");
  validUrl(source.epg, source.allowHttp);
  const rows = await parseXMLTV(
    await (await request(source.epg)).text(),
    source.id,
  );
  if (!rows.length) throw Error("EPG sem programas válidos");
  const previous = await db.epg
    .where("sourceId")
    .equals(source.id)
    .primaryKeys();
  const retained = new Set(rows.map((p) => p.id));
  for (let offset = 0; offset < rows.length; offset += 5000) {
    await db.epg.bulkPut(rows.slice(offset, offset + 5000));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await db.epg.bulkDelete(previous.filter((id) => !retained.has(String(id))));
  await db.epg
    .where("end")
    .below(Date.now() - 86400000)
    .delete();
  await db.sources.update(source.id, { epgUpdated: Date.now() });
  return rows.length;
}
