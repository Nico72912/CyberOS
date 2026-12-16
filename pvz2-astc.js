/**
 * @tootallnate/astc-wasm
 *
 * Pure-Rust ASTC LDR texture decoder compiled to WebAssembly. Wraps
 * the `texture2ddecoder` Rust crate's `decode_astc` so callers can
 * decode 4×4 through 12×12 ASTC blocks to RGBA8 in any JS runtime
 * (browser, Node, workers).
 *
 * Public API:
 *
 *   // Compile / instantiate the WASM module once and reuse the
 *   // decoder for many textures.
 *   const decoder = await AstcDecoder.create(wasm);
 *   try {
 *     const rgba = decoder.decode(width, height, blockW, blockH, src);
 *   } finally {
 *     decoder.dispose();
 *   }
 *
 *   // Or one-shot: spins up + tears down a decoder per call.
 *   const rgba = await decodeAstcBytes(wasm, width, height, blockW, blockH, src);
 *
 * Block dimensions correspond to the ASTC variants:
 *   4x4, 5x4, 5x5, 6x5, 6x6, 8x5, 8x6, 8x8, 10x5, 10x6, 10x8,
 *   10x10, 12x10, 12x12  (the underlying Rust decoder accepts any
 *   `block_w ∈ 4..=12, block_h ∈ 4..=12`).
 *
 * The compiled `astc.wasm` ships alongside this module but the
 * caller is responsible for loading it (see `decodeAstcBytes`'s
 * first argument). This mirrors `@tootallnate/zstd-wasm` /
 * `@tootallnate/brotli-wasm` so switching codecs is uniform.
 */
// Cache compiled modules so repeated `create()` calls don't
// re-compile. Same pattern as `@tootallnate/brotli-wasm`.
const compiledCache = new WeakMap();
async function compileSource(source) {
    const resolved = await source;
    if (resolved instanceof WebAssembly.Module)
        return resolved;
    const buf = resolved;
    const cacheKey = buf.buffer instanceof ArrayBuffer
        ? buf.buffer
        : buf;
    const cached = compiledCache.get(cacheKey);
    if (cached)
        return cached;
    const compiled = await WebAssembly.compile(buf);
    compiledCache.set(cacheKey, compiled);
    return compiled;
}
/**
 * ASTC decoder bound to a single WASM instance. Holding onto a
 * decoder across calls amortises the WASM instantiation cost; for
 * one-off decodes use {@link decodeAstcBytes}.
 */
/**
 * Bytes we let one WASM call stage (input + output). The crate's
 * bump arena is 32 MiB (`ARENA_SIZE` in `crate/src/lib.rs`); leave
 * headroom for alignment padding.
 */
const ARENA_BUDGET = 30 * 1024 * 1024;
export class AstcDecoder {
    constructor(exports) {
        this.exports = exports;
    }
    static async create(source) {
        const compiled = await compileSource(source);
        const inst = await WebAssembly.instantiate(compiled, {});
        return new AstcDecoder(inst.exports);
    }
    /**
     * Decode an ASTC block stream to RGBA8.
     *
     * Each ASTC block is exactly 16 bytes regardless of block
     * dimensions. The caller is responsible for ensuring `src`
     * holds `ceil(width / blockW) × ceil(height / blockH) × 16`
     * bytes of valid block data.
     *
     * Returns a fresh `Uint8Array` of `width * height * 4` bytes
     * laid out as `R, G, B, A` per pixel, top-down rows.
     */
    decode(width, height, blockW, blockH, src) {
        if (width <= 0 || height <= 0) {
            throw new Error(`AstcDecoder.decode: width / height must be positive (got ${width}×${height})`);
        }
        if (blockW < 4 || blockW > 12 || blockH < 4 || blockH > 12) {
            throw new Error(`AstcDecoder.decode: unsupported block size ${blockW}×${blockH} (allowed 4..=12)`);
        }
        // Validate block-aligned input length (or close enough — the
        // underlying decoder is forgiving about trailing bytes).
        const blocksX = Math.ceil(width / blockW);
        const blocksY = Math.ceil(height / blockH);
        const expectedSrcLen = blocksX * blocksY * 16;
        if (src.length < expectedSrcLen) {
            throw new Error(`AstcDecoder.decode: source too short (${src.length} bytes; need ${expectedSrcLen} for ${blocksX}×${blocksY} blocks of ${blockW}×${blockH})`);
        }
        // The WASM side stages input + output in a fixed 32 MiB bump
        // arena, which a single call can't exceed (a 2048×4096 RGBA
        // output alone is 32 MiB). ASTC block rows are independent and
        // stored contiguously, so large images are decoded in strips of
        // whole block rows that each fit, then stitched together.
        const rowSrcBytes = blocksX * 16;
        const rowDstBytes = width * blockH * 4;
        const rowsPerStrip = Math.max(1, Math.floor(ARENA_BUDGET / (rowSrcBytes + rowDstBytes)));
        if (rowsPerStrip >= blocksY) {
            return this.decodeStrip(width, height, blockW, blockH, src.subarray(0, expectedSrcLen));
        }
        const out = new Uint8Array(width * height * 4);
        for (let by = 0; by < blocksY; by += rowsPerStrip) {
            const rows = Math.min(rowsPerStrip, blocksY - by);
            const y0 = by * blockH;
            const stripHeight = Math.min(rows * blockH, height - y0);
            const strip = this.decodeStrip(width, stripHeight, blockW, blockH, src.subarray(by * rowSrcBytes, (by + rows) * rowSrcBytes));
            out.set(strip, y0 * width * 4);
        }
        return out;
    }
    decodeStrip(width, height, blockW, blockH, src) {
        const { astc_alloc, astc_free, astc_decode, memory } = this.exports;
        const srcPtr = astc_alloc(src.length);
        if (!srcPtr) {
            astc_free();
            throw new Error('AstcDecoder.decode: out of WASM memory (input)');
        }
        new Uint8Array(memory.buffer, srcPtr, src.length).set(src);
        const dstPixels = width * height;
        const dstPtr = astc_alloc(dstPixels * 4);
        if (!dstPtr) {
            astc_free();
            throw new Error('AstcDecoder.decode: out of WASM memory (output)');
        }
        const code = astc_decode(blockW, blockH, width, height, srcPtr, src.length, dstPtr, dstPixels);
        if (code !== 0) {
            astc_free();
            throw new Error(`AstcDecoder.decode: decoder returned error code ${code}`);
        }
        // Copy out so the caller can keep the buffer after we've
        // reset the WASM arena.
        const out = new Uint8Array(memory.buffer, dstPtr, dstPixels * 4).slice();
        astc_free();
        return out;
    }
    /** Release the WASM instance's resources. */
    dispose() {
        // `WebAssembly.Instance` doesn't expose explicit teardown —
        // dropping references lets V8 / SpiderMonkey GC reclaim the
        // linear memory. Provided for symmetry with `*Decoder`
        // classes in the sibling codec packages.
        void this.exports;
    }
}
/**
 * One-shot ASTC decode — instantiates a fresh {@link AstcDecoder},
 * decodes, disposes. Convenient when you only need a single
 * texture; for many decodes prefer reusing an `AstcDecoder` so the
 * WASM module isn't re-instantiated each time.
 */
export async function decodeAstcBytes(wasm, width, height, blockW, blockH, src) {
    const decoder = await AstcDecoder.create(wasm);
    try {
        return decoder.decode(width, height, blockW, blockH, src);
    }
    finally {
        decoder.dispose();
    }
}
