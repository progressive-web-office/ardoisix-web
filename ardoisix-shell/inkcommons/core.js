// src/model.ts
function emptyDrawing(width = 640, height = 400) {
  return { width, height, grid: 10, showGrid: true, shapes: [] };
}
var counter = 0;
function newId(d) {
  const ids = new Set(d.shapes.map((s) => s.id));
  let id;
  do
    id = `s${(++counter).toString(36)}`;
  while (ids.has(id));
  return id;
}

// src/recognition.ts
var grandfathered = new Set("en-gb-oed i-ami i-bnn i-default i-enochian i-hak i-klingon i-lux i-mingo i-navajo i-pwn i-tao i-tay i-tsu sgn-be-fr sgn-be-nl sgn-ch-de art-lojban cel-gaulish no-bok no-nyn zh-guoyu zh-hakka zh-min zh-min-nan zh-xiang".split(" "));
function languageTag(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]+$/.test(value)) return false;
  const tag = value.toLowerCase();
  if (grandfathered.has(tag)) return true;
  const parts = tag.split("-");
  if (parts.some((p) => !p.length || p.length > 8)) return false;
  if (parts[0] === "x") return parts.length > 1;
  if (!/^[a-z]{2,8}$/.test(parts[0])) return false;
  let i = 1;
  if (parts[0].length <= 3) while (i <= 3 && /^[a-z]{3}$/.test(parts[i] ?? "")) i++;
  if (/^[a-z]{4}$/.test(parts[i] ?? "")) i++;
  if (/^([a-z]{2}|\d{3})$/.test(parts[i] ?? "")) i++;
  const seen = /* @__PURE__ */ new Set();
  while (i < parts.length && (parts[i].length >= 5 || /^\d...$/.test(parts[i]))) {
    if (seen.has(parts[i])) return false;
    seen.add(parts[i++]);
  }
  while (i < parts.length && parts[i].length === 1) {
    if (parts[i] === "x") return i + 1 < parts.length;
    if (seen.has(parts[i])) return false;
    seen.add(parts[i++]);
    if (i === parts.length || parts[i].length < 2) return false;
    while (i < parts.length && parts[i].length >= 2) i++;
  }
  return i === parts.length;
}
function fields(value, ...keys) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}
var scalarText = (value) => typeof value === "string" && !/[\ud800-\udfff]/u.test(value);
var index = (n3) => typeof n3 === "number" && Number.isInteger(n3) && n3 >= 0 && n3 <= 4294967295;
function validSpans(spans, text, counts) {
  if (!Array.isArray(spans)) return false;
  if (!spans.length) return true;
  const length = Array.from(text).length;
  for (const span of spans) {
    if (!fields(span, "kind", "chars", "ink")) return false;
    const { kind, chars, ink } = span;
    if (kind !== "character" && kind !== "word" || !fields(chars, "start", "end") || !index(chars.start) || !index(chars.end) || chars.start >= chars.end || chars.end > length || kind === "character" && chars.end !== chars.start + 1 || !Array.isArray(ink) || !ink.length) return false;
    for (const range of ink) {
      if (!fields(range, "stroke", "start", "end") || !index(range.stroke) || range.stroke >= counts.length || !index(range.start) || !index(range.end) || range.start >= range.end || !(range.end <= counts[range.stroke])) return false;
    }
  }
  return true;
}
function isRecognitionResult(value, pointCounts) {
  if (!fields(value, "version", "partial", "language", "model", "candidates")) return false;
  const { model, candidates } = value;
  if (value.version !== 1 || typeof value.partial !== "boolean" || !languageTag(value.language) || !fields(model, "id", "version") || !scalarText(model.id) || !/\S/.test(model.id) || !scalarText(model.version) || !/\S/.test(model.version) || !Array.isArray(candidates)) return false;
  let previous = 1;
  for (const candidate of candidates) {
    if (!fields(candidate, "text", "score", "spans") || !scalarText(candidate.text) || !candidate.text.length || typeof candidate.score !== "number" || !Number.isFinite(candidate.score) || candidate.score < 0 || candidate.score > previous || !validSpans(candidate.spans, candidate.text, pointCounts)) return false;
    previous = candidate.score;
  }
  return true;
}

