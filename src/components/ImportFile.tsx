import { useRef, useState } from "react";

type Failure = (error: unknown) => void;
interface Entry {
  name: string;
  fullPath: string;
  isDirectory: boolean;
  fileSize: number;
  listFiles(success: (files: Entry[]) => void, failure: Failure): void;
}
interface Storage {
  label: string;
  type: string;
  state: string;
}
interface Filesystem {
  listStorages(success: (storage: Storage[]) => void, failure: Failure): void;
  resolve(path: string, success: (file: Entry) => void, failure: Failure, mode: "r"): void;
  openFile(path: string, mode: "r"): {
    readBlobNonBlocking(success: (blob: Blob) => void, failure: Failure): void;
    close(): void;
  };
}

export function ImportFile({ label, accept, maxBytes, onImport }: {
  label: string;
  accept: string;
  maxBytes: number;
  onImport: (file: File) => Promise<void>;
}) {
  const fs = (window as Window & { tizen?: { filesystem?: Filesystem } }).tizen?.filesystem;
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [devices, setDevices] = useState<Storage[]>([]);
  const [folders, setFolders] = useState<Entry[]>([]);
  const [files, setFiles] = useState<Entry[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef(0);
  const accepts = (name: string) =>
    accept.split(",").some((suffix) => name.toLowerCase().endsWith(suffix));
  async function run(task: (current: () => boolean) => Promise<void>) {
    const id = ++request.current;
    const current = () => request.current === id;
    setMessage("");
    setPending(true);
    try {
      await task(current);
    } catch (error) {
      if (current()) setMessage(error instanceof Error ? error.message : "Não foi possível acessar o pendrive.");
    } finally {
      if (current()) setPending(false);
    }
  }
  function scan() {
    setFolders([]);
    setDevices([]);
    void run(async (current) => {
      const storage = await new Promise<Storage[]>((ok, fail) => fs!.listStorages(ok, fail));
      if (current()) setDevices(storage.filter((disk) => disk.type === "EXTERNAL" && disk.state === "MOUNTED"));
    });
  }
  async function browse(path: Entry[], current: () => boolean) {
    const files = await new Promise<Entry[]>((ok, fail) => path[path.length - 1].listFiles(ok, fail));
    if (!current()) return;
    setFolders(path);
    setFiles(files.filter((file) => file.isDirectory || accepts(file.name)).sort(
      (a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name, "pt-BR"),
    ));
  }
  async function read(entry: Entry, current: () => boolean) {
    if (entry.fileSize > maxBytes) throw Error("O arquivo excede o tamanho permitido.");
    const handle = fs!.openFile(entry.fullPath, "r");
    let blob: Blob;
    try {
      blob = await new Promise<Blob>((ok, fail) => handle.readBlobNonBlocking(ok, fail));
    } finally {
      handle.close();
    }
    if (current()) await importFile(new File([blob], entry.name));
    if (current()) dialog.current?.close();
  }
  async function importFile(file: File) {
    if (!accepts(file.name)) throw Error("Formato de arquivo inválido.");
    if (!file.size || file.size > maxBytes) throw Error("Arquivo vazio ou acima do tamanho permitido.");
    await onImport(file);
  }
  return (
    <div className="import-file">
      {fs ? <>
        <p>{label}</p>
        <button type="button" ref={trigger} onClick={() => { dialog.current?.showModal(); scan(); }}>Escolher arquivo</button>
        <dialog ref={dialog} className="modal license-dialog" aria-label={label}
          onClose={() => { ++request.current; setPending(false); trigger.current?.focus(); }}>
          <h2>{label}</h2>
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>Fechar</button>
          {folders.length ? (
            <button type="button" disabled={pending} onClick={() =>
              folders.length === 1 ? scan() : void run((current) => browse(folders.slice(0, -1), current))
            }>Voltar à {folders.length === 1 ? "lista de pendrives" : "pasta anterior"}</button>
          ) : (
            <button type="button" disabled={pending} onClick={scan}>Procurar pendrives</button>
          )}
          {pending ? <p role="status">Aguarde…</p> : folders.length ? (
            <>
              <p>{folders.map((folder) => folder.name).join(" / ")}</p>
              {files.length === 0 && <p>Nenhum arquivo compatível nesta pasta.</p>}
              {files.map((file) => <button type="button" key={file.fullPath} onClick={() =>
                void run((current) => file.isDirectory ? browse([...folders, file], current) : read(file, current))
              }>{file.isDirectory ? "Pasta · " : ""}{file.name}</button>)}
            </>
          ) : devices.length ? devices.map((disk) => (
            <button type="button" key={disk.label} onClick={() => void run(async (current) => {
              const root = await new Promise<Entry>((ok, fail) => fs.resolve(disk.label, ok, fail, "r"));
              if (current()) await browse([root], current);
            })}>Pendrive · {disk.label}</button>
          )) : <p>Conecte um pendrive à TV e escolha Procurar pendrives.</p>}
          {message && <p role="alert">{message}</p>}
        </dialog>
      </> : <>
        <label>{label}<input type="file" accept={accept} disabled={pending} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void run(() => importFile(file));
        }} /></label>
        {message && <p role="alert">{message}</p>}
      </>}
    </div>
  );
}
