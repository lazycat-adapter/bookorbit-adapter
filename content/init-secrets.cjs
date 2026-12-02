// BookOrbit reads these files in its upstream entrypoint before dropping privileges.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');

const directory = process.argv[2];
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
fs.chmodSync(directory, 0o700);
for (const name of [
  'JWT_SECRET', 'SETUP_BOOTSTRAP_TOKEN', 'EMAIL_ENCRYPTION_KEY',
  'MIGRATION_ENCRYPTION_KEY', 'BOOK_REQUEST_ENCRYPTION_KEY', 'AI_ENCRYPTION_KEY',
]) {
  const file = path.join(directory, name);
  if (!fs.existsSync(file)) {
    const temp = path.join(directory, '.' + randomUUID());
    try {
      fs.writeFileSync(temp, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 });
      // Atomic, create-only publication also handles overlapping starts.
      try {
        fs.linkSync(temp, file);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  if (!fs.lstatSync(file).isFile() || !/^[0-9a-f]{64}\n?$/.test(fs.readFileSync(file, 'utf8'))) {
    throw new Error('Invalid persistent secret file ' + name);
  }
  fs.chmodSync(file, 0o600);
}
