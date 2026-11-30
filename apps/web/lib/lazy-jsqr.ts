type JsQrFn = typeof import('jsqr').default;

let cachedJsQr: JsQrFn | null = null;
let jsQrPromise: Promise<JsQrFn> | null = null;

/**
 * Lazily loads `jsqr` on demand when a QR camera scanner actually opens so initial route bundles stay small.
 */
export function loadJsQr(): Promise<JsQrFn> {
  if (cachedJsQr) return Promise.resolve(cachedJsQr);
  if (!jsQrPromise) {
    jsQrPromise = import('jsqr')
      .then((mod) => {
        const resolved = ((mod as unknown as { default?: JsQrFn }).default ?? mod) as JsQrFn;
        cachedJsQr = resolved;
        return resolved;
      })
      .catch((err) => {
        jsQrPromise = null;
        throw err;
      });
  }
  return jsQrPromise;
}
