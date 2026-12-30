// Checks a release tag against package.json and pulls that version's notes out of CHANGELOG.md.
//
//   node scripts/release-info.mjs v1.0.0 [notes-file]
//
// Fails unless the tag is `v` plus the exact package.json version, and CHANGELOG.md has a
// `## [1.0.0]` section. Writes the section to notes-file (default release-notes.md) and, on GitHub
// Actions, `version` and `prerelease` outputs. Versions below 1.0.0 go out as pre-releases.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

export function releaseInfo(tag, packageJson, changelog) {
  const version = JSON.parse(packageJson).version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(
      `package.json version ${version} is not major.minor.patch, which the Marketplace needs.`,
    );
  }
  if (tag !== `v${version}`) {
    throw new Error(
      `Tag ${tag} does not match package.json version ${version} (expected v${version}).`,
    );
  }
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) {
    throw new Error(`CHANGELOG.md has no "## [${version}]" section.`);
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## ') || /^\[[^\]]+\]: /.test(line));
  const notes = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  if (notes === '') {
    throw new Error(`The "## [${version}]" section of CHANGELOG.md is empty.`);
  }
  return { version, prerelease: version.startsWith('0.'), notes };
}

if (process.argv[1]?.endsWith('release-info.mjs')) {
  const [tag, notesFile = 'release-notes.md'] = process.argv.slice(2);
  if (!tag) {
    console.error('Usage: node scripts/release-info.mjs <tag> [notes-file]');
    process.exit(2);
  }
  try {
    const info = releaseInfo(
      tag,
      readFileSync('package.json', 'utf8'),
      readFileSync('CHANGELOG.md', 'utf8'),
    );
    writeFileSync(notesFile, `${info.notes}\n`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(
        process.env.GITHUB_OUTPUT,
        `version=${info.version}\nprerelease=${String(info.prerelease)}\n`,
      );
    }
    console.log(
      `Releasing ${info.version}${info.prerelease ? ' as a pre-release' : ''}; notes in ${notesFile}.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
