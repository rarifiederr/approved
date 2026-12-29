/** Messages between the extension and the image compare webview. Shared by both sides. */

export const IMAGE_COMPARE_MODES = ['side-by-side', 'difference', 'swipe', 'onion-skin'] as const;
export type ImageCompareMode = (typeof IMAGE_COMPARE_MODES)[number];
export const DEFAULT_IMAGE_COMPARE_MODE: ImageCompareMode = 'side-by-side';

export function isImageCompareMode(value: unknown): value is ImageCompareMode {
  return typeof value === 'string' && (IMAGE_COMPARE_MODES as readonly string[]).includes(value);
}

/** One side of the comparison, or `null` when that file does not exist. */
export interface ImageFile {
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  /** The file's bytes, base64-encoded so they survive the message channel's serialization. */
  readonly base64: string;
}

/** What the difference between the two images came to, as the webview measured it. */
export interface DiffStats {
  readonly approvedWidth: number;
  readonly approvedHeight: number;
  readonly receivedWidth: number;
  readonly receivedHeight: number;
  readonly overlap: number;
  readonly changed: number;
  readonly outside: number;
  readonly identical: boolean;
  readonly tolerance: number;
}

export type ToWebview =
  | {
      readonly type: 'load';
      readonly mode: ImageCompareMode;
      readonly approved: ImageFile | null;
      readonly received: ImageFile | null;
    }
  | { readonly type: 'setMode'; readonly mode: ImageCompareMode };

export type FromWebview =
  | { readonly type: 'ready' }
  | { readonly type: 'mode'; readonly mode: ImageCompareMode }
  | { readonly type: 'approve' }
  | { readonly type: 'reject' }
  | { readonly type: 'stats'; readonly stats: DiffStats }
  | { readonly type: 'rendered'; readonly mode: ImageCompareMode }
  | { readonly type: 'error'; readonly message: string };
