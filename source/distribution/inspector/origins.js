// FSO1 links flattened signal names to declarations and their immediate call sites.
// Check the source tokens at those locations without interpreting the circuit.
function readSignalOrigins(bytes) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let cursor = 0;
  let limit = bytes.length;
  function check(ok, reason) {
    if (!ok) throw new Error('Signal origins byte ' + cursor + ': ' + reason);
  }
  function uint() {
    let value = 0;
    for (let scale = 1; scale <= 2 ** 28; scale *= 128) {
      check(cursor < limit, 'truncated integer');
      const byte = bytes[cursor++];
      value += (byte & 127) * scale;
      if (byte < 128) {
        check(scale === 1 || byte !== 0, 'noncanonical integer');
        return value;
      }
    }
    throw new Error('Signal origins integer too large');
  }
  function text(size) {
    check(size <= limit - cursor, 'truncated text');
    const start = cursor;
    cursor += size;
    return decoder.decode(bytes.subarray(start, cursor));
  }
  function field(tag) {
    check(uint() === tag, 'expected field ' + tag);
    return uint();
  }
  function frame(read) {
    const length = uint();
    check(length <= bytes.length - cursor, 'invalid frame length');
    limit = cursor + length;
    check(uint() === 0, 'unsupported CompactBinary era');
    const record = read();
    check(cursor === limit, 'unexpected field');
    limit = bytes.length;
    return Object.freeze(record);
  }

  check(text(4) === 'FSO1', 'unknown format');
  const fileCount = uint();
  const signalCount = uint();
  check(fileCount >= 1 && fileCount <= 64, 'invalid file count');
  check(signalCount >= 1 && signalCount <= 4096, 'invalid signal count');

  const paths = new Set();
  const lines = [];
  let remaining = 262144;
  function fileRecord() {
    const pathLength = field(0);
    check(pathLength >= 1 && pathLength <= 4096, 'invalid path length');
    const path = text(pathLength);
    check(!path.includes('\0') && !paths.has(path), 'invalid or duplicate path');
    paths.add(path);
    const size = field(1);
    check(size <= 65536 && size <= remaining, 'source too large');
    remaining -= size;
    const source = text(size);
    lines.push(source.split(/\r\n?|\n/));
    return { path, source };
  }
  function sourceLine(file, line) {
    check(file < fileCount && line >= 1 && line <= lines[file].length, 'invalid source location');
    return lines[file][line - 1];
  }
  const names = new Set();
  function signalRecord() {
    const size = field(0);
    check(size >= 1 && size <= 32, 'invalid signal name length');
    const name = text(size);
    check(/^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*$/.test(name), 'invalid signal name');
    check(!names.has(name), 'duplicate signal');
    names.add(name);
    const file = field(1);
    const line = field(2);
    const instanceFile = field(3);
    const instanceLine = field(4);
    const path = name.split('.');
    const declaration = /^[ \t]*([^ \t#]+)/.exec(sourceLine(file, line));
    check(declaration?.[1] === path.at(-1), 'declaration mismatch for ' + name);
    if (path.length > 1) {
      const instance = /^[ \t]*instance[ \t]+([^ \t#]+)/.exec(sourceLine(instanceFile, instanceLine));
      check(instance?.[1] === path.at(-2), 'instance mismatch for ' + name);
    } else {
      check(!instanceFile && !instanceLine, 'unexpected root instance');
    }
    return { name, file, line, instanceFile, instanceLine };
  }
  const files = Array.from({ length: fileCount }, () => frame(fileRecord));
  const signals = Array.from({ length: signalCount }, () => frame(signalRecord));
  check(cursor === bytes.length, 'trailing bytes');
  return Object.freeze({ files: Object.freeze(files), signals: Object.freeze(signals) });
}

if (typeof module !== 'undefined') module.exports = { readSignalOrigins };
