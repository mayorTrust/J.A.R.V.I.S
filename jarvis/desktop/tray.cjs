const { Tray, Menu, nativeImage } = require('electron');
const zlib = require('node:zlib');

// Minimal procedural 16x16 RGBA PNG generator for a copper/charcoal JARVIS ring icon
function buildTrayIconPng() {
  const size = 16;
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = 7.5;
  const cy = 7.5;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= 6.8 && dist >= 4.2) {
        // Warm copper ring #9F654F
        raw[idx] = 0x9f;
        raw[idx + 1] = 0x65;
        raw[idx + 2] = 0x4f;
        raw[idx + 3] = 0xff;
      } else if (dist <= 2.3) {
        // Soft silver core #D6D6D6
        raw[idx] = 0xd6;
        raw[idx + 1] = 0xd6;
        raw[idx + 2] = 0xd6;
        raw[idx + 3] = 0xff;
      } else if (dist < 4.2) {
        // Deep charcoal fill #11100D
        raw[idx] = 0x11;
        raw[idx + 1] = 0x10;
        raw[idx + 2] = 0x0d;
        raw[idx + 3] = 0xff;
      } else {
        raw[idx + 3] = 0x00;
      }
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function createJarvisTray({ onOpen, onToggleVoice, onNavigate, onQuit, getAutoLaunch, setAutoLaunch }) {
  const icon = nativeImage.createFromBuffer(buildTrayIconPng());
  const tray = new Tray(icon);
  tray.setToolTip('J.A.R.V.I.S. — Personal AI Desktop Companion');

  const rebuildMenu = () => {
    const menu = Menu.buildFromTemplate([
      { label: 'Open Command Centre', click: onOpen },
      { label: 'Toggle Voice Listening', click: onToggleVoice },
      { label: 'System Monitor', click: () => onNavigate('system') },
      { type: 'separator' },
      {
        label: 'Start Automatically on Windows Boot',
        type: 'checkbox',
        checked: getAutoLaunch(),
        click: (item) => {
          setAutoLaunch(item.checked);
          rebuildMenu();
        },
      },
      { type: 'separator' },
      { label: 'Quit J.A.R.V.I.S.', click: onQuit },
    ]);
    tray.setContextMenu(menu);
  };

  rebuildMenu();
  tray.on('double-click', onOpen);
  return tray;
}

module.exports = { createJarvisTray };
