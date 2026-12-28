/** Keep the last reviewed words when a separate settings read is slow or unavailable. */
export function createPublicPageReader({ readyDb, readContent, readSettings, defaults, timeoutMs = 2000 }) {
  let lastGood = null;
  return async function publicPage() {
    let currentContent = null;
    const read = async () => {
      const db = await readyDb();
      if (!db) return null;
      const content = await readContent(db);
      currentContent = content;
      const values = await readSettings(db);
      const page = { content, values };
      lastGood = page;
      return page;
    };
    let timer;
    const tooLate = new Promise(done => { timer = setTimeout(done, timeoutMs, null); });
    let page = null;
    try { page = await Promise.race([read(), tooLate]); }
    catch { /* Use the last reviewed words below. */ }
    finally { clearTimeout(timer); }
    return page || { content: currentContent || lastGood?.content || defaults, values: lastGood?.values || {} };
  };
}
