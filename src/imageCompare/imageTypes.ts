/**
 * Which approval files open in the image compare view instead of the text diff.
 * Pure string logic with no `vscode` import, so it runs in plain unit tests.
 */

const IMAGE_MIME_TYPES: Readonly<Record<string, string>> = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  svg: 'image/svg+xml',
});

/** The image extensions the compare view handles, without dots. */
export const IMAGE_EXTENSIONS: readonly string[] = Object.freeze(Object.keys(IMAGE_MIME_TYPES));

/** The last extension of the file name in `path`, lower-cased and without its dot, or `''`. */
export function lastExtension(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The image MIME type for `path`, or `undefined` when it is not an image the view can show. */
export function imageMimeType(path: string): string | undefined {
  return Object.hasOwn(IMAGE_MIME_TYPES, lastExtension(path))
    ? IMAGE_MIME_TYPES[lastExtension(path)]
    : undefined;
}

/**
 * The MIME type to hand the webview for `path`: the known one, or `image/<ext>` for an extension
 * added through the `approved.imageExtensions` setting.
 */
export function mimeTypeFor(path: string): string {
  const ext = lastExtension(path);
  return imageMimeType(path) ?? (ext === '' ? 'application/octet-stream' : `image/${ext}`);
}

/**
 * Whether `path` should open in the image compare view. `extensions` comes from the
 * `approved.imageExtensions` setting: lower-case, without dots.
 */
export function isImagePath(
  path: string,
  extensions: readonly string[] = IMAGE_EXTENSIONS,
): boolean {
  const ext = lastExtension(path);
  return ext !== '' && extensions.includes(ext);
}
