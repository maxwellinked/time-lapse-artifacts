// Shared source-status notices and labels for the layered recording archive.
// Hugging Face is authoritative; these texts only describe which revision each
// GitHub projection follows. DOM-free so Node builders and validators can load it.
// Importers use the single URL token ?v=hf-v2.1.1-2ec2ff325edf.
// No text may contain & < > " ' or the abbreviated CC BY license name, so
// escaping stays a no-op and the license guard in tools/validate.mjs holds.

function deepFreeze(value) {
  const freezable = (typeof value === "object" && value !== null) || typeof value === "function";
  if (freezable && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Reflect.ownKeys(value)) deepFreeze(value[key]);
  }
  return value;
}

// Fixed locale so counts render the same in every browser and in Node.
const COUNT_FORMAT = new Intl.NumberFormat("en-US");

export const CURRENT_SOURCE = deepFreeze({
  tag: "v2.1.1",
  revision: "2ec2ff325edffc171e942148c8123b00940f7a32",
});

export const HISTORICAL_LAYER_REVISION = "c8a93d435ebd3e32f6041611102df59e09c84942";

// Same fields as data/projections.json events, without receipt, repository and evidence.
export const SOURCE_EVENTS = deepFreeze({
  "source-v2.0.0": {
    tag: "v2.0.0",
    revision: "1af2da013370104ca579485f5a28c51ee4c5c8cf",
    date: "2026-11-21",
    retainedTag: "v1.0.0",
    retainedRevision: "b87799a128b4e33a87b15c5ddffc0cf3823f6014",
  },
  "derived-v2.0.0": {
    tag: "v2.0.0",
    revision: "f0e8021e8586016ea2cbace7a3c265d07adb396e",
    date: null,
    retainedRevision: "85f7583c79618794048faa58fb8259b589a50e39",
  },
});

// Page notices, keyed by data-notice kind.
export const NOTICE_TEXTS = deepFreeze({
  "current-index": "Current records follow Hugging Face release v2.1.1 (commit 2ec2ff325edffc171e942148c8123b00940f7a32). Records labelled Historical record keep their values pinned to c8a93d435ebd3e32f6041611102df59e09c84942.",
  "historical-views": "Photograph, real-time, sequence-insertion and drawing-process views are historical projections: those collections were removed from Hugging Face main at v2.0.0 on 2026-11-21 and keep their original pinned revisions here.",
  "historical-source": "Historical projection. This collection was removed from Hugging Face main at v2.0.0 on 2026-11-21 and is retained at tag v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014). Links and values here stay at their original pinned revisions, unchanged.",
  "historical-derived": "Historical derived files. They were removed from the Hugging Face derived repository main at its v2.0.0 release (commit f0e8021e8586016ea2cbace7a3c265d07adb396e; release date not recorded here) and are retained at commit 85f7583c79618794048faa58fb8259b589a50e39. Links here stay at their original pinned revisions, unchanged.",
  "pinned-snapshot": "Pinned snapshot. Frames, values and links on this page stay at the revisions recorded here and are not updated to Hugging Face release v2.1.1.",
  "gated-access": "Original recordings, photographs and other source and derived files on Hugging Face require approved Hugging Face access. Their links open only after you sign in with an account whose access request has been approved.",
  "historical-photographs": "Historical photograph projection: removed from Hugging Face main at v2.0.0 on 2026-11-21 and retained at tag v1.0.0. Links keep their original pinned revisions.",
  "historical-real-time": "Historical real-time projection: removed from Hugging Face main at v2.0.0 on 2026-11-21 and retained at tag v1.0.0. Links keep their original pinned revisions.",
});

// Dynamic browser texts and media/inspection error texts.
export const UI_TEXTS = deepFreeze({
  historicalRecordNotice: "Historical record. This recording is not in the current Hugging Face index (v2.1.1). It was removed from Hugging Face main at v2.0.0 on 2026-11-21 and is retained at tag v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014). Its source link stays pinned to c8a93d435ebd3e32f6041611102df59e09c84942.",
  currentRecordNotice: "Current record: Hugging Face release v2.1.1 (commit 2ec2ff325edffc171e942148c8123b00940f7a32). Photograph, real-time and native-frame details shown with it come from historical projections pinned to earlier revisions.",
  pendingPreviewLabel: "Preview pending · source requires approved Hugging Face access",
  // The pending records were ingested on Hugging Face at v1.0.0 (b87799a); they are
  // new only relative to the historical index this site built its previews from.
  pendingMediaNotice: "No public preview yet. This recording was ingested on Hugging Face at v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014) and is in release v2.1.1, but it is not in the historical index of this site (c8a93d435ebd3e32f6041611102df59e09c84942) from which the earlier public previews were built. Its source file requires approved Hugging Face access; its public preview will be added by an access-approved build.",
  // A Hugging Face source file can be a shortened derivative, so it is the "source recording".
  dialogRoleDefault: "Motion preview · source recording requires approved Hugging Face access",
  dialogRolePending: "No public preview yet · source recording requires approved Hugging Face access",
  nativeInspectionLink: "Inspect 21 historical native frames (pinned derived pack) →",
  historicalBadge: "Historical record",
  featuredEyebrow: "Newest Standard recording with a public preview",
  recordCount: (current, historical) => `${COUNT_FORMAT.format(current)} current · ${COUNT_FORMAT.format(historical)} historical`,
  ariaHistorical: ", historical record",
  ariaPending: ", preview pending",

  relatedNone: "No real-time relationship is listed for this record in the historical real-time projection.",
  referencePreviewError: "The preview could not load. The full-resolution photograph link below requires approved Hugging Face access.",
  photographError: "The photograph could not load. Its Hugging Face link requires approved Hugging Face access.",

  fullVideoAccessError: "The source recording could not load. Hugging Face source files require approved Hugging Face access: sign in with an approved account, then use the source link.",
  fullVideoDecodeError: "This browser could not decode the source recording. Use the source link to download it.",

  // Dialog metadata row values.
  indexLayerCurrent: "Current · Hugging Face v2.1.1",
  indexLayerHistorical: "Historical · removed from Hugging Face main at v2.0.0",
  recordingStartNotEstablished: "Not established",

  // assets/real-time-player.js sourceErrorMessage(code): 2, 3, 4, other or null.
  rtSourceNetwork: "The original source could not be loaded over the network. Hugging Face source files require approved Hugging Face access.",
  rtSourceDecode: "This browser could not decode the source codec.",
  rtSourceUnsupported: "The original source could not be opened. It requires approved Hugging Face access, or this browser does not support its format or codec.",
  rtSourceUnknown: "The original source could not be opened. Hugging Face source files require approved Hugging Face access.",

  // Inlined verbatim by inspection/app.js and inspection/native-app.js.
  inspectionSourceDecode: "This browser could not decode the source. Use the pinned original-source link with a compatible player; it requires approved Hugging Face access. No proxy was substituted.",
  inspectionSourceAccess: "The pinned original source could not load. Hugging Face source files require approved Hugging Face access: sign in with an approved account and retry. No proxy was substituted.",
  inspectionSampleError: "The exact sample could not load; its Hugging Face file requires approved Hugging Face access. No previous or substitute image is displayed.",
  nativeFrameError: "The selected native PNG could not load; its Hugging Face file requires approved Hugging Face access. No previous or substitute frame is displayed. Retry this frame or use its pinned PNG link.",
});

