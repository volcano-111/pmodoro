'use strict';

module.exports = {
  testDir: './test',
  testMatch: /screens\.spec\.js$/,
  timeout: 30_000,
  use: {
    browserName: 'chromium',
    viewport: { width: 320, height: 330 },
    deviceScaleFactor: 2,
  },
};
