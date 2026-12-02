// ?mock=connector: the real connector script running in the browser on a fake spreadsheet kept in localStorage, so the
// whole flow (set up a lab, open it by link, view-only link) can be tried without Google. The first request to an
// address "deploys" the script with the keys of the setup wizard that is open (labelmylab-draft-keys).
import { fakeSpreadsheet } from './fakeSpreadsheet.js';
import { loadConnector, connectorFetch } from './connectorHost.js';
import { connectorSource, isConnectorUrl } from '../sync/connector.js';

const STORE = 'labelmylab-mock-connector';
const DRAFT = 'labelmylab-draft-keys';
const notFound = { ok: false, status: 404, json: async () => { throw new SyntaxError('Unexpected token <'); }, text: async () => '<html>Not found</html>' };

/** getTemplate() resolves connector.gs. Returns a fetch(url, opts) like the browser's, answering for any script address. */
export function createMockConnector({ storage = localStorage, getTemplate }) {
  const read = () => { try { return JSON.parse(storage.getItem(STORE)) ?? {}; } catch { return {}; } };
  return async (url, opts = {}) => {
    const db = read();
    let lab = db[url];
    let draft = null;
    try { draft = JSON.parse(storage.getItem(DRAFT)); } catch { /* none */ }
    // The owner pasting a new script (the wizard's new keys) over an existing lab and redeploying it: new keys, same sheet.
    if (lab && draft && lab.keys.edit !== draft.edit) {
      let sent = null;
      try { sent = JSON.parse(opts.body)?.key; } catch { /* a GET */ }
      if (sent === draft.edit || sent === draft.view) lab = { ...lab, keys: draft };
    }
    if (!lab) {
      let keys = null;
      try { keys = JSON.parse(storage.getItem(DRAFT)); } catch { /* none */ }
      if (!keys || !isConnectorUrl(url)) return notFound;
      lab = { keys, sheets: {} };
    }
    const fake = fakeSpreadsheet(lab.sheets);
    const host = loadConnector(connectorSource(await getTemplate(), lab.keys), fake.ss);
    const res = await connectorFetch({ [url]: host })(url, opts);
    db[url] = { keys: lab.keys, sheets: fake.dump() };
    storage.setItem(STORE, JSON.stringify(db));
    return res;
  };
}
