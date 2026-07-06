const state = {
  requireToken: false,
  token: sessionStorage.getItem("llmWikiToken") || "",
  projectId: "current",
  projects: [],
}

const $ = (selector) => document.querySelector(selector)
const $$ = (selector) => Array.from(document.querySelectorAll(selector))

const els = {
  serviceLine: $("#serviceLine"),
  notice: $("#notice"),
  tokenPanel: $("#tokenPanel"),
  tokenInput: $("#tokenInput"),
  projectSelect: $("#projectSelect"),
  searchResults: $("#searchResults"),
  fileTree: $("#fileTree"),
  fileTitle: $("#fileTitle"),
  fileContent: $("#fileContent"),
  reviewResults: $("#reviewResults"),
  graphNodes: $("#graphNodes"),
  graphEdges: $("#graphEdges"),
  sourceState: $("#sourceState"),
  sourceOutput: $("#sourceOutput"),
}

boot()

async function boot() {
  bindEvents()
  els.tokenInput.value = state.token
  await loadConfig()
  await loadStatus()
}

function bindEvents() {
  $("#refreshStatus").addEventListener("click", () => loadStatus())
  $("#saveToken").addEventListener("click", async () => {
    state.token = els.tokenInput.value.trim()
    sessionStorage.setItem("llmWikiToken", state.token)
    await loadStatus()
  })
  $("#clearToken").addEventListener("click", () => {
    state.token = ""
    els.tokenInput.value = ""
    sessionStorage.removeItem("llmWikiToken")
    showNotice("")
  })

  els.projectSelect.addEventListener("change", () => {
    state.projectId = els.projectSelect.value || "current"
  })

  $$(".nav-item").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view))
  })

  $("#searchForm").addEventListener("submit", async (event) => {
    event.preventDefault()
    await runSearch()
  })
  $("#loadFiles").addEventListener("click", () => loadFiles())
  $("#loadReviews").addEventListener("click", () => loadReviews())
  $("#loadGraph").addEventListener("click", () => loadGraph())
  $("#rescanSources").addEventListener("click", () => rescanSources())
}

async function loadConfig() {
  const config = await api("/api/config", { auth: false })
  state.requireToken = config.requireToken === true
  els.tokenPanel.hidden = !state.requireToken
}

async function loadStatus() {
  try {
    showNotice("")
    const status = await api("/api/status")
    state.projects = Array.isArray(status.projects) ? status.projects : []
    const current = status.currentProject || state.projects.find((project) => project.isCurrent) || state.projects[0]
    state.projectId = current?.id || "current"
    renderProjects()
    els.serviceLine.textContent = status.ok === false ? "LLM Wiki 未就绪" : "LLM Wiki 已连接"
  } catch (err) {
    els.serviceLine.textContent = "连接失败"
    renderProjects()
    showNotice(messageOf(err))
  }
}

function renderProjects() {
  const projects = state.projects.length ? state.projects : [{ id: "current", name: "current" }]
  els.projectSelect.innerHTML = projects.map((project) => {
    const label = escapeHtml(project.name || project.path || project.id)
    const selected = project.id === state.projectId ? " selected" : ""
    return `<option value="${escapeHtml(project.id)}"${selected}>${label}</option>`
  }).join("")
}

async function runSearch() {
  const query = $("#searchQuery").value.trim()
  if (!query) return
  setLoading(els.searchResults)
  try {
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/search`, {
      method: "POST",
      body: {
        query,
        topK: numberValue("#searchTopK"),
        includeContent: $("#searchIncludeContent").checked,
      },
    })
    const results = Array.isArray(data.results) ? data.results : []
    els.searchResults.innerHTML = results.length ? results.map(renderSearchResult).join("") : emptyState("无结果")
  } catch (err) {
    renderError(els.searchResults, err)
  }
}

async function loadFiles() {
  setLoading(els.fileTree)
  els.fileTitle.textContent = "未选择文件"
  els.fileContent.textContent = ""
  const params = new URLSearchParams({
    root: $("#filesRoot").value,
    recursive: String($("#filesRecursive").checked),
  })
  const maxFiles = numberValue("#filesMax")
  if (maxFiles !== undefined) params.set("maxFiles", String(maxFiles))
  try {
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/files?${params.toString()}`)
    const files = Array.isArray(data.files) ? data.files : []
    els.fileTree.innerHTML = files.length ? renderFileNodes(files) : emptyState("无文件")
    els.fileTree.querySelectorAll("button[data-path]").forEach((button) => {
      button.addEventListener("click", () => readFile(button.dataset.path))
    })
  } catch (err) {
    renderError(els.fileTree, err)
  }
}

async function readFile(path) {
  els.fileTitle.textContent = path
  els.fileContent.textContent = "加载中..."
  try {
    const params = new URLSearchParams({ path })
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/files/content?${params.toString()}`)
    els.fileContent.textContent = data.content || ""
  } catch (err) {
    els.fileContent.textContent = messageOf(err)
  }
}

async function loadReviews() {
  setLoading(els.reviewResults)
  const params = new URLSearchParams({ status: $("#reviewStatus").value })
  const type = $("#reviewType").value.trim()
  const limit = numberValue("#reviewLimit")
  if (type) params.set("type", type)
  if (limit !== undefined) params.set("limit", String(limit))
  try {
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/reviews?${params.toString()}`)
    const reviews = Array.isArray(data.reviews) ? data.reviews : []
    els.reviewResults.innerHTML = reviews.length ? reviews.map(renderReview).join("") : emptyState("无 Review")
  } catch (err) {
    renderError(els.reviewResults, err)
  }
}