// src/recognition-ink.ts
var INKML_NS = "http://www.w3.org/2003/InkML";
var xmlId = (el) => el.getAttributeNS("http://www.w3.org/XML/1998/namespace", "id");
var numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
var children = (el) => [...el.children].filter((c) => c.namespaceURI === INKML_NS);
function inkRoot(source) {
  const doc = new DOMParser().parseFromString(source, "application/xml");
  const root = doc.documentElement;
  if (doc.doctype || root.namespaceURI !== INKML_NS || root.localName !== "ink" || doc.querySelector("parsererror")) {
    throw new Error("Unsupported InkML document");
  }
  return root;
}
function sourceTraces(root, { samples, allowEmpty } = {}) {
  const ids = /* @__PURE__ */ new Set();
  for (const el of [root, ...root.getElementsByTagName("*")]) {
    const id = xmlId(el);
    if (id === null) continue;
    if (!id || /[\s#]/.test(id) || ids.has(id)) throw new Error("Invalid or duplicate xml:id");
    ids.add(id);
  }
  const formats = /* @__PURE__ */ new Map();
  const contexts = /* @__PURE__ */ new Map();
  const traceIds = [];
  const counts = [];
  function resolve(map, ref2) {
    const channels = ref2.startsWith("#") && map.get(ref2.slice(1));
    if (!channels) throw new Error("Unresolved InkML format or context");
    return channels;
  }
  function format(el) {
    const parts = children(el);
    const names = parts.map((c) => c.getAttribute("name") ?? "");
    if (parts.some((c) => c.localName !== "channel") || !names.includes("X") || !names.includes("Y") || new Set(names).size !== names.length) throw new Error("Unsupported InkML channels");
    return names;
  }
  function context(el, current2) {
    const inline = children(el).filter((c) => c.localName === "traceFormat");
    const ref2 = el.getAttribute("traceFormatRef");
    if (inline.length > 1 || inline.length && ref2 !== null) throw new Error("Ambiguous InkML format");
    if (inline.length) return format(inline[0]);
    if (ref2 !== null) return resolve(formats, ref2);
    return el.hasAttribute("contextRef") ? resolve(contexts, el.getAttribute("contextRef")) : current2;
  }
  function visit(el, current2) {
    const ref2 = el.getAttribute("contextRef");
    const channels = ref2 === null ? current2 : resolve(contexts, ref2);
    if (el.localName === "traceGroup") {
      for (const child of children(el)) {
        if (child.localName === "trace" || child.localName === "traceGroup") visit(child, channels);
      }
      return;
    }
    if (el.children.length) throw new Error("Expected trace data");
    const points = (el.textContent ?? "").trimEnd().replace(/,$/, "").split(",");
    const stroke = [];
    const [x, y, t, f] = ["X", "Y", "T", "F"].map((name) => channels.indexOf(name));
    for (const point of points) {
      const row = point.trim().split(/\s+/);
      if (row.length !== channels.length || row.some((v) => !numeric.test(v) || !Number.isFinite(Number(v)))) {
        throw new Error("Expected explicit numeric InkML samples");
      }
      if (samples) stroke.push({
        x: Number(row[x]),
        y: Number(row[y]),
        ...t < 0 ? {} : { t: Number(row[t]) },
        ...f < 0 ? {} : { pressure: Number(row[f]) }
      });
    }
    samples?.push(stroke);
    counts.push(points.length);
    traceIds.push(xmlId(el));
  }
  const xy = ["X", "Y"];
  let current = xy;
  for (const el of children(root)) {
    if (el.localName === "definitions") {
      for (const def of children(el)) {
        const id = xmlId(def);
        if (!id) continue;
        if (def.localName === "traceFormat") formats.set(id, format(def));
        if (def.localName === "context") contexts.set(id, context(def, xy));
      }
    } else if (el.localName === "traceFormat") {
      current = format(el);
      if (xmlId(el)) formats.set(xmlId(el), current);
    } else if (el.localName === "context") {
      current = context(el, current);
      if (xmlId(el)) contexts.set(xmlId(el), current);
    } else if (el.localName === "trace" || el.localName === "traceGroup") visit(el, current);
  }
  if (!allowEmpty && !counts.length) throw new Error("Expected a physical trace");
  return { counts, traceIds };
}
function readRecognitionInk(source) {
  const strokes = [];
  sourceTraces(inkRoot(source), { samples: strokes });
  return strokes;
}

// src/inkml-profile.ts
var plain = ["truth", "source", "hand", "seed", "language"];
var PROFILE = "inkcommons-profile";
function validPlain(key, value) {
  if (typeof value !== "string" || /[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value)) return false;
  if (key === "seed") return /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= 0xffffffffffffffffn;
  return key !== "language" || languageTag(value);
}
function parsePayload(json) {
  let members = 0;
  for (const token of json.matchAll(/"(?:[^"\\]|\\.)*"|:/g)) if (token[0] === ":") members++;
  const result = JSON.parse(json, function(_key, value) {
    if (value && typeof value === "object" && !Array.isArray(value)) members -= Object.keys(value).length;
    return value;
  });
  if (members) throw new Error("Duplicate profile member");
  return result;
}
function validProfile(value, truth, { counts, traceIds }) {
  if (!fields(value, "version", "traceIds", "truthSpans", "recognition") || value.version !== 1) return false;
  const ids = value.traceIds;
  return Array.isArray(ids) && (!ids.length || ids.length === traceIds.length && traceIds.every((id, i) => ids[i] === id)) && validSpans(value.truthSpans, truth ?? "", counts) && (value.recognition === null || isRecognitionResult(value.recognition, counts));
}
function hasInkmlProfile(root) {
  return root.namespaceURI === INKML_NS && [...root.children].some((el) => el.namespaceURI === INKML_NS && el.localName === "annotation" && el.getAttribute("type") === PROFILE);
}
function annotations(root) {
  const values = {};
  const elements = /* @__PURE__ */ new Map();
  let invalid = false;
  for (const el of root.children) {
    if (el.namespaceURI !== INKML_NS || el.localName !== "annotation") continue;
    const type = el.getAttribute("type") ?? "";
    if (type !== PROFILE && !plain.some((key) => key === type)) continue;
    const duplicate = elements.has(type);
    elements.set(type, el);
    if (duplicate || el.children.length) {
      invalid = true;
      if (type !== PROFILE) delete values[type];
    } else if (type !== PROFILE) {
      const key = type;
      const text = el.textContent ?? "";
      if (validPlain(key, text)) values[key] = text;
      else invalid = true;
    }
  }
  const node = elements.get(PROFILE);
  let traces;
  if (!invalid && node) {
    try {
      if (node.getAttribute("encoding") !== "application/json") throw new Error("Missing profile encoding");
      const payload = parsePayload(node.textContent ?? "");
      traces = sourceTraces(root);
      if (validProfile(payload, values.truth, traces)) values.profile = payload;
      else invalid = true;
    } catch {
      invalid = true;
    }
  }
  return { values, elements, invalid, traces };
}
function readInkmlAnnotations(source) {
  return annotations(inkRoot(source)).values;
}
function childRanges(source, root) {
  const ranges = /* @__PURE__ */ new Map();
  const tags = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
  let depth = 0, start = 0, content = 0;
  for (const { 0: tag, index: index2 } of source.matchAll(tags)) {
    if (tag.startsWith("<!") || tag.startsWith("<?")) continue;
    if (tag.startsWith("</")) depth--;
    else {
      if (depth === 1) {
        start = index2;
        content = index2 + tag.length;
      }
      if (!tag.endsWith("/>")) {
        depth++;
        continue;
      }
    }
    if (depth === 1) ranges.set(root.children[ranges.size], { start, content, end: index2 + tag.length });
  }
  if (depth || ranges.size !== root.children.length) throw new Error("Cannot locate InkML annotations");
  return ranges;
}
var escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
var encode = (profile) => JSON.stringify(profile).replaceAll("\uFFFE", "\\ufffe").replaceAll("\uFFFF", "\\uffff");
var idTable = (ids) => ids.some((id) => id !== null) ? ids : [];
function updateInkmlProfile(source, update) {
  const root = inkRoot(source);
  const { values, elements, invalid, traces } = annotations(root);
  if (invalid) throw new Error("Invalid or unsupported InkML annotations");
  const input = traces ?? sourceTraces(root);
  const previous = values.profile;
  const keys = [...plain, "truthSpans", "recognition"];
  if (Object.keys(update).some((key) => !keys.includes(key))) throw new Error("Unknown InkML profile field");
  const changes = /* @__PURE__ */ new Map();
  for (const key of plain) {
    const next = update[key];
    if (next === void 0 || next === (values[key] ?? null)) continue;
    if (next !== null && !validPlain(key, next)) throw new Error(`Invalid InkML ${key}`);
    changes.set(key, next);
  }
  const profile = previous ? { ...previous } : {
    version: 1,
    traceIds: idTable(input.traceIds),
    truthSpans: [],
    recognition: null
  };
  if (changes.has("truth")) profile.truthSpans = [];
  if (update.truthSpans !== void 0) profile.truthSpans = update.truthSpans;
  if (update.recognition !== void 0) profile.recognition = update.recognition;
  const truth = changes.has("truth") ? update.truth ?? void 0 : values.truth;
  if (!validProfile(profile, truth, input)) throw new Error("Invalid recognition or alignment for this ink");
  const payload = encode(profile);
  if (!previous || encode(previous) !== payload) changes.set(PROFILE, payload);
  if (!changes.size) return source;
  const ranges = childRanges(source, root);
  const name = root.prefix ? root.prefix + ":annotation" : "annotation";
  const edits = [];
  let added = "";
  for (const [type, value] of changes) {
    const el = elements.get(type);
    if (el) {
      const { start, content, end } = ranges.get(el);
      const open = source.slice(start, content).replace(/\/>$/, ">");
      edits.push([start, end, value === null ? "" : open + escape(value) + `</${el.tagName}>`]);
    } else if (value !== null) {
      const encoding = type === PROFILE ? ' encoding="application/json"' : "";
      added += `<${name} type="${type}"${encoding}>${escape(value)}</${name}>`;
    }
  }
  const first = ranges.get(root.firstElementChild).start;
  if (added) edits.push([first, first, added]);
  for (const [start, end, xml] of edits.sort((a, b) => b[0] - a[0])) {
    source = source.slice(0, start) + xml + source.slice(end);
  }
  return source;
}
function profileBeforeEdit(root) {
  if (!hasInkmlProfile(root)) return;
  const { values, elements } = annotations(root);
  return values.profile ? elements.get(PROFILE) : void 0;
}
function invalidateProfile(root, profile) {
  const { traceIds } = sourceTraces(root, { allowEmpty: true });
  if (!traceIds.length) profile.remove();
  else profile.textContent = encode({ version: 1, traceIds: idTable(traceIds), truthSpans: [], recognition: null });
}
function withoutAnnotations(source, root) {
  const ranges = childRanges(source, root);
  let bare = "", offset = 0;
  for (const [el, { start, end }] of ranges) {
    if (el.namespaceURI === INKML_NS && el.localName === "annotation") {
      bare += source.slice(offset, start);
      offset = end;
    }
  }
  return bare + source.slice(offset);
}

// src/profiled-drawing.ts
var imports = /* @__PURE__ */ new WeakMap();
function snapshot(d) {
  return JSON.stringify(d.shapes.filter((s) => s.kind === "free" && s.points?.length));
}
function rememberProfile(d, root, source) {
  if (hasInkmlProfile(root)) imports.set(d, { source, baseline: snapshot(d) });
}
function saveProfiledDrawing(d, original, compact, generate) {
  const imported = imports.get(original);
  if (!imported) return generate();
  const unchanged = snapshot(d) === imported.baseline;
  if (unchanged && !compact) return imported.source;
  const root = inkRoot(imported.source);
  const xml = generate();
  if (unchanged && withoutAnnotations(imported.source, root) === xml) return imported.source;
  const profile = profileBeforeEdit(root);
  const target = inkRoot(xml);
  const first = target.firstChild;
  for (const el of [...root.children]) {
    if (el.localName === "annotation" || el.localName === "annotationXML") {
      target.insertBefore(el, first);
    } else if (el.getElementsByTagNameNS(INKML_NS, "annotation").length || el.getElementsByTagNameNS(INKML_NS, "annotationXML").length) {
      throw new Error("Cannot transfer local annotations to regenerated strokes");
    }
  }
  if (profile) invalidateProfile(target, profile);
  const serialized = new XMLSerializer().serializeToString(target).replaceAll("\r", "&#13;");
  return xml.slice(0, xml.indexOf("<ink")) + serialized + (xml.endsWith("\n") ? "\n" : "");
}

// src/inkml.ts
var INKML_START = /^\s*(?:<\?xml[^>]*>\s*)?<ink(?:\s|>)/i;
var INKML_NS2 = "http://www.w3.org/2003/InkML";
var INKML_TYPE = "application/inkml+xml";
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var n = (v) => String(Math.round(v * 100) / 100);
var n1 = (v) => String(Math.round(v * 10) / 10);
function channelsOf(s, compact = false) {
  const len = s.points.length;
  const pressure = s.pressure?.length === len ? ["F"] : [];
  if (compact) return ["X", "Y", ...pressure];
  return ["X", "Y", ...pressure, ...s.time?.length === len ? ["T"] : [], ...s.tilt?.length === len ? ["OTx", "OTy"] : []];
}
var CHANNEL_ATTRS = {
  X: 'type="decimal"',
  Y: 'type="decimal"',
  F: 'type="decimal" min="0" max="1"',
  T: 'type="integer" units="ms"',
  OTx: 'type="decimal" units="deg"',
  OTy: 'type="decimal" units="deg"'
};
var channelAttrs = (c, compact) => compact ? CHANNEL_ATTRS[c].replace(/^type="decimal" ?/, "") : CHANNEL_ATTRS[c];
var traceFormat = (channels, compact, id) => `<traceFormat${id ? ` xml:id="${id}"` : ""}>${channels.map((c) => `<channel name="${c}"${channelAttrs(c, compact) ? ` ${channelAttrs(c, compact)}` : ""}/>`).join("")}</traceFormat>`;
function traceValues(s, channels, compact) {
  if (compact)
    return s.points.map(([x, y], i) => [n1(x), n1(y), ...channels.includes("F") ? [n(s.pressure[i])] : []].join(" ")).join(",");
  return s.points.map(
    ([x, y], i) => channels.map((c) => {
      switch (c) {
        case "X":
          return n(x);
        case "Y":
          return n(y);
        case "F":
          return n(s.pressure[i]);
        case "T":
          return String(Math.round(s.time[i]));
        case "OTx":
          return n(s.tilt[i][0]);
        case "OTy":
          return n(s.tilt[i][1]);
      }
    }).join(" ")
  ).join(", ");
}
function inkElement(d, { compact = false } = {}) {
  const strokes = d.shapes.filter((s) => s.kind === "free" && s.points.length > 0);
  if (!strokes.length) return "";
  const brushes = /* @__PURE__ */ new Map();
  const brushOf = (s) => {
    const props = [`<brushProperty name="color" value="${esc(s.stroke ?? "#000000")}"/>`, `<brushProperty name="width" value="${n(s.width ?? 2.5)}"/>`];
    if (s.opacity !== void 0 && s.opacity < 1) props.push(`<brushProperty name="transparency" value="${Math.round((1 - s.opacity) * 255)}"/>`);
    const key = props.join("");
    if (!brushes.has(key)) brushes.set(key, `pwo-brush-${brushes.size + 1}`);
    return brushes.get(key);
  };
  const formats = /* @__PURE__ */ new Map();
  const sessions = /* @__PURE__ */ new Set();
  const contexts = /* @__PURE__ */ new Map();
  const descriptions = strokes.map((stroke) => {
    const channels = channelsOf(stroke, compact);
    const format = `pwo-${channels.join("")}`;
    formats.set(format, channels);
    const session = channels.includes("T") && Number.isSafeInteger(stroke.timeSession) && Number.isFinite(stroke.timeOffset) ? stroke.timeSession : void 0;
    if (session !== void 0) sessions.add(session);
    return { stroke, channels, format, session };
  });
  const explicitContext = formats.size > 1 || sessions.size > 0;
  const traces = descriptions.map(({ stroke, channels, format, session }) => {
    const context = session === void 0 ? `${format}-context` : `${format}-session-${session}`;
    if (explicitContext) {
      const clock = session === void 0 ? "" : ` timestampRef="#pwo-session-${session}"`;
      contexts.set(context, `<context xml:id="${context}" traceFormatRef="#${format}"${clock}/>`);
    }
    const offset = session === void 0 ? "" : ` timeOffset="${stroke.timeOffset}"`;
    const reference = explicitContext ? ` contextRef="#${context}"` : "";
    return `<trace${reference}${offset} brushRef="#${brushOf(stroke)}">${traceValues(stroke, channels, compact)}</trace>`;
  }).join("");
  const definitions = [...brushes].map(([props, id]) => `<brush xml:id="${id}">${props}</brush>`).join("") + [...sessions].map((id) => `<timestamp xml:id="pwo-session-${id}"/>`).join("") + (explicitContext ? [...formats].map(([id, c]) => traceFormat(c, compact, id)).join("") : "") + [...contexts.values()].join("");
  const defaultFormat = explicitContext ? "" : traceFormat([...formats.values()][0], compact);
  return `<ink xmlns="${INKML_NS2}"><definitions>${definitions}</definitions>${defaultFormat}${traces}</ink>`;
}
function toInkml(d, options = {}) {
  return saveProfiledDrawing(d, options.original ?? d, options.compact, () => encodeInkml(d, options));
}
function encodeInkml(d, options = {}) {
  const ink = inkElement(d, options) || `<ink xmlns="${INKML_NS2}"/>`;
  return options.compact ? ink : `<?xml version="1.0" encoding="UTF-8"?>
${ink}
`;
}
function isInkml(text) {
  return INKML_START.test(text);
}
var idOf = (el) => el.getAttribute("xml:id") ?? el.getAttributeNS("http://www.w3.org/XML/1998/namespace", "id");
var ref = (value) => (value ?? "").replace(/^#/, "");
var kids = (el, name) => [...el.children].filter((c) => c.localName === name);
function readFormat(el) {
  const channels = [...kids(el, "channel"), ...kids(el, "intermittentChannels").flatMap((c) => kids(c, "channel"))].map((c) => {
    const num = (a) => c.hasAttribute(a) && Number.isFinite(parseFloat(c.getAttribute(a))) ? parseFloat(c.getAttribute(a)) : void 0;
    return { name: c.getAttribute("name") ?? "", min: num("min"), max: num("max"), units: c.getAttribute("units") ?? void 0 };
  });
  return { channels };
}
function readTrace(text, count) {
  const mode = Array(count).fill("!");
  const last = Array(count).fill(0);
  const speed = Array(count).fill(0);
  const out = [];
  for (const raw of text.split(",")) {
    if (!raw.trim()) continue;
    const point = [];
    let i = 0;
    for (const m of raw.matchAll(/([!'"]?)\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|\?|\*)/g)) {
      if (i >= count) break;
      if (m[1]) mode[i] = m[1];
      const token = m[2];
      if (token === "?") point.push(void 0);
      else if (token === "*") point.push(last[i]);
      else {
        const v = parseFloat(token);
        let x;
        if (mode[i] === "'") {
          speed[i] = v;
          x = last[i] + v;
        } else if (mode[i] === '"') {
          speed[i] = speed[i] + v;
          x = last[i] + speed[i];
        } else {
          x = v;
          speed[i] = out.length ? x - last[i] : 0;
        }
        last[i] = x;
        point.push(x);
      }
      i++;
    }
    out.push(point);
  }
  return out;
}
var round = (v, k) => Math.round(v * k) / k;
function fromInkml(text, options = {}) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const root = doc.documentElement;
  if (root.localName !== "ink" || doc.querySelector("parsererror")) throw new Error("Not an InkML file");
  const formats = /* @__PURE__ */ new Map();
  const brushes = /* @__PURE__ */ new Map();
  const contexts = /* @__PURE__ */ new Map();
  const all = (name) => [...root.getElementsByTagNameNS("*", name)];
  for (const el of all("traceFormat")) if (idOf(el)) formats.set(idOf(el), readFormat(el));
  for (const el of all("brush")) if (idOf(el)) brushes.set(idOf(el), el);
  const sessions = /* @__PURE__ */ new Map();
  for (const el of all("timestamp")) {
    const id = idOf(el);
    if (id && !["time", "timeString", "timestampRef", "timeOffset"].some((a) => el.hasAttribute(a))) sessions.set(id, sessions.size + 1);
  }
  const contextOf = (el, base) => {
    const inline = kids(el, "traceFormat")[0];
    const brush = kids(el, "brush")[0];
    return {
      session: el.hasAttribute("timestampRef") ? sessions.get(ref(el.getAttribute("timestampRef"))) : base.session,
      format: inline ? readFormat(inline) : formats.get(ref(el.getAttribute("traceFormatRef"))) ?? base.format,
      brush: brush ?? brushes.get(ref(el.getAttribute("brushRef"))) ?? base.brush
    };
  };
  for (const el of all("context")) if (idOf(el)) contexts.set(idOf(el), contextOf(el, {}));
  const raws = [];
  const walk = (el, current) => {
    for (const child of [...el.children]) {
      switch (child.localName) {
        case "traceFormat":
          current = { ...current, format: readFormat(child) };
          break;
        case "context":
          current = contextOf(child, contexts.get(ref(child.getAttribute("contextRef"))) ?? current);
          break;
        case "traceGroup": {
          const own = contexts.get(ref(child.getAttribute("contextRef")));
          walk(child, { ...own ?? current, brush: brushes.get(ref(child.getAttribute("brushRef"))) ?? own?.brush ?? current.brush });
          break;
        }
        case "trace": {
          const own = contexts.get(ref(child.getAttribute("contextRef"))) ?? current;
          const format = own.format ?? { channels: [{ name: "X" }, { name: "Y" }] };
          const offset = child.getAttribute("timeOffset");
          raws.push({ session: own.session, offset: offset?.trim() ? Number(offset) : void 0, values: readTrace(child.textContent ?? "", format.channels.length), format, brush: brushes.get(ref(child.getAttribute("brushRef"))) ?? own.brush });
          break;
        }
      }
    }
    return current;
  };
  walk(root, {});
  let strongest = 0;
  for (const r of raws) {
    const f = r.format.channels.findIndex((c) => c.name === "F");
    if (f >= 0 && r.format.channels[f].max === void 0) for (const p of r.values) strongest = Math.max(strongest, p[f] ?? 0);
  }
  const strokes = [];
  for (const r of raws) {
    const at = (name) => r.format.channels.findIndex((c) => c.name === name);
    const [ix, iy, iF, iT, itx, ity] = [at("X"), at("Y"), at("F"), at("T"), at("OTx"), at("OTy")];
    const rows = r.values.filter((p) => p[ix] !== void 0 && p[iy] !== void 0);
    if (ix < 0 || iy < 0 || !rows.length) continue;
    const s = { kind: "free", points: rows.map((p) => [round(p[ix], 100), round(p[iy], 100)]) };
    if (iF >= 0) {
      const c = r.format.channels[iF];
      const [lo, hi] = [c.min ?? 0, c.max ?? (strongest > 1 ? strongest : 1)];
      s.pressure = rows.map((p) => round(Math.min(1, Math.max(0, ((p[iF] ?? (lo + hi) / 2) - lo) / (hi - lo || 1))), 100));
    }
    if (iT >= 0) {
      const k = r.format.channels[iT].units === "s" ? 1e3 : 1;
      const t0 = (rows[0][iT] ?? 0) * k;
      if (r.session !== void 0 && Number.isFinite(r.offset)) {
        s.timeSession = r.session;
        s.timeOffset = r.offset;
      }
      s.time = rows.map((p) => Math.round((p[iT] ?? 0) * k - t0));
    }
    if (itx >= 0 && ity >= 0) {
      const k = (i) => r.format.channels[i].units === "rad" ? 180 / Math.PI : 1;
      s.tilt = rows.map((p) => [round((p[itx] ?? 0) * k(itx), 100), round((p[ity] ?? 0) * k(ity), 100)]);
    }
    const prop = (name) => r.brush && kids(r.brush, "brushProperty").find((b) => b.getAttribute("name") === name)?.getAttribute("value") || void 0;
    s.stroke = prop("color") ?? "#000000";
    s.width = parseFloat(prop("width") ?? "") || 2.5;
    const transparency = parseFloat(prop("transparency") ?? "");
    if (transparency > 0) s.opacity = round(1 - Math.min(255, transparency) / 255, 1e3);
    strokes.push(s);
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const stroke of strokes) for (const [x, y] of stroke.points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (options.preserveCoordinates) {
    if (strokes.length && [x0, y0, x1, y1].some((v) => !Number.isFinite(v) || Math.abs(v) > 1e5)) throw new Error("Ink coordinates exceed the supported canvas bounds");
    const originX = strokes.length ? Math.min(0, Math.floor(x0 - 20)) : 0;
    const originY = strokes.length ? Math.min(0, Math.floor(y0 - 20)) : 0;
    const right = Math.max(options.minWidth ?? 640, strokes.length ? Math.ceil(x1 + 20) : 0);
    const bottom = Math.max(options.minHeight ?? 400, strokes.length ? Math.ceil(y1 + 20) : 0);
    const d2 = emptyDrawing(right - originX, bottom - originY);
    if (originX) d2.originX = originX;
    if (originY) d2.originY = originY;
    d2.showGrid = false;
    for (const s of strokes) d2.shapes.push({ id: newId(d2), ...s });
    rememberProfile(d2, root, text);
    return d2;
  }
  const extent = Math.max(x1 - x0, y1 - y0);
  const scale = extent > 4e3 ? 2e3 / extent : 1;
  const [dx, dy] = [x0 < 0 || scale !== 1 ? 20 - x0 * scale : 0, y0 < 0 || scale !== 1 ? 20 - y0 * scale : 0];
  if (scale !== 1 || dx || dy) for (const s of strokes) s.points = s.points.map(([x, y]) => [round(x * scale + dx, 100), round(y * scale + dy, 100)]);
  const d = strokes.length ? emptyDrawing(Math.max(50, Math.ceil(x1 * scale + dx + 20)), Math.max(50, Math.ceil(y1 * scale + dy + 20))) : emptyDrawing();
  d.showGrid = false;
  for (const s of strokes) d.shapes.push({ id: newId(d), ...s });
  rememberProfile(d, root, text);
  return d;
}

// src/canvas.ts
var LIMIT = 1e5;
var CHUNK = 600;
var MARGIN = 80;
function growCanvas(bounds, point) {
  let { originX: x, originY: y, width, height } = bounds;
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return { originX: x, originY: y, width, height };
  if (point[0] < x + MARGIN) {
    const extra = Math.min(x + LIMIT, Math.ceil((x + MARGIN - point[0]) / CHUNK) * CHUNK);
    x -= Math.max(0, extra);
    width += Math.max(0, extra);
  }
  if (point[1] < y + MARGIN) {
    const extra = Math.min(y + LIMIT, Math.ceil((y + MARGIN - point[1]) / CHUNK) * CHUNK);
    y -= Math.max(0, extra);
    height += Math.max(0, extra);
  }
  if (point[0] > x + width - MARGIN) width += Math.max(0, Math.min(LIMIT - x - width, Math.ceil((point[0] - x - width + MARGIN) / CHUNK) * CHUNK));
  if (point[1] > y + height - MARGIN) height += Math.max(0, Math.min(LIMIT - y - height, Math.ceil((point[1] - y - height + MARGIN) / CHUNK) * CHUNK));
  return { originX: x, originY: y, width, height };
}
function mmToDrawingUnits(mm) {
  return mm * 96 / 25.4;
}

// src/paper.ts
var PAPER_KINDS = ["blank", "squares", "ruled", "seyes", "dots"];
var PAPER_SPACING_MM = { squares: 5, ruled: 8, seyes: 8, dots: 5 };
var PAPER_MARGIN_STEPS = 4;
var UNITS_PER_MM = 96 / 25.4;
var MIN_SPACING = 2;
var MAX_SPACING = 1e3;
var MAX_COORDINATE = 1e5;
function standardPaper(kind, options = {}) {
  if (kind === "blank") return { kind };
  const mm = Number.isFinite(options.spacingMm) && options.spacingMm > 0 ? options.spacingMm : PAPER_SPACING_MM[kind];
  const spacing = Math.round(mm * UNITS_PER_MM * 1e3) / 1e3;
  const margin = options.margin && (kind === "ruled" || kind === "seyes") ? Math.round(PAPER_MARGIN_STEPS * spacing * 1e3) / 1e3 : void 0;
  return margin === void 0 ? { kind, spacing } : { kind, spacing, margin };
}
function standardPapers(options = {}) {
  return PAPER_KINDS.map((kind) => standardPaper(kind, { margin: options.margin ?? true }));
}
function normalizePaper(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
  const { kind, spacing, margin } = value;
  if (typeof kind !== "string" || !PAPER_KINDS.includes(kind)) return void 0;
  const paper = { kind };
  if (kind === "blank") return paper;
  paper.spacing = typeof spacing === "number" && Number.isFinite(spacing) && spacing >= MIN_SPACING && spacing <= MAX_SPACING ? spacing : standardPaper(paper.kind).spacing;
  if (typeof margin === "number" && Number.isFinite(margin) && Math.abs(margin) <= MAX_COORDINATE) paper.margin = margin;
  return paper;
}
function samePaper(a, b) {
  const x = normalizePaper(a), y = normalizePaper(b);
  if (!x || !y) return !x && !y;
  return x.kind === y.kind && x.spacing === y.spacing && x.margin === y.margin;
}
function paperSpacingMm(paper) {
  const p = normalizePaper(paper);
  return p?.spacing === void 0 ? void 0 : Math.round(p.spacing / UNITS_PER_MM * 10) / 10;
}
var PAPER_COLOURS = {
  squares: "#c8d0da",
  ruled: "#a9bedb",
  seyesMinor: "#c5d2ec",
  seyesMajor: "#8f9bd3",
  dot: "#98a4b3",
  margin: "#e0848c"
};
var n2 = (v) => String(Math.round(v * 1e3) / 1e3);
function paperSvg(paper, box, options = {}) {
  const p = normalizePaper(paper);
  if (!p || p.kind === "blank" || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) return "";
  const id = options.id && /^[A-Za-z][\w-]*$/.test(options.id) ? options.id : "ic-paper";
  const s = p.spacing;
  const line = (d, colour, width2, cls) => `<path class="${cls}" d="${d}" fill="none" stroke="${colour}" stroke-width="${n2(width2)}"/>`;
  let tile;
  switch (p.kind) {
    case "squares":
      tile = line(`M${n2(s)} 0H0V${n2(s)}`, PAPER_COLOURS.squares, 0.5, "ic-paper-line");
      break;
    case "ruled":
      tile = line(`M0 0H${n2(s)}M0 ${n2(s)}H${n2(s)}`, PAPER_COLOURS.ruled, 0.6, "ic-paper-line");
      break;
    case "seyes": {
      const q = s / 4;
      tile = line(`M0 ${n2(q)}H${n2(s)}M0 ${n2(2 * q)}H${n2(s)}M0 ${n2(3 * q)}H${n2(s)}`, PAPER_COLOURS.seyesMinor, 0.4, "ic-paper-line") + line(`M0 0H${n2(s)}M0 ${n2(s)}H${n2(s)}M0 0V${n2(s)}M${n2(s)} 0V${n2(s)}`, PAPER_COLOURS.seyesMajor, 0.6, "ic-paper-major");
      break;
    }
    case "dots": {
      const r = n2(Math.min(1.2, Math.max(0.6, s / 20)));
      const corners = [[0, 0], [s, 0], [0, s], [s, s]];
      tile = corners.map(([x2, y2]) => `<circle class="ic-paper-dot" cx="${n2(x2)}" cy="${n2(y2)}" r="${r}" fill="${PAPER_COLOURS.dot}"/>`).join("");
      break;
    }
  }
  const { x, y, width, height } = box;
  const margin = p.margin !== void 0 && p.margin >= x && p.margin <= x + width ? line(`M${n2(p.margin)} ${n2(y)}V${n2(y + height)}`, PAPER_COLOURS.margin, 0.8, "ic-paper-margin") : "";
  return `<g class="ic-paper" data-paper="${p.kind}" pointer-events="none"><defs><pattern id="${id}" x="0" y="0" width="${n2(s)}" height="${n2(s)}" patternUnits="userSpaceOnUse">${tile}</pattern></defs><rect x="${n2(x)}" y="${n2(y)}" width="${n2(width)}" height="${n2(height)}" fill="url(#${id})"/>${margin}</g>`;
}
export {
  INKML_NS2 as INKML_NS,
  INKML_TYPE,
  PAPER_COLOURS,
  PAPER_KINDS,
  PAPER_MARGIN_STEPS,
  PAPER_SPACING_MM,
  emptyDrawing,
  fromInkml,
  growCanvas,
  inkElement,
  isInkml,
  isRecognitionResult,
  mmToDrawingUnits,
  newId,
  normalizePaper,
  paperSpacingMm,
  paperSvg,
  readInkmlAnnotations,
  readRecognitionInk,
  samePaper,
  standardPaper,
  standardPapers,
  toInkml,
  updateInkmlProfile
};
