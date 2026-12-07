// A small zip writer, so making the shared copy works the same on macOS and Windows with no extra tools.
// Format: PKWARE APPNOTE.TXT (https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT): local file headers
// (4.3.7), central directory (4.3.12), end of central directory (4.3.16). General purpose bit 11 marks names as
// UTF-8 (4.4.4), which keeps the Hebrew file names intact. No ZIP64, so the whole zip must stay under 4 GB.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function listFiles(dir, base) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    const name = `${base}/${e.name}`;
    return e.isDirectory() ? listFiles(full, name) : [{ full, name }];
  });
}

/** Zips the folder `dir` into `zipFile`, with the folder itself as the top entry (like `ditto --keepParent`). */
export function zipFolder(dir, zipFile) {
  const fd = fs.openSync(zipFile, 'w');
  const central = [];
  let offset = 0;
  const write = (buf) => {
    fs.writeSync(fd, buf);
    offset += buf.length;
    if (offset > 0xffffffff) throw new Error('the zip would be over 4 GB; export fewer recordings');
  };
  const { time, date } = dosTime(new Date());

  for (const { full, name } of listFiles(dir, path.basename(dir))) {
    const data = fs.readFileSync(full);
    const packed = /\.(m4a|mp3|png|jpg|woff2?)$/i.test(name) ? null : zlib.deflateRawSync(data, { level: 9 });
    const deflate = packed !== null && packed.length < data.length;
    const body = deflate ? packed : data;
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed: 2.0
    local.writeUInt16LE(0x0800, 6); // bit 11: UTF-8 names
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // made by: 2.0, MS-DOS attributes
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBuf.length, 28);
    entry.writeUInt32LE(offset, 42); // offset of the local header; disk, attributes and comment stay 0
    central.push(Buffer.concat([entry, nameBuf]));

    write(Buffer.concat([local, nameBuf]));
    write(body);
  }

  const dirStart = offset;
  const dirBuf = Buffer.concat(central);
  write(dirBuf);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(dirStart, 16);
  write(end);
  fs.closeSync(fd);
}