async function loadGraph() {
  setLoading(els.graphNodes)
  setLoading(els.graphEdges)
  const params = new URLSearchParams()
  const query = $("#graphQuery").value.trim()
  const nodeType = $("#graphNodeType").value.trim()
  const limit = numberValue("#graphLimit")
  if (query) params.set("q", query)
  if (nodeType) params.set("nodeType", nodeType)
  if (limit !== undefined) params.set("limit", String(limit))
  try {
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/graph?${params.toString()}`)
    const nodes = Array.isArray(data.nodes) ? data.nodes : []
    const edges = Array.isArray(data.edges) ? data.edges : []
    els.graphNodes.innerHTML = nodes.length ? nodes.map(renderNode).join("") : emptyState("无节点")
    els.graphEdges.innerHTML = edges.length ? edges.map(renderEdge).join("") : emptyState("无关系")
  } catch (err) {
    renderError(els.graphNodes, err)
    renderError(els.graphEdges, err)
  }
}

async function rescanSources() {
  els.sourceState.textContent = "执行中"
  els.sourceOutput.textContent = ""
  try {
    const data = await api(`/api/projects/${encodeURIComponent(state.projectId)}/sources/rescan`, { method: "POST" })
    els.sourceState.textContent = "已触发"
    els.sourceOutput.textContent = JSON.stringify(data, null, 2)
  } catch (err) {
    els.sourceState.textContent = "失败"
    els.sourceOutput.textContent = messageOf(err)
  }
}

async function api(path, options = {}) {
  const headers = { Accept: "application/json" }
  if (options.body !== undefined) headers["Content-Type"] = "application/json"
  if (options.auth !== false && state.token) headers.Authorization = `Bearer ${state.token}`

  const response = await fetch(path, {
    method: options.method || (options.body === undefined ? "GET" : "POST"),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  const json = text ? JSON.parse(text) : {}
  if (!response.ok) throw new Error(json.error || response.statusText)
  return json
}

function switchView(view) {
  $$(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === view))
  $$("[data-view-panel]").forEach((panel) => panel.classList.toggle("active", panel.dataset.viewPanel === view))
}

function renderSearchResult(item) {
  return `<article class="result-item">
    <h3>${escapeHtml(item.title || item.path || "未命名")}</h3>
    <div class="meta">${escapeHtml(item.path || "")} · score ${formatNumber(item.score)}</div>
    ${item.snippet ? `<p class="snippet">${escapeHtml(item.snippet)}</p>` : ""}
    ${item.content ? `<pre>${escapeHtml(item.content)}</pre>` : ""}
  </article>`
}

function renderReview(item) {
  return `<article class="result-item">
    <h3>${escapeHtml(item.title || item.type || item.id)}</h3>
    <div class="meta">${escapeHtml(item.type || "")} · ${item.resolved ? "已解决" : "未解决"}</div>
    ${item.description ? `<p class="snippet">${escapeHtml(item.description)}</p>` : ""}
    ${Array.isArray(item.affectedPages) ? `<div class="meta">${escapeHtml(item.affectedPages.join(", "))}</div>` : ""}
  </article>`
}

function renderNode(node) {
  return `<article class="result-item">
    <h3>${escapeHtml(node.label || node.id)}</h3>
    <div class="meta">${escapeHtml(node.type || "")}${node.path ? ` · ${escapeHtml(node.path)}` : ""}</div>
  </article>`
}

function renderEdge(edge) {
  return `<article class="result-item">
    <h3>${escapeHtml(edge.source)} -> ${escapeHtml(edge.target)}</h3>
    <div class="meta">weight ${formatNumber(edge.weight)}</div>
  </article>`
}

function renderFileNodes(nodes, depth = 0) {
  return nodes.map((node) => {
    const children = Array.isArray(node.children) && node.children.length ? renderFileNodes(node.children, depth + 1) : ""
    const prefix = node.isDir ? "▸" : "·"
    return `<div>
      <button type="button" data-path="${escapeHtml(node.path)}" style="padding-left:${6 + depth * 14}px">
        ${prefix} ${escapeHtml(node.name || node.path)}
      </button>
      ${children}
    </div>`
  }).join("")
}

function numberValue(selector) {
  const value = Number($(selector).value)
  return Number.isFinite(value) ? value : undefined
}

function setLoading(target) {
  target.innerHTML = `<div class="result-item"><div class="meta">加载中...</div></div>`
}

function emptyState(text) {
  return `<div class="result-item"><div class="meta">${escapeHtml(text)}</div></div>`
}

function renderError(target, err) {
  target.innerHTML = `<div class="result-item"><div class="meta">${escapeHtml(messageOf(err))}</div></div>`
}

function showNotice(message) {
  els.notice.hidden = !message
  els.notice.textContent = message
}

function messageOf(err) {
  return err instanceof Error ? err.message : String(err)
}

function formatNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(3) : "-"
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[char])
}
