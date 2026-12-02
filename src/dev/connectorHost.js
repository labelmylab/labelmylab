// Runs the connector script's text the way Google does, against a fake spreadsheet: for tests and ?mock=connector.

/**
 * @param {string} source the rendered connector.gs (keys and tabs filled in)
 * @param {object} ss a spreadsheet (see fakeSpreadsheet), or null for "script not attached to a sheet"
 * @param {{ lockFails?: boolean }} [opts] set opts.lockFails = true to make the script lock time out
 */
export function loadConnector(source, ss, opts = {}) {
  const calls = { lock: 0, release: 0 };
  const SpreadsheetApp = { getActive: () => ss, getActiveSpreadsheet: () => ss };
  const LockService = {
    getScriptLock: () => ({
      waitLock() { if (opts.lockFails) throw new Error('Could not obtain lock after 20000 milliseconds.'); calls.lock++; },
      releaseLock() { calls.release++; },
    }),
  };
  const ContentService = {
    MimeType: { JSON: 'json', TEXT: 'text' },
    createTextOutput: (text) => ({ getContent: () => text, setMimeType() { return this; } }),
  };
  const Utilities = {
    formatDate: (d, _tz, fmt) => (fmt === 'HH:mm:ss' ? d.toISOString().slice(11, 19) : d.toISOString().slice(0, 10)),
  };
  const Session = { getScriptTimeZone: () => 'UTC' };
  const { doGet, doPost } = new Function('SpreadsheetApp', 'LockService', 'ContentService', 'Utilities', 'Session',
    `${source}\nreturn { doGet: doGet, doPost: doPost };`)(SpreadsheetApp, LockService, ContentService, Utilities, Session);
  return {
    calls,
    get: () => doGet({ parameter: {} }).getContent(),
    post: (body) => JSON.parse(doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent()),
  };
}

/**
 * A fetch that behaves like Google's web-app address for the given deployments ({ [address]: host from loadConnector }):
 * a POST is answered by the script; any other address gives the HTML "not found" page that Google shows.
 */
export function connectorFetch(deployments) {
  const html = (status) => ({ ok: status < 400, status, json: async () => { throw new SyntaxError('Unexpected token <'); }, text: async () => '<html>…</html>' });
  return async (url, opts = {}) => {
    const host = deployments[url];
    if (!host) return html(404);
    if ((opts.method ?? 'GET') !== 'POST') return { ok: true, status: 200, json: async () => { throw new SyntaxError('not json'); }, text: async () => host.get() };
    const out = host.post(opts.body);
    return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
  };
}
