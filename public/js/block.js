// Loads a compiled WAFER block and calls it: enough of the block interface to
// run one that needs no permissions. The WAFER runtime adds permissions,
// compute and memory limits, and calls between blocks.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// WASI functions the Rust standard library links. None of them does anything
// here, so the block has no way to reach the page.
const wasi = {
    environ_get: () => 0,
    environ_sizes_get: () => 52, // "not supported"
    fd_write: () => 52,
    proc_exit: (code) => { throw new Error(`the block exited with ${code}`); },
};

export async function loadBlock(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    const module = await WebAssembly.compile(await response.arrayBuffer());
    // A new instance for each call: nothing is left over from the last one.
    return async (input) => call(await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi }), input);
}

// Input and output travel through the block's memory as MessagePack.
function call({ exports }, input) {
    const body = encoder.encode(input);
    const size = [body.length >>> 24, body.length >>> 16, body.length >>> 8, body.length];
    const frame = Uint8Array.from([
        0x92, 0x82, ...string('kind'), ...string('run'), ...string('meta'), 0x90,
        0xc6, ...size, ...body,
    ]);
    const address = exports.__wafer_alloc(frame.length);
    new Uint8Array(exports.memory.buffer, address, frame.length).set(frame);

    const packed = BigInt.asUintN(64, exports.__wafer_handle(address, frame.length));
    const result = decode(new DataView(
        exports.memory.buffer, Number(packed >> 32n), Number(packed & 0xffffffffn),
    ));
    if (result.action === 'Error') throw new Error(result.error.message);
    return decoder.decode(result.response.data);
}

const string = (text) => [0xa0 | text.length, ...encoder.encode(text)];

function decode(view) {
    let at = 0;
    const uint = (bytes) => {
        let value = 0;
        while (bytes--) value = value * 256 + view.getUint8(at++);
        return value;
    };
    const bytes = (length) => {
        const slice = new Uint8Array(view.buffer, view.byteOffset + at, length).slice();
        at += length;
        return slice;
    };
    const text = (length) => decoder.decode(bytes(length));
    const list = (length) => Array.from({ length }, value);
    const map = (length) => Object.fromEntries(Array.from({ length }, () => [value(), value()]));
    function value() {
        const tag = uint(1);
        if (tag < 0x80) return tag;
        if (tag < 0x90) return map(tag & 0x0f);
        if (tag < 0xa0) return list(tag & 0x0f);
        if (tag < 0xc0) return text(tag & 0x1f);
        if (tag === 0xc0) return null;
        if (tag >= 0xc4 && tag <= 0xc6) return bytes(uint(1 << (tag - 0xc4)));
        if (tag >= 0xd9 && tag <= 0xdb) return text(uint(1 << (tag - 0xd9)));
        throw new Error(`unexpected MessagePack tag 0x${tag.toString(16)}`);
    }
    return value();
}
