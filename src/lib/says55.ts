// park-rule-v1: does a page address or heading mean "55+"? No imports: the saved-search background function uses this too.
export const SAYS_55 = /(^|[^0-9])55(\+|[^0-9k]|$)/i;
/** For searches saved on a 55+ mobile home page. */
export const is55Path = (path: unknown): boolean => { const s = String(path || "").toLowerCase().replace(/\/+$/, "").split("/").pop() || ""; return /mobile-home/.test(s) && SAYS_55.test(s); };
