import { expect, test } from "vitest";
import { sortChannels } from "../src/models/channelOrder";
import { decodeXml, parseXMLTV } from "../src/epg/xmltv";
import type { Media } from "../src/models";
const order = (titles: string[]) =>
  sortChannels(titles.map((title, i) => ({ id: String(i), title }) as Media)).map((m) => m.title);

test("agrupa as variantes do canal da menor para a maior qualidade", () => {
  expect(order(["SPORTV HD²", "ESPN 2 FHD", "SPORTV FHD H265", "SPORTV 4K", "SPORTV HD", "ESPN 1 HD2", "SPORTV", "SPORTV FHD", "SPORTV SD", "ESPN 1 HD", "SPORTV SD²"]))
    .toEqual(["ESPN 1 HD", "ESPN 1 HD2", "ESPN 2 FHD", "SPORTV", "SPORTV SD", "SPORTV SD²", "SPORTV HD", "SPORTV HD²", "SPORTV FHD", "SPORTV 4K", "SPORTV FHD H265"]);
});
test("ordena números por valor, ignora espaços extras e preserva empates", () => {
  expect(order(["MAX 10 HD", "MAX 02 HD", "MAX 1  SD", "MAX 1 FHD"])).toEqual(["MAX 1  SD", "MAX 1 FHD", "MAX 02 HD", "MAX 10 HD"]);
  const same = [{ id: "a", title: "TNT HD" }, { id: "b", title: "TNT HD" }] as Media[];
  expect(sortChannels(same).map((m) => m.id)).toEqual(["a", "b"]);
});
test("não altera o array original nem esvazia nomes formados só por sigla", () => {
  const items = [{ id: "b", title: "TNT" }, { id: "a", title: "4K HD" }] as Media[];
  expect(sortChannels(items).map((m) => m.id)).toEqual(["a", "b"]);
  expect(items[0].id).toBe("b");
});
test("XMLTV converte entidades padrão uma única vez", async () => {
  const rows = await parseXMLTV('<tv><channel id="A&amp;E"><display-name>A&amp;E</display-name></channel><programme channel="A&amp;E" start="20261219100000 +0000" stop="20261219110000 +0000"><title>Law &amp; Order</title><title>Outro</title><desc>D&#39;Ávila &lt;3 &amp;lt;</desc></programme></tv>', "s");
  expect(rows[0]).toMatchObject({ channel: "A&E", channelNames: ["A&E"], title: "Law & Order", description: "D'Ávila <3 &lt;" });
  expect(decodeXml("&#0; &#xD800; &foo;")).toBe("&#0; &#xD800; &foo;");
});
