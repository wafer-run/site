import { loadBlock } from '/js/block.js';

// The landing page's blocks. The chain splits at one joint: blocks before it
// are connected and run in order, and the rest hang loose as one piece.
const chain = document.getElementById('chain');
const input = document.getElementById('chain-input');
const caption = document.getElementById('chain-caption');
const status = document.getElementById('chain-status');
const tile = chain.querySelector('.tile');
const blocks = [...chain.querySelectorAll('.block')];
const names = blocks.map((block) => block.dataset.name);
const ports = blocks.map((block) => block.dataset.out);
const inputs = blocks.map((block) => block.querySelector('.input .value'));
const outputs = blocks.map((block) => block.querySelector('.output .value'));
const pieces = names.map((_, i) => [blocks[i], ...(i === names.length - 1 ? [tile] : [])]);

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((done) => setTimeout(done, still ? 0 : ms));

let joined = blocks.filter((block) => !block.classList.contains('loose')).length;
let latest = 0;

// Fetched when the visitor first reaches the chain, not on page load.
const loading = [];
const load = (i) => (loading[i] ??= loadBlock(`/examples/${names[i]}/block.wasm`).catch(() => {
    loading[i] = undefined; // the next run tries again
    throw new Error('it could not be downloaded');
}));

/** The block's function. Says so if the download takes long enough to notice. */
async function ready(i, turn) {
    const slow = setTimeout(() => {
        if (turn !== latest) return;
        blocks[i].classList.add('fetching');
        say(`Fetching ${names[i]}…`);
    }, 150);
    try {
        return await load(i);
    } finally {
        clearTimeout(slow);
        blocks[i].classList.remove('fetching');
    }
}

function say(text, { failed = false, announce = false } = {}) {
    caption.textContent = text;
    caption.classList.toggle('failed', failed);
    if (announce) status.textContent = text;
}

// Long links wrap after a slash.
function fill(slot, value) {
    slot.replaceChildren(...(value || '""').split(/(?<=\/)/).map((part) => {
        const bit = document.createElement('span');
        bit.textContent = part;
        return bit;
    }));
}

function show(i, value) {
    if (ports[i] !== 'svg') {
        fill(outputs[i], value);
        if (i + 1 < joined) fill(inputs[i + 1], value);
        return;
    }
    fill(outputs[i], `SVG image, ${Math.round(value.length / 1000)} KB`);
    // As an image, so nothing in the SVG can run.
    const image = new Image();
    image.alt = 'QR code for the link';
    image.src = `data:image/svg+xml,${encodeURIComponent(value)}`;
    // A whole number of pixels for each square keeps the code sharp.
    const squares = Number(/width="(\d+)"/.exec(value)[1]) / 8;
    const room = parseFloat(getComputedStyle(tile).getPropertyValue('--side')) || tile.clientWidth;
    image.width = image.height = Math.floor((room - 46) / squares) * squares;
    tile.replaceChildren(image);
    tile.classList.add('has');
}

// `received` is the first block that has not been given its input.
function clearFrom(first, received = first) {
    outputs.slice(first).forEach((slot) => slot.replaceChildren());
    inputs.slice(Math.max(1, received)).forEach((slot) => slot.replaceChildren()); // the first is typed in
    if (first < names.length) {
        tile.classList.remove('has');
        tile.replaceChildren();
    }
}

/** Runs the connected blocks. Those from `fresh` on were just connected, so their results appear one by one. */
async function run({ fresh = names.length, announce = true } = {}) {
    const turn = ++latest;
    clearFrom(Math.min(joined, fresh));
    if (!joined) return say('Nothing is connected to the text. Put slugify back.', { announce });

    let data = JSON.stringify({ text: input.value });
    let spent = 0;
    for (let i = 0; i < joined; i++) {
        let value;
        try {
            const call = await ready(i, turn);
            const started = performance.now();
            data = await call(data);
            spent += performance.now() - started;
            value = JSON.parse(data)[ports[i]];
        } catch (error) {
            if (turn !== latest) return;
            clearFrom(i, i + 1);
            return say(`${names[i]} failed: ${error.message}.`, { failed: true, announce: true });
        }
        if (turn !== latest) return; // a newer run has its own result
        if (i >= fresh) {
            replay(blocks[i], 'work');
            await wait(200);
            if (turn !== latest) return;
        }
        if (ports[i] === 'svg') tile.classList.toggle('printing', i >= fresh);
        show(i, value);
        if (i >= fresh) await wait(160);
        if (turn !== latest) return;
    }
    const list = names.slice(0, joined).join(', ').replace(/, ([^,]*)$/, ' and $1');
    say(`${list} ran in your browser in ${spent < 1 ? 'under 1' : Math.round(spent)} ms.`, { announce });
}

