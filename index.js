const BASE_URL = 'https://todoapitest.juansegaliz.com/todos';

async function fetchTodoById(id) {
  const url = `${BASE_URL}/${id}`;
  const resp = await fetch(url, { headers: { "Accept": "application/json" } });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`No se pudo obtener el todo ${id}. Status ${resp.status}. Respuesta: ${txt}`);
  }
  let data = await resp.json().catch(() => ({}));

  const unwrapKeys = ["data", "result", "value", "item", "todo", "request"];
  while (data && typeof data === "object" && !Array.isArray(data)) {
    const keys = Object.keys(data);
    const hit = unwrapKeys.find(k => k in data && typeof data[k] === "object");
    if (!hit) break;
    data = data[hit];
  }
  if (Array.isArray(data)) data = data[0] ?? {};

  const Title =
    data.Title ?? data.title ?? data.Name ?? data.name ?? data.Titulo ?? data.titulo ?? "";
  const Description =
    data.Description ?? data.description ?? data.Details ?? data.details ?? data.Descripcion ?? data.descripcion ?? "";
  const PriorityNum =
    data.Priority ?? data.priority ?? data.prioridad ?? data.Prioridad ?? null;
  const IsCompletedBool =
    (typeof data.IsCompleted === "boolean") ? data.IsCompleted
      : (typeof data.isCompleted === "boolean") ? data.isCompleted
      : (typeof data.completed === "boolean") ? data.completed
      : (typeof data.IsDone === "boolean") ? data.IsDone
      : false;

  const Priority = (PriorityNum == null || Number.isNaN(Number(PriorityNum)))
    ? 0
    : Number(PriorityNum);

  return { Title, Description, Priority, IsCompleted: IsCompletedBool };
}

const $ = (sel) => document.querySelector(sel);

function paintStatus(ok) {
  const $status = $("#status");
  $status.classList.remove(
    "bg-slate-100","text-slate-700","border-slate-200",
    "bg-emerald-100","text-emerald-700","border-emerald-200",
    "bg-rose-100","text-rose-700","border-rose-200"
  );
  if (ok === true) {
    $status.classList.add("bg-emerald-100","text-emerald-700","border-emerald-200");
  } else if (ok === false) {
    $status.classList.add("bg-rose-100","text-rose-700","border-rose-200");
  } else {
    $status.classList.add("bg-slate-100","text-slate-700","border-slate-200");
  }
}

function setResult({ status, data, curl, durationMs, ok }) {
  const $status = $("#status");
  $status.textContent = `status: ${status}`;
  paintStatus(ok);

  $("#timing").textContent = durationMs != null ? `tiempo: ${durationMs} ms` : "";

  const $out = $("#output");
  try {
    $out.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  } catch (e) {
    $out.textContent = String(data);
  }

  $("#curl").textContent = curl;
}

function buildCurl({ method = "GET", url, body }) {
  const parts = [`curl -i -X ${method} '${url}'`];
  if (body != null) {
    parts.splice(1, 0, "-H 'Content-Type: application/json'");
    parts.push(`--data '${JSON.stringify(body)}'`);
  }
  return parts.join(" \\\n  ");
}

async function request({ method = "GET", path = "", body }) {
  const url = path ? `${BASE_URL}/${path.replace(/^\/+/, "")}` : BASE_URL;

  const init = {
    method,
    headers: { "Accept": "application/json" }
  };

  let parsedBody;
  if (body != null) {
    if (typeof body === "string") {
      try { parsedBody = JSON.parse(body); }
      catch (e) {
        setResult({
          status: "JSON inválido",
          data: `Error al parsear el body: ${e.message}`,
          curl: "",
          durationMs: null,
          ok: false
        });
        throw e;
      }
    } else {
      parsedBody = body;
    }
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(parsedBody);
  }

  const started = performance.now();
  let resp, data;

  try {
    resp = await fetch(url, init);
  } catch (networkErr) {
    setResult({
      status: "Network error",
      data: String(networkErr),
      curl: buildCurl({ method, url, body: parsedBody }),
      durationMs: Math.round(performance.now() - started),
      ok: false
    });
    throw networkErr;
  }

  const durationMs = Math.round(performance.now() - started);
  const contentType = resp.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try { data = await resp.json(); }
    catch { data = await resp.text(); }
  } else {
    data = await resp.text();
  }

  setResult({
    status: resp.status,
    data,
    curl: buildCurl({ method, url, body: parsedBody }),
    durationMs,
    ok: resp.ok
  });

  return { resp, data };
}

$("#btnList").addEventListener("click", () => {
  request({ method: "GET" });
});

$("#btnGet").addEventListener("click", () => {
  const id = $("#getId").value.trim();
  if (!id) return alert("Escribe un ID");
  request({ method: "GET", path: id });
});

$("#btnCreate").addEventListener("click", () => {
  const title = $("#createTitle").value.trim();
  const description = $("#createDescription").value.trim();
  const priority = Number($("#createPriority").value.trim());

  if (!title || !description || !Number.isFinite(priority)) return alert("Completa título, descripción y prioridad (número).");

  const body = { Title: title, Description: description, Priority: priority, IsCompleted: false };



  request({ method: "POST", body });
});


$("#btnUpdate").addEventListener("click", async () => {
  const id = $("#updateId").value.trim();
  if (!id) return alert("Escribe un ID");

  const title = $("#updateTitle").value.trim();
  const description = $("#updateDescription").value.trim();
  const isCompletedSel = $("#updateIsCompleted").value; 
  const priorityRaw = $("#updatePriority").value.trim(); 

  try {
    const current = await fetchTodoById(id);

    const payload = {
      Title: title || current.Title,
      Description: description || current.Description,
      IsCompleted: (isCompletedSel !== "__nochange__")
        ? (isCompletedSel === "true")
        : current.IsCompleted,
      Priority: (priorityRaw !== "")
        ? Number(priorityRaw)
        : Number(current.Priority)
    };

    if (!payload.Title) return alert("El backend requiere Title y no se pudo determinar.");
    if (!payload.Description) return alert("El backend requiere Description y no se pudo determinar.");
    if (!Number.isFinite(payload.Priority)) return alert("Priority debe ser un número válido.");
    if (payload.Priority < 1 || payload.Priority > 3) return alert("Priority debe estar entre 1 y 3.");

    const body = { Id: Number(id), ...payload }; 
    request({ method: "PUT", path: id, body });


  } catch (err) {
    setResult({
      status: "Error previo a PUT",
      data: String(err),
      curl: "",
      durationMs: null,
      ok: false
    });
  }
});

$("#btnDelete").addEventListener("click", () => {
  const id = $("#deleteId").value.trim();
  if (!id) return alert("Escribe un ID");
  request({ method: "DELETE", path: id });
});