const HTML_ESCAPES = deepFreeze({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" });

export const escapeHtml = deepFreeze(function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
});

// The inline wrap rule keeps the quoted 40-hex commits inside narrow viewports on
// pages that do not load assets/style.css. stripNoticeBlock still matches it.
export const renderNoticeBlock = deepFreeze(function renderNoticeBlock(kinds) {
  if (!Array.isArray(kinds)) throw new TypeError("Source-notice kinds must be an array");
  for (const kind of kinds) {
    if (typeof kind !== "string" || !Object.hasOwn(NOTICE_TEXTS, kind)) {
      throw new Error(`Unknown source-notice kind: ${kind}`);
    }
  }
  return "\n<section class=\"source-notices\" data-notice-block=\"v1\" aria-label=\"Source status\" style=\"overflow-wrap:anywhere\">"
    + kinds.map((k) => `\n<p class="source-notice" data-notice="${k}">${escapeHtml(NOTICE_TEXTS[k])}</p>`).join("")
    + "\n</section>";
});

const NOTICE_BLOCK = /\n<section class="source-notices" data-notice-block="v1"[^>]*>[\s\S]*?\n<\/section>/;
const NOTICE_BLOCKS = new RegExp(NOTICE_BLOCK.source, "g");

export const stripNoticeBlock = deepFreeze(function stripNoticeBlock(html) {
  const text = String(html);
  const matches = text.match(NOTICE_BLOCKS) ?? [];
  if (matches.length !== 1) throw new Error("Expected exactly one source-notice block");
  return text.replace(NOTICE_BLOCK, "");
});

function mapToken(labels, value) {
  return typeof value === "string" && Object.hasOwn(labels, value) ? labels[value] : value;
}

const EVIDENCE_STATE_LABELS = deepFreeze({
  published_creator_confirmation: "Published creator confirmation",
  canonical_record_join: "Canonical record join",
  sequence_sidecar_join: "Sequence sidecar join",
  historical_relationship_join: "Historical relationship join",
  correction_ledger_join: "Correction ledger join",
});

const FINISH_SCOPE_LABELS = deepFreeze({
  complete_drawing_or_group: "Complete drawing or recording group (not a per-file stop time)",
  historical_scope_unspecified: "Historical label; scope unspecified",
  unknown: "Unknown",
});

const START_BASIS_LABELS = deepFreeze({
  device_filename_interpreted_in_declared_timezone: "Device filename, interpreted in the declared time zone",
  unknown: "Reviewed; start unknown",
  not_in_timing_snapshot: "Not in the registered timing evidence at this revision",
});

const CONFIRMATION_LABELS = deepFreeze({ owner_confirmed: "Owner-confirmed" });

const RECORDING_MODE_LABELS = deepFreeze({ time_lapse: "Time-lapse" });

// Splits on ";", maps each token, joins with "; ". Unknown tokens stay verbatim.
export const evidenceStateLabels = deepFreeze(function evidenceStateLabels(value) {
  if (typeof value !== "string") return value;
  return value.split(";").map((token) => mapToken(EVIDENCE_STATE_LABELS, token)).join("; ");
});

export const finishScopeLabel = deepFreeze(function finishScopeLabel(v) {
  return mapToken(FINISH_SCOPE_LABELS, v);
});

export const startBasisLabel = deepFreeze(function startBasisLabel(v) {
  return mapToken(START_BASIS_LABELS, v);
});

export const confirmationLabel = deepFreeze(function confirmationLabel(v) {
  return mapToken(CONFIRMATION_LABELS, v);
});

export const recordingModeLabel = deepFreeze(function recordingModeLabel(v) {
  return mapToken(RECORDING_MODE_LABELS, v);
});
