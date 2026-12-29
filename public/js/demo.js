import { loadBlock } from '/js/block.js';

const input = document.getElementById('demo-input');
const output = document.getElementById('demo-output');
const status = document.getElementById('demo-status');

// Fetched when the visitor first goes to the input, not on page load.
let block;
const load = () => (block ??= loadBlock('/examples/slugify/block.wasm').catch((error) => {
    block = undefined; // the next edit tries again
    throw new Error(`Could not load the block: ${error.message}`);
}));
input.addEventListener('focus', () => load().catch(() => {}), { once: true });

let latest = 0;
input.addEventListener('input', async () => {
    const run = ++latest;
    let text, note, failed = false;
    try {
        const slugify = await load();
        const started = performance.now();
        text = await slugify(input.value);
        note = `Ran in ${Math.max(0.1, performance.now() - started).toFixed(1)} ms`;
    } catch (error) {
        text = error.message;
        note = 'Returned an error';
        failed = true;
    }
    if (run !== latest) return; // a newer edit has its own result
    output.textContent = text;
    output.classList.toggle('failed', failed);
    status.textContent = note;
});
