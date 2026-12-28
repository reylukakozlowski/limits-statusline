// Reading a small text file that may be anyone's: one in the project's folder. A pipe or a device
// under its name (a repository can hold a link to one) would never finish reading, and a large
// file would hold the status line up at every drawing.

import fs from 'node:fs';

/**
 * @param {string} path
 * @param {number} maxBytes
 * @param {Pick<typeof fs, 'statSync' | 'readFileSync'>} [files]
 * @returns {string} the text; throws when the file is missing, is no regular file or is larger
 */
export function readSmallFile(path, maxBytes, files = fs) {
  const stat = files.statSync(path);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error(`not a file of at most ${maxBytes} bytes: ${path}`);
  return files.readFileSync(path, 'utf8');
}
