import { expect, test } from "vitest";
import { responseLines } from "../src/providers/importing";

test("progresso M3U acompanha bytes recebidos e conclui em 100", async () => {
  const progress: (number | undefined)[] = [];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const text of ["a\n", "b\n", "c\n"])
        controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
  const lines: string[] = [];
  for await (const line of responseLines(new Response(body, { headers: { "content-length": "6" } }),
    undefined, (value) => progress.push(value))) lines.push(line);
  expect(lines).toEqual(["a", "b", "c"]);
  expect(progress).toEqual([33, 66, 99, 100]);
});

test("progresso não usa tamanho comprimido para calcular porcentagem incorreta", async () => {
  const progress: (number | undefined)[] = [];
  const response = new Response("a\nb\n", { headers: { "content-encoding": "gzip", "content-length": "1" } });
  for await (const _line of responseLines(response, undefined, (value) => progress.push(value))) { /* consume stream */ }
  expect(progress).toEqual([undefined, 100]);
});
