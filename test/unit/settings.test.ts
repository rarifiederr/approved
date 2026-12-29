import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, normalizeSettings, SETTING_NAMES } from '../../src/config/values';

interface PackageSetting {
  readonly default?: unknown;
  readonly description?: string;
  readonly markdownDescription?: string;
  readonly scope?: string;
}

const packageJson = JSON.parse(
  readFileSync(join(__dirname, '..', '..', '..', 'package.json'), 'utf8'),
) as { contributes: { configuration: { properties: Record<string, PackageSetting> } } };
const declared = packageJson.contributes.configuration.properties;

describe('settings', () => {
  it('declares every setting in package.json with a description and the same default', () => {
    assert.deepEqual(
      Object.keys(declared).sort(),
      SETTING_NAMES.map((name) => `approved.${name}`).sort(),
    );
    for (const name of SETTING_NAMES) {
      const setting = declared[`approved.${name}`];
      assert.ok(setting, name);
      assert.ok((setting.markdownDescription ?? setting.description ?? '').length > 10, name);
      assert.deepEqual(setting.default, DEFAULT_SETTINGS[name], name);
      assert.ok(setting.scope, `${name} has a scope`);
    }
  });

  it('uses the defaults when nothing is set', () => {
    assert.deepEqual(normalizeSettings({}), { settings: DEFAULT_SETTINGS, problems: [] });
  });

  it('takes valid values', () => {
    const { settings, problems } = normalizeSettings({
      exclude: ['**/dist/**', '  '],
      approveAction: 'copy',
      confirmBulk: false,
      confirmSingle: true,
      fileTokens: { received: 'actual', approved: 'expected' },
      imageExtensions: ['.PNG', 'tiff', 'png'],
      onNewReceived: 'openDiff',
    });
    assert.deepEqual(problems, []);
    assert.deepEqual(settings, {
      exclude: ['**/dist/**'],
      approveAction: 'copy',
      confirmBulk: false,
      confirmSingle: true,
      fileTokens: { received: 'actual', approved: 'expected' },
      imageExtensions: ['png', 'tiff'],
      onNewReceived: 'openDiff',
    });
  });

  it('falls back to the default for each invalid value and says why', () => {
    const { settings, problems } = normalizeSettings({
      exclude: 'node_modules',
      approveAction: 'delete',
      confirmBulk: 'yes',
      confirmSingle: 1,
      fileTokens: { received: 'same', approved: 'SAME' },
      imageExtensions: ['png', 'a/b'],
      onNewReceived: null,
    });
    assert.deepEqual(settings, DEFAULT_SETTINGS);
    assert.equal(problems.length, 7);
    assert.match(problems[0] ?? '', /approved\.exclude: it must be a list of strings/);
    assert.match(problems[1] ?? '', /approved\.approveAction: it must be one of "move", "copy"/);
    assert.match(problems[4] ?? '', /must differ/);
    assert.match(problems[5] ?? '', /"a\/b" is not a file extension/);
  });

  it('rejects malformed tokens and extensions', () => {
    for (const fileTokens of [
      null,
      'received',
      { received: 'r' },
      { received: 'a.b', approved: 'c' },
    ]) {
      const { settings, problems } = normalizeSettings({ fileTokens });
      assert.deepEqual(settings.fileTokens, DEFAULT_SETTINGS.fileTokens);
      assert.equal(problems.length, 1, JSON.stringify(fileTokens));
    }
    for (const imageExtensions of [[1], ['.'], 'png']) {
      assert.equal(normalizeSettings({ imageExtensions }).problems.length, 1);
    }
  });
});
