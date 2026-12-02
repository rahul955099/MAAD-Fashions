const { spawnSync } = require('node:child_process');

const result = spawnSync(
  process.execPath,
  [require.resolve('@nestjs/cli/bin/nest.js'), 'start', '--watch'],
  {
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV || 'development',
    },
    stdio: 'inherit',
  },
);

if (result.error) {
  console.error('Unable to start the NestJS development server.');
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
