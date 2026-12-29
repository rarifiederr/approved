import * as assert from 'node:assert/strict';
import {
  IMAGE_EXTENSIONS,
  imageMimeType,
  isImagePath,
  lastExtension,
  mimeTypeFor,
} from '../../src/imageCompare/imageTypes';

describe('imageTypes', () => {
  it('opens every listed image type in the image view', () => {
    assert.deepEqual([...IMAGE_EXTENSIONS].sort(), [
      'bmp',
      'gif',
      'jpeg',
      'jpg',
      'png',
      'svg',
      'webp',
    ]);
    for (const ext of IMAGE_EXTENSIONS) {
      assert.ok(isImagePath(`/repo/Login.renders.received.${ext}`), ext);
    }
  });

  it('ignores the case of the extension', () => {
    assert.equal(imageMimeType('C:\\repo\\Shot.received.PNG'), 'image/png');
    assert.equal(imageMimeType('/repo/Shot.approved.JPeG'), 'image/jpeg');
  });

  it('gives the right MIME type for each kind', () => {
    assert.equal(imageMimeType('a.received.svg'), 'image/svg+xml');
    assert.equal(imageMimeType('a.received.webp'), 'image/webp');
    assert.equal(imageMimeType('a.received.gif'), 'image/gif');
    assert.equal(imageMimeType('a.received.bmp'), 'image/bmp');
  });

  it('sends text and unknown files to the text diff', () => {
    for (const path of [
      '/repo/Calc.adds.received.txt',
      '/repo/Report.render.received.html',
      '/repo/Data.received.png.txt',
      '/repo/Thing.received',
      '/repo/.png',
      '/repo/constructor',
      '/repo/x.toString',
    ]) {
      assert.equal(isImagePath(path), false, path);
    }
  });

  it('reads only the last extension of the file name', () => {
    assert.equal(lastExtension('/repo/a.b/Shot.received.png'), 'png');
    assert.equal(lastExtension('/repo/a.png/README'), '');
    assert.equal(lastExtension('C:\\a.png\\file'), '');
    assert.equal(lastExtension('.hidden'), '');
    assert.equal(lastExtension('name.'), '');
  });
});

describe('imageTypes with settings', () => {
  it('opens only the configured extensions', () => {
    assert.ok(isImagePath('/r/Shot.received.tiff', ['tiff']));
    assert.equal(isImagePath('/r/Shot.received.png', ['tiff']), false);
    assert.equal(isImagePath('/r/README', ['']), false);
  });

  it('guesses a MIME type for added extensions', () => {
    assert.equal(mimeTypeFor('/r/Shot.received.png'), 'image/png');
    assert.equal(mimeTypeFor('/r/Shot.received.avif'), 'image/avif');
    assert.equal(mimeTypeFor('/r/Shot'), 'application/octet-stream');
  });
});