function replay(element, animation) {
    element.classList.remove(animation);
    void element.offsetWidth;
    element.classList.add(animation);
}

/** Puts every piece in one of its two places: on the chain, or loose. */
function settle(count) {
    joined = count;
    blocks.forEach((block, i) => {
        const on = i < joined;
        for (const piece of pieces[i]) {
            piece.classList.toggle('loose', !on);
            piece.style.removeProperty('--px');
            piece.style.removeProperty('--py');
        }
        block.querySelector('button').setAttribute('aria-label', `${names[i]}, ${on ? 'connected. Press to disconnect' : 'loose. Press to connect'}`);
    });
}

const SEAT = 26; // px from its place at which a dragged block connects
const UNSEAT = 44; // and at which it comes off again

// Pressing here is about the text, never about the block around it.
const field = input.closest('.port');

function draggable(block, i) {
    let drag, dragged = false, inField = false;

    block.addEventListener('pointerdown', (event) => {
        dragged = false;
        inField = field.contains(event.target);
        if (inField) return;
        // Where the chain runs downward, a swipe scrolls the page.
        if (event.button || getComputedStyle(block).touchAction !== 'none') return;
        drag = { x: event.clientX, y: event.clientY };
        block.setPointerCapture(event.pointerId);
    });

    block.addEventListener('pointermove', (event) => {
        if (!drag) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!dragged) {
            if (Math.hypot(dx, dy) < 6) return;
            dragged = true;
            const [x, y = 0] = i < joined ? [0, 0] : getComputedStyle(block).translate.split(' ').map(parseFloat);
            // The blocks that move are `first` up to `count`: this one and what
            // hangs on it, or every loose one.
            const seated = i < joined;
            Object.assign(drag, { first: Math.min(i, joined), count: seated ? joined : names.length, seated, homeX: x || 0, homeY: y });
            chain.classList.add('dragging');
        }
        let x = drag.homeX + dx, y = drag.homeY + dy;
        const away = Math.hypot(x, y);
        if (!drag.seated && away < SEAT) {
            drag.seated = true;
            joined = drag.count;
            replay(chain, 'thud');
            run({ fresh: drag.first });
        } else if (drag.seated && away > UNSEAT) {
            drag.seated = false;
            joined = drag.first;
            run();
        }
        if (drag.seated) x = y = 0;
        for (const piece of pieces.slice(drag.first, drag.count).flat()) {
            piece.classList.toggle('loose', !drag.seated);
            piece.style.setProperty('--px', `${x}px`);
            piece.style.setProperty('--py', `${y}px`);
        }
    });

    const drop = () => {
        if (drag && dragged) {
            chain.classList.remove('dragging');
            settle(drag.seated ? drag.count : drag.first);
        }
        drag = undefined;
    };
    block.addEventListener('pointerup', drop);
    block.addEventListener('pointercancel', drop);

    block.addEventListener('click', async (event) => {
        // A selection that ends outside the field still clicks the block.
        // `detail` is 0 for a key press, which has no pointer before it.
        if (field.contains(event.target) || (inField && event.detail)) return;
        if (dragged) { dragged = false; return; }
        if (i < joined) {
            settle(i);
            run();
            return;
        }
        const first = joined;
        settle(names.length);
        const turn = ++latest;
        await wait(190); // until the pieces have closed up
        if (turn !== latest) return;
        replay(chain, 'thud');
        run({ fresh: first });
    });
}

// Not every browser has `field-sizing`.
function fit() {
    if (CSS.supports('field-sizing', 'content')) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
}

blocks.forEach(draggable);
field.addEventListener('click', () => input.focus());
input.addEventListener('keydown', (event) => event.key === 'Enter' && event.preventDefault());
input.addEventListener('input', () => { fit(); run({ announce: false }); });

for (const event of ['pointerenter', 'focusin', 'touchstart']) {
    chain.addEventListener(event, () => {
        chain.classList.remove('hint');
        names.forEach((_, i) => load(i).catch(() => {}));
    }, { once: true, passive: true });
}

settle(joined);
fit();
input.readOnly = false;
blocks.forEach((block) => { block.querySelector('button').disabled = false; });
chain.classList.add('hint');
