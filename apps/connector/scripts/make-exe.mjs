// Puts dist/connector.cjs inside a copy of the node.exe running this script, as one file:
// dist/MunaxaAttendanceConnector.exe (Node "single executable application"). Run on Windows,
// with the same Node version the connector is tested on. The file is not code-signed (owner,
// 15 Dec 2026): Windows shows "Unknown publisher" once, at install.
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const blob = 'dist/connector.blob';
const exe =
  process.platform === 'win32'
    ? 'dist/MunaxaAttendanceConnector.exe'
    : 'dist/munaxa-attendance-connector';

writeFileSync(
  'dist/sea-config.json',
  JSON.stringify({
    main: 'dist/connector.cjs',
    output: blob,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
  }),
);
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea-config.json'], {
  stdio: 'inherit',
});
copyFileSync(process.execPath, exe);
execFileSync(
  process.execPath,
  [
    require.resolve('postject/dist/cli.js'),
    exe,
    'NODE_SEA_BLOB',
    blob,
    '--sentinel-fuse',
    'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
    '--overwrite',
  ],
  { stdio: 'inherit' },
);
process.stdout.write(`${exe} written\n`);
