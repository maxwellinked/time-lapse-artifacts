// Page-notice lookup for builders and the validator. The notice kinds of each
// page come from data/projections.json (pages); the texts and the block format
// come from assets/source-notices.js.
import { renderNoticeBlock } from "../assets/source-notices.js";
import { REGISTRY_PATH, ROOT, loadRegistry } from "./projection-registry.mjs";

// Returns a copy of registry.pages[page].notices. Throws for unknown pages.
export function pageNotices(page, root = ROOT) {
  const pages = loadRegistry(root).pages ?? {};
  if (typeof page !== "string" || !Object.hasOwn(pages, page)) {
    throw new Error(`Unknown page ${page}: it is not listed in ${REGISTRY_PATH} pages`);
  }
  const notices = pages[page]?.notices;
  if (!Array.isArray(notices)) throw new Error(`Page ${page} has no notices list in ${REGISTRY_PATH}`);
  return [...notices];
}

export function renderPageNotices(page, root = ROOT) {
  return renderNoticeBlock(pageNotices(page, root));
}
