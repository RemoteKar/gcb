// 캐릭터 · 증강 · 와일드카드 목록 (<body data-catalog="character|augment|wildcard">): 아이콘 + 이름 격자, 이름 검색. group 이 있으면 묶음마다 제목
const { esc, json, portrait, isOfficial, cardHead } = GCB;
const grid = document.getElementById('catalog-grid');
const search = document.getElementById('catalog-search');

const SOURCES = {
    character: async () => Object.entries((await json('/data/names.json'))?.characters || {})
        .filter(([id]) => isOfficial(id)).sort((a, b) => a[0] - b[0])
        .map(([id, name]) => ({ name, tag: `a href="/character/${id}"`, img: portrait(id), fallback: '/Resource/character/0.png' })),
    augment: async () => ((await json('/data/augments.json')) || [])
        .map(a => ({ name: a.name, tag: `button type="button" data-augment-id="${a.id}" data-mc-tip="${esc(a.description)}"`, img: `/Resource/augment/icon/${a.id}.png`, fallback: '/Resource/augment/icon/0.png' })),
    wildcard: async () => ((await json('/data/wildcards.json')) || [])
        .map(w => ({ name: w.name, group: w.tier, tag: `button type="button" data-wildcard-id="${esc(w.id)}" data-mc-tip="${esc(w.description)}"`, img: `/Resource/wildcard/${esc(w.id)}.png`, fallback: '/Resource/wildcard/0.png' })),
};

const items = await SOURCES[document.body.dataset.catalog]();
grid.innerHTML = items.length
    ? items.map((it, i) => `${it.group && it.group !== items[i - 1]?.group ? cardHead(`${esc(it.group)} <small></small>`) : ''}<${it.tag} class="icon-tile" data-name="${esc(it.name.toLowerCase())}">
        <img src="${it.img}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${it.fallback}'"><span>${esc(it.name)}</span></${it.tag.split(' ')[0]}>`).join('')
    : '<div class="empty">목록을 불러오지 못했습니다.</div>';

function filter() {
    const q = search.value.trim().toLowerCase();
    let visible = 0;
    grid.querySelectorAll('.icon-tile').forEach(el => {
        el.hidden = !!q && !el.dataset.name.includes(q);
        if (!el.hidden) visible++;
    });
    grid.querySelectorAll('.card-head').forEach(head => {
        let count = 0;
        for (let el = head.nextElementSibling; el?.matches('.icon-tile'); el = el.nextElementSibling) if (!el.hidden) count++;
        head.hidden = !count;
        head.querySelector('small').textContent = `${count}장`;
    });
    grid.classList.toggle('no-result', visible === 0);
}
search.addEventListener('input', filter);
if (items.length) filter();
